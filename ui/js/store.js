// 설정(localStorage) + 캐릭터 이미지(IndexedDB) 저장, 창끼리 변경 알림(BroadcastChannel)
import { loadImage, makeCanvas, CANVAS } from "./engine.js";

export const DEFAULTS = {
  work_start: "09:00", work_end: "18:00", lunch_start: "12:00", lunch_end: "13:00",
  work_days: [1, 2, 3, 4, 5],          // JS 요일: 0=일 … 6=토
  size: 150, opacity: 1, motion: true, touch: true, show_tag: true, pose_interval_min: 4,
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
  localStorage.removeItem(RIG_KEY);
  channel.postMessage({ type: "character" });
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

// ── Tauri 연결 (브라우저에서 열면 없음) ──
export const tauri = window.__TAURI__ || null;
export const currentWindow = () => tauri?.window?.getCurrentWindow?.() || null;
export async function invoke(cmd, args) {
  if (!tauri?.core) return null;
  return tauri.core.invoke(cmd, args);
}
