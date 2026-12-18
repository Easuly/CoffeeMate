// 설정(localStorage) + 캐릭터 이미지(IndexedDB) 저장, 창끼리 변경 알림(BroadcastChannel)
import { loadImage, makeCanvas, CANVAS } from "./engine.js";

export const DEFAULTS = {
  work_start: "09:00", work_end: "18:00", lunch_start: "12:00", lunch_end: "13:00",
  work_days: [1, 2, 3, 4, 5],          // JS 요일: 0=일 … 6=토
  size: 150, opacity: 1, motion: true, pose_interval_min: 4,
  bubble_always: false, always_on_top: true, locked: false,
  api_key: "", vision_model: "google/gemini-2.5-flash", image_model: "google/gemini-2.5-flash-image",
};
const CFG_KEY = "deskmate.config", RIG_KEY = "deskmate.rig";
export const channel = new BroadcastChannel("deskmate");

export function loadConfig() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(CFG_KEY) || "{}") }; }
  catch { return { ...DEFAULTS }; }
}
export function saveConfig(cfg) {
  localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
  channel.postMessage({ type: "config" });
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
