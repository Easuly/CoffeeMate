// 설정(localStorage) + 캐릭터 이미지(IndexedDB) 저장, 창끼리 변경 알림(BroadcastChannel)
import { loadImage, makeCanvas, CANVAS } from "./engine.js";

export const DEFAULTS = {
  work_start: "09:00", work_end: "18:00", lunch_start: "12:00", lunch_end: "13:00",
  work_days: [1, 2, 3, 4, 5],          // JS 요일: 0=일 … 6=토
  remind_water: false, remind_water_min: 60, remind_stretch: false, remind_stretch_min: 50, remind_custom: "",
  size: 150, opacity: 1, motion: true, touch: true, show_tag: true, work_enabled: true, pose_interval_min: 4,
  bubble_always: false, bubble_on_hover: true, bubble_on_pose: true, bubble_seconds: 6,
  bubble_font: 13, bubble_show_time: true, comments: {},
  bubble_enabled: true, bubble_family: "", bubble_anim: "smooth",
  always_on_top: true, locked: false,
  api_key: "", vision_model: "google/gemini-2.5-flash", image_model: "google/gemini-2.5-flash-image",
};
const CFG_KEY = "deskmate.config", RIG_KEY = "deskmate.rig";
export const channel = new BroadcastChannel("deskmate");

// 창끼리 알림이 저장보다 먼저 도착할 수 있어서, 알림에 설정값을 담고 시각(_ts)으로 최신을 고름
let latest = null;
channel.addEventListener("message", ev => {
  const c = ev.data?.cfg;
  if (ev.data?.type === "config" && c && (!latest || (c._ts || 0) >= (latest._ts || 0))) latest = c;
});
export function loadConfig() {
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(CFG_KEY) || "{}"); } catch { /* 기본값 사용 */ }
  const best = latest && (latest._ts || 0) > (stored._ts || 0) ? latest : stored;
  return { ...DEFAULTS, ...best };
}
/** 최신 설정을 다시 읽어서 바꾼 뒤 저장 (다른 창이 저장한 값을 덮어쓰지 않게) */
export function updateConfig(mutate) {
  const cfg = loadConfig();
  mutate(cfg);
  saveConfig(cfg);
  return cfg;
}
export function saveConfig(cfg) {
  cfg._ts = Date.now();
  latest = { ...cfg };
  localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
  channel.postMessage({ type: "config", cfg: latest });
}

// ── IndexedDB (작은 key-value) ──
function db() {
  return new Promise((ok, fail) => {
    const r = indexedDB.open("deskmate", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function idb(mode, fn) {
  const d = await db();
  return new Promise((ok, fail) => {
    const tx = d.transaction("kv", mode), st = tx.objectStore("kv");
    const req = fn(st);
    tx.oncomplete = () => { ok(req?.result); d.close(); };
    tx.onerror = () => { fail(tx.error); d.close(); };
  });
}
export const idbGet = k => idb("readonly", s => s.get(k));
export const idbSet = (k, v) => idb("readwrite", s => s.put(v, k));
export const idbDel = k => idb("readwrite", s => s.delete(k));

export async function saveCharacter(baseCanvas, rig) {
  await idbSet("base", baseCanvas.toDataURL("image/png"));
  localStorage.setItem(RIG_KEY, JSON.stringify(rig));
  channel.postMessage({ type: "character" });
}
/** 캔버스를 PNG로 저장/불러오기 (원본·배경 지운 그림 보관용) */
export const saveCanvas = (key, c) => idbSet(key, c.toDataURL("image/png"));
export async function loadCanvas(key) {
  const url = await idbGet(key).catch(() => null);
  if (!url) return null;
  try { const img = await loadImage(url); const c = makeCanvas(img.width, img.height); c.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0); return c; }
  catch { return null; }
}
/** 원본 이미지 (다시 그리기 참고용) */
export const saveSource = c => idbSet("source", c.toDataURL("image/png"));
export async function loadSource() {
  const url = await idbGet("source").catch(() => null);
  if (!url) return null;
  try { const img = await loadImage(url); const c = makeCanvas(img.width, img.height); c.getContext("2d").drawImage(img, 0, 0); return c; }
  catch { return null; }
}
export function saveRig(rig) {
  localStorage.setItem(RIG_KEY, JSON.stringify(rig));
  channel.postMessage({ type: "character" });
}
export async function clearCharacter() {
  await idbDel("base");
  await idbDel("source");
  await idbDel("editsrc");
  await idbDel("cleaned");
  localStorage.removeItem(RIG_KEY); localStorage.removeItem("deskmate.libcur");
  channel.postMessage({ type: "character" });
}
// ── 캐릭터 보관함: 여러 캐릭터를 저장해두고 바꿔 끼우기 / 파일로 내보내기 ──
const CHAR_KEYS = ["base", "source", "editsrc", "cleaned"];
const CUR_KEY = "deskmate.libcur";   // 지금 캐릭터가 보관함의 어느 칸에서 왔는지
export const currentLibraryId = () => localStorage.getItem(CUR_KEY);
export const forgetLibraryLink = () => localStorage.removeItem(CUR_KEY);   // 새 그림을 넣었을 때
/** 바꾸기 전에: 지금 캐릭터가 보관함에 그대로 없으면(안 저장했거나 저장 뒤 고쳤으면) 자동으로 저장해 둠 → 잃어버리지 않게 */
async function preserveCurrent() {
  const cur = await snapshotCurrent();
  if (!cur.base || !cur.rig) return null;
  const id = currentLibraryId(), lib = await listLibrary(), from = id && lib.find(x => x.id === id);
  if (from) {
    const s = await idbGet("lib:" + id).catch(() => null);
    if (s && s.base === cur.base && JSON.stringify(s.rig) === JSON.stringify(cur.rig)) return null;
  }
  return saveToLibrary(from ? `${from.name.replace(/ \(수정본\)$/, "")} (수정본)`.slice(0, 30) : "자동 저장", null, true);
}
const isPng = v => typeof v === "string" && v.startsWith("data:image/png;base64,") && v.length < 40e6;
const JOINT_NAMES = ["head", "neck", "pelvis", "l_shoulder", "l_elbow", "l_hand", "r_shoulder", "r_elbow", "r_hand", "l_hip", "l_knee", "l_foot", "r_hip", "r_knee", "r_foot"];
const validRig = r => r && typeof r === "object" && r.joints && JOINT_NAMES.every(j => Array.isArray(r.joints[j]) && r.joints[j].length === 2 && r.joints[j].every(Number.isFinite));
export async function listLibrary() { return (await idbGet("library").catch(() => null)) || []; }
async function snapshotCurrent() {
  const snap = { rig: JSON.parse(localStorage.getItem(RIG_KEY) || "null") };
  for (const k of CHAR_KEYS) snap[k] = await idbGet(k).catch(() => null);
  return snap;
}
async function thumbOf(url) {
  const img = await loadImage(url), c = makeCanvas(96, 96);
  c.getContext("2d").drawImage(img, 0, 0, 96, 96);
  return c.toDataURL("image/png");
}
/** 지금 캐릭터를 보관함에 저장 (id를 주면 그 칸을 덮어씀) */
export async function saveToLibrary(name, id = null, auto = false) {
  const snap = await snapshotCurrent();
  if (!snap.base || !snap.rig) throw new Error("저장할 캐릭터가 없어요");
  const lib = await listLibrary();
  id = id || "c" + Date.now().toString(36);
  await idbSet("lib:" + id, snap);
  const item = { id, name: name || `캐릭터 ${lib.length + 1}`, thumb: await thumbOf(snap.base), saved: Date.now(), ...(auto ? { auto: true } : {}) };
  const i = lib.findIndex(x => x.id === id);
  if (i >= 0) lib[i] = item; else lib.push(item);
  // 보관함 정리: 자동으로 저장된 것은 최근 5개만 (같이 띄운 친구는 남김)
  const autos = lib.filter(x => x.auto && !getBuddies().includes(x.id)).sort((a, b) => b.saved - a.saved).slice(5);
  for (const old of autos) { lib.splice(lib.indexOf(old), 1); await idbDel("lib:" + old.id); }
  await idbSet("library", lib);
  localStorage.setItem(CUR_KEY, id);
  channel.postMessage({ type: "lib-changed", id });   // 이 캐릭터를 띄워 둔 친구 창이 새 모습으로 바뀌게
  return item;
}
async function applySnapshot(snap) {
  for (const k of CHAR_KEYS) { if (snap[k]) await idbSet(k, snap[k]); else await idbDel(k); }
  localStorage.setItem(RIG_KEY, JSON.stringify(snap.rig));
  channel.postMessage({ type: "character" });
}
export async function loadFromLibrary(id) {
  const snap = await idbGet("lib:" + id);
  if (!snap) throw new Error("저장된 캐릭터를 찾지 못했어요");
  const kept = id === currentLibraryId() ? null : await preserveCurrent();
  await applySnapshot(snap);
  localStorage.setItem(CUR_KEY, id);
  return kept;   // 자동으로 저장해 둔 칸(없으면 null)
}
export async function deleteFromLibrary(id) {
  await idbDel("lib:" + id);
  if (currentLibraryId() === id) localStorage.removeItem(CUR_KEY);
  if (getBuddies().includes(id)) setBuddies(getBuddies().filter(x => x !== id));
  await idbSet("library", (await listLibrary()).filter(x => x.id !== id));
}
export async function renameInLibrary(id, name) {
  const lib = await listLibrary(), it = lib.find(x => x.id === id);
  if (it) { it.name = name; delete it.auto; await idbSet("library", lib); }   // 이름을 붙이면 자동 정리 대상에서 빠짐
}
/** 보관함 캐릭터를 바로 읽기 (같이 띄운 친구용) */
export async function loadLibraryCharacter(id) {
  const snap = await idbGet("lib:" + id).catch(() => null);
  if (!snap?.base || !snap.rig) return null;
  try {
    const img = await loadImage(snap.base), base = makeCanvas(CANVAS, CANVAS);
    base.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0);
    return { base, rig: snap.rig };
  } catch { return null; }
}
// ── 같이 띄우는 친구들 (보관함 캐릭터를 창 하나씩 더 띄움) ──
const BUD_KEY = "deskmate.buddies";
export const MAX_BUDDIES = 4;
export function getBuddies() { try { const v = JSON.parse(localStorage.getItem(BUD_KEY) || "[]"); return Array.isArray(v) ? v.filter(x => typeof x === "string") : []; } catch { return []; } }
export function setBuddies(list) {
  list = [...new Set(list)].slice(0, MAX_BUDDIES);
  localStorage.setItem(BUD_KEY, JSON.stringify(list));
  channel.postMessage({ type: "buddies", list });
  return list;
}
/** 캐릭터 파일(.coffeemate = JSON) 만들기: 보관함 id 또는 지금 캐릭터 */
export async function exportCharacter(id = null, name = "캐릭터") {
  const snap = id ? await idbGet("lib:" + id) : await snapshotCurrent();
  if (!snap?.base) throw new Error("내보낼 캐릭터가 없어요");
  return new Blob([JSON.stringify({ app: "CoffeeMate", version: 1, name, ...snap })], { type: "application/json" });
}
/** 캐릭터 파일 불러오기 → 지금 캐릭터로 쓰고 보관함에도 추가 */
export async function importCharacterFile(file) {
  if (file.size > 80e6) throw new Error("파일이 너무 커요");
  let data; try { data = JSON.parse(await file.text()); } catch { throw new Error("CoffeeMate 캐릭터 파일이 아니에요"); }
  // 남이 준 파일일 수 있으니 내용 확인: 그림은 파일 안에 든 PNG만(바깥 주소 금지), 관절은 숫자만
  if (data?.app !== "CoffeeMate" || !isPng(data.base) || !validRig(data.rig)) throw new Error("CoffeeMate 캐릭터 파일이 아니거나 손상됐어요");
  const snap = { rig: data.rig }; for (const k of CHAR_KEYS) snap[k] = isPng(data[k]) ? data[k] : null;
  await loadImage(snap.base);   // 그림이 실제로 열리는지
  await preserveCurrent();
  await applySnapshot(snap);
  localStorage.removeItem(CUR_KEY);
  return saveToLibrary(String(data.name || file.name.replace(/\.[^.]+$/, "")).slice(0, 30));
}

/** 저장된 캐릭터 → { base: 512 캔버스, rig } 또는 null */
export async function loadCharacter() {
  const url = await idbGet("base").catch(() => null);
  const rigTxt = localStorage.getItem(RIG_KEY);
  if (!url || !rigTxt) return null;
  try {
    const img = await loadImage(url);
    const base = makeCanvas(CANVAS, CANVAS);
    base.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0);
    return { base, rig: JSON.parse(rigTxt) };
  } catch { return null; }
}

// ── 운영체제 ("mac" | "linux" | "windows") ──
export const OS = /Mac/.test(navigator.userAgent) ? "mac" : /Linux|X11/.test(navigator.userAgent) ? "linux" : "windows";
// 리눅스(WebKitGTK 2.50): 2D 캔버스 가속과 WebGL이 부딪쳐서, 켤 때마다 셋 중 한 번꼴로 캐릭터가 빈 그림이 됨.
// 2D 캔버스를 전부 CPU 방식으로 만들면 안 생김 (작은 창이라 느려지지 않음)
if (OS === "linux") {
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, opt) {
    return getContext.call(this, type, type === "2d" ? { ...opt, willReadFrequently: true } : opt);
  };
}
// ── Tauri 연결 (브라우저에서 열면 없음) ──
export const tauri = window.__TAURI__ || null;
export const currentWindow = () => tauri?.window?.getCurrentWindow?.() || null;
export async function invoke(cmd, args) {
  if (!tauri?.core) return null;
  return tauri.core.invoke(cmd, args);
}
