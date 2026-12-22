// 그림에서 "주인공이 어디인지" 찾는 작은 로컬 AI (U²-Net-p 4.5MB + ONNX Runtime, 앱 안에 포함 · 인터넷 불필요)
// 결과는 배경 제거의 길잡이로만 씀: 가장자리는 engine.removeBackground가 색·선을 보고 정밀하게 맞춤.
import { makeCanvas } from "./engine.js";

const SIZE = 320;
let ortMod = null;

/** src 캔버스 → 주인공일 가능성 (0~255, src와 같은 크기의 Uint8Array). 실패하거나 필요 없으면 null */
export async function saliency(src) {
  let sess = null;
  try {
    const w = src.width, h = src.height;
    const small = makeCanvas(SIZE, SIZE), g = small.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "#fff"; g.fillRect(0, 0, SIZE, SIZE);
    g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, SIZE, SIZE);
    const px = g.getImageData(0, 0, SIZE, SIZE).data, N = SIZE * SIZE;
    const input = new Float32Array(3 * N), mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
    for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) input[c * N + i] = (px[i * 4 + c] / 255 - mean[c]) / std[c];

    const ort = ortMod || (ortMod = await import("../vendor/ort/ort.wasm.min.js"));
    const dir = new URL("../vendor/ort/", import.meta.url).href;
    ort.env.wasm.wasmPaths = { mjs: dir + "ort-wasm-simd-threaded.js", wasm: dir + "ort-wasm-simd-threaded.wasm" };
    ort.env.wasm.numThreads = 1;
    ort.env.logLevel = "error";
    sess = await ort.InferenceSession.create(new URL("../models/u2netp.onnx", import.meta.url).href, { executionProviders: ["wasm"] });
    const out = await sess.run({ [sess.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, SIZE, SIZE]) });
    const o = out[sess.outputNames[0]].data;
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < N; i++) { if (o[i] < lo) lo = o[i]; if (o[i] > hi) hi = o[i]; }
    if (hi < 0.3 || hi - lo < 0.2) return null;   // 주인공을 못 찾음
    const id = g.createImageData(SIZE, SIZE);
    for (let i = 0; i < N; i++) { const v = Math.round((o[i] - lo) / (hi - lo) * 255); id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
    g.putImageData(id, 0, 0);
    const big = makeCanvas(w, h), bg = big.getContext("2d", { willReadFrequently: true });
    bg.imageSmoothingQuality = "high"; bg.drawImage(small, 0, 0, w, h);
    const bd = bg.getImageData(0, 0, w, h).data, G = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) G[i] = bd[i * 4];
    return G;
  } catch (e) {
    console.warn("주인공 찾기 AI를 쓸 수 없어 색 기준으로만 지워요:", e?.message || e);
    return null;
  } finally {
    try { await sess?.release(); } catch { /* 무시 */ }
  }
}

/** 이미 배경이 투명한 그림인지 (그러면 AI가 필요 없음) */
export function alreadyCut(src) {
  const w = src.width, h = src.height, d = src.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  let t = 0, c = 0;
  const step = Math.max(1, Math.floor(Math.min(w, h) / 120));
  for (let x = 0; x < w; x += step) { c += 2; if (d[x * 4 + 3] < 30) t++; if (d[((h - 1) * w + x) * 4 + 3] < 30) t++; }
  for (let y = 0; y < h; y += step) { c += 2; if (d[y * w * 4 + 3] < 30) t++; if (d[(y * w + w - 1) * 4 + 3] < 30) t++; }
  return t > c * 0.5;
}
