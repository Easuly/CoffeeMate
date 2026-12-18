// 로컬 AI 관절 인식 (Human + BlazePose, 전부 앱 안에 포함 · 인터넷 불필요)
// 사람 비율 캐릭터는 AI가 정확하고, 치비·동물형은 AI가 못 잡으므로 실루엣 분석과 관절별로 합침.
import { CANVAS, JOINTS, chainScore, makeCanvas, refineRig } from "./engine.js";

const MIN_KP = 0.4;      // 이 이상 확신하는 관절만 AI 값 사용
const MIN_BODY = 0.45;   // 몸 전체 신뢰도

let human = null;   // 설정 창에서만 필요할 때 불러오고, 다 쓰면 releaseLocalAI()로 해제

async function getHuman() {
  if (human) return human;
  const { default: Human } = await import("../vendor/human/human.esm.js");
  const conf = {
    modelBasePath: new URL("../models/", import.meta.url).href, debug: false,
    face: { enabled: false }, hand: { enabled: false }, object: { enabled: false }, gesture: { enabled: false }, segmentation: { enabled: false },
    body: { enabled: true, modelPath: "blazepose-full.json", detector: { modelPath: "blazepose-detector.json" }, minConfidence: 0.05, maxDetected: 1 },
  };
  for (const backend of ["webgl", "cpu"]) {
    try { const h = new Human({ ...conf, backend }); await h.init(); await h.load(); human = h; break; } catch { /* 다음 방식 시도 */ }
  }
  if (!human) throw new Error("로컬 AI를 시작할 수 없어요");
  return human;
}

/** 모델 메모리 해제 (캐릭터 인식이 끝나면 호출) */
export function releaseLocalAI() {
  if (!human) return;
  try { human.models?.reset?.(); human.tf?.disposeVariables?.(); } catch { /* 무시 */ }
  human = null;
}

async function detectBody(base) {
  const h = await getHuman();
  const c = makeCanvas(CANVAS, CANVAS), g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, CANVAS, CANVAS); g.drawImage(base, 0, 0);
  const r = await h.detect(c);
  return r.body?.[0] || null;
}

const avg = pts => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];

/** 실루엣 분석 결과(heur)에 로컬 AI 관절을 관절별로 합침 → { rig, usedAI, count } */
export async function enhanceWithLocalAI(base, heur) {
  if (heur.head_only) return { rig: heur, used: 0, score: 0 };
  const body = await detectBody(base);
  if (!body || body.score < MIN_BODY) return { rig: heur, used: 0, score: body?.score || 0 };
  const kp = {};
  for (const k of body.keypoints) kp[k.part] = k;
  const get = (...names) => {
    const ok = names.map(n => kp[n]).filter(k => k && k.score >= MIN_KP).map(k => k.position);
    return ok.length ? avg(ok) : null;
  };
  // 사람 기준 left/right 대신 화면 x 좌표로 왼쪽(l_)/오른쪽(r_) 결정
  const pair = (a, b) => (a && b) ? (a[0] <= b[0] ? [a, b] : [b, a]) : [null, null];
  const ai = {};
  [ai.l_shoulder, ai.r_shoulder] = pair(get("leftShoulder"), get("rightShoulder"));
  [ai.l_elbow, ai.r_elbow] = pair(get("leftElbow"), get("rightElbow"));
  [ai.l_hand, ai.r_hand] = pair(get("leftWrist", "leftIndex"), get("rightWrist", "rightIndex"));
  [ai.l_hip, ai.r_hip] = pair(get("leftHip"), get("rightHip"));
  [ai.l_knee, ai.r_knee] = pair(get("leftKnee"), get("rightKnee"));
  [ai.l_foot, ai.r_foot] = pair(get("leftAnkle", "leftHeel"), get("rightAnkle", "rightHeel"));
  ai.head = get("nose", "leftEye", "rightEye", "leftEar", "rightEar");
  if (ai.l_hip && ai.r_hip) ai.pelvis = [(ai.l_hip[0] + ai.r_hip[0]) / 2, (ai.l_hip[1] + ai.r_hip[1]) / 2 - 4];
  const joints = { ...heur.joints };
  let used = 0;
  const take = k => { if (ai[k]) { joints[k] = ai[k]; used++; } };
  take("head"); take("pelvis");
  // 팔·다리는 사슬 단위로 AI vs 실루엣 분석 중 그림과 더 잘 맞는 쪽을 고름
  const chains = [["l_shoulder", "l_elbow", "l_hand"], ["r_shoulder", "r_elbow", "r_hand"],
    ["l_hip", "l_knee", "l_foot"], ["r_hip", "r_knee", "r_foot"]];
  const neck = heur.joints.neck, pelvis = heur.joints.pelvis;
  for (const ch of chains) {
    if (!ch.every(k => ai[k])) continue;
    const sa = chainScore(base, ch.map(k => ai[k]), neck, pelvis);
    const sh = chainScore(base, ch.map(k => heur.joints[k]), neck, pelvis);
    if (sa >= sh - 0.05) ch.forEach(take);
  }
  // 목: 얼굴과 어깨 사이에 있는지 확인
  const sh = ai.l_shoulder && ai.r_shoulder ? avg([ai.l_shoulder, ai.r_shoulder]) : null;
  if (sh && ai.head && !(joints.neck[1] > ai.head[1] && joints.neck[1] <= sh[1] + 4)) {
    joints.neck = [sh[0], ai.head[1] + (sh[1] - ai.head[1]) * 0.7];
  }
  const hasArms = heur.has_arms || !!(ai.l_elbow && ai.r_elbow);
  const hasLegs = heur.has_legs || !!(ai.l_knee && ai.r_knee);
  const rig = refineRig(base, { joints, has_arms: hasArms, has_legs: hasLegs, source: used >= 6 ? "local-ai" : "auto" });
  return { rig, used, score: body.score };
}
