import { buildMesh, Deformer, renderMesh, glAvailable, dropTextures } from "./deform.js";
// CoffeeMate 엔진: 배경 제거 → 부위 인식(관절) → 부위 분할 → 실시간 관절 애니메이션
export const CANVAS = 512;
export const VIEW = 620;

export const POSES = [
  ["idle", "기본"], ["computer", "컴퓨터"], ["coffee", "커피"], ["stretch", "기지개"],
  ["sleepy", "졸음"], ["lying", "드러눕기"], ["celebrate", "퇴근!"],
  ["wave", "인사"], ["think", "생각 중"], ["dance", "신남"], ["bow", "꾸벅"],
];
export const POSE_KEYS = POSES.map(p => p[0]);
export const POSE_LABEL = Object.fromEntries(POSES);

export const JOINTS = ["head", "neck", "pelvis",
  "l_shoulder", "l_elbow", "l_hand", "r_shoulder", "r_elbow", "r_hand",
  "l_hip", "l_knee", "l_foot", "r_hip", "r_knee", "r_foot"];
export const JOINT_LABEL = {
  head: "머리", neck: "목", pelvis: "골반",
  l_shoulder: "어깨(왼쪽)", l_elbow: "팔꿈치(왼쪽)", l_hand: "손(왼쪽)",
  r_shoulder: "어깨(오른쪽)", r_elbow: "팔꿈치(오른쪽)", r_hand: "손(오른쪽)",
  l_hip: "엉덩이(왼쪽)", l_knee: "무릎(왼쪽)", l_foot: "발(왼쪽)",
  r_hip: "엉덩이(오른쪽)", r_knee: "무릎(오른쪽)", r_foot: "발(오른쪽)",
};
export const PARTS = ["torso", "head", "l_uarm", "l_farm", "r_uarm", "r_farm", "l_thigh", "l_shin", "r_thigh", "r_shin", "l_ear", "r_ear", "tail"];
export const PART_LABEL = { torso: "몸통", head: "머리", l_uarm: "윗팔", l_farm: "아랫팔", r_uarm: "윗팔", r_farm: "아랫팔", l_thigh: "허벅지", l_shin: "종아리", r_thigh: "허벅지", r_shin: "종아리", l_ear: "귀", r_ear: "귀", tail: "꼬리" };
export const PART_COLOR = { torso: [80, 160, 255], head: [255, 200, 40], l_uarm: [255, 90, 90], l_farm: [200, 40, 120], r_uarm: [255, 90, 90], r_farm: [200, 40, 120], l_thigh: [60, 200, 110], l_shin: [20, 130, 90], r_thigh: [60, 200, 110], r_shin: [20, 130, 90], l_ear: [180, 120, 255], r_ear: [180, 120, 255], tail: [255, 150, 60] };

// ── 부위 브러시: 직접 칠한 부위가 자동 인식보다 우선 ──
// 코드 0 = 칠 안 함(자동). 팔·다리는 관절 기준으로 윗/아래가 자동으로 나뉨, 귀는 머리 기준 왼쪽/오른쪽 자동.
export const BRUSHES = [
  ["auto", "자동(지우개)", [150, 150, 160]], ["head", "머리", PART_COLOR.head], ["torso", "몸통", PART_COLOR.torso],
  ["l_arm", "왼팔", PART_COLOR.l_uarm], ["r_arm", "오른팔", [255, 130, 170]], ["l_leg", "왼다리", PART_COLOR.l_thigh], ["r_leg", "오른다리", [120, 220, 150]],
  ["ear", "귀", PART_COLOR.l_ear], ["tail", "꼬리", PART_COLOR.tail], ["eye", "눈 (깜빡일 곳)", [40, 220, 255]],
];
export const BRUSH_CODE = Object.fromEntries(BRUSHES.map(([k], i) => [k, i]));
/** 칠한 부위 배열(512×512, 코드값) ↔ 짧은 문자열(RLE)로 rig에 저장 */
export function encodePaint(arr) {
  if (!arr || !arr.some(v => v)) return undefined;
  const out = []; let v = arr[0], n = 0;
  for (let i = 0; i < arr.length; i++) { if (arr[i] === v) n++; else { out.push(v + ":" + n); v = arr[i]; n = 1; } }
  out.push(v + ":" + n);
  return out.join(",");
}
const paintCache = new Map();
export function decodePaint(str) {
  if (!str) return null;
  if (paintCache.has(str)) return paintCache.get(str);
  const arr = new Uint8Array(CANVAS * CANVAS); let i = 0;
  for (const run of str.split(",")) { const [v, n] = run.split(":").map(Number); if (v) arr.fill(v, i, i + n); i += n; }
  if (paintCache.size > 4) paintCache.clear();
  paintCache.set(str, arr);
  return arr;
}
const LIMB_SEG = { l_uarm: ["l_shoulder", "l_elbow"], l_farm: ["l_elbow", "l_hand"], r_uarm: ["r_shoulder", "r_elbow"], r_farm: ["r_elbow", "r_hand"], l_thigh: ["l_hip", "l_knee"], l_shin: ["l_knee", "l_foot"], r_thigh: ["r_hip", "r_knee"], r_shin: ["r_knee", "r_foot"] };
const ARM_PARTS = ["l_uarm", "l_farm", "r_uarm", "r_farm"];
const LEG_PARTS = ["l_thigh", "l_shin", "r_thigh", "r_shin"];
export const BONES = [["head", "neck"], ["neck", "pelvis"], ["neck", "l_shoulder"], ["neck", "r_shoulder"],
  ["l_shoulder", "l_elbow"], ["l_elbow", "l_hand"], ["r_shoulder", "r_elbow"], ["r_elbow", "r_hand"],
  ["pelvis", "l_hip"], ["pelvis", "r_hip"], ["l_hip", "l_knee"], ["l_knee", "l_foot"], ["r_hip", "r_knee"], ["r_knee", "r_foot"]];

// ───────────────────────── 캔버스 도우미 ─────────────────────────
export function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}
export function loadImage(src) {
  return new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => fail(new Error("이미지를 열 수 없어요"));
    im.src = src;
  });
}
export function imageToCanvas(img, maxSide = 1536) {
  const s = Math.min(1, maxSide / Math.max(img.width, img.height));
  const c = makeCanvas(Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s)));
  const g = c.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
const ctx2d = c => c.getContext("2d", { willReadFrequently: true });
/** 작은 이미지는 얇은 선이 처리 중 깎이지 않게 먼저 키움 */
export function ensureMinSize(c, min = 768) {
  const m = Math.max(c.width, c.height);
  if (m >= min) return c;
  const s = min / m, out = makeCanvas(Math.round(c.width * s), Math.round(c.height * s));
  const g = out.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, out.width, out.height);
  return out;
}
// 주의: getContext 옵션은 처음 호출 때만 적용되므로 엔진이 만든 캔버스는 처음부터 ctx2d로 엶
const median = arr => { const s = Float64Array.from(arr).sort(); return s.length ? s[s.length >> 1] : 0; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ───────────────────────── 배경 제거 ─────────────────────────
// 테두리 색을 여러 묶음(그라데이션·두 가지 색 배경 대응)으로 나누고,
// 테두리에서 시작해 "이웃과 비슷한 색"으로 이어지는 곳까지만 배경으로 채움.
function borderClusters(cols) {
  let cs = [cols[0], cols[Math.floor(cols.length / 3)], cols[Math.floor(cols.length * 2 / 3)], cols[cols.length - 1]].map(c => [...c]);
  for (let it = 0; it < 8; it++) {
    const acc = cs.map(() => [0, 0, 0, 0]);
    for (const c of cols) {
      let bi = 0, bd = 1e9;
      cs.forEach((k, i) => { const d = colDiff(c, k); if (d < bd) { bd = d; bi = i; } });
      acc[bi][0] += c[0]; acc[bi][1] += c[1]; acc[bi][2] += c[2]; acc[bi][3]++;
    }
    cs = acc.filter(a => a[3] > 0).map(a => [a[0] / a[3], a[1] / a[3], a[2] / a[3], a[3]]);
  }
  return cs.filter(c => c[3] >= cols.length * 0.08);   // 테두리의 8% 이상 차지하는 색만 배경색으로 인정
}

/** 정사각 범위 r로 넓히기(dilate) / 깎기(erode) — 가로·세로 두 번 훑어서 빠르게 */
function boxDilate(B, w, h, r) {
  const n = w * h, tmp = new Uint8Array(n), out = new Uint8Array(n);
  for (let y = 0; y < h; y++) { let run = -1e9; for (let x = 0; x < w; x++) { if (B[y * w + x]) run = x; tmp[y * w + x] = x - run <= r ? 1 : 0; } run = 1e9; for (let x = w - 1; x >= 0; x--) { if (B[y * w + x]) run = x; if (run - x <= r) tmp[y * w + x] = 1; } }
  for (let x = 0; x < w; x++) { let run = -1e9; for (let y = 0; y < h; y++) { if (tmp[y * w + x]) run = y; out[y * w + x] = y - run <= r ? 1 : 0; } run = 1e9; for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) run = y; if (run - y <= r) out[y * w + x] = 1; } }
  return out;
}
function boxErode(B, w, h, r) {
  const n = w * h, inv = new Uint8Array(n);
  for (let i = 0; i < n; i++) inv[i] = B[i] ? 0 : 1;
  const d = boxDilate(inv, w, h, r);
  for (let i = 0; i < n; i++) d[i] = d[i] ? 0 : 1;
  return d;
}

/** 길잡이(G: 주인공일 가능성 0~255)로 확실한 곳을 정하고, 애매한 띠는 "색이 덜 바뀌는 쪽"으로 붙여서 경계를 그림의 선에 맞춤 */
function guidedCut(d, w, h, G, known = null) {   // known: 이미 배경으로 확정된 곳(색으로 깔끔하게 지워진 부분)
  const n = w * h, lab = new Uint8Array(n), dist = new Uint32Array(n).fill(0xffffffff);   // lab: 0 모름, 1 캐릭터, 2 배경
  const NB = 400, buckets = Array.from({ length: NB }, () => []);
  let pending = 0;
  // AI가 놓치기 쉬운 귀·꼬리·손발을 위해, 주인공 둘레의 넓은 띠는 "모름"으로 두고 색·선으로 다시 판단
  const gb = new Uint8Array(n); for (let i = 0; i < n; i++) gb[i] = G[i] >= 128 ? 1 : 0;
  const band = boxDilate(gb, w, h, Math.round(Math.max(w, h) * 0.1));
  const hf = new Float32Array(4096), hb = new Float32Array(4096); let nf = 0, nb = 0;   // 확실한 곳의 색 분포
  const bin = i => ((d[i * 4] >> 4) << 8) | ((d[i * 4 + 1] >> 4) << 4) | (d[i * 4 + 2] >> 4);
  for (let i = 0; i < n; i++) {
    if (known && known[i]) lab[i] = 2;
    else if (G[i] >= 205) { lab[i] = 1; hf[bin(i)]++; nf++; }
    else if (G[i] <= 38) { hb[bin(i)]++; nb++; if (!band[i]) lab[i] = 2; }
    else continue;
    if (lab[i]) dist[i] = 0;
  }
  const pen = new Uint8Array(4096 * 2);   // 색이 상대편에 더 흔할수록 그 라벨로 번지기 어렵게
  for (let k = 0; k < 4096; k++) {
    const a = hf[k] / Math.max(1, nf), b = hb[k] / Math.max(1, nb), t = a + b;
    if (t > 0) { pen[k * 2] = Math.round(36 * b / t); pen[k * 2 + 1] = Math.round(36 * a / t); } else pen[k * 2] = pen[k * 2 + 1] = 12;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!lab[i]) continue;
    if ((x > 0 && !lab[i - 1]) || (x < w - 1 && !lab[i + 1]) || (y > 0 && !lab[i - w]) || (y < h - 1 && !lab[i + w])) { buckets[0].push(i); pending++; }
  }
  const step3 = (i, j) => Math.max(Math.abs(d[i * 4] - d[j * 4]), Math.abs(d[i * 4 + 1] - d[j * 4 + 1]), Math.abs(d[i * 4 + 2] - d[j * 4 + 2]));
  const done = new Uint8Array(n);
  const relax = (i, j, L, di) => {
    if (done[j] || dist[j] === 0) return;
    const nd = di + 1 + Math.max(0, step3(i, j) - 16) + ((L === 1 ? 255 - G[j] : G[j]) >> 4) + pen[bin(j) * 2 + (L === 1 ? 0 : 1)];   // 색 변화 + 길잡이와 어긋나는 정도 + 색 분포
    if (nd < dist[j]) { dist[j] = nd; lab[j] = L; buckets[nd % NB].push(j); pending++; }
  };
  for (let cur = 0; pending > 0; cur++) {
    const b = buckets[cur % NB];
    for (let k = 0; k < b.length; k++) {
      const i = b[k]; pending--;
      if (done[i] || dist[i] !== cur) continue;
      done[i] = 1;
      const x = i % w, y = (i / w) | 0, L = lab[i];
      if (x > 0) relax(i, i - 1, L, cur); if (x < w - 1) relax(i, i + 1, L, cur);
      if (y > 0) relax(i, i - w, L, cur); if (y < h - 1) relax(i, i + w, L, cur);
    }
    b.length = 0;
  }
  const isBg = new Uint8Array(n);
  for (let i = 0; i < n; i++) isBg[i] = lab[i] === 1 ? 0 : 1;
  return isBg;
}

/**
 * 배경 제거. guide(선택)는 cutout.saliency()가 준 "주인공일 가능성" — 있으면
 *  · 사진·복잡한 배경도 지우고  · 배경과 같은 색 캐릭터가 선 틈으로 같이 지워지는 걸 막고  · 팔 사이처럼 갇힌 배경도 지움
 */
export function removeBackground(src, tol = 40, guide = null, opt = {}) {   // opt.legacy: 예전 마무리(작은 덩어리 일괄 삭제 + 1px 깎기)로 비교용
  const w = src.width, h = src.height;
  const out = makeCanvas(w, h);
  const g = ctx2d(out);
  g.drawImage(src, 0, 0);
  const id = g.getImageData(0, 0, w, h), d = id.data, n = w * h;
  const src0 = new Uint8Array(n); for (let i = 0; i < n; i++) src0[i] = d[i * 4 + 3] > 40 ? 1 : 0;   // 원본에서 보이던 칸
  const border = [];
  const step = Math.max(1, Math.floor(Math.min(w, h) / 120));
  for (let x = 0; x < w; x += step) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y += step) border.push(y * w, y * w + w - 1);
  let A;
  if (border.filter(i => d[i * 4 + 3] < 30).length > border.length * 0.5) {
    A = new Uint8Array(n); for (let i = 0; i < n; i++) A[i] = d[i * 4 + 3];   // 이미 투명 배경
  } else {
    const cl = borderClusters(border.map(i => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]]));
    const maxd = (i) => { let best = 1e9; for (const c of cl) best = Math.min(best, Math.max(Math.abs(d[i * 4] - c[0]), Math.abs(d[i * 4 + 1] - c[1]), Math.abs(d[i * 4 + 2] - c[2]))); return best; };
    const step3 = (i, j) => Math.max(Math.abs(d[i * 4] - d[j * 4]), Math.abs(d[i * 4 + 1] - d[j * 4 + 1]), Math.abs(d[i * 4 + 2] - d[j * 4 + 2]));
    const fill = (blocked) => {
      const isBg = new Uint8Array(n), q = new Int32Array(n);
      let qh = 0, qt = 0;
      const seed = i => { if (!isBg[i] && !(blocked && blocked[i]) && maxd(i) <= tol) { isBg[i] = 1; q[qt++] = i; } };
      for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
      const grow = (i, j) => { if (!isBg[j] && !(blocked && blocked[j]) && (maxd(j) <= 12 || (step3(i, j) <= 14 && maxd(j) <= tol * 2.2))) { isBg[j] = 1; q[qt++] = j; } };   // 배경색 그대로면(체크무늬 등) 색이 뚝 바뀌어도 이어감
      while (qh < qt) {
        const i = q[qh++], x = i % w, y = (i / w) | 0;
        if (x > 0) grow(i, i - 1);
        if (x < w - 1) grow(i, i + 1);
        if (y > 0) grow(i, i - w);
        if (y < h - 1) grow(i, i + w);
      }
      return isBg;
    };
    let isBg = fill(null), guided = false;
    const G = guide && guide.length === n ? guide : null;
    let gArea = 0; if (G) for (let i = 0; i < n; i++) if (G[i] >= 128) gArea++;
    const agree = (bgMask) => {   // 길잡이와 얼마나 겹치는지 (IoU)
      let inter = 0, uni = 0;
      for (let i = 0; i < n; i++) { const a = !bgMask[i], b = G[i] >= 128; if (a && b) inter++; if (a || b) uni++; }
      return uni ? inter / uni : 0;
    };
    let plain = true;   // 색만으로 깔끔하게 지워졌는지
    // 그라데이션 배경: 테두리가 많이 남았으면(색 기준으로 못 지움) 색이 '부드럽게 이어지는 곳'만 따라가며 지움
    {
      let left = 0; for (const i of border) if (!isBg[i]) left++;
      let tight = 0; for (const i of border) if (maxd(i) <= 20) tight++;
      const busy = G && gArea > n * 0.01 && tight / border.length < 0.9;   // 테두리 색이 몇 가지로 안 묶임 = 사진·무늬·그라데이션
      if (busy || left / border.length > 0.3) {
        plain = false;
        const g2 = new Uint8Array(n), q = new Int32Array(n); let qh = 0, qt = 0, cnt = 0;
        const seed = i => { if (!g2[i]) { g2[i] = 1; q[qt++] = i; } };
        for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
        for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
        const grow = (i, j) => { if (!g2[j] && step3(i, j) <= 5) { g2[j] = 1; q[qt++] = j; } };
        while (qh < qt) {
          const i = q[qh++], x = i % w, y = (i / w) | 0; cnt++;
          if (x > 0) grow(i, i - 1); if (x < w - 1) grow(i, i + 1); if (y > 0) grow(i, i - w); if (y < h - 1) grow(i, i + w);
        }
        const fgFrac = 1 - cnt / n;
        if (fgFrac > 0.04 && fgFrac < 0.8 && (!G || agree(g2) > 0.8)) { isBg = g2; plain = true; }   // 캐릭터가 적당히 남았을 때만 채택
        else if (G) { isBg = guidedCut(d, w, h, G); guided = true; }                                  // 사진·복잡한 배경
      }
    }
    // 선으로만 그린 그림(남은 것이 듬성듬성)은 길잡이가 선 안쪽·떨어진 귀를 자주 놓치므로, 아래의 길잡이 보정을 건너뛰고 예전 방식(선 두껍게 하기)으로 처리
    let lineArt = false;
    {
      let x0 = w, y0 = h, x1 = -1, y1 = -1, fg = 0;
      for (let i = 0; i < n; i++) if (!isBg[i]) { fg++; const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      lineArt = plain && x1 >= 0 && fg / Math.max(1, (x1 - x0 + 1) * (y1 - y0 + 1)) < 0.35;
    }
    if (lineArt) plain = false;
    if (G && plain && gArea > n * 0.01) {
      // ① 배경과 같은 색 캐릭터: 선의 틈으로 안쪽까지 지워졌으면 되살림
      const k = Math.max(3, Math.round(Math.max(w, h) * 0.012));
      const gb = new Uint8Array(n); for (let i = 0; i < n; i++) gb[i] = G[i] >= 128 ? 1 : 0;
      const core = boxErode(gb, w, h, k), leak = new Uint8Array(n);
      let leakN = 0;
      for (let i = 0; i < n; i++) if (isBg[i] && core[i] && G[i] >= 180) { leak[i] = 1; leakN++; }
      if (leakN > gArea * 0.01) {
        const back = boxDilate(leak, w, h, k + 1);
        for (let i = 0; i < n; i++) if (back[i] && isBg[i] && gb[i]) isBg[i] = 0;
      }
    }
    if (G && plain && gArea > n * 0.01) {
      // 캐릭터와 떨어져 있고 길잡이가 배경이라고 하는 덩어리(창문·가구·글자 등)는 지움
      const comp = new Int32Array(n).fill(-1), q = new Int32Array(n), sums = [], sizes = [];
      for (let s0 = 0; s0 < n; s0++) {
        if (isBg[s0] || comp[s0] >= 0) continue;
        const cid = sums.length; let qh = 0, qt = 0, sum = 0; comp[s0] = cid; q[qt++] = s0;
        while (qh < qt) {
          const i = q[qh++], x = i % w, y = (i / w) | 0; sum += G[i];
          for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
            if (j >= 0 && !isBg[j] && comp[j] < 0) { comp[j] = cid; q[qt++] = j; }
        }
        sums.push(sum); sizes.push(qt);
      }
      const best = Math.max(...sums), bigN = Math.max(...sizes);
      if (best > 0) for (let i = 0; i < n; i++) { const c = comp[i]; if (c >= 0 && sums[c] < best * 0.1 && sums[c] / sizes[c] < 60 && sizes[c] >= bigN * 0.02) isBg[i] = 1; }   // 작은 조각(수염·장식일 수 있음)은 아래 얼룩 정리에서 따로 판단
    }
    if (G && plain && gArea > n * 0.01) {
      // 액자·테두리가 있는 그림: 색으로는 거의 안 지워졌는데 길잡이는 훨씬 작은 주인공을 가리킴
      // 또는 캐릭터에 붙어 있는 큰 배경 물건: 길잡이가 멀리서도 배경이라고 하는 부분이 많으면, 이미 지운 곳은 그대로 두고 나머지만 다시 가름
      let fgN = 0, far = 0; for (let i = 0; i < n; i++) if (!isBg[i]) { fgN++; if (G[i] <= 38) far++; }
      if ((fgN > gArea * 2.2 && agree(isBg) < 0.45) || far > gArea * 0.25) { isBg = guidedCut(d, w, h, G, isBg); guided = true; plain = false; }
    }
    if (G && plain && gArea > n * 0.01) {
      // ② 팔과 몸 사이처럼 캐릭터에 갇힌 배경색 구멍: 길잡이도 배경이라고 하면 지움
      // 단, 캐릭터 자체가 배경과 같은 색이면(흰 배경의 흰 캐릭터) 귀 안쪽 같은 진짜 부위일 수 있어서 건드리지 않음
      let sure = 0, sameCol = 0;
      for (let i = 0; i < n; i++) if (!isBg[i] && G[i] >= 205) { sure++; if (maxd(i) <= 12) sameCol++; }
      const seen = new Uint8Array(n), q = new Int32Array(n), minHole = sameCol > sure * 0.08 ? Infinity : Math.max(30, n * 0.0003);
      for (let s0 = 0; s0 < n && minHole < Infinity; s0++) {
        if (seen[s0] || isBg[s0] || maxd(s0) > 12) continue;
        let qh = 0, qt = 0, sum = 0; seen[s0] = 1; q[qt++] = s0;
        while (qh < qt) {
          const i = q[qh++], x = i % w, y = (i / w) | 0; sum += G[i];
          for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
            if (j >= 0 && !seen[j] && !isBg[j] && maxd(j) <= 12) { seen[j] = 1; q[qt++] = j; }
        }
        if (qt >= minHole && sum / qt < 50) for (let k2 = 0; k2 < qt; k2++) isBg[q[k2]] = 1;
      }
    }
    // 선 그림 판단: 남은 부분이 자기 영역(bbox)에 비해 듬성듬성하면 선으로만 그린 그림
    let x0 = w, y0 = h, x1 = -1, y1 = -1, fg = 0;
    for (let i = 0; i < n; i++) if (!isBg[i]) { fg++; const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const boxArea = Math.max(1, (x1 - x0 + 1) * (y1 - y0 + 1));
    if (!guided && x1 >= 0 && fg / boxArea < 0.35) {
      // 선을 r만큼 두껍게 한 벽을 세워 틈(최대 2r)을 막고 다시 채움 → 선 안쪽은 캐릭터로 남음
      const r = Math.max(4, Math.round(Math.max(w, h) * 0.025));
      const wall = new Uint8Array(n);
      for (let i = 0; i < n; i++) if (!isBg[i]) wall[i] = 1;
      const tmp = new Uint8Array(n);
      for (let y = 0; y < h; y++) { let run = -1e9; for (let x = 0; x < w; x++) { if (wall[y * w + x]) run = x; tmp[y * w + x] = x - run <= r ? 1 : 0; } run = 1e9; for (let x = w - 1; x >= 0; x--) { if (wall[y * w + x]) run = x; if (run - x <= r) tmp[y * w + x] = 1; } }
      const thick = new Uint8Array(n);
      for (let x = 0; x < w; x++) { let run = -1e9; for (let y = 0; y < h; y++) { if (tmp[y * w + x]) run = y; thick[y * w + x] = y - run <= r ? 1 : 0; } run = 1e9; for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) run = y; if (run - y <= r) thick[y * w + x] = 1; } }
      const closed = fill(thick);
      // 두꺼운 벽 때문에 못 지운 선 바깥 테두리(바깥 배경에서 r 이내)는 배경으로 되돌림
      // ※ 원래 결과(closed)만 기준으로 따로 계산해야 안쪽으로 연쇄해서 번지지 않음
      const nearOut = new Uint8Array(n);
      for (let y = 0; y < h; y++) { let run = -1e9; for (let x = 0; x < w; x++) { if (closed[y * w + x]) run = x; nearOut[y * w + x] = x - run <= r ? 1 : 0; } run = 1e9; for (let x = w - 1; x >= 0; x--) { if (closed[y * w + x]) run = x; if (run - x <= r) nearOut[y * w + x] = 1; } }
      const nearOut2 = new Uint8Array(n);
      for (let x = 0; x < w; x++) { let run = -1e9; for (let y = 0; y < h; y++) { if (nearOut[y * w + x]) run = y; nearOut2[y * w + x] = y - run <= r ? 1 : 0; } run = 1e9; for (let y = h - 1; y >= 0; y--) { if (nearOut[y * w + x]) run = y; if (run - y <= r) nearOut2[y * w + x] = 1; } }
      const result = new Uint8Array(n);
      for (let i = 0; i < n; i++) result[i] = closed[i] || (isBg[i] && nearOut2[i]) ? 1 : 0;
      isBg = result;
    }
    A = new Uint8Array(n); for (let i = 0; i < n; i++) A[i] = isBg[i] ? 0 : d[i * 4 + 3];
  }
  if (opt.legacy) {
    keepMainParts(A, w, h, null);
    const er = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let m = 255;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) m = Math.min(m, A[clamp(y + dy, 0, h - 1) * w + clamp(x + dx, 0, w - 1)]);
      er[y * w + x] = m;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, wt = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const k = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
        s += er[clamp(y + dy, 0, h - 1) * w + clamp(x + dx, 0, w - 1)] * k; wt += k;
      }
      d[(y * w + x) * 4 + 3] = Math.round(s / wt);
    }
    g.putImageData(id, 0, 0);
    return out;
  }
  keepMainParts(A, w, h, d);
  // 가장자리 마무리: 깎지 않음(1~2px 수염·털이 통째로 사라지던 원인). 대신 배경과 맞닿은 칸마다
  // "이 색은 안쪽 색 F와 바깥 배경색 B가 얼마나 섞인 것인가"를 구해 그만큼만 투명하게 하고, 색은 F로 되돌려 배경색 물듦을 없앰.
  const edge = new Uint8Array(n);   // 1 = 배경과 맞닿은 캐릭터 칸
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (A[i] < 40) continue;
    let hit = x === 0 || y === 0 || x === w - 1 || y === h - 1 ? 0 : (A[i - 1] < 40 || A[i + 1] < 40 || A[i - w] < 40 || A[i + w] < 40 || A[i - w - 1] < 40 || A[i - w + 1] < 40 || A[i + w - 1] < 40 || A[i + w + 1] < 40) ? 1 : 0;
    edge[i] = hit;
  }
  const rgb = new Uint8ClampedArray(n * 3);   // 원래 색 (아래에서 d를 고치므로 따로 둠)
  for (let i = 0; i < n; i++) { rgb[i * 3] = d[i * 4]; rgb[i * 3 + 1] = d[i * 4 + 1]; rgb[i * 3 + 2] = d[i * 4 + 2]; }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (!edge[i]) continue;
    let br = 0, bgc = 0, bb = 0, bn = 0, fr = 0, fgc = 0, fb = 0, fn = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const j = i + dy * w + dx;
      if (A[j] < 40) { if (src0[j]) { br += rgb[j * 3]; bgc += rgb[j * 3 + 1]; bb += rgb[j * 3 + 2]; bn++; } }
      else if (!edge[j]) { fr += rgb[j * 3]; fgc += rgb[j * 3 + 1]; fb += rgb[j * 3 + 2]; fn++; }
    }
    if (!bn) continue;                      // 원래부터 투명한 곳과 맞닿음 → 그대로
    const B0 = br / bn, B1 = bgc / bn, B2 = bb / bn;
    let F0, F1, F2;
    if (fn) { F0 = fr / fn; F1 = fgc / fn; F2 = fb / fn; }
    else {                                  // 가는 선: 안쪽 칸이 없으면 둘레에서 배경과 가장 다른 색을 선의 본래 색으로 봄
      let best = -1;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const j = i + dy * w + dx; if (A[j] < 40) continue;
        const dd = (rgb[j * 3] - B0) ** 2 + (rgb[j * 3 + 1] - B1) ** 2 + (rgb[j * 3 + 2] - B2) ** 2;
        if (dd > best) { best = dd; F0 = rgb[j * 3]; F1 = rgb[j * 3 + 1]; F2 = rgb[j * 3 + 2]; }
      }
    }
    const v0 = F0 - B0, v1 = F1 - B1, v2 = F2 - B2, len2 = v0 * v0 + v1 * v1 + v2 * v2;
    if (len2 < 900) continue;               // 안팎 색이 거의 같음 → 물들 것도 없으니 그대로
    const c0 = rgb[i * 3] - B0, c1 = rgb[i * 3 + 1] - B1, c2 = rgb[i * 3 + 2] - B2;
    const t = (c0 * v0 + c1 * v1 + c2 * v2) / len2;
    const r0 = c0 - t * v0, r1 = c1 - t * v1, r2 = c2 - t * v2;
    if (r0 * r0 + r1 * r1 + r2 * r2 > 1600 || t >= 0.92) continue;   // 두 색의 혼합이 아니거나(제3의 색: 외곽선 등) 거의 안쪽 색 → 그대로
    const a = t < 0.12 ? 0 : t;
    A[i] = Math.round(A[i] * a);
    d[i * 4] = F0; d[i * 4 + 1] = F1; d[i * 4 + 2] = F2;
  }
  for (let i = 0; i < n; i++) d[i * 4 + 3] = A[i];
  g.putImageData(id, 0, 0);
  return out;
}

/** 자잘한 얼룩 제거: 가장 큰 덩어리 + 그 2% 이상 되는 덩어리만 남김 */
/** 윤곽을 1px 깎은 사본 (인식 전용). 화면에 쓰는 그림은 가는 선을 지키려고 깎지 않지만,
 *  관절 찾기는 팔과 몸 사이의 좁은 틈이 또렷해야 둘을 가르므로 깎은 실루엣을 봄 */
export function erodeAlpha(src) {
  const w = src.width, h = src.height, out = makeCanvas(w, h), g = ctx2d(out);
  g.drawImage(src, 0, 0);
  const id = g.getImageData(0, 0, w, h), d = id.data, n = w * h, A = new Uint8Array(n), er = new Uint8Array(n);
  for (let i = 0; i < n; i++) A[i] = d[i * 4 + 3];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 255;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) m = Math.min(m, A[clamp(y + dy, 0, h - 1) * w + clamp(x + dx, 0, w - 1)]);
    er[y * w + x] = m;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, wt = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const k = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1); s += er[clamp(y + dy, 0, h - 1) * w + clamp(x + dx, 0, w - 1)] * k; wt += k; }
    d[(y * w + x) * 4 + 3] = Math.round(s / wt);
  }
  g.putImageData(id, 0, 0);
  return out;
}

/** 자잘한 얼룩 제거. d(원본 색)를 주면: 몸 가까이 있고 몸에 있는 색으로 된 작은 덩어리(떨어진 수염·장식)는 살림 — 잘못 지운 것은 사용자가 알아채기 어려워서 애매하면 남김 */
function keepMainParts(A, w, h, d = null) {
  const n = w * h, comp = new Int32Array(n).fill(-1), sizes = [], q = new Int32Array(n);
  for (let s = 0; s < n; s++) {
    if (A[s] < 40 || comp[s] >= 0) continue;
    const id = sizes.length; let qh = 0, qt = 0, cnt = 0;
    comp[s] = id; q[qt++] = s;
    while (qh < qt) {
      const i = q[qh++], x = i % w, y = (i / w) | 0; cnt++;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
        if (j >= 0 && A[j] >= 40 && comp[j] < 0) { comp[j] = id; q[qt++] = j; }
    }
    sizes.push(cnt);
  }
  if (!sizes.length) return;
  const big = Math.max(...sizes), bigId = sizes.indexOf(big);
  const keep = new Uint8Array(sizes.length);
  if (d) {
    const main = new Uint8Array(n), hist = new Uint32Array(4096);
    const bin = i => ((d[i * 4] >> 4) << 8) | ((d[i * 4 + 1] >> 4) << 4) | (d[i * 4 + 2] >> 4);
    for (let i = 0; i < n; i++) if (comp[i] === bigId) { main[i] = 1; hist[bin(i)]++; }
    const near = boxDilate(main, w, h, Math.round(Math.max(w, h) * 0.08));
    const touch = new Uint32Array(sizes.length), same = new Uint32Array(sizes.length), dust = Math.max(12, n * 0.00004), common = Math.max(8, big * 0.0005);
    for (let i = 0; i < n; i++) { const c = comp[i]; if (c < 0 || c === bigId) continue; if (near[i]) touch[c]++; if (hist[bin(i)] >= common) same[c]++; }
    for (let c = 0; c < sizes.length; c++) keep[c] = sizes[c] >= dust && touch[c] > 0 && (same[c] >= sizes[c] * 0.5 || sizes[c] >= big * 0.0004) ? 1 : 0;
  }
  for (let i = 0; i < n; i++) if (comp[i] >= 0 && sizes[comp[i]] < big * 0.02 && !keep[comp[i]]) A[i] = 0;
}

export function alphaBBox(c, thr = 12) {
  const { data } = ctx2d(c).getImageData(0, 0, c.width, c.height);
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    if (data[(y * c.width + x) * 4 + 3] > thr) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
}

/** 투명 여백을 잘라 512 캔버스에 아래-가운데 정렬 */
/** normalize가 쓰는 배치 값: 원본 좌표 p → 512 좌표 = (p - [bx, by]) * s + [ox, oy] */
export function normalizeInfo(c, fill = 0.92) {
  const bb = alphaBBox(c) || [0, 0, c.width, c.height];
  const w = bb[2] - bb[0], h = bb[3] - bb[1];
  const s = Math.min(CANVAS * fill / w, CANVAS * fill / h);
  const nw = Math.max(1, Math.round(w * s)), nh = Math.max(1, Math.round(h * s));
  return { bx: bb[0], by: bb[1], sx: nw / w, sy: nh / h, ox: Math.round((CANVAS - nw) / 2), oy: CANVAS - nh - Math.round(CANVAS * 0.02) };
}
/** like를 정규화할 때와 똑같은 위치·배율로 c를 정규화 (같은 그림의 다른 판을 좌표가 겹치게 맞출 때) */
export function normalizeLike(c, like, fill = 0.92) {
  const bb = alphaBBox(like) || [0, 0, like.width, like.height];
  const w = bb[2] - bb[0], h = bb[3] - bb[1];
  const s = Math.min(CANVAS * fill / w, CANVAS * fill / h);
  const nw = Math.max(1, Math.round(w * s)), nh = Math.max(1, Math.round(h * s));
  const out = makeCanvas(CANVAS, CANVAS), g = out.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(c, bb[0], bb[1], w, h, Math.round((CANVAS - nw) / 2), CANVAS - nh - Math.round(CANVAS * 0.02), nw, nh);
  return out;
}
export function normalize(c, fill = 0.92) {
  const bb = alphaBBox(c) || [0, 0, c.width, c.height];
  const w = bb[2] - bb[0], h = bb[3] - bb[1];
  const s = Math.min(CANVAS * fill / w, CANVAS * fill / h);
  const nw = Math.max(1, Math.round(w * s)), nh = Math.max(1, Math.round(h * s));
  const out = makeCanvas(CANVAS, CANVAS);
  const g = out.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(c, bb[0], bb[1], w, h, Math.round((CANVAS - nw) / 2), CANVAS - nh - Math.round(CANVAS * 0.02), nw, nh);
  return out;
}

// ───────────────────────── 1. 관절 찾기 (실루엣·색 분석) ─────────────────────────
function pixels(base) {
  const { data } = ctx2d(base).getImageData(0, 0, CANVAS, CANVAS);
  const a = new Uint8Array(CANVAS * CANVAS);
  for (let i = 0; i < a.length; i++) a[i] = data[i * 4 + 3] > 40 ? 1 : 0;
  return { data, a, W: CANVAS, H: CANVAS };
}
const rowXs = (P, y) => { const r = []; for (let x = 0; x < P.W; x++) if (P.a[y * P.W + x]) r.push(x); return r; };
const rgbAt = (P, x, y) => { const k = (y * P.W + x) * 4; return [P.data[k], P.data[k + 1], P.data[k + 2]]; };
const colDiff = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);

function armThickness(P, y, dir, H) {
  const xs = rowXs(P, y);
  const def = Math.max(6, 0.08 * H);
  if (!xs.length) return def;
  let x = dir > 0 ? xs[0] : xs[xs.length - 1];
  const start = x, limit = Math.floor(0.2 * H), wmax = P.W - 1;
  let k = 0;
  while (k < 8 && x > 0 && x < wmax && P.a[y * P.W + x] && rgbAt(P, x, y).reduce((s, v) => s + v, 0) < 200) { x += dir; k++; }
  if (x < 0 || x > wmax || !P.a[y * P.W + x]) return def;
  const c0 = rgbAt(P, x, y);
  while (Math.abs(x - start) < limit) {
    x += dir;
    if (x < 0 || x >= P.W || !P.a[y * P.W + x]) break;
    if (colDiff(rgbAt(P, x, y), c0) > 70) break;
  }
  const t = Math.abs(x - start);
  return t < limit ? clamp(t, 6, 0.2 * H) : def;
}

function medianColor(list) {
  const f = list.filter(c => c[0] + c[1] + c[2] > 120);
  if (f.length < 20) return null;
  return [0, 1, 2].map(i => median(f.map(c => c[i])));
}

function armsLikely(P, neck, hipY, lh, rh, cx, armW) {
  const y0 = neck + Math.floor(0.25 * (hipY - neck)), y1 = Math.floor(Math.max(lh[1], rh[1]));
  if (y1 <= y0 + 3) return false;
  let gap = 0;
  for (let y = y0; y < y1; y++) {
    const xs = rowXs(P, y);
    for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > 2) { gap++; break; }
  }
  if (gap > 0.15 * (y1 - y0)) return true;          // 팔과 몸 사이 빈틈
  const coreList = [];
  for (let y = y0; y < y1; y++) for (let x = Math.floor(cx - armW); x < cx + armW; x++) if (P.a[y * P.W + x]) coreList.push(rgbAt(P, x, y));
  const core = medianColor(coreList);
  if (!core) return true;
  const diffs = [];
  for (const side of [-1, 1]) {
    const strip = [];
    for (let y = y0; y < y1; y++) {
      const xs = rowXs(P, y); if (!xs.length) continue;
      const e = side < 0 ? xs[0] : xs[xs.length - 1];
      const lo = side < 0 ? e + 4 : e - Math.floor(armW * 1.2), hi = side < 0 ? e + Math.floor(armW * 1.2) : e - 4;
      for (let x = lo; x < hi; x++) if (x >= 0 && x < P.W && P.a[y * P.W + x]) strip.push(rgbAt(P, x, y));
    }
    const c = medianColor(strip);
    if (c) diffs.push(colDiff(c, core));
  }
  return diffs.length > 0 && Math.min(...diffs) > 60;  // 팔 자리 색이 몸통 색과 다름
}

export function autoDetect(base) {
  const P = pixels(base), { a, W } = P;
  let T = -1, B = -1, sumX = 0, cnt = 0;
  const width = new Float64Array(P.H);
  for (let y = 0; y < P.H; y++) for (let x = 0; x < W; x++) if (a[y * W + x]) {
    if (T < 0) T = y; B = y; width[y]++; sumX += x; cnt++;
  }
  if (cnt < 50) throw new Error("캐릭터 영역을 찾지 못했어요");
  const H = Math.max(10, B - T);
  const sw = new Float64Array(P.H);
  for (let y = 0; y < P.H; y++) { let s = 0; for (let k = -3; k <= 3; k++) s += width[clamp(y + k, 0, P.H - 1)]; sw[y] = s / 7; }
  const maxRange = (y0, y1) => { let m = 0; for (let y = y0; y < y1; y++) m = Math.max(m, sw[y]); return m; };

  // 목: 머리와 몸 사이 가장 잘록한 곳
  let best = 1, neck = null;
  for (let y = T + Math.floor(0.15 * H); y < T + Math.floor(0.68 * H); y++) {
    const ref = Math.min(y > T ? maxRange(T, y) : 0, maxRange(y, T + Math.floor(0.85 * H)));
    if (ref > 0 && sw[y] / ref < best) { best = sw[y] / ref; neck = y; }
  }
  if (neck === null || best > 0.88) neck = T + Math.floor(0.36 * H);
  let hx = 0, hy = 0, hn = 0;
  for (let y = 0; y < neck; y++) for (let x = 0; x < W; x++) if (a[y * W + x]) { hx += x; hy += y; hn++; }
  const head = hn ? [hx / hn, hy / hn] : [sumX / cnt, T + 0.2 * H];

  // 다리: 아래 가운데가 비어 있으면(가랑이) 다리 있음
  const lowXs = [];
  for (let y = Math.ceil(B - 0.2 * H); y <= B; y++) for (let x = 0; x < W; x++) if (a[y * W + x]) lowXs.push(x);
  let cx = lowXs.length ? median(lowXs) : sumX / cnt;
  // 발/신발 모양에 덜 흔들리게: 발목 높이 행에서 가장 큰 빈틈의 가운데를 가랑이 기준선으로
  for (const f of [0.1, 0.15, 0.06]) {
    const r = rowXs(P, Math.floor(B - f * H));
    let gBest = 0, gc = null;
    for (let i = 1; i < r.length; i++) if (r[i] - r[i - 1] > gBest) { gBest = r[i] - r[i - 1]; gc = (r[i] + r[i - 1]) / 2; }
    if (gBest > 3 && Math.abs(gc - cx) < 0.15 * H) { cx = gc; break; }
  }
  const ci = Math.round(cx);
  let y = B;
  while (y > neck && !a[y * W + ci]) y--;
  const rowB = rowXs(P, B - 1);
  const hasLegs = (B - y) > 0.04 * H && rowB.some(x => x < ci) && rowB.some(x => x >= ci);
  let hipY, lx, rx, lfx, rfx;
  if (hasLegs) {
    const crotch = y;
    hipY = crotch - 0.03 * H;
    const row = rowXs(P, Math.floor(crotch + 0.25 * (B - crotch)));
    const L = row.filter(x => x < cx), R = row.filter(x => x >= cx);
    lx = L.length ? L.reduce((s, v) => s + v, 0) / L.length : cx - 0.1 * H;
    rx = R.length ? R.reduce((s, v) => s + v, 0) / R.length : cx + 0.1 * H;
    const fl = [], fr = [];
    for (let yy = Math.ceil(B - 0.04 * H); yy <= B; yy++) for (const x of rowXs(P, yy)) (x < cx ? fl : fr).push(x);
    lfx = fl.length ? fl.reduce((s, v) => s + v, 0) / fl.length : lx;
    rfx = fr.length ? fr.reduce((s, v) => s + v, 0) / fr.length : rx;
  } else {
    hipY = neck + 0.72 * (B - neck);
    const row = rowXs(P, Math.floor(hipY));
    const half = row.length ? (row[row.length - 1] - row[0]) / 4 : 0.1 * H;
    lx = cx - half; rx = cx + half; lfx = lx; rfx = rx;
  }

  // 어깨/팔: 목 아래에서 가장 바깥으로 나온 점 = 손
  const shY = Math.floor(neck + Math.max(4, 0.13 * (hipY - neck)));
  const rs = rowXs(P, Math.min(shY, B));
  const sl = rs.length ? rs[0] : cx - 0.15 * H, sr = rs.length ? rs[rs.length - 1] : cx + 0.15 * H;
  const band = [];
  for (let yy = Math.ceil(neck + 0.2 * (hipY - neck)); yy < hipY + 0.45 * (B - hipY); yy++) for (const x of rowXs(P, yy)) band.push([x, yy]);
  const hand = side => {
    if (!band.length) return [side === "l" ? sl : sr, hipY];
    const ext = side === "l" ? Math.min(...band.map(p => p[0])) : Math.max(...band.map(p => p[0]));
    const sel = band.filter(p => side === "l" ? p[0] <= ext + 3 : p[0] >= ext - 3);
    return [sel.reduce((s, p) => s + p[0], 0) / sel.length, Math.max(...sel.map(p => p[1]))];
  };
  const lh = hand("l"), rh = hand("r");
  const my = Math.floor((shY + Math.max(lh[1], rh[1])) / 2);
  const tl = armThickness(P, my, +1, H), tr = armThickness(P, my, -1, H);
  const armW = (tl + tr) / 2;
  const lsh = [sl + tl / 2, shY], rsh = [sr - tr / 2, shY];
  const elbow = (s, h, out) => { const L = Math.hypot(h[0] - s[0], h[1] - s[1]); return [(s[0] + h[0]) / 2 + out * 0.06 * L, (s[1] + h[1]) / 2]; };
  const hasArms = armsLikely(P, neck, hipY, lh, rh, cx, armW);
  const headOnly = best > 0.88 && !hasLegs && !hasArms && (B - T) / Math.max(1, (() => { let a = W, b = 0; for (let y = T; y <= B; y++) { const r = rowXs(P, y); if (r.length) { a = Math.min(a, r[0]); b = Math.max(b, r[r.length - 1]); } } return b - a; })()) < 1.4;
  if (headOnly) {
    // 몸이 없는 얼굴 그림: 목을 맨 아래에 두어 전체가 머리처럼 움직이게
    let sx = 0, sy = 0, sn = 0;
    for (let y = T; y <= B; y++) for (const x of rowXs(P, y)) { sx += x; sy += y; sn++; }
    const c0 = [sx / sn, sy / sn], bottom = B + 2;
    const J0 = { head: c0, neck: [c0[0], bottom], pelvis: [c0[0], bottom + 4] };
    for (const s of ["l", "r"]) {
      const dx = s === "l" ? -0.3 * H : 0.3 * H;
      J0[`${s}_shoulder`] = [c0[0] + dx * 0.6, bottom + 1]; J0[`${s}_elbow`] = [c0[0] + dx * 0.8, bottom + 2]; J0[`${s}_hand`] = [c0[0] + dx, bottom + 3];
      J0[`${s}_hip`] = [c0[0] + dx * 0.3, bottom + 4]; J0[`${s}_knee`] = [c0[0] + dx * 0.3, bottom + 5]; J0[`${s}_foot`] = [c0[0] + dx * 0.3, bottom + 6];
    }
    const joints = {};
    for (const k of JOINTS) joints[k] = [Math.round(J0[k][0] * 10) / 10, Math.round(J0[k][1] * 10) / 10];
    return { joints, has_arms: false, has_legs: false, head_only: true, source: "auto" };
  }
  const J = {
    head, neck: [Math.abs(head[0] - cx) < 0.15 * H ? cx : head[0], neck], pelvis: [cx, hipY - 0.02 * H],
    l_shoulder: lsh, l_elbow: elbow(lsh, lh, -1), l_hand: lh,
    r_shoulder: rsh, r_elbow: elbow(rsh, rh, +1), r_hand: rh,
    l_hip: [lx, hipY], r_hip: [rx, hipY], l_foot: [lfx, B - 0.02 * H], r_foot: [rfx, B - 0.02 * H],
  };
  J.l_knee = [(J.l_hip[0] + J.l_foot[0]) / 2, (J.l_hip[1] + J.l_foot[1]) / 2];
  J.r_knee = [(J.r_hip[0] + J.r_foot[0]) / 2, (J.r_hip[1] + J.r_foot[1]) / 2];
  const joints = {};
  for (const k of JOINTS) joints[k] = [J[k][0], J[k][1]];
  return refineRig(base, { joints, has_arms: hasArms, has_legs: hasLegs, source: "auto" });
}

/**
 * 팔/다리 관절 사슬이 실제 그림과 얼마나 맞는지 점수(0~1).
 * 사슬 위 점들이 캐릭터 안에 있고, 몸통 색이 아닌(=팔다리 색) 곳을 지나면 높음.
 */
export function chainScore(base, pts, neck, pelvis) {
  const P = pixels(base);
  const at = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < P.W && y < P.H && P.a[y * P.W + x] ? rgbAt(P, x, y) : null; };
  const torso = [];
  for (let t = 0.25; t <= 0.75; t += 0.05) { const c = at(neck[0] + (pelvis[0] - neck[0]) * t, neck[1] + (pelvis[1] - neck[1]) * t); if (c) torso.push(c); }
  const tc = medianColor(torso.length >= 20 ? torso : torso.concat(torso, torso, torso, torso)) || null;
  let inside = 0, notTorso = 0, n = 0;
  for (let i = 0; i < pts.length - 1; i++) for (let t = 0.1; t <= 1.0001; t += 0.1) {
    const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t;
    const c = at(x, y); n++;
    if (c) { inside++; if (!tc || colDiff(c, tc) > 60) notTorso++; }
  }
  return n ? 0.5 * inside / n + 0.5 * notTorso / n : 0;
}

// ───────────────────────── 리깅 적합도 ─────────────────────────
/** 그림 테두리에 캐릭터가 닿아 있는지 (잘린 그림인지) */
export function touchesEdge(c) {
  const { data } = ctx2d(c).getImageData(0, 0, c.width, c.height);
  const W = c.width, H = c.height;
  let hit = 0, total = 0;
  const check = i => { total++; if (data[i * 4 + 3] > 60) hit++; };
  for (let x = 0; x < W; x++) { check(x); check((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { check(y * W); check(y * W + W - 1); }
  return hit / total > 0.02;
}

/**
 * 이 그림이 팔다리로 움직이기 좋은지 점수(0~100)와 이유.
 * 전신 여부, 팔이 몸에서 떨어져 있는지, 다리, 정면인지, 잘린 그림인지 확인.
 */
export function assessRig(base, rig, { cutOff = false } = {}) {
  const P = pixels(base), J = rig.joints, issues = [];
  const bb = alphaBBox(base) || [0, 0, CANVAS, CANVAS];
  const H = bb[3] - bb[1], Wd = bb[2] - bb[0];
  let score = 100;
  const opaque = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < P.W && y < P.H && P.a[y * P.W + x]; };
  if (rig.head_only) { score -= 25; issues.push("얼굴(머리)만 있는 그림이에요 — '몸 만들어 붙이기'로 이 PC에서 바로 몸을 만들 수 있어요"); }
  if (rig.has_arms === false) { score -= 30; issues.push("팔을 찾지 못했어요"); }
  else if (rig.soft_arms) { score -= 10; issues.push("팔이 몸에 붙어 있어서 몸 안쪽 선을 보고 팔을 어림했어요 — 어긋나면 '부위 인식'에서 팔을 칠해 주세요"); }
  else {
    // 아랫팔에서 몸 쪽으로 조금 떨어진 곳이 비어 있으면 팔이 몸에서 떨어진 것
    const seg = segment(base, rig);
    let sep = 0, n = 0;
    for (const s of ["l", "r"]) {
      const a = J[`${s}_elbow`], b = J[`${s}_hand`], r = seg.radius[`${s}_farm`];
      const dir = Math.sign(J.pelvis[0] - a[0]) || 1;
      for (let t = 0.2; t <= 0.9; t += 0.1) {
        const x = a[0] + (b[0] - a[0]) * t + dir * r * 1.8, y = a[1] + (b[1] - a[1]) * t;
        n++; if (!opaque(x, y)) sep++;
      }
    }
    if (n && sep / n < 0.35) { score -= 20; issues.push("팔이 몸에 붙어 있어서 움직임이 어색할 수 있어요"); }
  }
  if (rig.has_legs === false) { score -= 20; issues.push("다리가 안 보이거나 서로 붙어 있어요"); }
  if (H / Math.max(1, Wd) < 1.1) { score -= 15; issues.push("전신이 다 나온 그림이 아닌 것 같아요"); }
  if (Math.abs(J.neck[0] - J.pelvis[0]) / Math.max(1, H) > 0.1) { score -= 15; issues.push("몸이 기울었거나 옆을 보고 있어요"); }
  if (rig.side) { score -= 10; issues.push("옆을 보는 그림 같아요 — 가려진 쪽 팔다리는 없는 것으로 두고, 보이는 쪽만 칠해서 지정하면 돼요"); }
  if (cutOff) { score -= 15; issues.push("그림 가장자리에서 캐릭터가 잘려 있어요"); }
  return { score: Math.max(0, score), issues };
}

// ───────────────────────── AI로 리깅용 다시 그리기 ─────────────────────────
const REDRAW_PROMPT = `Redraw the character from the reference image as a clean full-body sprite for 2D skeletal animation.
Keep the SAME character: identical face, hair, outfit, colors, proportions and art style.
Pose: standing straight and facing the viewer directly (front view). Arms relaxed and held slightly away from the body (A-pose, about 20 degrees), hands open and visible, not touching the body. Legs straight and slightly apart with a clear gap between them, feet visible.
Full body visible from head to feet with a small margin, centered.
Background: one flat solid pure white color. No shadow, no floor, no text, no frame, no props, nothing held in the hands.
If some body parts are not visible in the reference, draw them consistently with the character's style.`;

function extractImageUrl(data) {
  const msg = data?.choices?.[0]?.message;
  if (!msg) return null;
  for (const im of msg.images || []) { const u = im?.image_url?.url; if (u) return u; }
  if (Array.isArray(msg.content)) for (const p of msg.content) { const u = p?.image_url?.url || p?.url; if (u && /image/.test(p.type || "")) return u; }
  return null;
}

/** 참고 이미지(캔버스)를 보내 같은 캐릭터를 리깅하기 좋은 자세로 다시 그림 → 이미지 요소 */
export async function aiRedraw(ref, apiKey, model) {
  if (!apiKey) throw new Error("OpenRouter API 키가 비어 있어요");
  const c = makeCanvas(ref.width, ref.height), g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(ref, 0, 0);
  const r = await fetchWithTimeout("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json", "X-Title": "CoffeeMate" },
    body: JSON.stringify({
      model, modalities: ["image", "text"], image_config: { aspect_ratio: "1:1" },
      messages: [{ role: "user", content: [{ type: "text", text: REDRAW_PROMPT }, { type: "image_url", image_url: { url: c.toDataURL("image/png") } }] }],
    }),
  }, 150000);
  const data = await r.json().catch(() => ({}));
  if (data.error) throw new Error("API 오류: " + (data.error.message || JSON.stringify(data.error)));
  const url = extractImageUrl(data);
  if (!url) throw new Error(`모델이 이미지를 돌려주지 않았어요 (이미지 출력 모델인지 확인, HTTP ${r.status})`);
  return loadImage(url);
}

// ───────────────────────── 관절 다듬기 ─────────────────────────
// ① 실루엣 밖 점은 가장 가까운 캐릭터 픽셀로 ② 팔꿈치·손·무릎·발은 팔다리 단면 가운데로
// ③ 왼쪽/오른쪽이 뒤바뀌면 교환 ④ 어깨는 목 아래, 엉덩이는 어깨 아래, 발은 가장 아래
export function refineRig(base, rig) {
  if (rig.head_only) return rig;
  const P = pixels(base), J = {};
  for (const k of JOINTS) J[k] = [...rig.joints[k]];
  const opaque = (x, y) => x >= 0 && y >= 0 && x < P.W && y < P.H && P.a[Math.round(y) * P.W + Math.round(x)];
  const snapInside = (pt) => {
    if (opaque(pt[0], pt[1])) return pt;
    for (let r = 1; r < 40; r++) for (let a = 0; a < 16; a++) {
      const x = pt[0] + Math.cos(a / 16 * Math.PI * 2) * r, y = pt[1] + Math.sin(a / 16 * Math.PI * 2) * r;
      if (opaque(x, y)) return [x, y];
    }
    return pt;
  };
  const centerOn = (pt, from) => {   // 뼈 방향에 수직인 단면의 가운데로 이동
    const dx = pt[0] - from[0], dy = pt[1] - from[1], L = Math.hypot(dx, dy);
    if (L < 4 || !opaque(pt[0], pt[1])) return pt;
    const nx = -dy / L, ny = dx / L;
    let a = 0, b = 0;
    while (a < 80 && opaque(pt[0] + nx * (a + 1), pt[1] + ny * (a + 1))) a++;
    while (b < 80 && opaque(pt[0] - nx * (b + 1), pt[1] - ny * (b + 1))) b++;
    if (a >= 80 || b >= 80) return pt;       // 몸통에 붙어 있으면 그대로
    const shift = (a - b) / 2;
    return [pt[0] + nx * shift, pt[1] + ny * shift];
  };
  for (const k of JOINTS) J[k] = snapInside(J[k]);
  for (const [a, b, c] of [["l_shoulder", "l_elbow", "l_hand"], ["r_shoulder", "r_elbow", "r_hand"], ["l_hip", "l_knee", "l_foot"], ["r_hip", "r_knee", "r_foot"]]) {
    J[b] = centerOn(J[b], J[a]);
    J[c] = centerOn(J[c], J[b]);
  }
  for (const [l, r] of [["l_shoulder", "r_shoulder"], ["l_elbow", "r_elbow"], ["l_hand", "r_hand"], ["l_hip", "r_hip"], ["l_knee", "r_knee"], ["l_foot", "r_foot"]])
    if (J[l][0] > J[r][0] && Math.abs(J[l][0] - J[r][0]) > 6 && (l.includes("shoulder") || l.includes("hip"))) { const t = J[l]; J[l] = J[r]; J[r] = t; }
  for (const s of ["l", "r"]) {
    if (J[`${s}_shoulder`][1] < J.neck[1] + 2) J[`${s}_shoulder`][1] = J.neck[1] + 2;
    if (J[`${s}_hip`][1] < J[`${s}_shoulder`][1] + 4) J[`${s}_hip`][1] = J[`${s}_shoulder`][1] + 4;
  }
  if (J.head[1] > J.neck[1] - 4) J.head[1] = J.neck[1] - 4;
  const joints = {};
  for (const k of JOINTS) joints[k] = [Math.round(J[k][0] * 10) / 10, Math.round(J[k][1] * 10) / 10];
  return { ...rig, joints };
}

// ───────────────────────── 1-b. 관절 찾기 (AI 비전 모델) ─────────────────────────
const AI_PROMPT = `You are rigging a 2D character sprite for animation.
Find the body joints of the character in this image.
Coordinates: x from 0 (left edge) to 1000 (right edge), y from 0 (top) to 1000 (bottom).
"l_" means the limb on the LEFT SIDE OF THE IMAGE (viewer's left), "r_" = right side of the image.
Joints: head (center of head), neck, pelvis, l_shoulder, l_elbow, l_hand, r_shoulder, r_elbow, r_hand,
l_hip, l_knee, l_foot, r_hip, r_knee, r_foot.
If the character has no visible arms or legs, set has_arms/has_legs false and still guess plausible points.
Return ONLY JSON like:
{"has_arms": true, "has_legs": true, "joints": {"head": [500, 200], "neck": [500, 330], ...}}`;

export function parseAiJoints(text) {
  const m = /\{[\s\S]*\}/.exec(text);
  if (!m) throw new Error("AI 응답에서 관절 정보를 못 찾았어요");
  const obj = JSON.parse(m[0]);
  const jt = obj.joints || obj;
  const joints = {};
  for (const k of JOINTS) {
    const v = jt[k];
    if (!Array.isArray(v) || v.length < 2) throw new Error(`AI 응답에 '${JOINT_LABEL[k]}' 위치가 없어요`);
    joints[k] = [Math.round(v[0] / 1000 * CANVAS * 10) / 10, Math.round(v[1] / 1000 * CANVAS * 10) / 10];
  }
  return { joints, has_arms: obj.has_arms !== false, has_legs: obj.has_legs !== false, source: "ai" };
}

/** 오래 걸리면 멈추지 않도록 시간 제한이 있는 fetch */
async function fetchWithTimeout(url, opts, ms) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ac.signal }); }
  catch (e) { throw new Error(e.name === "AbortError" ? `응답이 ${Math.round(ms / 1000)}초 안에 오지 않았어요` : `연결 실패: ${e.message}`); }
  finally { clearTimeout(t); }
}

export async function aiDetect(base, apiKey, model) {
  if (!apiKey) throw new Error("OpenRouter API 키가 비어 있어요");
  const c = makeCanvas(CANVAS, CANVAS), g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, CANVAS, CANVAS); g.drawImage(base, 0, 0);
  const r = await fetchWithTimeout("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json", "X-Title": "CoffeeMate" },
    body: JSON.stringify({
      model, temperature: 0,
      messages: [{ role: "user", content: [{ type: "text", text: AI_PROMPT }, { type: "image_url", image_url: { url: c.toDataURL("image/png") } }] }],
    }),
  }, 90000);
  const data = await r.json().catch(() => ({}));
  if (data.error) throw new Error("API 오류: " + (data.error.message || JSON.stringify(data.error)));
  let content = data?.choices?.[0]?.message?.content;
  if (Array.isArray(content)) content = content.map(p => p.text || "").join(" ");
  if (!content) throw new Error(`응답이 비어 있어요 (HTTP ${r.status})`);
  return parseAiJoints(content);
}

// ───────────────────────── 2. 부위 나누기 ─────────────────────────
function segDist(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-6;
  const t = clamp(((px - a[0]) * dx + (py - a[1]) * dy) / L2, 0, 1);
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}
function inside(px, py, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[j];
    if ((y1 > py) !== (y2 > py) && px < (x2 - x1) * (py - y1) / ((y2 - y1) || 1e-9) + x1) ins = !ins;
  }
  return ins;
}
function limbRadius(P, a, b, H, axisX) {
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
  if (Math.sign(nx) !== Math.sign(mx - axisX || 1)) { nx = -nx; ny = -ny; }   // 몸 바깥쪽으로
  const xi = Math.round(mx), yi = Math.round(my);
  if (xi < 0 || yi < 0 || xi >= P.W || yi >= P.H || !P.a[yi * P.W + xi]) return Math.max(5, 0.05 * H);
  let n = 0;
  for (let s = 1; s < 0.2 * H; s++) {
    const x = Math.round(mx + nx * s), y = Math.round(my + ny * s);
    if (x < 0 || y < 0 || x >= P.W || y >= P.H || !P.a[y * P.W + x]) break;
    n = s;
  }
  return clamp(n + 1, 4, 0.12 * H);
}

export function segment(base, rig) {
  const { data } = ctx2d(base).getImageData(0, 0, CANVAS, CANVAS);
  const W = CANVAS, N = W * W;
  const A = new Uint8Array(N);
  let T = W, B = 0;
  for (let i = 0; i < N; i++) if (data[i * 4 + 3] > 8) { A[i] = 1; const y = (i / W) | 0; if (y < T) T = y; if (y > B) B = y; }
  const P = { a: A, W, H: W };
  const H = Math.max(10, B - T);
  const J = rig.joints;
  const arms = rig.has_arms !== false, legs = rig.has_legs !== false;
  let ux = J.head[0] - J.neck[0], uy = J.head[1] - J.neck[1];
  const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
  const radius = {};
  for (const p in LIMB_SEG) radius[p] = limbRadius(P, J[LIMB_SEG[p][0]], J[LIMB_SEG[p][1]], H, J.pelvis[0]);
  // 윗팔 중간점이 몸통 위에 걸치면 굵기를 과하게 재므로 아랫팔 굵기 기준으로 제한
  for (const s of ["l", "r"]) radius[`${s}_uarm`] = Math.min(radius[`${s}_uarm`], radius[`${s}_farm`] * 1.35);
  const legR = Math.max(radius.l_thigh, radius.r_thigh);
  const cxn = J.neck[0];
  const inward = (pt, r) => [pt[0] + Math.sign(cxn - pt[0]) * r, pt[1]];
  const lIn = arms ? inward(J.l_shoulder, radius.l_uarm) : J.l_shoulder;
  const rIn = arms ? inward(J.r_shoulder, radius.r_uarm) : J.r_shoulder;
  const up = (pt) => { const n = (pt[0] - J.neck[0]) * ux + (pt[1] - J.neck[1]) * uy; return [pt[0] - ux * n, pt[1] - uy * n]; };
  const lb = [J.l_hip[0], J.l_hip[1] - uy * legR * 0.6], rb = [J.r_hip[0], J.r_hip[1] - uy * legR * 0.6];
  lb[0] = lIn[0] < cxn ? Math.min(lb[0] - legR, lIn[0]) : Math.max(lb[0] + legR, lIn[0]);
  rb[0] = rIn[0] > cxn ? Math.max(rb[0] + legR, rIn[0]) : Math.min(rb[0] - legR, rIn[0]);
  const poly = [up(lIn), up(rIn), rIn, rb, lb, lIn];
  let limbs = [...(arms ? ARM_PARTS : []), ...(legs ? LEG_PARTS : [])];
  // 칠하기로 정한 캐릭터: 칠한 팔다리만 (반대쪽은 관절만 거울로 둔 가짜라 그물을 만들지 않음)
  if (rig.paint_full && rig.paint) {
    const pa = decodePaint(rig.paint), seen = new Set();
    if (pa) for (let i = 0; i < pa.length; i += 3) if (pa[i]) seen.add(BRUSHES[pa[i]][0]);
    limbs = limbs.filter(p => seen.has(p[0] + (p.includes("arm") ? "_arm" : "_leg")));
  }
  // 색 기준: 몸통 중심선 주변 색 vs 각 팔다리 중심선 주변 색 (테두리 같은 어두운 선 제외)
  const colAt = i => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
  const sampleLine = (a, b, t0, t1, r) => {
    const list = [];
    for (let t = t0; t <= t1; t += 0.02) {
      const cx = a[0] + (b[0] - a[0]) * t, cy = a[1] + (b[1] - a[1]) * t;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const x = Math.round(cx + dx), y = Math.round(cy + dy);
        if (x >= 0 && y >= 0 && x < W && y < W && A[y * W + x]) list.push(colAt(y * W + x));
      }
    }
    return medianColor(list);
  };
  const torsoCol = sampleLine(J.neck, J.pelvis, 0.2, 0.8, 3);
  const limbCol = {};
  // 관절 끝 쪽(팔꿈치·손 쪽)에서 색을 재야 몸통 위에 걸친 부분의 영향을 덜 받음
  for (const p of limbs) limbCol[p] = sampleLine(J[LIMB_SEG[p][0]], J[LIMB_SEG[p][1]], 0.5, 0.95, Math.max(1, Math.round(radius[p] * 0.3)));
  const labels = new Int8Array(N).fill(-1);
  for (let i = 0; i < N; i++) {
    if (!A[i]) continue;
    const x = i % W, y = (i / W) | 0;
    if ((x - J.neck[0]) * ux + (y - J.neck[1]) * uy > 0) { labels[i] = 1; continue; }   // 목선 위 = 머리
    labels[i] = 0;
    if (!limbs.length || inside(x, y, poly)) continue;
    let bestD = 1e9, bestP = null;
    for (const p of limbs) {
      const d = segDist(x, y, J[LIMB_SEG[p][0]], J[LIMB_SEG[p][1]]) / radius[p];
      if (d < bestD) { bestD = d; bestP = p; }
    }
    const lim = ARM_PARTS.includes(bestP) ? 1.7 : 2.3;
    const lc = limbCol[bestP];
    const distinct = torsoCol && lc && colDiff(lc, torsoCol) > 70;   // 팔다리 색 ≠ 몸통 색
    if (distinct) {
      const c = colAt(i), bright = c[0] + c[1] + c[2] > 120;
      // 몸통 색에 더 가까우면 몸통 (셔츠 옆구리가 팔에 딸려가는 것 방지)
      if (bright && bestD > 0.6 && colDiff(c, torsoCol) < colDiff(c, lc)) continue;
      // 팔다리 색이 확실하면 조금 더 멀어도 팔다리 (팔 일부가 몸에 남는 것 방지)
      // 어두운 픽셀(테두리·신발 등)은 색으로 판단하기 어려우니 거리만 조금 넉넉히
      if (bestD > lim && !(bestD <= lim * 1.6 && (!bright || colDiff(c, lc) < 50))) continue;
    } else if (bestD > lim) continue;
    labels[i] = PARTS.indexOf(bestP);
  }
  // 색 면 맞추기: 팔·다리 뼈를 따라 놓인 작은 면(소매·피부 띠)은 면 전체를 그 팔·다리로
  if (rig.snap !== false && limbs.length) {
    const R = regionsOf(base), total = R.regs.reduce((a, r) => a + r.n, 0);
    const chains = [];
    for (const s of ["l", "r"]) {
      if (limbs.includes(`${s}_uarm`)) chains.push([`${s}_uarm`, `${s}_farm`]);
      if (limbs.includes(`${s}_thigh`)) chains.push([`${s}_thigh`, `${s}_shin`]);
    }
    const cnt = new Map();
    for (let i = 0; i < N; i++) {
      const id = R.own[i]; if (id < 0 || !A[i]) continue;
      const r = R.regs[id]; if (r.n < 30 || r.n > 0.08 * total) continue;
      let c = cnt.get(id); if (!c) cnt.set(id, c = new Float64Array(chains.length + 1));
      c[chains.length]++;
      const x = i % W, y = (i / W) | 0;
      chains.forEach((ch, k) => {
        const rad = Math.max(12, Math.min((radius[ch[1]] || 8) * 2.2, H * 0.05));
        for (const p of ch) if (segDist(x, y, J[LIMB_SEG[p][0]], J[LIMB_SEG[p][1]]) <= rad) { c[k]++; break; }
      });
    }
    const assign = new Map();
    for (const [id, c] of cnt) {
      let bk = -1, bv = 0;
      for (let k = 0; k < chains.length; k++) if (c[k] > bv) { bv = c[k]; bk = k; }
      if (bk >= 0 && bv / c[chains.length] > 0.6) assign.set(id, chains[bk]);
    }
    if (assign.size) for (let i = 0; i < N; i++) {
      const ch = assign.get(R.own[i]); if (!ch || !A[i]) continue;
      const x = i % W, y = (i / W) | 0;
      const d0 = segDist(x, y, J[LIMB_SEG[ch[0]][0]], J[LIMB_SEG[ch[0]][1]]), d1 = segDist(x, y, J[LIMB_SEG[ch[1]][0]], J[LIMB_SEG[ch[1]][1]]);
      labels[i] = PARTS.indexOf(d0 <= d1 ? ch[0] : ch[1]);
    }
  }
  // 큰 색 면 지키기: 팔다리 관절이 하나도 들어 있지 않은 큰 면(꼬리·머리·몸통)의 가장자리가
  // 가까운 팔다리로 딸려가지 않게 (꼬리 아래쪽이 팔로 잡히던 문제)
  if (rig.snap !== false && limbs.length) {
    const R = regionsOf(base), total = R.regs.reduce((a, r) => a + r.n, 0);
    const host = new Set();
    for (const p of limbs) for (const jn of LIMB_SEG[p]) {
      const a = J[LIMB_SEG[p][0]], b = J[LIMB_SEG[p][1]];
      for (const pt of [J[jn], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]]) { const id = regionNear(R, pt[0], pt[1], 5); if (id >= 0) host.add(id); }
    }
    const T = PARTS.indexOf("torso");
    for (let i = 0; i < N; i++) {
      const l = labels[i]; if (l < 2 || l > 9) continue;   // 팔다리만
      const id = R.own[i]; if (id < 0 || host.has(id) || R.regs[id].n < 0.06 * total) continue;
      labels[i] = ((i / W) | 0) < J.neck[1] ? 1 : T;
    }
  }
  // 직접 칠한 부위 적용
  const paint = decodePaint(rig.paint);
  const painted = new Set();
  if (paint) {
    const idx = k => PARTS.indexOf(k);
    // 어림으로 찾은 팔(soft_arms)·뭉툭한 발(stub_legs)은 칠해진 만큼만: 안 칠해진 곳이 뼈 둘레라는 이유로 팔다리가 되지 않게 몸통으로 둠
    if (rig.soft_arms || rig.stub_legs) {
      const torsoIdx = idx("torso"), lock = new Set([...(rig.soft_arms ? ["l_uarm", "l_farm", "r_uarm", "r_farm"] : []), ...(rig.stub_legs ? ["l_thigh", "l_shin", "r_thigh", "r_shin"] : [])].map(idx));
      for (let i = 0; i < N; i++) if (A[i] && !paint[i] && lock.has(labels[i])) labels[i] = torsoIdx;
    }
    for (let i = 0; i < N; i++) {
      const code = paint[i];
      if (!code || !A[i]) continue;
      const kind = BRUSHES[code][0], x = i % W, y = (i / W) | 0;
      let part;
      if (kind === "eye") part = "head";
      else if (kind === "head" || kind === "torso" || kind === "tail") part = kind;
      else if (kind === "ear") part = x < J.head[0] ? "l_ear" : "r_ear";
      else {
        const s = kind[0], two = kind.endsWith("arm") ? [`${s}_uarm`, `${s}_farm`] : [`${s}_thigh`, `${s}_shin`];
        const d0 = segDist(x, y, J[LIMB_SEG[two[0]][0]], J[LIMB_SEG[two[0]][1]]), d1 = segDist(x, y, J[LIMB_SEG[two[1]][0]], J[LIMB_SEG[two[1]][1]]);
        part = d0 <= d1 ? two[0] : two[1];
      }
      labels[i] = idx(part); painted.add(part);
    }
    for (const p of painted) if (LIMB_SEG[p] && !limbs.includes(p)) limbs.push(p);
  }
  // 귀·꼬리: 붙어 있는 곳(머리·몸과 맞닿은 픽셀들의 가운데)을 회전 중심으로
  // 얼굴·몸통이 아닌 큰 색 면(아직 꼬리로 지정 안 한 꼬리, 망토, 큰 리본 등)은 머리/몸통 중 한쪽으로 통째로:
  // 목 높이에서 둘로 갈려서 움직일 때 찢어지던 문제. 몸통에 붙은 쪽이 넓으면 몸통, 아니면 많은 쪽
  // (편집기에서 한 번이라도 칠한 캐릭터는 rig.paint_exact: 이 보정들을 이미 칠하기에 반영해 뒀으므로, 여기서 다시 하면
  //  꼬리·귀 면 위에 칠한 다른 부위가 도로 꼬리·귀로 바뀌어 버림 → 칠한 그대로 씀)
  const tidy = rig.snap !== false && !(rig.paint_exact && paint);
  if (tidy) {
    const R = regionsOf(base), T0 = PARTS.indexOf("torso"), total = R.regs.reduce((a, r) => a + r.n, 0);
    const keep = new Set([regionNear(R, J.head[0], J.head[1], 10), regionNear(R, J.neck[0] + (J.pelvis[0] - J.neck[0]) * 0.6, J.neck[1] + (J.pelvis[1] - J.neck[1]) * 0.6, 10)]);
    const cnt = new Map();
    for (let i = 0; i < N; i++) {
      const id = R.own[i], l = labels[i]; if (id < 0 || keep.has(id) || (l !== 1 && l !== T0)) continue;
      let c = cnt.get(id); if (!c) cnt.set(id, c = [0, 0]);
      c[l === 1 ? 0 : 1]++;
    }
    const win = new Map();
    for (const [id, c] of cnt) if (c[0] && c[1] && c[0] + c[1] > 0.015 * total) win.set(id, c[1] >= c[0] * 0.2 ? T0 : 1);
    if (win.size) for (let i = 0; i < N; i++) { const w = win.get(R.own[i]); if (w !== undefined && (labels[i] === 1 || labels[i] === T0)) labels[i] = w; }
  }
  // 꼬리·귀는 색 면 단위로 통째로: 면의 절반 넘게 꼬리(귀)면 그 면 전체를 꼬리(귀)로
  // → 칠하다 조금 남긴 곳이나 자동 인식이 잘라먹은 곳 때문에 꼬리가 끊기거나 찢어지지 않게
  if (tidy) {
    const R = regionsOf(base), cnt = new Map(), tot = new Map();
    const EX = [PARTS.indexOf("tail"), PARTS.indexOf("l_ear"), PARTS.indexOf("r_ear")];
    for (let i = 0; i < N; i++) {
      const id = R.own[i]; if (id < 0 || labels[i] < 0) continue;
      tot.set(id, (tot.get(id) || 0) + 1);
      const k = EX.indexOf(labels[i]); if (k < 0) continue;
      let c = cnt.get(id); if (!c) cnt.set(id, c = [0, 0, 0]);
      c[k]++;
    }
    const win = new Map();
    for (const [id, c] of cnt) { const k = c.indexOf(Math.max(...c)); if (tot.get(id) >= 30 && c[k] / tot.get(id) > 0.4) win.set(id, EX[k]); }
    if (win.size) for (let i = 0; i < N; i++) { const l = win.get(R.own[i]); if (l !== undefined && labels[i] >= 0) labels[i] = l; }
  }

  // 팔다리 테두리에 몸통이 실처럼(4px 이하) 남은 곳은 그 팔다리로: 인식은 윤곽을 1px 깎은 그림으로 하므로
  // 맨 바깥 줄이 몸통에 남기 쉽고, 팔다리가 움직이면 그 줄만 제자리에 남아 깨진 선처럼 보임
  if (limbs.length) {
    const TI = PARTS.indexOf("torso"), T = new Uint8Array(N);
    for (let i = 0; i < N; i++) T[i] = labels[i] === TI ? 1 : 0;
    const core = boxDilate(boxErode(T, W, W, 2), W, W, 3);
    // 머리 바로 옆(턱선·목)은 빼기: 턱의 선을 팔이 가져가면 팔이 들릴 때 턱선이 끊김
    const hd = new Uint8Array(N); for (let i = 0; i < N; i++) hd[i] = labels[i] === 1 ? 1 : 0;
    const nearHead = boxDilate(hd, W, W, 10);
    for (let pass = 0; pass < 4; pass++) {
      const move = [];
      for (let i = W; i < N - W; i++) {
        if (labels[i] !== TI || core[i] || nearHead[i]) continue;
        for (const j of [i - 1, i + 1, i - W, i + W]) if (labels[j] >= 2 && labels[j] <= 9) { move.push(i, labels[j]); break; }
      }
      if (!move.length) break;
      for (let k = 0; k < move.length; k += 2) labels[move[k]] = move[k + 1];
    }
  }

  // 팔 굵기는 실제로 팔이 된 칸으로 다시 제한: 옆에 붙은 꼬리까지 재서 몇 배로 부풀면 어깨뿐 아니라 팔 전체가 몸에 꿰매져서,
  // 팔이 움직일 때 겨드랑이와 팔 끝이 찢긴 것처럼 늘어남
  for (const a of ["l", "r"]) {
    const u = `${a}_uarm`, f = `${a}_farm`; if (!limbs.includes(u) || !painted.has(u)) continue;
    const ui = PARTS.indexOf(u), fi = PARTS.indexOf(f); let n = 0, x0 = W, x1 = 0, y0 = W, y1 = 0;
    for (let i = 0; i < N; i++) if (labels[i] === ui || labels[i] === fi) { const x = i % W, y = (i / W) | 0; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (n < 40) continue;
    const half = n / Math.hypot(x1 - x0 + 1, y1 - y0 + 1) / 2, cap = Math.max(6, half * 1.5);
    radius[u] = Math.min(radius[u], cap); radius[f] = Math.min(radius[f], cap);
  }

  const pivots = {};
  for (const [p, parentTest, near] of [["l_ear", l => l === 1, J.head], ["r_ear", l => l === 1, J.head], ["tail", l => l !== 12 && l >= 0, J.pelvis]]) {
    const pi = PARTS.indexOf(p);
    let sx = 0, sy = 0, sn = 0, best = null, bd = 1e18;
    for (let i = 0; i < N; i++) {
      if (labels[i] !== pi) continue;
      const x = i % W, y = (i / W) | 0;
      const d = (x - near[0]) ** 2 + (y - near[1]) ** 2;
      if (d < bd) { bd = d; best = [x, y]; }
      if ((x > 0 && parentTest(labels[i - 1])) || (x < W - 1 && parentTest(labels[i + 1])) || (y > 0 && parentTest(labels[i - W])) || (y < W - 1 && parentTest(labels[i + W]))) { sx += x; sy += y; sn++; }
    }
    if (best) pivots[p] = sn ? [sx / sn, sy / sn] : best;
  }
  // 관절 주변은 자식 부위도 같이 가져감(돌렸을 때 이음새 틈 방지)
  const masks = {};
  PARTS.forEach((p, idx) => {
    const m = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (labels[i] === idx) m[i] = 1;
    const rigid = rig.stretch === false;   // 그물 방식은 경계를 꿰매므로 겹치기가 필요 없음(겹치면 얼굴 조각이 팔에 끌려감)
    if (rigid && pivots[p]) {   // 귀·꼬리 뿌리 쪽에 부모 픽셀을 조금 겹쳐서 돌려도 틈이 안 보이게
      const [jx, jy] = pivots[p], r = Math.max(4, H * 0.035), parent = p === "tail" ? -2 : 1;
      for (let y = Math.max(0, Math.floor(jy - r)); y <= Math.min(W - 1, Math.ceil(jy + r)); y++)
        for (let x = Math.max(0, Math.floor(jx - r)); x <= Math.min(W - 1, Math.ceil(jx + r)); x++) {
          const i = y * W + x;
          if (A[i] && (parent === 1 ? labels[i] === 1 : labels[i] >= 0) && (x - jx) ** 2 + (y - jy) ** 2 <= r * r) m[i] = 1;
        }
    }
    if (rigid && LIMB_SEG[p] && limbs.includes(p)) {
      const [jx, jy] = J[LIMB_SEG[p][0]], r = radius[p] * 1.05;
      for (let y = Math.max(0, Math.floor(jy - r)); y <= Math.min(W - 1, Math.ceil(jy + r)); y++)
        for (let x = Math.max(0, Math.floor(jx - r)); x <= Math.min(W - 1, Math.ceil(jx + r)); x++) {
          const i = y * W + x;
          if (A[i] && labels[i] !== 1 && (x - jx) ** 2 + (y - jy) ** 2 <= r * r) m[i] = 1;
        }
    }
    masks[p] = m;
  });
  // 몸통 그림을 머리 경계 안쪽까지 조금 더 그려둠 → 머리가 기울어도 경계에 빈틈(검은 쐐기)이 안 보임
  if (masks.torso && masks.head && rig.stretch === false) {   // 조각 방식일 때만 (그물 방식은 꿰매져서 틈이 안 생김)
    const dist = new Int16Array(N).fill(-1), q = new Int32Array(N); let qh = 0, qt = 0;
    const lim = Math.max(4, Math.round(H * 0.06)), T = PARTS.indexOf("torso");
    for (let i = 0; i < N; i++) if (labels[i] === T) { dist[i] = 0; q[qt++] = i; }
    while (qh < qt) {
      const i = q[qh++], x = i % W;
      if (dist[i] >= lim) continue;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W])
        if (j >= 0 && j < N && dist[j] < 0 && labels[j] === 1) { dist[j] = dist[i] + 1; masks.torso[j] = 1; q[qt++] = j; }
    }
  }
  // 몸과 같은 색으로 몸 위에 붙어 있는 팔(털 동물의 앞발 등):
  // 그 자리의 몸통을 몸 색으로 메워 두고(under), 팔다리는 뿌리 관절에서만 이어서 덮개처럼 움직임
  // → 들어 올려도 테두리 선이 검게 늘어나거나 몸에 구멍이 나지 않음
  // 메우는 범위는 "팔다리가 없었다면 몸이 있었을 자리"만: 팔다리 전체를 메우면 팔이 조금만 안쪽으로 움직여도
  // 바깥 테두리 옆으로 흰 띠가 드러나고
  const under = new Uint8Array(N), underTail = new Uint8Array(N), softLimbs = new Set(); let underColor = null, tailColor = null, line = null;
  if (rig.stretch !== false && limbs.length && masks.torso) {
    const R = regionsOf(base), T = PARTS.indexOf("torso"), cnt = new Map();
    for (let i = 0; i < N; i++) if (labels[i] === T || labels[i] === 1) { const id = R.own[i]; if (id >= 0) cnt.set(id, (cnt.get(id) || 0) + 1); }
    let tb = -1, tn = 0; for (const [id, n] of cnt) if (n > tn) { tn = n; tb = id; }
    // 팔만: 다리는 몸통보다 먼저(뒤에) 그려지므로 메우면 메운 색이 다리의 테두리를 덮어 버림 → 다리는 맞닿은 곳을 꿰매기만
    for (const ch of [["l_uarm", "l_farm"], ["r_uarm", "r_farm"]]) {
      const li = ch.map(p => PARTS.indexOf(p)); if (!limbs.includes(ch[0])) continue;
      let total = 0, same = 0, edge = 0, touch = 0;
      for (let i = 0; i < N; i++) {
        if (!li.includes(labels[i])) continue;
        total++; if (R.own[i] === tb) same++;
        const x = i % W;
        for (const j of [x > 1 ? i - 2 : -1, x < W - 2 ? i + 2 : -1, i - 2 * W, i + 2 * W]) {
          const lj = j >= 0 && j < N ? labels[j] : -1;
          if (li.includes(lj)) continue;
          edge++; if (lj === T || lj === 1) touch++;
        }
      }
      if (total > 40 && same / total > 0.5 && edge && touch / edge >= 0.3) {
        // 팔 밑으로 가늘게 삐져나온 몸 테두리 조각은 몸에 남김 (같이 들고 가면 팔 끝에 갈고리처럼 튀어나옴)
        const M = new Uint8Array(N); for (let i = 0; i < N; i++) M[i] = li.includes(labels[i]) ? 1 : 0;
        const thick = boxDilate(boxErode(M, W, W, 4), W, W, 5), arm = new Uint8Array(N); let kept = 0;
        for (let i = 0; i < N; i++) if (M[i] && thick[i]) { arm[i] = 1; kept++; }
        if (kept < total * 0.75) arm.set(M);   // 원래 가는 팔은 그대로
        const isBody = i => labels[i] === T || labels[i] === 1 || (M[i] && !arm[i]), body = fillBehind(i => arm[i], isBody);
        let cover = 0; for (let i = 0; i < N; i++) if (body[i]) cover++;
        if (cover < total * 0.3) continue;   // 몸 밖으로 나온 팔: 덮개가 아니라 몸에서 이어진 부위 → 맞닿은 곳 전체를 꿰맴
        for (const p of ch) softLimbs.add(p);
        for (let i = 0; i < N; i++) {
          if (M[i] && !arm[i]) { for (const p of ch) masks[p][i] = 0; masks.torso[i] = 1; }
          if (body[i]) { under[i] = body[i]; masks.torso[i] = 1; }
        }
        // 팔 뒤로 꼬리가 지나가면 그 자리는 꼬리 색으로 (팔이 움직일 때 팔과 꼬리 사이로 배경이 비치지 않게)
        if (masks.tail) {
          const TL = PARTS.indexOf("tail"), back = fillBehind(i => arm[i], i => isBody(i) || labels[i] === TL);
          for (let i = 0; i < N; i++) if (back[i] && !body[i]) { underTail[i] = 1; masks.tail[i] = 1; }
          // 팔과 꼬리 사이 테두리 선은 가운데서 나뉘어 있음 → 팔에 가까운 쪽 선은 전부 팔이 가져감 (꼬리에 반쪽 선이 남아 겹선이 되던 것)
          const dark = i => 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2] < R.lineL;
          const from = new Int8Array(N); let q = [];
          for (let i = W; i < N - W; i++) {
            if (labels[i] !== TL) continue;
            for (const j of [i - 1, i + 1, i - W, i + W]) if (isBody(j) || arm[j]) { q.push(j); from[j] = arm[j] ? labels[j] : -1; }
          }
          for (let step = 0; step < 10 && q.length; step++) {
            const next = [];
            for (const i of q) for (const j of [i - 1, i + 1, i - W, i + W])
              if (j >= 0 && j < N && labels[j] === TL && !from[j] && dark(j)) { from[j] = from[i]; next.push(j); if (from[i] > 0) { masks[PARTS[from[i]]][j] = 1; underTail[j] = 1; } }
            q = next;
          }
          // 선 바깥의 흐린 가장자리 2px도 꼬리 색으로 (팔 둘레에 실선이 남지 않게)
          let ring = []; for (let i = W; i < N - W; i++) if (from[i] > 0) ring.push(i);
          for (let step = 0; step < 2; step++) {
            const next = [];
            for (const i of ring) for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < N && labels[j] === TL && !from[j]) { from[j] = from[i]; underTail[j] = 1; next.push(j); }
            ring = next;
          }
        }
      }
    }
    if (softLimbs.size) {
      const acc = [0, 0, 0]; let n = 0;
      for (let i = 0; i < N; i += 3) if (R.rid[i] === tb && data[i * 4 + 3] > 200) { acc[0] += data[i * 4]; acc[1] += data[i * 4 + 1]; acc[2] += data[i * 4 + 2]; n++; }
      underColor = n ? acc.map(v => Math.round(v / n)) : [255, 255, 255];
      line = bodyLine(data, labels, R.lineL);
      if (underTail.includes(1)) {
        const TL = PARTS.indexOf("tail"), list = [];
        for (let i = 0; i < N; i += 3) if (labels[i] === TL && R.rid[i] >= 0 && data[i * 4 + 3] > 200) list.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
        tailColor = medianColor(list) || underColor;
      }
    }
  }
  return { labels, masks, radius, H, pivots, under, underColor, underTail, tailColor, line, softLimbs };
}

export function labelOverlay(base, rig, seg) {
  seg = seg || segment(base, rig);
  const c = makeCanvas(CANVAS, CANVAS), g = c.getContext("2d");
  const id = g.createImageData(CANVAS, CANVAS);
  for (let i = 0; i < seg.labels.length; i++) {
    const l = seg.labels[i]; if (l < 0) continue;
    const col = PART_COLOR[PARTS[l]];
    id.data.set([col[0], col[1], col[2], 255], i * 4);
  }
  g.putImageData(id, 0, 0);
  return c;
}

/** 팔다리(inLimb) 자리 중 몸(isBody)이 뒤로 이어져 있었을 곳: 몸 모양을 닫기(넓혔다가 줄이기)로 매끈하게 이었을 때 채워지는 칸 */
function fillBehind(inLimb, isBody) {   // 값: 0 = 아님, 그 밖 = 이은 몸의 가장자리에서 몇 px 안쪽인지(1부터)
  const W = CANVAS, N = W * W, out = new Uint8Array(N);
  let x0 = W, x1 = 0, y0 = W, y1 = 0;
  for (let i = 0; i < N; i++) if (inLimb(i)) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < x0) return out;
  // 팔다리 둘레만 잘라서 계산 (빠르고, 그림이 캔버스 끝에 닿아도 바깥이 몸으로 잡히지 않음)
  const ext = Math.max(x1 - x0, y1 - y0), R = Math.min(120, Math.max(16, ext * 0.9)), pad = Math.ceil(R * 2) + 2;
  const S = ext + 1 + pad * 2, ox = x0 - pad, oy = y0 - pad, far = new Uint8Array(S * S).fill(1);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const gx = x + ox, gy = y + oy;
    if (gx >= 0 && gy >= 0 && gx < W && gy < W && isBody(gy * W + gx)) far[y * S + x] = 0;
  }
  const d = edt(far, S), wide = new Uint8Array(S * S);
  for (let i = 0; i < S * S; i++) wide[i] = d[i] <= R ? 1 : 0;
  const e = edt(wide, S);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = e[(y - oy) * S + x - ox] - R; if (k > 0 && inLimb(y * W + x)) out[y * W + x] = Math.min(250, Math.ceil(k)); }
  return out;
}
/** 몸 실루엣의 테두리 선 굵기와 색 (선이 없는 그림이면 null) */
function bodyLine(data, labels, lineL) {
  const W = CANVAS, dark = i => data[i * 4 + 3] > 8 && 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2] < lineL;
  const ws = [], cols = []; let edges = 0;
  for (let y = 0; y < W; y += 2) for (const dir of [1, -1]) {
    let x = dir > 0 ? 0 : W - 1; while (x >= 0 && x < W && labels[y * W + x] < 0) x += dir;
    if (x < 0 || x >= W || labels[y * W + x] > 1) continue;   // 맨 바깥이 머리·몸통인 줄만
    edges++;
    let n = 0; const s = x; while (x >= 0 && x < W && n < 24 && (dark(y * W + x) || n < 1)) { x += dir; n++; }
    if (n < 2 || n >= 24) continue;
    const i = y * W + s + dir * (n >> 1); ws.push(n); cols.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
  }
  if (ws.length < 8 || ws.length < edges * 0.4) return null;
  return { w: Math.max(2, median(ws)), color: medianColor(cols) };
}
function buildParts(base, seg) {
  const { data } = ctx2d(base).getImageData(0, 0, CANVAS, CANVAS);
  const W = CANVAS, parts = {};
  for (const p of PARTS) {
    const m = seg.masks[p];
    let x0 = W, y0 = W, x1 = -1, y1 = -1;
    for (let i = 0; i < m.length; i++) if (m[i]) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) continue;
    x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(W - 1, y1 + 1);
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const c = makeCanvas(w, h), g = c.getContext("2d"), id = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const gx = x + x0, gy = y + y0;
      let on = 0;   // 1px 넓혀서 이음새 머리카락 틈 방지
      for (let dy = -1; dy <= 1 && !on; dy++) for (let dx = -1; dx <= 1 && !on; dx++) {
        const xx = gx + dx, yy = gy + dy;
        if (xx >= 0 && yy >= 0 && xx < W && yy < W && m[yy * W + xx]) on = 1;
      }
      if (!on) continue;
      const s = (gy * W + gx) * 4, t = (y * w + x) * 4;
      // 넓힌 1px이 덮개 팔의 그림이면 빼기: 팔이 비켜나면 팔 색 실선이 남아 보임
      if ((p === "torso" || p === "tail") && !m[gy * W + gx] && [...(seg.softLimbs || [])].some(l => seg.masks[l][gy * W + gx])) continue;
      if (p === "torso" && seg.under && seg.under[gy * W + gx] && seg.underColor) {   // 팔다리 밑은 몸 색으로 메움
        // 이은 몸의 가장자리에는 몸 테두리 선도 이어 그림 → 팔이 들려도 몸 옆선이 끊기지 않음
        const col = seg.line && seg.under[gy * W + gx] <= seg.line.w ? seg.line.color : seg.underColor;
        id.data[t] = col[0]; id.data[t + 1] = col[1]; id.data[t + 2] = col[2]; id.data[t + 3] = 255; continue;
      }
      if (p === "tail" && seg.tailColor && seg.underTail[gy * W + gx]) {
        id.data[t] = seg.tailColor[0]; id.data[t + 1] = seg.tailColor[1]; id.data[t + 2] = seg.tailColor[2]; id.data[t + 3] = 255; continue;
      }
      id.data[t] = data[s]; id.data[t + 1] = data[s + 1]; id.data[t + 2] = data[s + 2]; id.data[t + 3] = data[s + 3];
    }
    g.putImageData(id, 0, 0);
    parts[p] = { canvas: c, x0, y0, w, h };
  }
  return parts;
}



const regionCache = new WeakMap();
function regionsOf(base) { let R = regionCache.get(base); if (!R) { R = flatRegions(base); regionCache.set(base, R); } return R; }

// ───────────────────────── 색 영역 분석 (만화 그림: 테두리 선으로 나뉜 면) ─────────────────────────
/** 테두리(어두운 선)로 나뉜 같은 색 면들. own: 선 픽셀까지 가장 가까운 면에 붙인 번호 */
export function flatRegions(base, tol = 38) {
  const W = CANVAS, N = W * W, { data } = ctx2d(base).getImageData(0, 0, W, W);
  const lum = i => 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  const rid = new Int32Array(N).fill(-1), q = new Int32Array(N), regs = [];
  // 선 밝기 기준: 그림 전체 밝기의 중간값에 맞춤 (갈색 선도 선으로)
  const ls = []; for (let i = 0; i < N; i += 5) if (data[i * 4 + 3] > 200) ls.push(lum(i));
  const lineL = Math.min(115, Math.max(60, median(ls) * 0.55));
  const solid = i => data[i * 4 + 3] > 8 && lum(i) >= lineL;
  for (let s = 0; s < N; s++) {
    if (rid[s] >= 0 || !solid(s)) continue;
    const id = regs.length, r = data[s * 4], g = data[s * 4 + 1], b = data[s * 4 + 2];
    let h = 0, t = 0, n = 0, sx = 0, sy = 0, x0 = W, y0 = W, x1 = 0, y1 = 0;
    rid[s] = id; q[t++] = s;
    while (h < t) {
      const i = q[h++], x = i % W, y = (i / W) | 0;
      n++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j < 0 || j >= N || rid[j] >= 0 || !solid(j)) continue;
        if (Math.max(Math.abs(data[j * 4] - r), Math.abs(data[j * 4 + 1] - g), Math.abs(data[j * 4 + 2] - b)) > tol) continue;
        rid[j] = id; q[t++] = j;
      }
    }
    regs.push({ id, n, cx: sx / n, cy: sy / n, x0, y0, x1, y1 });
  }
  // 넓게 퍼졌는데 속이 빈 면(테두리 선 자체)은 선으로 취급
  for (const r of regs) {
    const box = (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1);
    if (box > 2500 && r.n / box < 0.12) { r.n = 0; r.line = true; }
  }
  for (let i = 0; i < N; i++) if (rid[i] >= 0 && regs[rid[i]].line) rid[i] = -1;
  // 선·작은 면 픽셀은 가까운 큰 면에 붙임 (다중 출발 BFS, 10px까지)
  const own = new Int32Array(N).fill(-1), dist = new Uint8Array(N);
  let h = 0, t = 0;
  for (let i = 0; i < N; i++) if (rid[i] >= 0 && regs[rid[i]].n >= 30) { own[i] = rid[i]; q[t++] = i; }
  while (h < t) {
    const i = q[h++], x = i % W;
    if (dist[i] >= 10) continue;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W])
      if (j >= 0 && j < N && own[j] < 0 && data[j * 4 + 3] > 8) { own[j] = own[i]; dist[j] = dist[i] + 1; q[t++] = j; }
  }
  return { rid, own, regs, data, lineL };
}
function regionNear(R, x, y, rad = 8) {
  const W = CANVAS;
  for (let r = 0; r <= rad; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const xx = Math.round(x + dx), yy = Math.round(y + dy);
    if (xx < 0 || yy < 0 || xx >= W || yy >= W) continue;
    const v = R.rid[yy * W + xx];
    if (v >= 0 && R.regs[v].n >= 30) return v;
  }
  return -1;
}
/** 면끼리 맞닿음(선을 사이에 둬도): own 기준 이웃 */
function regionAdjacency(R) {
  const W = CANVAS, adj = new Map();
  const add = (a, b) => { if (a === b || a < 0 || b < 0) return; (adj.get(a) || adj.set(a, new Set()).get(a)).add(b); (adj.get(b) || adj.set(b, new Set()).get(b)).add(a); };
  for (let y = 0; y < W - 1; y++) for (let x = 0; x < W - 1; x++) { const i = y * W + x; add(R.own[i], R.own[i + 1]); add(R.own[i], R.own[i + W]); }
  return adj;
}

/**
 * 눈을 기준으로 머리·목 바로잡기: 큰 머리 캐릭터에서 목이 얼굴 한가운데 잡히는 문제.
 * 눈이 있는 얼굴 면의 아래 끝을 목으로. 사람처럼 이미 턱 아래에 있으면 그대로.
 */
export function refineByFace(base, rig, face, R = flatRegions(base)) {
  if (!face) return false;
  const J = rig.joints, W = CANVAS;
  const mx = (face.l[0] + face.r[0]) / 2, my = (face.l[1] + face.r[1]) / 2, er = Math.max(face.l[3], face.r[3]);
  const F = regionNear(R, mx, my + er * 1.5, 12);
  if (F < 0) return false;
  const reg = R.regs[F], Fh = reg.y1 - reg.y0;
  if (reg.n < 0.03 * W * W * 0.25) return false;
  // 눈 가운데 기둥(±4px)에서 얼굴 면(+그 안의 구멍)의 가장 아래
  let bottom = -1;
  for (let y = Math.round(my); y < W; y++) {
    let hit = false;
    for (let dx = -4; dx <= 4 && !hit; dx++) { const i = y * W + Math.round(mx + dx); if (R.own[i] === F) hit = true; }
    if (hit) bottom = y;
    else if (bottom >= 0 && y - bottom > 14) break;
  }
  if (bottom < 0) return false;
  // 머리와 몸이 같은 색으로 이어진 캐릭터(털 동물 등): 얼굴 면이 발끝까지 내려가므로,
  // 눈 위치로 얼굴 길이를 어림해서 거기까지만 머리로 봄 (보통 눈은 얼굴의 55~60% 높이)
  const bbAll = alphaBBox(base);
  if (bbAll && reg.y1 > bbAll[3] - 0.12 * (bbAll[3] - bbAll[1])) {
    // 턱 위치: 눈에서 '두 눈 사이 간격의 0.8배'만큼 아래 (입 바로 밑). 발끝까지의 65%를 넘지는 않게
    const eyeGap = Math.hypot(face.r[0] - face.l[0], face.r[1] - face.l[1]);
    const chin = Math.round(Math.min(my + Math.max(eyeGap * 0.8, er * 3), my + (bbAll[3] - my) * 0.65));
    if (bottom > chin) { bottom = chin; rig.one_color = true; }
  }
  const neckWrong = rig.one_color || J.neck[1] < my + er * 2.5 || J.neck[1] < bottom - 0.18 * Fh;
  if (!neckWrong) return false;
  const oldNeck = J.neck;
  J.neck = [Math.round(mx * 10) / 10, bottom];
  J.head = [Math.round(mx * 10) / 10, Math.round(((reg.y0 + bottom) / 2) * 10) / 10];
  const bb = alphaBBox(base), foot = bb ? bb[3] : W;
  if (rig.one_color) {   // 몸통도 눈 아래 세로선 기준으로 다시
    J.pelvis = [J.neck[0], Math.round(J.neck[1] + (foot - J.neck[1]) * 0.6)];
    const hw = (reg.x1 - reg.x0) * 0.22;
    J.l_shoulder = [J.neck[0] - hw, J.neck[1] + 6]; J.r_shoulder = [J.neck[0] + hw, J.neck[1] + 6];
    rig.has_arms = false; rig.has_legs = false;   // 색으로는 팔다리를 알 수 없음 → 아래에서 몸 안쪽 선으로 찾음
  }
  const H = foot - J.neck[1];
  for (const s of ["l_shoulder", "r_shoulder"]) if (J[s][1] < J.neck[1] + 0.05 * H) J[s] = [J[s][0], J.neck[1] + 0.05 * H];
  if (J.pelvis[1] < J.neck[1] + 0.3 * H) J.pelvis = [J.pelvis[0], J.neck[1] + 0.55 * H];
  for (const s of ["l_hip", "r_hip"]) if (J[s][1] < J.pelvis[1]) J[s] = [J[s][0], J.pelvis[1]];
  rig.face_fixed = [oldNeck, J.neck];
  return true;
}

/**
 * 귀·꼬리 찾기: 얼굴 면 위쪽에 붙은 작은 면 = 귀, 몸 옆으로 튀어나온 큰 면 = 꼬리.
 * 반환: 부위 칠하기 배열(기존 칠한 곳은 건드리지 않음)과 찾은 개수
 */
/** 거리 변환: mask가 1인 칸마다 가장 가까운 0까지의 거리 (Felzenszwalb, 가로·세로 한 번씩) */
function edt(mask, W) {
  const N = W * W, INF = 1e15, BIG = 1e9, sq = new Float64Array(N), f = new Float64Array(W), o = new Float64Array(W), v = new Int32Array(W), z = new Float64Array(W + 1);
  const dt1 = () => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < W; q++) {
      const at = p => ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p);
      let s = at(v[k]);
      while (s <= z[k]) { k--; s = at(v[k]); }   // z[0] = -INF라서 k는 0 아래로 내려가지 않음
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < W; q++) { while (z[k + 1] < q) k++; const p = v[k]; o[q] = (q - p) * (q - p) + f[p]; }
  };
  for (let x = 0; x < W; x++) { for (let y = 0; y < W; y++) f[y] = mask[y * W + x] ? BIG : 0; dt1(); for (let y = 0; y < W; y++) sq[y * W + x] = o[y]; }
  const out = new Float32Array(N);
  for (let y = 0; y < W; y++) { for (let x = 0; x < W; x++) f[x] = sq[y * W + x]; dt1(); for (let x = 0; x < W; x++) out[y * W + x] = Math.sqrt(Math.min(o[x], 1e9)); }
  return out;
}

/**
 * 실루엣에서 "몸 덩어리보다 가늘게 튀어나온 곳"(귀·발·튀어나온 팔다리)을 찾음.
 * 몸에 들어가는 가장 큰 원 반지름 R의 frac배 굵기로 실루엣을 다듬었을 때(열림) 사라지는 부분이 돌출부.
 * 색이나 선과 상관없이 모양만 보므로, 머리와 같은 색인 귀·외곽선 없는 발도 잡힘.
 */
export function protrusions(base, frac = 0.4) {
  const W = CANVAS, N = W * W, { data } = ctx2d(base).getImageData(0, 0, W, W);
  const M = new Uint8Array(N); let area = 0;
  for (let i = 0; i < N; i++) if (data[i * 4 + 3] > 40) { M[i] = 1; area++; }
  if (area < 200) return null;
  const D = edt(M, W); let R = 0;
  for (let i = 0; i < N; i++) if (D[i] > R) R = D[i];
  const r = R * frac, notCore = new Uint8Array(N);
  for (let i = 0; i < N; i++) notCore[i] = D[i] > r ? 0 : 1;
  const D2 = edt(notCore, W);
  const comp = new Int32Array(N).fill(-1), q = new Int32Array(N), list = [];
  for (let s0 = 0; s0 < N; s0++) {
    if (!M[s0] || D2[s0] <= r + 0.5 || comp[s0] >= 0) continue;
    let qh = 0, qt = 0, sx = 0, sy = 0, x0 = W, x1 = -1, y0 = W, y1 = -1; comp[s0] = list.length; q[qt++] = s0;
    while (qh < qt) {
      const i = q[qh++], x = i % W, y = (i / W) | 0; sx += x; sy += y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < W - 1 ? i + W : -1])
        if (j >= 0 && M[j] && D2[j] > r + 0.5 && comp[j] < 0) { comp[j] = list.length; q[qt++] = j; }
    }
    list.push({ idx: q.slice(0, qt), n: qt, cx: sx / qt, cy: sy / qt, x0, x1, y0, y1 });
  }
  return { list: list.filter(c => c.n >= area * 0.003), R, area };
}

/** 팔이 눈높이에 잡혔으면(얼굴을 가로지르는 띠가 됨) 근거 없는 팔이므로 없앰 */
export function dropFaceArms(rig) {
  const f = rig.face, J = rig.joints;
  if (!f || rig.has_arms === false) return false;
  const ry = Math.max(f.l[3], f.r[3]), eyeBot = Math.max(f.l[1], f.r[1]) + ry;
  if (Math.max(J.l_hand[1], J.r_hand[1], J.l_elbow[1], J.r_elbow[1]) > eyeBot + 2 * ry) return false;
  rig.has_arms = false;
  return true;
}

/** 입이 머리에 들어가게: 목이 입보다 위에 잡혔으면(얼굴 한가운데가 접히게 됨) 입 아래로 내림 */
export function keepMouthInHead(base, rig) {
  const face = rig.face, J = rig.joints, bb = alphaBBox(base);
  if (!face || !bb) return false;
  const m = findMouth(base, face); if (!m) return false;
  const H = bb[3] - bb[1], want = m[1] + Math.max(m[2] * 2.5, 0.05 * H);
  if (J.neck[1] >= m[1] + m[2] + 0.02 * H || want > bb[3] - 0.2 * H) return false;
  const r1 = v => Math.round(v * 10) / 10, dy = want - J.neck[1];
  J.neck = [J.neck[0], r1(want)]; J.head = [J.head[0], r1(J.head[1] + dy / 2)];
  // 팔은 어깨·팔꿈치·손을 함께 내림 (일부만 옮기면 팔 모양이 틀어져 몸에 구멍이 남)
  for (const sd of ["l", "r"]) if (J[sd + "_shoulder"][1] < want + 0.03 * H) for (const k of ["_shoulder", "_elbow", "_hand"]) J[sd + k] = [J[sd + k][0], r1(Math.min(bb[3] - 2, J[sd + k][1] + dy))];
  if (J.pelvis[1] < want + 0.2 * (bb[3] - want)) J.pelvis = [J.pelvis[0], r1(want + 0.55 * (bb[3] - want))];
  return true;
}

/**
 * 다리를 못 찾은 캐릭터: 몸 아랫선보다 밑으로 내려온 한 쌍을 '뭉툭한 발'로 잡음 (팔보다 먼저 정해서 팔이 발을 가져가지 못하게 함).
 * 실루엣의 아랫변(칸마다 가장 아래 높이)을 보고, 두 발 사이의 몸 아랫선을 기준으로 그보다 아래에 있는 부분 전체를 발로 봄
 * → 발이 몸의 양쪽 모서리에 붙어 있어도 발 모양 그대로 잡힘.
 */
/** 몸 아랫선과 그 밑으로 내려온 한 쌍의 발 찾기. 없으면 null (둥근 바닥, 긴 다리 등) */
function footLine(base) {
  const W = CANVAS, bb = alphaBBox(base); if (!bb) return null;
  const { data } = ctx2d(base).getImageData(0, 0, W, W);
  const H = bb[3] - bb[1], bw = bb[2] - bb[0];
  const low = new Int32Array(W).fill(-1);   // 칸마다 가장 아래 높이
  for (let x = bb[0]; x < bb[2]; x++) for (let y = bb[3] - 1; y >= bb[1]; y--) if (data[(y * W + x) * 4 + 3] > 40) { low[x] = y; break; }
  const mx = (bb[0] + bb[2]) / 2;
  let xl = -1, xr = -1;
  for (let x = bb[0]; x < mx - bw * 0.04; x++) if (low[x] >= 0 && (xl < 0 || low[x] > low[xl])) xl = x;
  for (let x = bb[2] - 1; x > mx + bw * 0.04; x--) if (low[x] >= 0 && (xr < 0 || low[x] > low[xr])) xr = x;
  if (xl < 0 || xr < 0 || xr - xl < bw * 0.15) return null;
  let level = W;   // 두 발 사이에서 몸 아랫선이 가장 높이 올라간 곳
  for (let x = xl; x <= xr; x++) if (low[x] >= 0 && low[x] < level) level = low[x];
  const minDepth = Math.max(4, 0.025 * H);
  if (low[xl] - level < minDepth || low[xr] - level < minDepth) return null;
  if (level < bb[1] + 0.6 * H) return null;   // 가랑이가 너무 높음 = 긴 다리(다른 방식으로 찾을 몫)
  return { data, bb, H, bw, low, xl, xr, level, depth: Math.max(low[xl], low[xr]) - level };
}

/**
 * 짧은 발을 가진 캐릭터에서 다리 붓이 몸 아랫선 위(몸 모서리·옆선)까지 칠해졌으면 그 부분은 몸통으로 되돌림.
 * 몸 모서리가 다리에 들어가면 다리가 움직일 때 몸의 외곽선이 뜯겨 나가고 발이 따로 놀기 때문. 되돌린 칸 수를 돌려줌
 */
export function clipStubLegPaint(base, paint, before = null) {   // before: 붓질 전. 있으면 몸통이던 곳만 되돌림 (꼬리·귀 등을 다리로 바꿔 칠한 것은 그대로)
  const F = footLine(base); if (!F || F.depth > 0.2 * F.H) return 0;
  const W = CANVAS, L = BRUSH_CODE.l_leg, R = BRUSH_CODE.r_leg;
  let n = 0;
  for (let y = 0; y <= F.level; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if ((paint[i] === L || paint[i] === R) && (!before || !before[i] || before[i] === BRUSH_CODE.torso)) { paint[i] = BRUSH_CODE.torso; n++; } }
  return n;
}

export function inferStubLegs(base, rig, prevPaint = null) {
  if (rig.head_only) return null;
  const F = footLine(base); if (!F) return null;
  const W = CANVAS, J = rig.joints, { data, bb, H, bw, low, xl, xr, level } = F;
  // 이미 긴 다리를 찾은 캐릭터는 그대로 둠. 짧은 발이면 몸 아랫선 아래만 발로 다시 잡음(뼈 둘레로 잡으면 몸 모서리까지 다리가 됨)
  if (rig.has_legs !== false && !rig.one_color) {
    if (rig.has_arms !== false) return null;   // 팔다리를 다 찾은 캐릭터는 건드리지 않음
    if (F.depth > 0.2 * H) return null;
  }
  const lIsLeft = J.l_shoulder[0] <= J.r_shoulder[0];
  const paint = prevPaint ? prevPaint.slice() : new Uint8Array(W * W);
  const r1 = v => Math.round(v * 10) / 10;
  let ok = 0;
  [xl, xr].forEach((xc, k) => {
    let a = xc, b = xc;   // 발의 가로 범위: 아랫변이 몸 아랫선보다 아래인 칸이 이어지는 동안
    while (a - 1 >= bb[0] && low[a - 1] > level + 1) a--;
    while (b + 1 < bb[2] && low[b + 1] > level + 1) b++;
    if (b - a + 1 < Math.max(3, bw * 0.02) || b - a + 1 > bw * 0.45) return;
    const s = (k === 0) === lIsLeft ? "l" : "r", code = BRUSH_CODE[s + "_leg"];
    let bx = 0, bn = 0, by = 0;
    for (let x = a; x <= b; x++) {
      for (let y = level + 1; y <= low[x]; y++) { const i = y * W + x; if (data[i * 4 + 3] > 40 && paint[i] !== BRUSH_CODE.eye) paint[i] = code; }
      if (low[x] >= low[xc] - 2) { bx += x; bn++; } by = Math.max(by, low[x]);
    }
    const hip = [(a + b) / 2, level + 1], foot = [bx / bn, by];
    J[s + "_hip"] = hip.map(r1); J[s + "_foot"] = foot.map(r1); J[s + "_knee"] = [(hip[0] + foot[0]) / 2, (hip[1] + foot[1]) / 2].map(r1);
    ok++;
  });
  if (ok < 2) return null;
  rig.has_legs = true; rig.stub_legs = true;
  return paint;
}

export function findAppendages(base, rig, face, prevPaint = null, R = flatRegions(base)) {
  const J = rig.joints, W = CANVAS, adj = regionAdjacency(R);
  const bb = alphaBBox(base); if (!bb) return null;
  const bw = bb[2] - bb[0], axis = (J.neck[0] + J.pelvis[0]) / 2;
  const F = face ? regionNear(R, (face.l[0] + face.r[0]) / 2, (face.l[1] + face.r[1]) / 2 + Math.max(face.l[3], face.r[3]) * 1.5, 12) : regionNear(R, J.head[0], J.head[1], 14);
  const B = regionNear(R, J.neck[0] + (J.pelvis[0] - J.neck[0]) * 0.6, J.neck[1] + (J.pelvis[1] - J.neck[1]) * 0.6, 14);
  if (F < 0) return null;
  const f = R.regs[F], fH = f.y1 - f.y0, fW = f.x1 - f.x0;
  const total = R.regs.reduce((a, r) => a + r.n, 0);
  // 팔다리 관절이 들어 있는 면은 귀·꼬리가 아님
  const limbPts = [];
  if (rig.has_arms !== false) limbPts.push(J.l_elbow, J.l_hand, J.r_elbow, J.r_hand);
  if (rig.has_legs !== false) limbPts.push(J.l_knee, J.l_foot, J.r_knee, J.r_foot);
  const limbRegs = new Set(limbPts.map(p => regionNear(R, p[0], p[1], 4)).filter(v => v >= 0));
  const near = new Set([...(adj.get(F) || []), ...(B >= 0 ? adj.get(B) || [] : [])]);
  const ears = [], tails = [];
  for (const id of near) {
    if (id === F || id === B || limbRegs.has(id)) continue;
    const r = R.regs[id];
    if (r.n < 30) continue;
    // 얼굴 안에 갇힌 면(볼·눈·입)은 제외
    if (r.x0 > f.x0 && r.x1 < f.x1 && r.y0 > f.y0 && r.y1 < f.y1 && (adj.get(id)?.size || 0) <= 1) continue;
    // 귀: 얼굴보다 위로 솟고, 폭이 좁고(머리띠·앞머리 제외), 너무 크지 않은 면
    const isEar = r.cy < f.y0 + 0.3 * fH && r.y0 < f.y0 - 0.02 * fH && (r.x1 - r.x0) < 0.55 * fW && r.n < 0.25 * f.n && r.n > 0.002 * f.n;
    if (isEar) { ears.push(r); continue; }
    const side = r.cx > axis ? 1 : -1;
    const sticksOut = side > 0 ? r.x1 > Math.max(f.x1, B >= 0 ? R.regs[B].x1 : 0) + 0.04 * bw : r.x0 < Math.min(f.x0, B >= 0 ? R.regs[B].x0 : W) - 0.04 * bw;
    const lateral = Math.abs(r.cx - axis) > 0.22 * bw;
    if (sticksOut && lateral && r.cy > f.y0 + 0.35 * fH && r.n > 0.005 * total) tails.push(r);
  }
  ears.sort((a, b) => b.n - a.n); tails.sort((a, b) => b.n - a.n);
  const pick = { ear: ears.slice(0, 2), tail: tails.slice(0, 1) };
  // 머리와 같은 색이라 면으로 안 갈리는 귀: 실루엣에서 눈 위로 솟은 돌출부 한 쌍
  let shapeEars = [];
  {
    const P = protrusions(base);
    const eyeY = face ? Math.min(face.l[1] - face.l[3], face.r[1] - face.r[3]) : J.head[1];
    const mid = face ? (face.l[0] + face.r[0]) / 2 : J.head[0];
    const c = P ? P.list.filter(c => c.cy < eyeY && c.n < P.area * 0.15).sort((a, b) => b.n - a.n) : [];
    const l = c.find(e => e.cx < mid), r = c.find(e => e.cx >= mid);
    if (l && r && Math.min(l.n, r.n) > Math.max(l.n, r.n) * 0.4) shapeEars = [l, r];
    if (shapeEars.length && shapeEars[0].n + shapeEars[1].n <= pick.ear.reduce((a, e) => a + e.n, 0) * 0.8) shapeEars = [];   // 면으로 찾은 귀가 더 크면 그쪽을 씀
  }
  if (shapeEars.length) pick.ear = [];
  if (!pick.ear.length && !pick.tail.length && !shapeEars.length) return { paint: null, ears: 0, tail: 0 };
  const paint = prevPaint ? prevPaint.slice() : new Uint8Array(W * W);
  const code = new Map();
  for (const r of pick.ear) code.set(r.id, BRUSH_CODE.ear);
  for (const r of pick.tail) code.set(r.id, BRUSH_CODE.tail);
  // 찾은 면은 덮어 칠함(전체가 이미 칠해진 상태라도), 단 직접 칠한 눈은 그대로
  for (let i = 0; i < W * W; i++) { const c = code.get(R.own[i]); if (c !== undefined && paint[i] !== BRUSH_CODE.eye) paint[i] = c; }
  for (const e of shapeEars) for (const i of e.idx) if (paint[i] !== BRUSH_CODE.eye) paint[i] = BRUSH_CODE.ear;
  return { paint, ears: pick.ear.length + shapeEars.length, tail: pick.tail.length };
}


/**
 * 짧은 앞발 찾기: 몸·얼굴에 붙은 작고 둥근 같은 크기 면 한 쌍(좌우)을 손으로.
 * 지금 잡힌 손이 이미 그런 면 안에 있으면(사람·꼬마 캐릭터) 그대로 둠.
 */
export function refineArmsByRegions(base, rig, face, R = flatRegions(base)) {
  const J = rig.joints, W = CANVAS, adj = regionAdjacency(R);
  const bb = alphaBBox(base); if (!bb) return false;
  const bw = bb[2] - bb[0], H = bb[3] - bb[1], axis = (J.neck[0] + J.pelvis[0]) / 2;
  const B = regionNear(R, J.neck[0] + (J.pelvis[0] - J.neck[0]) * 0.6, J.neck[1] + (J.pelvis[1] - J.neck[1]) * 0.6, 14);
  const F = face ? regionNear(R, (face.l[0] + face.r[0]) / 2, (face.l[1] + face.r[1]) / 2 + Math.max(face.l[3], face.r[3]) * 1.5, 12) : -1;
  if (B < 0) return false;
  const total = R.regs.reduce((a, r) => a + r.n, 0);
  const near = new Set([...(adj.get(B) || []), ...(F >= 0 ? adj.get(F) || [] : [])]);
  const cands = [];
  for (const id of near) {
    if (id === B || id === F) continue;
    const r = R.regs[id], w = r.x1 - r.x0 + 1, h = r.y1 - r.y0 + 1;
    if (r.n < 0.002 * total || r.n > 0.05 * total) continue;
    if (r.n / (w * h) < 0.5 || Math.max(w / h, h / w) > 2.2) continue;
    if (r.cy < J.neck[1] - 0.05 * H || r.cy > J.pelvis[1] + 0.25 * (bb[3] - J.pelvis[1])) continue;
    if ((adj.get(id)?.size || 0) <= 1) continue;   // 한 면 안에 갇힌 무늬(볼·눈)는 앞발이 아님
    if (Math.abs(r.cx - axis) < 0.08 * bw) continue;
    cands.push(r);
  }
  let best = null, bs = 1e9;
  for (const a of cands) for (const b of cands) {
    if (a.cx >= axis || b.cx <= axis) continue;
    const ratio = Math.max(a.n, b.n) / Math.min(a.n, b.n), dy = Math.abs(a.cy - b.cy);
    if (ratio > 2 || dy > 0.1 * H) continue;
    const sc = Math.log(ratio) + dy / H + Math.abs((axis - a.cx) - (b.cx - axis)) / bw;
    if (sc < bs) { bs = sc; best = [a, b]; }   // [왼쪽 화면, 오른쪽 화면]
  }
  if (!best) return false;
  // 화면 왼쪽 손이 rig의 어느 쪽인지: 지금 어깨 위치로 판단
  const lIsLeft = J.l_shoulder[0] <= J.r_shoulder[0];
  const sides = lIsLeft ? [["l", best[0]], ["r", best[1]]] : [["l", best[1]], ["r", best[0]]];
  const ok = rig.has_arms !== false && sides.every(([sd, r]) => R.own[Math.round(J[sd + "_hand"][1]) * W + Math.round(J[sd + "_hand"][0])] === r.id);
  if (ok) return false;
  for (const [sd, r] of sides) {
    const h = r.y1 - r.y0;
    const hand = [r.cx, r.cy];
    const sh = [r.cx + (axis - r.cx) * 0.3, Math.max(J.neck[1] + 4, r.y0 - h * 0.35)];
    J[sd + "_hand"] = hand.map(v => Math.round(v * 10) / 10);
    J[sd + "_shoulder"] = sh.map(v => Math.round(v * 10) / 10);
    J[sd + "_elbow"] = [(hand[0] + sh[0]) / 2, (hand[1] + sh[1]) / 2].map(v => Math.round(v * 10) / 10);
  }
  rig.has_arms = true;
  rig.paws = true;
  return true;
}



/**
 * 몸에 붙은 팔 찾기: 팔이 몸과 같은 색이라 실루엣으로는 안 보일 때,
 * 몸 안쪽에 그려진 선(팔 윤곽)을 읽어서 그 바깥쪽 띠를 팔로 칠함.
 * 반환: 칠하기 배열(없으면 null). rig의 팔 관절도 같이 맞춤.
 */
export function inferAttachedArms(base, rig, face, prevPaint = null, R = flatRegions(base)) {
  if (!face) return null;   // 눈 위치를 모르면 눈·볼을 팔 선으로 착각할 수 있어 하지 않음
  const W = CANVAS, J = rig.joints, bb = alphaBBox(base); if (!bb) return null;
  const { data } = R, H = bb[3] - bb[1];
  const B = regionNear(R, J.neck[0] + (J.pelvis[0] - J.neck[0]) * 0.6, J.neck[1] + (J.pelvis[1] - J.neck[1]) * 0.6, 14);
  if (B < 0) return null;
  const axis = (J.neck[0] + J.pelvis[0]) / 2;
  // 팔이 있을 만한 높이: 눈(또는 목) 아래 ~ 골반 조금 아래
  const yTop = Math.max(J.neck[1], face ? Math.max(face.l[1], face.r[1]) + 3 * Math.max(face.l[3], face.r[3]) : 0);
  let yBot = Math.min(bb[3] - 0.16 * H, J.neck[1] + (bb[3] - J.neck[1]) * 0.72);   // 맨 아래(발·다리 선)는 팔이 아님
  if (rig.stub_legs) yBot = Math.min(yBot, Math.min(J.l_hip[1], J.r_hip[1]) - 0.03 * H);   // 발 위에서 끝남
  if (yBot - yTop < 0.1 * H) return null;
  const solid = (x, y) => x >= 0 && y >= 0 && x < W && y < W && data[(y * W + x) * 4 + 3] > 40;
  const deep = (x, y, m) => solid(x - m, y) && solid(x + m, y) && solid(x, y - m) && solid(x, y + m);
  const rowSpan = y => { let a = -1, b = -1; for (let x = bb[0]; x <= bb[2]; x++) if (R.own[y * W + x] === B) { if (a < 0) a = x; b = x; } return [a, b]; };
  const m = Math.max(5, Math.round(H * 0.022));
  const paint = prevPaint ? prevPaint.slice() : new Uint8Array(W * W);
  const lIsLeft = J.l_shoulder[0] <= J.r_shoulder[0];
  let found = 0;
  for (const side of [-1, 1]) {
    // 이쪽 절반에서 몸 안쪽 깊숙이 있는 선 픽셀 (실루엣 테두리·눈·볼 제외)
    const pts = [];
    for (let y = Math.round(yTop); y <= yBot; y++) {
      const [a, b] = rowSpan(y); if (a < 0) continue;
      const half = (b - a) / 2;
      for (let x = a; x <= b; x++) {
        const i = y * W + x;
        if (R.rid[i] >= 0 || R.own[i] !== B || data[i * 4 + 3] < 200) continue;
        const off = (x - axis) * side;
        if (off < half * 0.3 || off > half * 0.93) continue;   // 가운데(입·배 무늬)와 바깥 테두리는 아님
        if (!deep(x, y, m)) continue;
        pts.push([x, y]);
      }
    }
    if (pts.length < 14) continue;
    const ys = pts.map(p => p[1]).sort((a, b) => a - b), xs = pts.map(p => p[0]).sort((a, b) => a - b);
    const y0 = ys[Math.floor(ys.length * 0.05)], y1 = ys[Math.floor(ys.length * 0.95)];
    if (y1 - y0 < 0.05 * H) continue;   // 세로로 뻗은 선이어야 팔
    // 꽉 찬 덩어리(눈·볼터치·단추)는 선이 아님: 차지한 상자를 절반 넘게 메우고 길쭉하지도 않으면 제외
    const x0p = xs[Math.floor(xs.length * 0.05)], x1p = xs[Math.floor(xs.length * 0.95)], bwp = x1p - x0p + 1, bhp = y1 - y0 + 1;
    if (pts.length > bwp * bhp * 0.45 && Math.max(bwp, bhp) < Math.min(bwp, bhp) * 2.2) continue;
    const xb = xs[Math.floor(xs.length * (side < 0 ? 0.8 : 0.2))];   // 선의 안쪽 끝 → 팔 띠의 경계
    const code = BRUSH_CODE[(side < 0) === lIsLeft ? "l_arm" : "r_arm"];
    const top = Math.max(Math.round(yTop), y0 - Math.round((y1 - y0) * 0.35)), bot = Math.min(Math.round(yBot), y1 + Math.round(m * 0.6));
    let n = 0, sx = 0, sy = 0, hx = 0, hy = 0, hn = 0;
    for (let y = top; y <= bot; y++) for (let x = bb[0]; x <= bb[2]; x++) {
      const i = y * W + x;
      if (R.own[i] !== B || (x - xb) * side < 0) continue;
      if (paint[i] === BRUSH_CODE.eye || paint[i] === BRUSH_CODE.l_leg || paint[i] === BRUSH_CODE.r_leg) continue;
      paint[i] = code; n++; sx += x; sy += y;
      if (y > bot - (bot - top) * 0.25) { hx += x; hy += y; hn++; }
    }
    if (n < 60 || !hn) continue;
    const s = (side < 0) === lIsLeft ? "l" : "r";
    const sh = [xb, top + 2], hand = [hx / hn, hy / hn];
    J[s + "_shoulder"] = sh.map(v => Math.round(v * 10) / 10);
    J[s + "_hand"] = hand.map(v => Math.round(v * 10) / 10);
    J[s + "_elbow"] = [(sh[0] + hand[0]) / 2, (sh[1] + hand[1]) / 2].map(v => Math.round(v * 10) / 10);
    found++;
  }
  if (!found) return null;
  rig.has_arms = true; rig.soft_arms = true;
  return paint;
}

/** 옆을 보는 그림인지: 두 눈의 가운데가 얼굴 가운데에서 한쪽으로 많이 쏠림 */
export function looksSideways(base, face, R = flatRegions(base)) {
  if (!face) return false;
  const mx = (face.l[0] + face.r[0]) / 2, my = (face.l[1] + face.r[1]) / 2;
  const F = regionNear(R, mx, my + Math.max(face.l[3], face.r[3]) * 1.5, 12);
  if (F < 0) return false;
  const f = R.regs[F], fw = f.x1 - f.x0;
  return fw > 20 && Math.abs(mx - (f.x0 + f.x1) / 2) / fw > 0.16;
}

/** 입 찾기: 두 눈 아래 가운데쯤의 선. 못 찾으면 눈 간격으로 어림 */
export function findMouth(base, face, R = flatRegions(base)) {
  if (!face || (face.l[0] === face.r[0] && face.l[1] === face.r[1])) return null;
  const W = CANVAS, { data } = R;
  const mx = (face.l[0] + face.r[0]) / 2, my = (face.l[1] + face.r[1]) / 2, d = Math.hypot(face.r[0] - face.l[0], face.r[1] - face.l[1]);
  const er = Math.max(face.l[3], face.r[3]);
  const x0 = Math.round(mx - d * 0.4), x1 = Math.round(mx + d * 0.4), y0 = Math.round(my + er * 1.3), y1 = Math.round(my + d * 0.95);
  let n = 0, sx = 0, sy = 0;
  for (let y = Math.max(0, y0); y <= Math.min(W - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) {
    const i = y * W + x;
    if (data[i * 4 + 3] > 200 && R.rid[i] < 0) { n++; sx += x; sy += y; }
  }
  const c = n >= 6 && n < (x1 - x0) * (y1 - y0) * 0.5 ? [sx / n, sy / n] : [mx, my + d * 0.55];
  return [Math.round(c[0] * 10) / 10, Math.round(c[1] * 10) / 10, Math.max(5, d * 0.24)];
}

// ───────────────────────── 칠하기 = 부위 (칠한 대로 관절을 만듦) ─────────────────────────
const LABEL_TO_BRUSH = { head: "head", torso: "torso", l_uarm: "l_arm", l_farm: "l_arm", r_uarm: "r_arm", r_farm: "r_arm",
  l_thigh: "l_leg", l_shin: "l_leg", r_thigh: "r_leg", r_shin: "r_leg", l_ear: "ear", r_ear: "ear", tail: "tail" };
/** 자동 인식 결과(부위 번호)를 칠하기 배열로 — 처음엔 캐릭터 전체가 칠해진 상태로 시작 */
export function paintFromLabels(base, seg, keep = null) {
  const W = CANVAS, N = W * W, { data } = ctx2d(base).getImageData(0, 0, W, W);
  const out = keep ? keep.slice() : new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (out[i] || data[i * 4 + 3] <= 8 || seg.labels[i] < 0) continue;
    const b = LABEL_TO_BRUSH[PARTS[seg.labels[i]]];
    if (b) out[i] = BRUSH_CODE[b];
  }
  return out;
}
/** 자동 보정(색 면 맞추기)까지 끝난 부위를 칠하기로 굳힘 → 이때부터는 칠한 그대로가 부위 (눈 칠은 유지) */
export function bakePaint(base, rig) {
  const prev = decodePaint(rig.paint), out = paintFromLabels(base, segment(base, { ...rig, paint_exact: false }));
  if (prev) for (let i = 0; i < out.length; i++) if (prev[i] === BRUSH_CODE.eye) out[i] = prev[i];
  return out;
}
/**
 * 꼬리·귀를 대충 칠해도 끊기지 않게: 방금 붓질로 색 면의 40%를 넘긴 꼬리(귀)는 그 면의 나머지도 채움.
 * 이미 꼬리(귀)였던 면은 건드리지 않음 → 그 위에 따로 칠한 다른 부위가 지워지지 않게
 */
export function completeAppendages(base, before, paint) {
  const R = regionsOf(base), codes = [BRUSH_CODE.tail, BRUSH_CODE.ear], st = new Map();
  for (let i = 0; i < paint.length; i++) {
    const id = R.own[i]; if (id < 0 || !paint[i]) continue;
    let c = st.get(id); if (!c) st.set(id, c = [0, 0, 0, 0, 0]);
    c[0]++;
    codes.forEach((k, j) => { if (before[i] === k) c[1 + j]++; if (paint[i] === k) c[3 + j]++; });
  }
  const win = new Map();
  for (const [id, c] of st) for (let j = 0; j < 2; j++) if (c[0] >= 30 && c[3 + j] > 0.4 * c[0] && c[1 + j] <= 0.4 * c[0]) win.set(id, codes[j]);
  if (win.size) for (let i = 0; i < paint.length; i++) { const k = win.get(R.own[i]); if (k !== undefined && paint[i] && paint[i] !== BRUSH_CODE.eye) paint[i] = k; }
}
/** 칠한 부위에서 관절 위치를 계산: 부위끼리 맞닿은 곳 = 관절, 몸에서 가장 먼 끝 = 손·발 */
export function rigFromPaint(base, rig, paint) {
  const W = CANVAS, N = W * W, { data } = ctx2d(base).getImageData(0, 0, W, W);
  const J = rig.joints, C = BRUSH_CODE;
  const px = {};   // 코드 → [인덱스...]
  for (let i = 0; i < N; i++) { const c = paint[i]; if (c && data[i * 4 + 3] > 8) (px[c] || (px[c] = [])).push(i); }
  const cen = list => { let sx = 0, sy = 0; for (const i of list) { sx += i % W; sy += (i / W) | 0; } return [sx / list.length, sy / list.length]; };
  const r1 = v => Math.round(v * 10) / 10, pt = p => [r1(p[0]), r1(p[1])];
  // a 부위 픽셀 중 b 부위와 3px 안에 맞닿은 것들의 가운데
  // a 부위 픽셀 중 bs 부위와 맞닿은 곳. cx: 그 세로선 근처만(목), ref: 그 점에서 가까운 20%만(팔다리 뿌리)
  const border = (a, bs, cx = null, ref = null) => {
    const set = new Uint8Array(N); for (const b of bs) for (const i of px[b] || []) set[i] = 1;
    let band = Infinity;
    if (cx !== null) { let x0 = W, x1 = 0; for (const i of px[a] || []) { const x = i % W; if (x < x0) x0 = x; if (x > x1) x1 = x; } band = Math.max(6, (x1 - x0) * 0.2); }
    const hits = [];
    for (const i of px[a] || []) {
      const x = i % W, y = (i / W) | 0; let hit = false;
      if (cx !== null && Math.abs(x - cx) > band) continue;
      for (let dy = -3; dy <= 3 && !hit; dy += 3) for (let dx = -3; dx <= 3 && !hit; dx += 3) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < W && set[yy * W + xx]) hit = true; }
      if (hit) hits.push([x, y]);
    }
    if (hits.length < 3) return null;
    let use = hits;
    if (ref) {   // 몸 옆에 나란히 붙은 팔은 맞닿은 곳이 팔 전체 → 어깨(기준점에 가까운 쪽)만 뿌리로
      hits.sort((p, q) => Math.hypot(p[0] - ref[0], p[1] - ref[1]) - Math.hypot(q[0] - ref[0], q[1] - ref[1]));
      use = hits.slice(0, Math.max(3, Math.ceil(hits.length * 0.2)));
    }
    let sx = 0, sy = 0; for (const p of use) { sx += p[0]; sy += p[1]; }
    return [sx / use.length, sy / use.length];
  };
  // 팔다리는 가장 큰 한 덩어리만 (멀리 튄 몇 픽셀이 손·발 위치를 망치지 않게)
  for (const c of [C.l_arm, C.r_arm, C.l_leg, C.r_leg]) {
    const list = px[c]; if (!list || list.length < 2) continue;
    const set = new Uint8Array(N); for (const i of list) set[i] = 1;
    const seen = new Uint8Array(N); let bestComp = [];
    for (const s0 of list) {
      if (seen[s0]) continue;
      const comp = [s0]; seen[s0] = 1;
      for (let h = 0; h < comp.length; h++) { const i = comp[h], x = i % W; for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < N && set[j] && !seen[j]) { seen[j] = 1; comp.push(j); } }
      if (comp.length > bestComp.length) bestComp = comp;
    }
    px[c] = bestComp;
  }
  const has = c => (px[c] || []).length >= 40;
  const bbAll = alphaBBox(base), bodyH = bbAll ? bbAll[3] - bbAll[1] : W;
  if (px[C.eye]) px[C.head] = (px[C.head] || []).concat(px[C.eye]);   // 눈은 머리의 일부
  const torso = has(C.torso) ? cen(px[C.torso]) : J.pelvis;
  if (has(C.head)) {
    J.head = pt(cen(px[C.head]));
    const nb = border(C.head, [C.torso], J.head[0]);
    if (nb) J.neck = pt(nb);
  }
  // 팔다리: 뿌리(몸통·머리와 맞닿은 곳) → 가장 먼 끝, 가운데쯤을 팔꿈치·무릎으로
  const limb = (code, root, mid, end) => {
    const list = px[code];
    const isArm = code === C.l_arm || code === C.r_arm, ref = isArm ? J.neck : torso;
    let r = border(code, [C.torso], null, ref) || border(code, [C.head], null, ref);
    if (!r) { let best = 1e9; for (const i of list) { const x = i % W, y = (i / W) | 0, d = Math.hypot(x - torso[0], y - torso[1]); if (d < best) { best = d; r = [x, y]; } } }
    let maxd = 0; for (const i of list) maxd = Math.max(maxd, Math.hypot(i % W - r[0], ((i / W) | 0) - r[1]));
    const far = [], midL = [];
    for (const i of list) {
      const d = Math.hypot(i % W - r[0], ((i / W) | 0) - r[1]);
      if (d >= maxd * 0.85) far.push(i);
      if (d >= maxd * 0.42 && d <= maxd * 0.58) midL.push(i);
    }
    let e = cen(far), m = midL.length ? cen(midL) : [(r[0] + e[0]) / 2, (r[1] + e[1]) / 2];
    if (!isArm) {
      // 뭉툭한 발(몸 높이의 15% 이하): 뿌리를 "몸 중심에 가까운 구석", 끝을 "거기서 가장 먼 구석"으로 잡으면 축이 비스듬해져서
      // 포즈가 다리를 아래로 펼 때 발이 몸 밑으로 돌아 들어가 잘려 보임 → 맨 위 가운데에서 맨 아래 가운데로, 곧게 세움
      let x0 = W, x1 = 0, y0 = W, y1 = 0;
      for (const i of list) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (y1 - y0 <= 0.15 * bodyH) {
        const cut = Math.max(2, (y1 - y0) * 0.2), low = list.filter(i => ((i / W) | 0) >= y1 - cut);
        e = [cen(low)[0], y1]; r = [e[0], y0]; m = [e[0], (y0 + y1) / 2];
      }
    }
    J[root] = pt(r); J[mid] = pt(m); J[end] = pt(e);
  };
  const arms = [has(C.l_arm), has(C.r_arm)], legs = [has(C.l_leg), has(C.r_leg)];
  if (arms[0]) limb(C.l_arm, "l_shoulder", "l_elbow", "l_hand");
  if (arms[1]) limb(C.r_arm, "r_shoulder", "r_elbow", "r_hand");
  if (legs[0]) limb(C.l_leg, "l_hip", "l_knee", "l_foot");
  if (legs[1]) limb(C.r_leg, "r_hip", "r_knee", "r_foot");
  // 한쪽만 칠했으면 반대쪽은 몸 중심 기준으로 거울처럼 (안 보이는 쪽 팔다리)
  rig.has_arms = arms[0] || arms[1];
  rig.has_legs = legs[0] || legs[1];
  if (!arms[0] && arms[1]) for (const k of ["shoulder", "elbow", "hand"]) J["l_" + k] = [2 * J.neck[0] - J["r_" + k][0], J["r_" + k][1]];
  if (!arms[1] && arms[0]) for (const k of ["shoulder", "elbow", "hand"]) J["r_" + k] = [2 * J.neck[0] - J["l_" + k][0], J["l_" + k][1]];
  if (!legs[0] && legs[1]) for (const k of ["hip", "knee", "foot"]) J["l_" + k] = [2 * J.neck[0] - J["r_" + k][0], J["r_" + k][1]];
  if (!legs[1] && legs[0]) for (const k of ["hip", "knee", "foot"]) J["r_" + k] = [2 * J.neck[0] - J["l_" + k][0], J["l_" + k][1]];
  // 골반: 다리가 있으면 두 엉덩이 가운데, 없으면 몸통 아래쪽
  if (rig.has_legs) J.pelvis = pt([(J.l_hip[0] + J.r_hip[0]) / 2, (J.l_hip[1] + J.r_hip[1]) / 2]);
  else if (has(C.torso)) { let y1 = 0; for (const i of px[C.torso]) y1 = Math.max(y1, (i / W) | 0); J.pelvis = pt([torso[0], torso[1] + (y1 - torso[1]) * 0.6]); }
  if (J.pelvis[1] <= J.neck[1] + 4) J.pelvis = [J.pelvis[0], J.neck[1] + 10];
  rig.source = "paint";
  return rig;
}


/** 사용자가 칠한 눈 → 깜빡임 정보 (덩어리 두 개 = 양쪽 눈, 하나면 한쪽 눈) */
export function faceFromPaint(base, paint) {
  const W = CANVAS, N = W * W, code = BRUSH_CODE.eye;
  const seen = new Uint8Array(N), q = new Int32Array(N), blobs = [];
  for (let s = 0; s < N; s++) {
    if (paint[s] !== code || seen[s]) continue;
    let h = 0, t = 0, n = 0, x0 = W, y0 = W, x1 = 0, y1 = 0;
    seen[s] = 1; q[t++] = s;
    while (h < t) {
      const i = q[h++], x = i % W, y = (i / W) | 0; n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < N && paint[j] === code && !seen[j]) { seen[j] = 1; q[t++] = j; }
    }
    if (n >= 12) blobs.push({ n, x0, y0, x1, y1 });
  }
  if (!blobs.length) return null;
  blobs.sort((a, b) => b.n - a.n);
  const two = blobs.slice(0, 2).sort((a, b) => a.x0 - b.x0);
  const { data } = ctx2d(base).getImageData(0, 0, W, W);
  const eye = b => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, Math.max(3, (b.x1 - b.x0 + 1) / 2 / 1.15), Math.max(3, (b.y1 - b.y0 + 1) / 2 / 1.2)];
  // 눈꺼풀 색 = 칠한 곳 바로 바깥 피부색, 속눈썹 = 칠한 곳 안 가장 어두운 색
  const ring = [], dark = [];
  for (const b of two) {
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, rx = (b.x1 - b.x0) / 2 + 1, ry = (b.y1 - b.y0) / 2 + 1;
    for (let y = Math.max(0, b.y0 - 8); y <= Math.min(W - 1, b.y1 + 8); y++) for (let x = Math.max(0, b.x0 - 8); x <= Math.min(W - 1, b.x1 + 8); x++) {
      const i = y * W + x, d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (data[i * 4 + 3] < 200) continue;
      const c = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]], l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
      if (paint[i] !== code && d > 1.15 && d < 1.9) ring.push([l, c]);
      else if (paint[i] === code) dark.push([l, c]);
    }
  }
  ring.sort((a, b) => b[0] - a[0]); dark.sort((a, b) => a[0] - b[0]);
  const pickTop = (list, frac) => { const k = list.slice(0, Math.max(1, Math.round(list.length * frac))); return [0, 1, 2].map(j => Math.round(median(k.map(v => v[1][j])))); };
  const lid = ring.length ? pickTop(ring, 0.5) : [240, 220, 200], lash = dark.length ? pickTop(dark, 0.2) : [40, 30, 30];
  const l = eye(two[0]), r = two[1] ? eye(two[1]) : l;
  return { l, r, lid, lash, painted: true };
}


/** 캐릭터 골격 단계: 팔다리 길이로 판단 — "simple"(머리·몸만 / 짧은 앞발) · "chibi"(짧은 팔다리, 한 마디) · "full"(긴 팔다리, 두 마디) */
export function rigLevel(base, rig) {
  const J = rig.joints, bb = alphaBBox(base), Hc = bb ? bb[3] - bb[1] : 400;
  const len = (a, b, c) => Math.hypot(J[b][0] - J[a][0], J[b][1] - J[a][1]) + Math.hypot(J[c][0] - J[b][0], J[c][1] - J[b][1]);
  const arm = rig.has_arms !== false ? Math.max(len("l_shoulder", "l_elbow", "l_hand"), len("r_shoulder", "r_elbow", "r_hand")) / Hc : 0;
  const leg = rig.has_legs !== false ? Math.max(len("l_hip", "l_knee", "l_foot"), len("r_hip", "r_knee", "r_foot")) / Hc : 0;
  const m = Math.max(arm, leg);
  return m < 0.12 ? "simple" : m < 0.24 ? "chibi" : "full";
}


// ───────────────────────── 로컬 몸 만들기 (얼굴만 있는 그림 → 같은 그림체로 몸 붙이기) ─────────────────────────
/**
 * 인터넷·AI 없이 캐릭터 자신의 재질로 몸을 만듦:
 *  - 얼굴의 깨끗한 부분(무늬·털 결)을 떼어 몸 채우기에 씀, 얼굴의 위→아래 명암도 그대로 따라 함
 *  - 선 색·굵기를 읽어서 몸·팔·다리를 한 덩어리 실루엣으로 그림(겹친 곳 안쪽 선 없음) + 이음새 주름선만 살짝
 *  - 머리 아래 그림자로 머리가 몸에 얹힌 느낌
 * 반환: { image, labels } — labels는 같은 모양의 부위 색 지도(칠하기에 그대로 씀)
 */
export function synthBody(base) {
  const bb = alphaBBox(base); if (!bb) throw new Error("캐릭터가 비어 있어요");
  const W = CANVAS, N = W * W, R = flatRegions(base), { data } = R;
  const big = R.regs.filter(r => r.n > 0).sort((a, b) => b.n - a.n)[0];
  const lum = i => 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  const acc = [0, 0, 0]; let n = 0; const lineCols = [];
  let topL = 0, topN = 0, botL = 0, botN = 0;
  const fy0 = big ? big.y0 : bb[1], fy1 = big ? big.y1 : bb[3];
  for (let i = 0; i < N; i++) {
    if (data[i * 4 + 3] < 200) continue;
    if (big && R.rid[i] === big.id) {
      acc[0] += data[i * 4]; acc[1] += data[i * 4 + 1]; acc[2] += data[i * 4 + 2]; n++;
      const y = (i / W) | 0, t = (y - fy0) / Math.max(1, fy1 - fy0);
      if (t < 0.33) { topL += lum(i); topN++; } else if (t > 0.67) { botL += lum(i); botN++; }
    } else if (R.rid[i] < 0) lineCols.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
  }
  const fill = n ? acc.map(v => Math.round(v / n)) : [240, 240, 240];
  // 선 색: 선으로 분류된 픽셀 중 가장 어두운 30% (가장자리 반투명·털 끝의 밝은 색 제외)
  lineCols.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
  const darkLines = lineCols.slice(0, Math.max(1, Math.round(lineCols.length * 0.3)));
  const line = lineCols.length > 30 ? [0, 1, 2].map(k => Math.round(median(darkLines.map(c => c[k])))) : fill.map(v => Math.round(v * 0.45));
  const shade = topN && botN ? (botL / botN - topL / topN) / 255 : 0;   // +면 아래가 밝음, -면 아래가 어두움
  const hw = bb[2] - bb[0], hh = bb[3] - bb[1];
  const lw = Math.max(2, Math.min(hw * 0.03, lineCols.length / Math.max(1, Math.PI * (hw + hh) / 2 * 1.6)));

  // 얼굴에서 무늬 조각 떼기: 큰 면 안쪽으로 꽉 찬 정사각형(선·눈 없는 곳) 중 아래쪽 가운데에 가까운 것
  let patch = null;
  if (big) {
    const ps = Math.max(8, Math.round(Math.min(big.x1 - big.x0, big.y1 - big.y0) * 0.16));
    const I = new Int32Array((W + 1) * (W + 1));
    for (let y = 0; y < W; y++) { let row = 0; for (let x = 0; x < W; x++) { row += R.rid[y * W + x] === big.id ? 1 : 0; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
    const full = (x, y) => I[(y + ps) * (W + 1) + x + ps] - I[y * (W + 1) + x + ps] - I[(y + ps) * (W + 1) + x] + I[y * (W + 1) + x] === ps * ps;
    const cx0 = (big.x0 + big.x1) / 2, cy0 = big.y0 + (big.y1 - big.y0) * 0.75;
    let best = null, bd = 1e9;
    for (let y = big.y0; y + ps < big.y1; y += 3) for (let x = big.x0; x + ps < big.x1; x += 3) {
      if (!full(x, y)) continue;
      const d = Math.hypot(x + ps / 2 - cx0, y + ps / 2 - cy0);
      if (d < bd) { bd = d; best = [x, y]; }
    }
    if (best) {
      // 거울로 2x2 이어붙여 이음새 없는 무늬
      patch = makeCanvas(ps * 2, ps * 2);
      const pg = patch.getContext("2d");
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        pg.save(); pg.translate(sx > 0 ? 0 : ps * 2, sy > 0 ? 0 : ps * 2); pg.scale(sx, sy);
        pg.drawImage(base, best[0], best[1], ps, ps, 0, 0, ps, ps); pg.restore();
      }
    }
  }

  const S = 1024;
  const k = Math.min((S * 0.62) / hw, (S * 0.55) / hh), HW = hw * k, HH = hh * k, L = lw * k;
  const hx = (S - HW) / 2, hy = S * 0.04, cx = S / 2, headBottom = hy + HH;
  // 몸 비율: 머리가 크면(꼬마 캐릭터) 몸은 작고 둥글게
  const tw = HW * 0.5, th = Math.max(HH * 0.4, tw * 0.85), ty = headBottom - HH * 0.16;
  const shapes = {
    l_leg: g => g.ellipse(cx - tw * 0.24, ty + th * 0.92, tw * 0.17, HH * 0.11, 0.08, 0, Math.PI * 2),
    r_leg: g => g.ellipse(cx + tw * 0.24, ty + th * 0.92, tw * 0.17, HH * 0.11, -0.08, 0, Math.PI * 2),
    torso: g => g.ellipse(cx, ty + th / 2, tw / 2, th / 2, 0, 0, Math.PI * 2),
    l_arm: g => g.ellipse(cx - tw * 0.5, ty + th * 0.4, tw * 0.13, HH * 0.15, 0.45, 0, Math.PI * 2),
    r_arm: g => g.ellipse(cx + tw * 0.5, ty + th * 0.4, tw * 0.13, HH * 0.15, -0.45, 0, Math.PI * 2),
  };
  const order = ["l_leg", "r_leg", "torso", "l_arm", "r_arm"];

  // 몸 층: 바깥 선(겹친 안쪽은 채우기가 덮음) → 채우기(얼굴 무늬) → 명암·그림자 → 이음새 주름선
  const body = makeCanvas(S, S), g = body.getContext("2d");
  g.lineJoin = "round"; g.lineCap = "round";
  g.strokeStyle = `rgb(${line})`; g.lineWidth = L * 2;
  for (const key of order) { g.beginPath(); shapes[key](g); g.stroke(); }
  if (patch) { const pat = g.createPattern(patch, "repeat"); pat.setTransform?.(new DOMMatrix().scale(k)); g.fillStyle = pat; }
  else g.fillStyle = `rgb(${fill})`;
  for (const key of order) { g.beginPath(); shapes[key](g); g.fill(); }
  g.globalCompositeOperation = "source-atop";
  // 얼굴과 같은 위→아래 명암
  const grad = g.createLinearGradient(0, ty, 0, ty + th + HH * 0.2);
  const sh = Math.max(-0.25, Math.min(0.25, shade * 1.5));
  grad.addColorStop(0, sh < 0 ? "rgba(255,255,255,0)" : `rgba(0,0,0,${sh})`);
  grad.addColorStop(1, sh < 0 ? `rgba(0,0,0,${-sh})` : "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, ty, S, th + HH * 0.3);
  // 머리 아래 그림자
  g.save(); g.translate(cx, headBottom); g.scale(1, 0.35);
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, tw * 0.5);
  rg.addColorStop(0, `rgba(${line},0.14)`); rg.addColorStop(1, `rgba(${line},0)`);
  g.fillStyle = rg; g.fillRect(-tw, -tw, tw * 2, tw * 2); g.restore();
  g.globalCompositeOperation = "source-over";
  // 팔·다리 이음새 주름선 (짧게)
  g.strokeStyle = `rgba(${line},0.85)`; g.lineWidth = L * 0.8;
  for (const sgn of [-1, 1]) {
    g.beginPath(); g.arc(cx + sgn * tw * 0.5, ty + th * 0.4, tw * 0.13, sgn < 0 ? -0.2 : Math.PI - 0.9, sgn < 0 ? 0.9 : Math.PI + 0.2); g.stroke();
    g.beginPath(); g.arc(cx + sgn * tw * 0.24, ty + th * 0.92, tw * 0.15, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
  }

  const image = makeCanvas(S, S), og = image.getContext("2d");
  og.drawImage(body, 0, 0);
  og.imageSmoothingQuality = "high";
  og.drawImage(base, bb[0], bb[1], hw, hh, hx, hy, HW, HH);

  // 부위 지도: 같은 모양을 부위 색으로 (R 채널 = 칠하기 코드 × 20)
  const labels = makeCanvas(S, S), lg = labels.getContext("2d");
  lg.lineWidth = L * 2; lg.lineJoin = "round";
  for (const key of order) {
    const v = BRUSH_CODE[key] * 20; lg.fillStyle = lg.strokeStyle = `rgb(${v},0,0)`;
    lg.beginPath(); shapes[key](lg); lg.stroke(); lg.fill();
  }
  const head = makeCanvas(S, S), hg = head.getContext("2d");
  hg.drawImage(base, bb[0], bb[1], hw, hh, hx, hy, HW, HH);
  hg.globalCompositeOperation = "source-in"; hg.fillStyle = `rgb(${BRUSH_CODE.head * 20},0,0)`; hg.fillRect(0, 0, S, S);
  lg.drawImage(head, 0, 0);
  return { image, labels };
}
/** 정규화된 부위 지도(빨강 = 코드 × 20) → 칠하기 배열 */
export function paintFromLabelMap(map, base) {
  const W = CANVAS, d = ctx2d(map).getImageData(0, 0, W, W).data, a = ctx2d(base).getImageData(0, 0, W, W).data;
  const out = new Uint8Array(W * W);
  for (let i = 0; i < W * W; i++) {
    if (a[i * 4 + 3] <= 8 || d[i * 4 + 3] < 200) continue;   // 가장자리 섞인 색은 버림(부위가 엉뚱하게 튐)
    const v = d[i * 4], c = Math.round(v / 20);
    if (Math.abs(v - c * 20) <= 3 && c > 0 && c < BRUSHES.length) out[i] = c;
  }
  return out;
}

/** 얼굴 면(+ 그 안의 눈·볼)이 그림 대부분이면 얼굴만 있는 그림 */
export function isHeadOnly(base, face, R = flatRegions(base)) {
  const W = CANVAS;
  // 눈을 못 찾았으면 가장 큰 면을 얼굴로 봄
  const F = face ? regionNear(R, (face.l[0] + face.r[0]) / 2, (face.l[1] + face.r[1]) / 2 + Math.max(face.l[3], face.r[3]) * 1.5, 12)
    : R.regs.reduce((best, r) => (r.n > (best >= 0 ? R.regs[best].n : 0) ? r.id : best), -1);
  if (F < 0) return false;
  const f = R.regs[F];
  let inBox = 0, total = 0;
  for (let i = 0; i < W * W; i++) {
    if (R.own[i] < 0) continue;
    total++;
    const x = i % W, y = (i / W) | 0;
    if (x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1) inBox++;
  }
  // 얼굴 상자 아래로 삐져나온 게 거의 없으면(귀·뿔처럼 위쪽은 괜찮음) 몸이 없는 것
  let below = 0;
  for (let i = 0; i < W * W; i++) if (R.own[i] >= 0 && ((i / W) | 0) > f.y1 + 4) below++;
  if (!(inBox / total > 0.6 && below / total < 0.06)) return false;
  return !hasBodySigns(base, face);
}
/** 몸이 있다는 흔적: 눈이 실루엣 위쪽에 있거나, 맨 아래에서 실루엣이 두 발로 갈라짐 */
export function hasBodySigns(base, face) {
  const W = CANVAS;
  const bb = alphaBBox(base); if (!bb) return false;
  const Hs = bb[3] - bb[1];
  // ① 눈 높이: 얼굴만 있으면 눈이 실루엣 가운데쯤, 몸이 있으면 위쪽
  if (face) { const ey = (face.l[1] + face.r[1]) / 2; if ((ey - bb[1]) / Hs < 0.42) return true; }
  // ② 발: 아래쪽 끝 줄에서 실루엣이 둘 이상으로 갈라지면(두 발) 몸이 있는 것
  const { data } = ctx2d(base).getImageData(0, 0, W, W);
  for (let y = Math.round(bb[3] - Hs * 0.08); y < bb[3]; y++) {
    let runs = 0, inRun = false, len = 0, longRuns = 0;
    for (let x = bb[0]; x <= bb[2]; x++) {
      const on = data[(y * W + x) * 4 + 3] > 40;
      if (on) { if (!inRun) { runs++; len = 0; } len++; inRun = true; }
      else { if (inRun && len > 6) longRuns++; inRun = false; }
    }
    if (inRun && len > 6) longRuns++;
    if (longRuns >= 2) return true;
  }
  return false;
}

// ───────────────────────── 눈 찾기 (깜빡임용) ─────────────────────────
/** 머리 안쪽(테두리 제외)에서 비슷한 크기·높이의 어두운 점 두 개를 눈으로 */
export function detectFace(base, seg) {
  const { data } = ctx2d(base).getImageData(0, 0, CANVAS, CANVAS);
  const W = CANVAS, N = W * W, L = seg.labels;
  let x0 = W, y0 = W, x1 = -1, y1 = -1, area = 0;
  for (let i = 0; i < N; i++) if (L[i] === 1) { area++; const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const hw = x1 - x0 + 1, hh = y1 - y0 + 1, hcx = (x0 + x1) / 2;
  if (hw < 24 || hh < 24) return null;
  // 얼굴 영역: 머리 상자 안의 머리·몸통 픽셀 (머리/몸통 경계가 얼굴을 지나도 눈을 찾게)
  const FM = new Uint8Array(N);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; if ((L[i] === 1 || L[i] === 0) && data[i * 4 + 3] > 8) FM[i] = 1; }
  // 머리 안쪽 판정: 주변 e픽셀이 모두 머리면 안쪽 (테두리 선이 눈으로 잡히지 않게)
  const e = Math.max(3, Math.round(hw * 0.045));
  const I = new Int32Array((W + 1) * (W + 1));
  for (let y = 0; y < W; y++) { let row = 0; for (let x = 0; x < W; x++) { row += FM[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
  const boxSum = (ax, ay, bx, by) => I[(by + 1) * (W + 1) + bx + 1] - I[ay * (W + 1) + bx + 1] - I[(by + 1) * (W + 1) + ax] + I[ay * (W + 1) + ax];
  const inner = (x, y) => x - e >= 0 && y - e >= 0 && x + e < W && y + e < W && boxSum(x - e, y - e, x + e, y + e) === (2 * e + 1) ** 2;
  const lum = i => 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  const ls = []; for (let i = 0; i < N; i += 7) if (FM[i]) ls.push(lum(i));
  const medL = median(ls);
  const thr = Math.min(120, medL * 0.62);
  const dark = new Uint8Array(N);
  for (let y = Math.round(y0 + hh * 0.12); y < y0 + hh * 0.9; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; if (FM[i] && lum(i) < thr && inner(x, y)) dark[i] = 1; }
  // 어두운 덩어리들
  const seen = new Uint8Array(N), q = new Int32Array(N), comps = [];
  for (let s = 0; s < N; s++) {
    if (!dark[s] || seen[s]) continue;
    let qh = 0, qt = 0, n = 0, sx = 0, sy = 0, bx0 = W, by0 = W, bx1 = 0, by1 = 0;
    seen[s] = 1; q[qt++] = s;
    while (qh < qt) {
      const i = q[qh++], x = i % W, y = (i / W) | 0; n++; sx += x; sy += y;
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
      for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < N && dark[j] && !seen[j]) { seen[j] = 1; q[qt++] = j; }
    }
    const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
    if (n < area * 0.0007 || n > area * 0.06 || bw / bh > 4.5 || bh / bw > 4) continue;
    if (n / (bw * bh) < 0.42) continue;   // 꽉 찬 덩어리만 (귀·머리 테두리 같은 곡선은 제외)
    comps.push({ n, cx: sx / n, cy: sy / n, bw, bh, bx0, by0, bx1, by1 });
  }
  let best = null, bs = 1e9;
  for (let i = 0; i < comps.length; i++) for (let j = i + 1; j < comps.length; j++) {
    const a = comps[i], b = comps[j];
    const dx = Math.abs(a.cx - b.cx), dy = Math.abs(a.cy - b.cy), ratio = Math.max(a.n, b.n) / Math.min(a.n, b.n);
    if (dy > hh * 0.12 || dx < hw * 0.12 || dx > hw * 0.75 || ratio > 3.5) continue;
    const mid = (a.cx + b.cx) / 2;
    if (Math.abs(mid - hcx) > hw * 0.22) continue;
    if ((a.cy + b.cy) / 2 < y0 + hh * 0.28) continue;   // 귀 높이는 눈이 아님
    const sc = dy / hh + Math.abs(mid - hcx) / hw + Math.abs(Math.log(ratio)) * 0.3 - Math.min(a.n, b.n) / area * 3;
    if (sc < bs) { bs = sc; best = a.cx < b.cx ? [a, b] : [b, a]; }
  }
  if (!best) return null;
  const eye = c => [Math.round(c.cx * 10) / 10, Math.round(c.cy * 10) / 10, Math.max(3, c.bw / 2 * 1.2), Math.max(3, c.bh / 2 * 1.25)];
  const ring = [], lash = [];
  for (const c of best) {
    const R = Math.max(c.bw, c.bh);
    for (let y = Math.round(c.cy - R * 2.2); y <= c.cy + R * 2.2; y++) for (let x = Math.round(c.cx - R * 2.2); x <= c.cx + R * 2.2; x++) {
      if (x < 0 || y < 0 || x >= W || y >= W) continue;
      const i = y * W + x, d = Math.hypot(x - c.cx, y - c.cy) / R;
      if (!FM[i]) continue;
      if (dark[i] && d < 0.8) lash.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
      else if (d > 1.3 && d < 2.2 && lum(i) >= thr) ring.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
    }
  }
  const mc = list => list.length ? [0, 1, 2].map(k => Math.round(median(list.map(c => c[k])))) : null;
  return { l: eye(best[0]), r: eye(best[1]), lid: mc(ring) || [240, 220, 200], lash: mc(lash) || [40, 30, 30] };
}

// ───────────────────────── 말랑 변형 (볼·배 찌르기/당기기) ─────────────────────────
/** 삼각형 하나를 src→dst로 비틀어 그림 (텍스처 매핑) */
function drawTri(g, img, s, d) {
  const [[u0, v0], [u1, v1], [u2, v2]] = s;
  const cx = (d[0][0] + d[1][0] + d[2][0]) / 3, cy = (d[0][1] + d[1][1] + d[2][1]) / 3;
  const inf = p => { const dx = p[0] - cx, dy = p[1] - cy, l = Math.hypot(dx, dy) || 1; return [p[0] + dx / l * 1.1, p[1] + dy / l * 1.1]; };
  const [[x0, y0], [x1, y1], [x2, y2]] = d;
  const den = u0 * (v2 - v1) - u1 * v2 + u2 * v1 + (u1 - u2) * v0;
  if (!den) return;
  const a = -(v0 * (x2 - x1) - v1 * x2 + v2 * x1 + (v1 - v2) * x0) / den;
  const b = -(v0 * (y2 - y1) - v1 * y2 + v2 * y1 + (v1 - v2) * y0) / den;
  const c = (u0 * (x2 - x1) - u1 * x2 + u2 * x1 + (u1 - u2) * x0) / den;
  const e = (u0 * (y2 - y1) - u1 * y2 + u2 * y1 + (u1 - u2) * y0) / den;
  const f = (u0 * (v2 * x1 - v1 * x2) + v0 * (u1 * x2 - u2 * x1) + (u2 * v1 - u1 * v2) * x0) / den;
  const h = (u0 * (v2 * y1 - v1 * y2) + v0 * (u1 * y2 - u2 * y1) + (u2 * v1 - u1 * v2) * y0) / den;
  const p0 = inf(d[0]), p1 = inf(d[1]), p2 = inf(d[2]);
  g.save();
  g.beginPath(); g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.closePath(); g.clip();
  g.transform(a, b, c, e, f, h);
  g.drawImage(img, 0, 0);
  g.restore();
}
/** 부위 이미지에 볼·배 변형을 적용한 캔버스 (주변 여백 pad 포함) */
function warpPart(cache, P, effects) {
  const pad = Math.ceil(Math.max(...effects.map(e => e.R)) * 1.9);
  const w = P.w + pad * 2, h = P.h + pad * 2;
  let c = cache.c;
  if (!c || c.width !== w || c.height !== h) { c = cache.c = makeCanvas(w, h); }
  const g = c.getContext("2d");
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
  g.drawImage(P.canvas, pad, pad);
  for (const e of effects) {
    const ax = e.ax - P.x0, ay = e.ay - P.y0, half = e.R * 1.8, n = 12;
    // 변형 영역을 비우고, 그물(메시)로 비틀어 다시 그림
    g.clearRect(ax - half + pad, ay - half + pad, half * 2, half * 2);
    const disp = (x, y) => {
      const rx = x - ax, ry = y - ay, dd = Math.hypot(rx, ry) / e.R;
      if (dd >= 1) return [x, y];
      const fo = (1 - dd * dd) ** 2;
      return [x + e.off[0] * fo - rx * e.sq * fo * 0.32, y + e.off[1] * fo - ry * e.sq * fo * 0.32];
    };
    const grid = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const x = ax - half + (2 * half * i) / n, y = ay - half + (2 * half * j) / n;
      const q = disp(x, y);
      grid.push([[x, y], [q[0] + pad, q[1] + pad]]);
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const A = grid[j * (n + 1) + i], B = grid[j * (n + 1) + i + 1], C = grid[(j + 1) * (n + 1) + i], D = grid[(j + 1) * (n + 1) + i + 1];
      drawTri(g, P.canvas, [A[0], B[0], C[0]], [A[1], B[1], C[1]]);
      drawTri(g, P.canvas, [B[0], D[0], C[0]], [B[1], D[1], C[1]]);
    }
  }
  return { canvas: c, pad };
}
const spring = (s, target, k, c, dt) => { s.v += ((target - s.a) * k - s.v * c) * dt; s.a += s.v * dt; };

// ───────────────────────── 3. 포즈 + 실시간 애니메이션 ─────────────────────────
// 각도: 화면 기준 0=오른쪽, 90=아래, -90=위. (윗팔 방향, 아랫팔 방향)
export const POSE_SPEC = {
  idle: {},
  computer: { arms: { l: [78, 12], r: [102, 168] }, head: 4, prop: "laptop" },
  coffee: { arms: { r: [72, -112] }, head: 6, prop: "mug" },
  stretch: { arms: { l: [-104, -96], r: [-76, -84] }, torso: -2, prop: "sparkle" },
  sleepy: { head: 17, torso: 4, prop: "zz" },
  lying: { root: -90, head: 10, prop: "cushion" },
  celebrate: { arms: { l: [-140, -118], r: [-40, -62] }, legs: { l: [106, 98], r: [74, 82] }, lift: 0.07, prop: "confetti" },
  wave: { arms: { r: [-35, -80] }, head: -5 },
  think: { arms: { r: [70, -125] }, head: -8, torso: 2, prop: "dots" },
  dance: { arms: { l: [165, -115], r: [15, -65] }, legs: { l: [100, 92], r: [80, 88] }, prop: "note" },
  bow: { torso: 16, head: 12 },
};
const ROT_KEYS = ["root", "torso", "head", "l_uarm", "l_farm", "r_uarm", "r_farm", "l_thigh", "l_shin", "r_thigh", "r_shin", "l_ear", "r_ear", "tail"];
// 귀는 머리 뒤, 꼬리는 몸 뒤에 그림 (뿌리가 가려져서 자연스러움)
const DRAW_ORDER = ["tail", "l_thigh", "l_shin", "r_thigh", "r_shin", "torso", "l_ear", "r_ear", "head", "l_uarm", "l_farm", "r_uarm", "r_farm"];
const OWNER = { head: "head", neck: "torso", pelvis: "torso", l_shoulder: "torso", r_shoulder: "torso", l_elbow: "l_uarm", r_elbow: "r_uarm", l_hand: "l_farm", r_hand: "r_farm", l_hip: "l_thigh", r_hip: "r_thigh", l_knee: "l_thigh", r_knee: "r_thigh", l_foot: "l_shin", r_foot: "r_shin" };

const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
const wrap = d => ((d + 180) % 360 + 360) % 360 - 180;
// 2D 아핀 행렬 [a, b, c, d, e, f] (캔버스 setTransform 순서)
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const rot = (deg, p) => { const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return [c, s, -s, c, p[0] - c * p[0] + s * p[1], p[1] - s * p[0] - c * p[1]]; };
const tr = (x, y) => [1, 0, 0, 1, x, y];
const sc = (sx, sy, p) => [sx, 0, 0, sy, p[0] - sx * p[0], p[1] - sy * p[1]];
const apply = (m, p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
const ease = t => t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;

export class Puppet {
  constructor(base, rig) {
    this.base = base;
    this.rig = rig;
    this.seg = segment(base, rig);
    this.parts = buildParts(base, this.seg);
    const bb = alphaBBox(base);
    this.Hc = bb ? bb[3] - bb[1] : 400;
    {   // 뭉치형인지: 팔이 없거나, 어림으로 찾은 팔이거나, 양팔이 몸 높이의 18%보다 짧음
      const J = rig.joints, len = sd => Math.hypot(J[sd + "_elbow"][0] - J[sd + "_shoulder"][0], J[sd + "_elbow"][1] - J[sd + "_shoulder"][1]) + Math.hypot(J[sd + "_hand"][0] - J[sd + "_elbow"][0], J[sd + "_hand"][1] - J[sd + "_elbow"][1]);
      this.blob = rig.has_arms === false || !!rig.soft_arms || Math.max(len("l"), len("r")) < 0.18 * this.Hc;
    }
    const J = rig.joints;
    this.headR = Math.max(18, Math.hypot(J.head[0] - J.neck[0], J.head[1] - J.neck[1]));
    this.shSpan = Math.abs(J.r_shoulder[0] - J.l_shoulder[0]) || 0.3 * this.Hc;
    this.pose = "idle";
    this.cur = this.deltas("idle");
    this.from = this.cur;
    this.target = this.cur;
    this.t0 = 0;
    this.dur = 700;
    this.layout = this.layoutFor("idle", this.cur);
    this.fromLayout = this.layout;
    // 눈: 저장된 값이 없으면(예전 캐릭터) 그 자리에서 찾음
    this.face = rig.face !== undefined ? rig.face : detectFace(base, this.seg);
    this.mouth = rig.mouth !== undefined ? rig.mouth : (this.face ? findMouth(base, this.face) : null);
    this.shared = {};
    this.initReact();
  }
  /** 말하는 동안 입 주변을 오물오물 */
  talk(ms = 1800) { if (this.mouth && this.rig.talk !== false) this.talkUntil = performance.now() + ms; }

  /** 그물(모든 복제본이 공유). stretch=false거나 WebGL이 없으면 null */
  getMesh() {
    if (this.rig.stretch === false || !glAvailable()) return null;
    const S = this.shared || (this.shared = {});
    if (S.mesh === undefined) {
      try { S.mesh = buildMesh(this.seg, this.parts, this.rig.joints, this.headR); }
      catch (e) { console.warn("그물 만들기 실패, 조각 방식으로", e); S.mesh = null; }
    }
    return S.mesh;
  }

  /** 그래픽 메모리 반납 (캐릭터를 바꾸거나 다시 만들 때). own=false면 복제본: 자기 변형 캐시만 */
  dispose(own = true) {
    const list = Object.values(this.warpCache || {}).map(w => w.c);
    if (own) for (const P of Object.values(this.parts || {})) list.push(P.canvas);
    dropTextures(list);
  }

  initReact() {
    this.react = { earL: { a: 0, v: 0 }, earR: { a: 0, v: 0 }, tail: { a: 0, v: 0 }, head: { a: 0, v: 0 }, squint: { a: 0, v: 0 }, squash: { a: 0, v: 0 } };
    this.prevD = null;
    this.effects = [];
    this.wagUntil = 0; this.nextTwitch = 0; this.blinkAt = 0; this.blinkDouble = false;
    this.lastNow = 0; this.warpCache = {};
  }

  /** 부위 이미지는 공유하고 포즈 상태만 따로 가진 복제본 (미리보기 여러 개용, 메모리 절약) */
  clone() {
    const p = Object.create(Puppet.prototype);
    Object.assign(p, this);
    p.initReact();   // 반응·깜빡임 상태는 따로
    p.deformer = null; p.iters = 1;   // 미리보기는 가볍게
    return p;
  }

  /** 포즈 목표 방향 → 이 캐릭터 관절이 돌아가야 할 각도 */
  deltas(key) {
    const s = POSE_SPEC[key] || {}, J = this.rig.joints, d = Object.fromEntries(ROT_KEYS.map(k => [k, 0]));
    d.root = s.root || 0; d.torso = s.torso || 0; d.head = s.head || 0; d.lift = s.lift || 0;
    for (const side of ["l", "r"]) {
      const a = s.arms?.[side];
      if (a && this.rig.has_arms !== false) {
        d[`${side}_uarm`] = wrap(a[0] - ang(J[`${side}_shoulder`], J[`${side}_elbow`]));
        d[`${side}_farm`] = wrap(a[1] - ang(J[`${side}_elbow`], J[`${side}_hand`]) - d[`${side}_uarm`]);
      }
      const l = s.legs?.[side];
      if (l && this.rig.has_legs !== false) {
        d[`${side}_thigh`] = wrap(l[0] - ang(J[`${side}_hip`], J[`${side}_knee`]));
        d[`${side}_shin`] = wrap(l[1] - ang(J[`${side}_knee`], J[`${side}_foot`]) - d[`${side}_thigh`]);
      }
      // 짧은 팔다리(앞발·뭉툭한 발)는 크게 휘두르면 몸이 찢어지듯 늘어남 → 길이에 맞춰 덜 움직임
      const amp = (a0, a1, a2, keys) => {
        const len = Math.hypot(J[a1][0] - J[a0][0], J[a1][1] - J[a0][1]) + Math.hypot(J[a2][0] - J[a1][0], J[a2][1] - J[a1][1]);
        const f = Math.max(0.12, Math.min(1, (len / (0.32 * this.Hc)) ** 1.3));
        for (const k of keys) d[k] *= f;
        // 짧은 팔다리는 한 마디로: 팔꿈치·무릎을 굽히지 않고 통째로만 살짝 (단순한 캐릭터는 단순하게)
        if (f < 0.55) { d[keys[0]] += d[keys[1]] * 0.5; d[keys[1]] = 0; }
        // 몸 안쪽 선으로 어림한 팔(몸에 붙은 팔)은 살짝만: 크게 벌리면 몸이 치마처럼 퍼짐
        if (this.rig.soft_arms && keys[0].includes("arm")) { const g = Math.min(1, 0.25 / f); d[keys[0]] *= g; d[keys[1]] *= g; }
      };
      amp(`${side}_shoulder`, `${side}_elbow`, `${side}_hand`, [`${side}_uarm`, `${side}_farm`]);
      amp(`${side}_hip`, `${side}_knee`, `${side}_foot`, [`${side}_thigh`, `${side}_shin`]);
    }
    return d;
  }

  transforms(d, breath = 0) {
    const J = this.rig.joints, M = {};
    const root = rot(d.root, J.pelvis);
    M.torso = mul(mul(root, rot(d.torso, J.pelvis)), sc(1 - breath * 0.4, 1 + breath, J.pelvis));
    M.head = mul(M.torso, rot(d.head, J.neck));
    const pv = this.seg?.pivots || {};
    M.l_ear = pv.l_ear ? mul(M.head, rot(d.l_ear, pv.l_ear)) : M.head;
    M.r_ear = pv.r_ear ? mul(M.head, rot(d.r_ear, pv.r_ear)) : M.head;
    M.tail = pv.tail ? mul(M.torso, rot(d.tail, pv.tail)) : M.torso;
    for (const s of ["l", "r"]) {
      M[`${s}_uarm`] = mul(M.torso, rot(d[`${s}_uarm`], J[`${s}_shoulder`]));
      M[`${s}_farm`] = mul(M[`${s}_uarm`], rot(d[`${s}_farm`], J[`${s}_elbow`]));
      M[`${s}_thigh`] = mul(root, rot(d[`${s}_thigh`], J[`${s}_hip`]));
      // 짧은 발은 몸 아랫선에 붙어 다님: 제자리에 두면 몸이 기울 때 한쪽 발이 몸 뒤로 완전히 가려짐
      if (Math.hypot(J[`${s}_foot`][0] - J[`${s}_hip`][0], J[`${s}_foot`][1] - J[`${s}_hip`][1]) <= 0.15 * (this.Hc || 400)) {
        const a = apply(M.torso, J[`${s}_hip`]), b = apply(root, J[`${s}_hip`]);
        M[`${s}_thigh`] = mul(tr(a[0] - b[0], a[1] - b[1]), M[`${s}_thigh`]);
      }
      M[`${s}_shin`] = mul(M[`${s}_thigh`], rot(d[`${s}_shin`], J[`${s}_knee`]));
    }
    return M;
  }

  /** 포즈별 화면 배치(발 바닥 정렬·가운데 맞춤) */
  layoutFor(key, d) {
    const M = this.transforms(d);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p in this.parts) {
      const P = this.parts[p];
      for (const c of [[P.x0, P.y0], [P.x0 + P.w, P.y0], [P.x0, P.y0 + P.h], [P.x0 + P.w, P.y0 + P.h]]) {
        const q = apply(M[p], c);
        x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
      }
    }
    const s = POSE_SPEC[key] || {};
    const cushion = s.prop === "cushion" ? 0.09 * this.Hc : 0;
    let cx = s.root ? (x0 + x1) / 2 : apply(M.torso, this.rig.joints.pelvis)[0];
    // 꼬리 큰 캐릭터·누운 자세처럼 넓으면 화면에 다 들어오게 줄이고, 한쪽으로 삐져나가면 가운데로 당김
    // 여유: 잔동작·출렁임·늘이기·점프 높이까지 생각해서 넉넉히 (가장자리에서 잘리지 않게)
    const jump = Math.abs(s.lift || 0) * this.Hc + 0.06 * this.Hc;
    const fit = Math.min(1, (VIEW * 0.84) / Math.max(1, x1 - x0), ((VIEW - 40) * 0.86) / Math.max(1, y1 - y0 + cushion + jump));
    const half = (VIEW / 2 / fit) * 0.9;
    if (x1 - cx > half) cx = x1 - half;
    if (cx - x0 > half) cx = x0 + half;
    return { cx, bottom: y1 + cushion * 0.55, fit };
  }

  setPose(key, now = performance.now(), instant = false) {
    if (!POSE_SPEC[key]) key = "idle";
    this.from = this.current(now);
    this.fromLayout = this.curLayout(now);
    this.pose = key;
    this.target = this.deltas(key);
    this.layout = this.layoutFor(key, this.target);
    this.t0 = instant ? -1e9 : now;
  }

  progress(now) { return clamp((now - this.t0) / this.dur, 0, 1); }
  current(now) {
    const k = ease(this.progress(now)), o = {};
    for (const key of [...ROT_KEYS, "lift"]) o[key] = this.from[key] + wrap(this.target[key] - this.from[key]) * k;
    return o;
  }
  curLayout(now) {
    const k = ease(this.progress(now));
    const f0 = this.fromLayout.fit || 1, f1 = this.layout.fit || 1;
    return { cx: this.fromLayout.cx + (this.layout.cx - this.fromLayout.cx) * k, bottom: this.fromLayout.bottom + (this.layout.bottom - this.fromLayout.bottom) * k, fit: f0 + (f1 - f0) * k };
  }
  transitioning(now) { return this.progress(now) < 1; }

  /** 포즈별 잔잔한 움직임 (motion=false면 정지) */
  micro(d, t, motion) {
    const o = { ...d }, A = this.rig.has_arms !== false;
    let breath = 0;
    if (!motion) return { d: o, breath, extra: {} };
    breath = 0.012 * Math.sin(t * 2 * Math.PI / 3.2);
    const extra = {};
    o.tail += 6 * Math.sin(t * 1.7);          // 꼬리 살랑
    o.l_ear += 1.5 * Math.sin(t * 0.9); o.r_ear -= 1.5 * Math.sin(t * 0.9 + 1);
    switch (this.pose) {
      case "idle": o.head += 1.5 * Math.sin(t * 0.7); break;
      case "computer": {
        const on = Math.sin(t * 0.8) > -0.4 ? 1 : 0;          // 가끔 손 멈춤
        if (A) { o.l_farm += on * 5 * Math.sin(t * 15); o.r_farm += on * 5 * Math.sin(t * 15 + Math.PI); }
        o.head += 1.2 * Math.sin(t * 0.5); break;
      }
      case "coffee": {
        const p = t % 7, sip = p < 1.8 ? Math.sin(p / 1.8 * Math.PI) : 0;   // 7초마다 한 모금
        if (A) o.r_farm -= 22 * sip;
        o.head += 4 * sip; extra.sip = sip; break;
      }
      case "stretch":
        o.torso += 2.5 * Math.sin(t * 1.1);
        if (A) { o.l_uarm += 4 * Math.sin(t * 1.1); o.r_uarm += 4 * Math.sin(t * 1.1); }
        break;
      case "sleepy": {
        const p = (t % 5) / 5, nod = p < 0.85 ? p / 0.85 : 1 - (p - 0.85) / 0.15;   // 꾸벅… 번쩍
        o.head += 9 * nod * nod; break;
      }
      case "lying": breath *= 1.6; break;
      case "wave":
        if (A) { o.r_farm += 20 * Math.sin(t * 7); o.r_uarm += 4 * Math.sin(t * 7); }
        o.head += 2 * Math.sin(t * 1.4); break;
      case "think":
        o.head += 3 * Math.sin(t * 0.6); o.torso += 1 * Math.sin(t * 0.6);
        if (A) o.r_farm += 3 * Math.sin(t * 1.2);
        break;
      case "dance": {
        const s = Math.sin(t * 4.2);
        o.torso += 6 * s; o.head -= 4 * s; o.lift += 0.03 * Math.abs(Math.sin(t * 4.2));
        if (A) { o.l_uarm += 16 * s; o.r_uarm += 16 * s; o.l_farm -= 10 * s; o.r_farm -= 10 * s; }
        o.l_thigh += 5 * s; o.r_thigh += 5 * s;
        break;
      }
      case "bow": {
        const p = (t % 4) / 4, dip = p < 0.5 ? Math.sin(p * 2 * Math.PI) : 0;   // 4초마다 한 번 더 꾸벅
        o.torso += 7 * Math.max(0, dip); o.head += 6 * Math.max(0, dip); break;
      }
      case "celebrate": {
        const b = Math.abs(Math.sin(t * 3.2));
        o.lift += 0.045 * b;
        if (A) { o.l_uarm += 9 * Math.sin(t * 6.4); o.r_uarm -= 9 * Math.sin(t * 6.4); }
        break;
      }
    }
    // 뭉치형(팔이 없거나 아주 짧은 캐릭터): 팔다리로는 포즈가 거의 안 보이므로 몸 전체의 기울기·늘어남·통통 튐으로 표현
    if (this.blob) {
      const s = Math.sin, P2 = Math.PI * 2;
      switch (this.pose) {
        case "idle": extra.sq = 0.012 * s(t * P2 / 3.2); break;
        case "computer": o.torso += 2.5; extra.sq = (s(t * 0.8) > -0.4 ? 0.008 : 0) * s(t * 15); break;
        case "coffee": o.torso -= 5 * (extra.sip || 0); break;
        case "stretch": extra.sq = 0.075 + 0.025 * s(t * 1.1); o.torso += 2 * s(t * 1.1); break;
        case "sleepy": extra.sq = -0.045 - 0.02 * s(t * P2 / 5); break;
        case "celebrate": { const h = Math.abs(s(t * 5)); o.lift += 0.055 * h; o.torso += 4 * s(t * 5); break; }
        case "wave": o.torso += 6 * s(t * 3.5); extra.sq = 0.025 * s(t * 7); break;
        case "think": o.torso += 5 + 1.5 * s(t * 0.6); o.head += 3; break;
        case "dance": o.torso += 4 * s(t * 4.2); extra.sq = 0.04 * s(t * 8.4); break;
      }
    }
    return { d: o, breath, extra };
  }

  /**
   * ctx: 그릴 캔버스(정사각), size: CSS 픽셀 크기, dpr: 화면 배율
   * t: 초 단위 시간(움직임용), now: performance.now()
   */
  draw(ctx, size, dpr, now, t, motion = true) {
    const base = this.current(now), L = this.curLayout(now);
    const { d, breath, extra } = this.micro(base, t, motion);
    this.step(now, motion);
    const R = this.react;
    // 따라 움직임: 머리·몸이 빨리 돌면 귀·꼬리가 한 박자 늦게 휘청, 뛰어오르면 늘어나고 내려앉으면 납작
    const dt = this.dt || 1 / 30;
    if (this.prevD && motion !== null) {
      const wH = (d.head - this.prevD.head) / dt, wT = (d.torso - this.prevD.torso) / dt, vL = (d.lift - this.prevD.lift) / dt;
      const cl = (v, m) => Math.max(-m, Math.min(m, v));
      R.earL.v -= cl(wH, 400) * 0.6; R.earR.v += cl(wH, 400) * 0.6;
      R.tail.v -= cl(wT + wH * 0.3, 400) * 0.8;
      R.squash.v += cl(vL, 3) * 1.4;
    }
    this.prevD = { head: d.head, torso: d.torso, lift: d.lift };
    d.l_ear += R.earL.a; d.r_ear -= R.earR.a; d.head += R.head.a;
    d.tail += R.tail.a + (now < this.wagUntil ? 26 * Math.sin(t * 15) * Math.min(1, (this.wagUntil - now) / 400) : 0);
    const M = this.transforms(d, breath);
    const k0 = size / VIEW, groundY = VIEW - 14, f = L.fit || 1, k = k0 * f;   // k: 캐릭터 그림 배율(화면에 맞춘 것 포함)
    const lift = d.lift * this.Hc;
    let V = [k * dpr, 0, 0, k * dpr, k0 * dpr * (VIEW / 2 - f * L.cx), k0 * dpr * (groundY - f * (L.bottom + lift))];
    // 늘이기·누르기 (발 쪽을 기준으로, 부피는 유지)
    const sq = Math.max(-0.12, Math.min(0.14, R.squash.a + (extra.sq || 0)));
    if (Math.abs(sq) > 0.002) { const sy = 1 + sq, sx = 1 / Math.sqrt(sy), ax = L.cx, ay = L.bottom; V = mul(V, [sx, 0, 0, sy, ax - sx * ax, ay - sy * ay]); }
    const toView = p => [k0 * (VIEW / 2 + f * (p[0] - L.cx)), k0 * (groundY + f * (p[1] - L.bottom - lift))];
    const Jw = {};
    for (const j of JOINTS) Jw[j] = toView(apply(M[OWNER[j]], this.rig.joints[j]));
    // 캐릭터 영역(화면 좌표)
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p in this.parts) {
      const P = this.parts[p];
      for (const c of [[P.x0, P.y0], [P.x0 + P.w, P.y0 + P.h], [P.x0 + P.w, P.y0], [P.x0, P.y0 + P.h]]) {
        const q = toView(apply(M[p], c));
        x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
      }
    }
    const info = { k, size, ground: groundY * k0, bb: [x0, y0, x1, y1], Jw, t, motion, extra,
      Hc: this.Hc * k, headR: this.headR * k, shSpan: this.shSpan * k, armR: this.seg.radius.r_farm * k, pose: this.pose };
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const prop = (POSE_SPEC[this.pose] || {}).prop;
    drawBackProps(ctx, prop, info);
    ctx.imageSmoothingQuality = "high";
    this.lastFrame = { V, M, dpr };
    // 볼·배 당기기: 그물 방식이면 그물 점만 옮김(가벼움). 조각 방식일 때만 그림을 비틀어 다시 만듦
    const mesh = this.getMesh();
    const live = this.effects.filter(e => Math.abs(e.off[0]) + Math.abs(e.off[1]) + Math.abs(e.sq) * e.R > 0.3);
    const tex = {};
    for (const p of DRAW_ORDER) {
      const P = this.parts[p]; if (!P) continue;
      const effs = mesh ? [] : live.filter(e => e.part === p);
      if (effs.length) { const wp = warpPart(this.warpCache[p] || (this.warpCache[p] = {}), P, effs); tex[p] = { canvas: wp.canvas, x0: P.x0 - wp.pad, y0: P.y0 - wp.pad, dynamic: true }; }
      else tex[p] = { canvas: P.canvas, x0: P.x0, y0: P.y0 };
    }
    // 그물 변형(늘어나는 방식)으로 그리기, 안 되면 조각 방식으로
    let drawn = false;
    if (mesh) {
      if (!this.deformer) this.deformer = new Deformer(mesh);
      const Q0 = this.deformer.solve(M, this.iters || 3);
      const Q = this.rig.jiggle === false ? Q0 : this.deformer.jiggle(this.dt || 1 / 30, motion ? 1 : 0.6, -(lift - (this.prevLift ?? lift))); this.prevLift = lift;
      // 볼·배 당기기와 말하는 입: 그 둘레 그물 점만 살짝 옮김 (그림을 다시 만들지 않아서 가벼움)
      const nud = live.map(e => ({ pi: mesh.names.indexOf(e.part), ax: e.ax, ay: e.ay, R: e.R, lin: M[e.part], off: e.off, sq: e.sq }));
      if (this.mouth && now < (this.talkUntil || 0)) {
        const [ax, ay, r] = this.mouth, o = Math.abs(Math.sin(t * 13)) * Math.min(1, (this.talkUntil - now) / 250);
        nud.push({ pi: mesh.names.indexOf("head"), ax, ay: ay + r * 0.2, R: r * 1.8, lin: M.head, off: [0, r * 0.5 * o], sq: -0.9 * o });
      }
      const Qd = nud.length ? this.deformer.nudge(Q, nud) : Q;
      const hasLids = !!this.face && this.rig.blink !== false;
      drawn = renderMesh(ctx, mesh, Qd, V, DRAW_ORDER, tex, (p, go) => {
        if (p !== "head" || !hasLids) return false;
        if (go) this.drawLids(ctx, V, now, t, motion, (ex, ey, r) => this.deformer.localAffine(ex, ey, r) || M.head);
        return true;
      });
    }
    if (!drawn) for (const p of DRAW_ORDER) {
      const T = tex[p]; if (!T) continue;
      this.drawStretched(ctx, p, T.canvas, T.x0, T.y0, mul(V, M[p]), V, M);
      if (p === "head") this.drawLids(ctx, mul(V, M.head), now, t, motion);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawFrontProps(ctx, prop, info);
  }

  // ── 관절 늘이기: 잘린 조각을 돌리는 대신, 관절 주변을 부모 쪽과 이어 붙여 늘어나게 ──
  jointOf(p) {
    const J = this.rig.joints, pv = this.seg.pivots || {};
    const s = p[0];
    switch (p) {
      case "head": return [J.neck, "torso", this.headR * 0.55];
      case "l_ear": case "r_ear": return pv[p] ? [pv[p], "head", Math.max(6, Math.sqrt(this.parts[p].w * this.parts[p].h) * 0.35)] : null;
      case "tail": return pv.tail ? [pv.tail, "torso", Math.max(8, Math.min(this.parts.tail.w, this.parts.tail.h) * 0.4)] : null;
    }
    const r = (this.seg.radius?.[p] || this.Hc * 0.03);
    if (p.endsWith("uarm")) return [J[s + "_shoulder"], "torso", r * 1.9];
    if (p.endsWith("farm")) return [J[s + "_elbow"], s + "_uarm", r * 1.9];
    if (p.endsWith("thigh")) return [J[s + "_hip"], "torso", r * 1.7];
    if (p.endsWith("shin")) return [J[s + "_knee"], s + "_thigh", r * 1.7];
    return null;
  }
  drawStretched(ctx, p, img, ox, oy, Mp, V, M) {
    const jt = this.rig.stretch === false ? null : this.jointOf(p);
    const parent = jt && this.parts[jt[1]] ? mul(V, M[jt[1]]) : null;
    // 부모와 거의 같이 움직이면(관절이 안 꺾이면) 그냥 그림
    const same = !parent || Math.abs(parent[0] - Mp[0]) + Math.abs(parent[1] - Mp[1]) + Math.abs(parent[4] - Mp[4]) / 50 + Math.abs(parent[5] - Mp[5]) / 50 < 0.004;
    const m0 = mul(Mp, tr(ox, oy));
    if (same) { ctx.setTransform(m0[0], m0[1], m0[2], m0[3], m0[4], m0[5]); ctx.drawImage(img, 0, 0); return; }
    const [[px, py], , R] = jt;
    // 1) 관절 원 바깥은 원래대로
    ctx.save();
    ctx.setTransform(m0[0], m0[1], m0[2], m0[3], m0[4], m0[5]);
    ctx.beginPath(); ctx.rect(-4, -4, img.width + 8, img.height + 8); ctx.arc(px - ox, py - oy, R, 0, Math.PI * 2);
    ctx.clip("evenodd");
    ctx.drawImage(img, 0, 0);
    ctx.restore();
    // 2) 관절 원 안쪽은 그물로: 뿌리는 부모를 따라가고 바깥으로 갈수록 이 부위를 따라감
    const n = 8, mask = this.seg.masks[p], W = CANVAS;
    const has = (x, y) => { const xi = Math.round(x), yi = Math.round(y); return xi >= 0 && yi >= 0 && xi < W && yi < W && mask[yi * W + xi]; };
    const vtx = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const x = px - R + (2 * R * i) / n, y = py - R + (2 * R * j) / n;
      const d = Math.min(1, Math.hypot(x - px, y - py) / R), k = d * d * (3 - 2 * d);
      const a = apply(parent, [x, y]), b = apply(Mp, [x, y]);
      vtx.push([[x - ox, y - oy], [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], x, y]);
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const A = vtx[j * (n + 1) + i], B = vtx[j * (n + 1) + i + 1], C = vtx[(j + 1) * (n + 1) + i], D = vtx[(j + 1) * (n + 1) + i + 1];
      const cx = (A[2] + D[2]) / 2, cy = (A[3] + D[3]) / 2;
      if (Math.hypot(cx - px, cy - py) > R * 1.45) continue;
      if (!has(cx, cy) && !has(A[2], A[3]) && !has(B[2], B[3]) && !has(C[2], C[3]) && !has(D[2], D[3])) continue;
      drawTri(ctx, img, [A[0], B[0], C[0]], [A[1], B[1], C[1]]);
      drawTri(ctx, img, [B[0], D[0], C[0]], [B[1], D[1], C[1]]);
    }
    ctx.restore();
  }

  // ── 반응 물리 (스프링) ──
  step(now, motion) {
    const dt = Math.min(0.05, Math.max(0.001, (now - (this.lastNow || now)) / 1000));
    this.dt = dt;
    this.lastNow = now;
    const R = this.react;
    spring(R.earL, 0, 140, 8, dt); spring(R.earR, 0, 140, 8, dt);
    spring(R.tail, 0, 60, 4, dt); spring(R.head, 0, 170, 11, dt); spring(R.squint, 0, 40, 9, dt); spring(R.squash, 0, 160, 9, dt);
    if (motion && now > this.nextTwitch) {   // 가끔 귀를 쫑긋
      if (this.nextTwitch) (Math.random() < 0.5 ? R.earL : R.earR).v += 160 + Math.random() * 120;
      this.nextTwitch = now + 4000 + Math.random() * 6000;
    }
    for (const e of this.effects) {
      for (const k of [0, 1]) { e.vel[k] += ((e.target[k] - e.off[k]) * 190 - e.vel[k] * 11) * dt; e.off[k] += e.vel[k] * dt; }
      e.sqv += (-e.sq * 210 - e.sqv * 9) * dt; e.sq += e.sqv * dt;
    }
    this.effects = this.effects.filter(e => e.held || Math.abs(e.off[0]) + Math.abs(e.off[1]) + Math.abs(e.vel[0]) + Math.abs(e.vel[1]) + Math.abs(e.sq) * 20 + Math.abs(e.sqv) > 0.05);
  }
  /** 움직이는 중이면 계속 그려야 함 */
  busy() {
    const R = this.react;
    return this.effects.length > 0 || performance.now() < (this.talkUntil || 0) || !!this.deformer?.moving || [R.earL, R.earR, R.tail, R.head, R.squint, R.squash].some(s => Math.abs(s.a) + Math.abs(s.v) > 0.05) || performance.now() < this.wagUntil;
  }

  // ── 눈 깜빡임 ──
  blinkAmount(now, t, motion) {
    let amt = 0;
    if (this.pose === "lying") amt = 1;
    else if (this.pose === "sleepy") { const p = (t % 5) / 5; amt = 0.45 + 0.4 * (p < 0.85 ? p / 0.85 : 0); }
    if (motion) {
      if (!this.blinkAt) this.blinkAt = now + 1500 + Math.random() * 3000;
      const dtb = now - this.blinkAt;
      if (dtb > 0) {
        const len = 170, b = dtb < len ? 1 - Math.abs(dtb / len * 2 - 1) : 0;
        amt = Math.max(amt, b);
        if (dtb >= len) {
          if (!this.blinkDouble && Math.random() < 0.18) { this.blinkDouble = true; this.blinkAt = now + 120; }
          else { this.blinkDouble = false; this.blinkAt = now + 2500 + Math.random() * 4000; }
        }
      }
    }
    return Math.min(1, Math.max(amt, this.react.squint.a));
  }
  drawLids(ctx, Mh, now, t, motion, local = null) {
    const F = this.face;
    if (!F || this.rig.blink === false) return;
    const amt = this.blinkAmount(now, t, motion);
    if (amt < 0.04) return;
    const sc = this.rig.eye_scale || 1;
    ctx.save();
    ctx.setTransform(Mh[0], Mh[1], Mh[2], Mh[3], Mh[4], Mh[5]);
    for (const [ex, ey, rx0, ry0] of (F.l === F.r || (F.l[0] === F.r[0] && F.l[1] === F.r[1]) ? [F.l] : [F.l, F.r])) {
      if (local) { const m = mul(Mh, local(ex, ey, Math.max(rx0, ry0) * 2.5)); ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]); }
      const rx = rx0 * 1.15 * sc, ry = ry0 * 1.2 * sc, top = ey - ry, lidY = top + 2 * ry * amt;
      ctx.save();
      ctx.beginPath(); ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = `rgb(${F.lid})`; ctx.fillRect(ex - rx - 1, top - 1, rx * 2 + 2, lidY - top + 1);
      ctx.restore();
      // 속눈썹 선: 감을수록 아래로 휘는 곡선
      ctx.strokeStyle = `rgb(${F.lash})`; ctx.lineWidth = Math.max(1.2, ry * 0.28); ctx.lineCap = "round";
      ctx.beginPath();
      const yy = Math.min(lidY, ey + ry * 0.35);
      ctx.moveTo(ex - rx * 0.95, yy - ry * 0.12 * amt); ctx.quadraticCurveTo(ex, yy + ry * 0.35 * amt, ex + rx * 0.95, yy - ry * 0.12 * amt);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ── 만지기: 화면 좌표 → 부위 판정 ──
  toBase(p, x, y) {   // x, y: 캔버스 CSS 좌표
    const F = this.lastFrame; if (!F) return null;
    const m = mul(F.V, F.M[p]);
    const det = m[0] * m[3] - m[1] * m[2]; if (!det) return null;
    const X = x * F.dpr - m[4], Y = y * F.dpr - m[5];
    return [(m[3] * X - m[2] * Y) / det, (-m[1] * X + m[0] * Y) / det];
  }
  cheeks() {
    const J = this.rig.joints, F = this.face, hr = this.headR;
    if (F) {
      const off = (e, s) => [e[0] + s * e[2] * 0.5, e[1] + Math.max(e[3] * 2.4, hr * 0.2)];
      const r = Math.max(F.l[2] * 1.7, hr * 0.2);
      return [{ side: "l", c: off(F.l, -1), r }, { side: "r", c: off(F.r, 1), r }];
    }
    return [{ side: "l", c: [J.head[0] - hr * 0.45, J.head[1] + hr * 0.25], r: hr * 0.25 }, { side: "r", c: [J.head[0] + hr * 0.45, J.head[1] + hr * 0.25], r: hr * 0.25 }];
  }
  belly() {
    const J = this.rig.joints;
    return { c: [J.neck[0] + (J.pelvis[0] - J.neck[0]) * 0.62, J.neck[1] + (J.pelvis[1] - J.neck[1]) * 0.62], r: Math.max(this.shSpan * 0.36, this.Hc * 0.07) };
  }
  pick(x, y) {
    if (!this.lastFrame) return null;
    const L = this.seg.labels;
    for (let i = DRAW_ORDER.length - 1; i >= 0; i--) {
      const p = DRAW_ORDER[i];
      if (!this.parts[p]) continue;
      const b = this.toBase(p, x, y); if (!b) continue;
      const bx = Math.round(b[0]), by = Math.round(b[1]);
      if (bx < 0 || by < 0 || bx >= CANVAS || by >= CANVAS || !this.seg.masks[p][by * CANVAS + bx]) continue;
      if (p === "head") {
        for (const ch of this.cheeks()) if (Math.hypot(b[0] - ch.c[0], b[1] - ch.c[1]) < ch.r) return { zone: "cheek", side: ch.side, part: p, b };
        return { zone: "head", part: p, b };
      }
      if (p === "torso") { const be = this.belly(); return Math.hypot(b[0] - be.c[0], b[1] - be.c[1]) < be.r ? { zone: "belly", part: p, b } : { zone: "body", part: p, b }; }
      if (p === "l_ear" || p === "r_ear") return { zone: "ear", side: p[0], part: p, b };
      if (p === "tail") return { zone: "tail", part: p, b };
      return { zone: "limb", part: p, b };
    }
    void L;
    return null;
  }
  /** 볼·배 잡기 시작 → 효과 객체 */
  grab(hit) {
    const R = hit.zone === "cheek" ? this.cheeks().find(c => c.side === hit.side).r * 1.6 : this.belly().r * 1.3;
    const e = { part: hit.part, ax: hit.b[0], ay: hit.b[1], R, off: [0, 0], vel: [0, 0], target: [0, 0], sq: 0, sqv: 0, held: true };
    this.effects.push(e);
    return e;
  }
  dragTo(e, x, y) {
    const b = this.toBase(e.part, x, y); if (!b) return;
    let dx = b[0] - e.ax, dy = b[1] - e.ay;
    const l = Math.hypot(dx, dy), max = e.R * 0.85;
    if (l > max) { dx *= max / l; dy *= max / l; }   // 너무 멀리 끌면 그 이상 안 늘어남
    e.target = [dx, dy];
  }
  release(e, click) {
    e.held = false; e.target = [0, 0];
    if (click) e.sqv += 9;                // 쏙 들어갔다가 통통
    this.react.squint.v += click ? 9 : 5;  // 눈 질끈
  }
  flickEar(side) { (side === "l" ? this.react.earL : this.react.earR).v += 520; this.react.squint.v += 4; }
  wagTail() { this.wagUntil = performance.now() + 1800; }
  bop() { this.react.head.v += 160; this.react.squint.v += 6; }
}

// ───────────────────────── 소품 (캐릭터 관절 위치에 맞춰 그림) ─────────────────────────
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function shadow(ctx, cx, y, rx, alpha) {
  const g = ctx.createRadialGradient(cx, y, 0, cx, y, rx);
  g.addColorStop(0, `rgba(0,0,0,${alpha})`); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.save(); ctx.translate(cx, y); ctx.scale(1, 0.18); ctx.translate(-cx, -y);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, y, rx, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
function zz(ctx, x, y, s, t, size = Infinity) {
  // Z 세 개가 위·오른쪽으로 쌓이므로 캔버스 밖으로 나가지 않게 크기·위치를 맞춤
  s = Math.min(s, size * 0.16);
  y = Math.max(y, s * 2.5 + 2);
  x = Math.min(x, size - s * 2.1 - 2);
  ctx.font = `900 ${s}px "Segoe UI", Arial, sans-serif`;
  ctx.lineJoin = "round";
  for (let i = 0; i < 3; i++) {
    const ph = ((t * 0.5 + i / 3) % 1);
    const sz = s * (0.45 + 0.25 * i), ox = s * 0.5 * i + Math.sin(t * 2 + i) * s * 0.06, oy = -s * 0.6 * i - ph * s * 0.25;
    ctx.globalAlpha = 0.55 + 0.45 * Math.sin(ph * Math.PI);
    ctx.font = `900 ${sz}px "Segoe UI", Arial, sans-serif`;
    ctx.lineWidth = Math.max(2, sz * 0.12); ctx.strokeStyle = "#fff"; ctx.strokeText("Z", x + ox, y + oy);
    ctx.fillStyle = "#6e82be"; ctx.fillText("Z", x + ox, y + oy);
  }
  ctx.globalAlpha = 1;
}

function drawBackProps(ctx, prop, I) {
  const [x0, , x1] = I.bb, bw = x1 - x0;
  if (prop === "cushion") {
    const ch = 0.09 * I.Hc;
    ctx.fillStyle = "#96bee9"; ctx.strokeStyle = "#6e96c8"; ctx.lineWidth = Math.max(1.5, I.k * 3);
    rr(ctx, x0 - 0.05 * bw, I.ground - ch, bw * 1.1, ch, ch * 0.45); ctx.fill(); ctx.stroke();
  } else if (prop !== "laptop") {
    const lift = I.ground - I.bb[3];
    shadow(ctx, I.Jw.pelvis[0], I.ground, bw * 0.38 * Math.max(0.6, 1 - lift / I.Hc * 2), 0.28);
  }
}

function drawFrontProps(ctx, prop, I) {
  const { Jw, k, t } = I;
  const lw0 = Math.max(1.5, k * 3);
  if (prop === "laptop") {
    const hx = (Jw.l_hand[0] + Jw.r_hand[0]) / 2, hy = Math.max(Jw.l_hand[1], Jw.r_hand[1]);
    let lw = Math.max(1.35 * I.shSpan, 0.42 * I.Hc);
    // 노트북 화면이 얼굴을 가리지 않게: 화면 윗변이 목보다 위로 올라가면 줄임 (머리 큰 캐릭터)
    const topLimit = Jw.neck[1] + 0.02 * I.Hc;
    for (let i = 0; i < 3; i++) {
      const by0 = Math.min(hy + 0.1 * lw, I.ground - 0.12 * lw);
      if (by0 - 0.62 * lw >= topLimit) break;
      lw = Math.max(0.2 * I.Hc, (by0 - topLimit) / 0.62);
    }
    const lh = 0.62 * lw;
    const by = Math.min(hy + 0.1 * lw, I.ground - 0.12 * lw), dw = lw * 1.9, leg = 0.07 * lw;
    ctx.fillStyle = "#b0845c"; rr(ctx, hx - dw / 2, by, dw, 0.08 * lw, 4 * k * 2); ctx.fill();
    ctx.fillStyle = "#966e4b";
    for (const lx of [hx - dw / 2 + leg, hx + dw / 2 - 2 * leg]) ctx.fillRect(lx, by + 0.08 * lw, leg, I.ground - by - 0.08 * lw);
    ctx.fillStyle = "#bec4ce"; ctx.strokeStyle = "#767c88"; ctx.lineWidth = Math.max(1.5, lw * 0.015);
    rr(ctx, hx - lw / 2, by - lh, lw, lh - 2, lw * 0.05); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#969ca8"; ctx.beginPath();
    ctx.moveTo(hx - lw / 2 - lw * 0.07, by); ctx.lineTo(hx + lw / 2 + lw * 0.07, by); ctx.lineTo(hx + lw / 2, by - 4 * k); ctx.lineTo(hx - lw / 2, by - 4 * k); ctx.fill();
    ctx.fillStyle = "#ebeef4"; ctx.beginPath(); ctx.arc(hx, by - lh / 2, lw * 0.06, 0, Math.PI * 2); ctx.fill();
    const m = lw * 0.16, mx = hx + dw / 2 - 3.2 * m;
    ctx.fillStyle = "#fff"; ctx.strokeStyle = "#5a5a5a"; ctx.lineWidth = lw0;
    rr(ctx, mx, by - m * 1.1, m, m * 1.1, 3); ctx.fill(); ctx.stroke();
  } else if (prop === "mug") {
    const [hx, hy] = Jw.r_hand, m = Math.max(0.11 * I.Hc, 2.4 * I.armR);
    const x = hx - m * 0.1, y = hy - m * 0.35;
    ctx.lineWidth = Math.max(1.5, m * 0.06); ctx.strokeStyle = "#464646"; ctx.fillStyle = "#fff";
    rr(ctx, x, y, m, m * 1.1, m * 0.14); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.lineWidth = Math.max(2, m * 0.08);
    ctx.arc(x + m, y + m * 0.5, m * 0.27, -Math.PI / 2, Math.PI / 2); ctx.stroke();
    ctx.fillStyle = "#7a4e30"; ctx.fillRect(x + m * 0.08, y + m * 0.08, m * 0.84, m * 0.16);
    ctx.strokeStyle = "rgba(170,170,170,0.8)"; ctx.lineWidth = Math.max(1.5, m * 0.05); ctx.lineCap = "round";
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      for (let s = 0; s < 14; s++) {
        const px = x + m * (0.3 + i * 0.35) + m * 0.08 * Math.sin(s / 2.5 + t * 3 + i), py = y - 4 * k - s * m * 0.03 - (t * 6 % 1) * m * 0.05;
        s ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.stroke();
    }
  } else if (prop === "sparkle") {
    ctx.strokeStyle = "#ffc400"; ctx.lineWidth = Math.max(2, 0.012 * I.Hc); ctx.lineCap = "round";
    const tw = 0.75 + 0.25 * Math.sin(t * 4);
    for (const h of ["l_hand", "r_hand"]) {
      const [hx, hy] = Jw[h];
      for (const a0 of [-150, -90, -30]) {
        const a = a0 * Math.PI / 180, r0 = 0.05 * I.Hc, r1 = 0.1 * I.Hc * tw;
        ctx.beginPath(); ctx.moveTo(hx + Math.cos(a) * r0, hy + Math.sin(a) * r0); ctx.lineTo(hx + Math.cos(a) * r1, hy + Math.sin(a) * r1); ctx.stroke();
      }
    }
  } else if (prop === "dots") {   // 생각 중: 머리 옆으로 떠오르는 점 세 개
    const [hx, hy] = Jw.head, r0 = Math.max(2, I.headR * 0.09);
    ctx.fillStyle = "#b9c4e6";
    for (let i = 0; i < 3; i++) {
      const on = I.motion ? ((t * 1.3) % 4) > i + 0.3 : true;
      if (!on) continue;
      const x = Math.min(I.size - r0 * 5, hx + I.headR * (0.75 + i * 0.32)), y = Math.max(r0 * 4, hy - I.headR * (0.75 + i * 0.3));
      ctx.beginPath(); ctx.arc(x, y, r0 * (1 + i * 0.45), 0, Math.PI * 2); ctx.fill();
    }
  } else if (prop === "note") {   // 신남: 음표
    const [hx, hy] = Jw.head, s = Math.max(9, I.headR * 0.55);
    ctx.fillStyle = "#ff8fb1"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `700 ${s}px "Segoe UI Symbol", "Segoe UI", sans-serif`;
    for (const [i, ch] of ["♪", "♫"].entries()) {
      const ph = I.motion ? (t * 0.6 + i * 0.5) % 1 : 0.3 + i * 0.3, side = i ? 1 : -1;
      const x = Math.min(I.size - s, Math.max(s, hx + side * I.headR * (0.9 + 0.3 * ph))), y = Math.max(s, hy - I.headR * (0.3 + 0.9 * ph));
      ctx.globalAlpha = 1 - ph * 0.8; ctx.fillText(ch, x + Math.sin(t * 3 + i) * 2, y);
    }
    ctx.globalAlpha = 1;
  } else if (prop === "zz") {
    const [hx, hy] = Jw.head;
    zz(ctx, hx + I.headR * 0.7, hy - I.headR * 0.4, I.headR * 0.9, t, I.size);
  } else if (prop === "cushion") {
    zz(ctx, Jw.head[0] + I.headR * 0.2, I.bb[1] - I.headR * 0.3, I.headR * 0.8, t, I.size);
  } else if (prop === "confetti") {
    const colors = ["#ff6363", "#ffc400", "#50be78", "#5a96ff", "#c86ee6"];
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const cx = (I.bb[0] + I.bb[2]) / 2, S = I.size;
    for (let i = 0; i < 34; i++) {
      const x0 = cx + (rnd() - 0.5) * S * 0.9, sp = 0.25 + rnd() * 0.35, ph = rnd();
      const y = ((ph + (I.motion ? t * sp * 0.25 : 0)) % 1) * (I.ground - 0.3 * I.Hc);
      const x = x0 + Math.sin(t * 2 + i) * 4 * k;
      if (x > I.bb[0] && x < I.bb[2] && y > I.bb[1] && y < I.bb[3]) continue;
      ctx.fillStyle = colors[i % 5];
      const s = 0.022 * I.Hc;
      if (i % 2) { ctx.beginPath(); ctx.arc(x, y, s / 2, 0, Math.PI * 2); ctx.fill(); }
      else ctx.fillRect(x, y, s * 0.6, s * 1.4);
    }
  }
}
