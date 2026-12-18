// 화면에 떠 있는 캐릭터 창
import { Puppet, POSE_KEYS, POSE_LABEL } from "./engine.js";
import { loadConfig, updateConfig, loadCharacter, channel, tauri, currentWindow, invoke } from "./store.js";
import { workStatus as baseStatus, COMMENTS, pickPose, pick, todayEnd, fmtOffset } from "./status.js";

const ONBOARD = "우클릭해서 설정에서 원하는 캐릭터를\n넣고 설정을 해주세요";
const BUBBLE_ROOM = 92, TAG_ROOM = 40;
const $ = id => document.getElementById(id);
const root = $("root"), cv = $("cv"), bubble = $("bubble"), tagText = $("tagText"), tag = $("tag"), barFill = document.querySelector("#bar i");

let cfg = loadConfig();
let puppet = null, ctx = cv.getContext("2d");
let state = null, bubbleUntil = 0, comment = "", hover = false;
let poseTimer = null, dirty = true, lastDraw = 0;
let updatingText = "";
// 퇴근 시간 조정: 이번 실행 동안만 (설정에 저장하지 않음)
let sessionOffset = 0;
const withOffset = () => ({ ...cfg, _offset: sessionOffset });
const workStatus = c => baseStatus({ ...c, _offset: sessionOffset });   // 업데이트 중이면 말풍선을 이 문구로 고정

// ── 창 크기/배치 ──
function layout() {
  const S = cfg.size;
  const W = Math.max(S + 40, 240), H = BUBBLE_ROOM + S + TAG_ROOM;
  document.documentElement.style.setProperty("--S", S + "px");
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(S * dpr); cv.height = Math.round(S * dpr);
  root.style.opacity = cfg.opacity;
  const w = currentWindow();
  if (w && tauri.dpi) {
    w.setSize(new tauri.dpi.LogicalSize(W, H)).catch(() => {});
    w.setAlwaysOnTop(!!cfg.always_on_top).catch(() => {});
  }
  dirty = true;
}

async function placeFirstTime() {
  const w = currentWindow();
  if (!w || localStorage.getItem("deskmate.placed")) return;
  try {
    const mon = await tauri.window.currentMonitor();
    if (mon) {
      const sf = mon.scaleFactor, S = cfg.size;
      const W = Math.max(S + 40, 240) * sf, H = (BUBBLE_ROOM + S + TAG_ROOM) * sf;
      const x = mon.position.x + mon.size.width - W - 24 * sf, y = mon.position.y + mon.size.height - H - 56 * sf;
      await w.setPosition(new tauri.dpi.PhysicalPosition(Math.round(x), Math.round(y)));
    }
  } catch { /* 기본 위치 유지 */ }
  localStorage.setItem("deskmate.placed", "1");
}

// ── 캐릭터 ──
async function loadPuppet() {
  const ch = await loadCharacter();
  puppet = ch ? new Puppet(ch.base, ch.rig) : null;
  root.classList.toggle("empty", !puppet);
  if (puppet) nextPose(false, true);
  refreshText(true);
  dirty = true;
}

function setPose(key, announce = true, instant = false) {
  if (!puppet) return;
  puppet.setPose(key, performance.now(), instant);
  if (announce) showBubble(pick(COMMENTS[key] || [""]), 6);
  dirty = true;
}
function nextPose(announce = true, instant = false) {
  if (!puppet) return;
  setPose(pickPose(workStatus(cfg).state, puppet.pose), announce, instant);
}
function restartPoseTimer() {
  clearInterval(poseTimer);
  poseTimer = setInterval(() => nextPose(true), Math.max(1, cfg.pose_interval_min) * 60000);
}

// ── 말풍선 / 태그 ──
function showBubble(text = "", seconds = 5) {
  comment = text;
  bubbleUntil = Date.now() + seconds * 1000;
  refreshText();
  setTimeout(refreshText, seconds * 1000 + 60);
}
function refreshText(force = false) {
  if (updatingText) { bubble.textContent = updatingText; bubble.classList.add("show"); return; }
  if (!puppet) { bubble.textContent = ONBOARD; bubble.classList.add("show"); return; }
  const st = workStatus(cfg);
  if (st.state !== state) {
    const old = state; state = st.state;
    if (!force && old !== null) {
      if (st.state === "done") { setPose("celebrate", false); showBubble("", 15); }
      else nextPose(false);
    }
  }
  tagText.textContent = st.tag + (sessionOffset ? " ·" : "");
  $("adjTime").textContent = todayEnd(withOffset());
  $("adjTime").classList.toggle("changed", !!sessionOffset);
  tag.classList.toggle("hot", st.state === "done" || st.state === "almost");
  barFill.parentElement.style.display = st.progress === null || ["done", "off", "before"].includes(st.state) ? "none" : "";
  barFill.style.width = `${Math.round((st.progress || 0) * 100)}%`;
  const showing = cfg.bubble_always || hover || Date.now() < bubbleUntil;
  let text = st.bubble;
  if (comment && Date.now() < bubbleUntil && !["done", "off"].includes(st.state)) text = `${comment}\n${st.bubble.split("\n").pop()}`;
  bubble.textContent = text;
  bubble.classList.toggle("show", !!showing);
}

function setOffset(min) {
  sessionOffset = Math.max(-12 * 60, Math.min(12 * 60, min));
  channel.postMessage({ type: "offset", min: sessionOffset });   // 설정 창 '지금 상태'에 표시
  refreshText(true);
}

// ── 오늘 퇴근 시간 조절 (태그에 마우스를 올리면) ──
tag.addEventListener("mouseenter", () => { if (puppet) { tag.classList.add("adjusting"); refreshText(); } });
tag.addEventListener("mouseleave", () => tag.classList.remove("adjusting"));
for (const b of document.querySelectorAll("#adj button")) {
  b.addEventListener("mousedown", e => e.stopPropagation());   // 드래그·한마디로 처리하지 않게
  b.addEventListener("mouseup", e => e.stopPropagation());
  b.addEventListener("dblclick", e => e.stopPropagation());
  b.addEventListener("click", e => {
    e.stopPropagation();
    setOffset(sessionOffset + Number(b.dataset.d));
    showBubble(sessionOffset ? `이번만 퇴근 ${todayEnd(withOffset())} (${fmtOffset(sessionOffset)})` : `퇴근 ${todayEnd(withOffset())} (원래대로)`, 4);
  });
}

// ── 그리기 루프 (30fps, 움직임 끄면 변화 있을 때만) ──
function frame(now) {
  requestAnimationFrame(frame);
  if (!puppet) return;
  const moving = cfg.motion || puppet.transitioning(now);
  if (!moving && !dirty) return;
  if (now - lastDraw < 33) return;
  lastDraw = now; dirty = false;
  puppet.draw(ctx, cfg.size, window.devicePixelRatio || 1, now, now / 1000, cfg.motion);
}

// ── 마우스: 드래그 이동 / 클릭 한마디 / 더블클릭 포즈 / 우클릭 메뉴 ──
let down = null;
window.addEventListener("mousedown", e => { if (e.button === 0) down = { x: e.screenX, y: e.screenY, moved: false }; });
window.addEventListener("mousemove", e => {
  if (!down || down.moved || !(e.buttons & 1)) return;
  if (Math.hypot(e.screenX - down.x, e.screenY - down.y) > 4) {
    down.moved = true;
    if (!cfg.locked) currentWindow()?.startDragging().catch(() => {});
  }
});
window.addEventListener("mouseup", e => {
  if (e.button === 0 && down && !down.moved && puppet) showBubble(pick(COMMENTS[puppet.pose] || [""]), 5);
  down = null;
});
window.addEventListener("dblclick", () => nextPose(true));
root.addEventListener("mouseenter", () => { hover = true; refreshText(); });
root.addEventListener("mouseleave", () => { hover = false; refreshText(); });
window.addEventListener("contextmenu", e => { e.preventDefault(); showMenu(e); });

function openSettings() {
  if (tauri) invoke("open_settings");
  else window.open("settings.html", "settings", "width=900,height=700");
}
function toggle(key) { cfg = updateConfig(c => { c[key] = !c[key]; }); applyConfig(); }

async function showMenu(e) {
  const entries = [
    { text: "설정…", action: openSettings },
    ...(puppet ? [{ sub: "포즈 바꾸기", items: POSE_KEYS.map(k => ({ text: POSE_LABEL[k], checked: puppet.pose === k, action: () => setPose(k) })) }] : []),
    { sep: true },
    { text: "움직임", checked: cfg.motion, action: () => toggle("motion") },
    { text: "말풍선 항상 표시", checked: cfg.bubble_always, action: () => toggle("bubble_always") },
    { text: "위치 잠금", checked: cfg.locked, action: () => toggle("locked") },
    { text: "항상 위에 표시", checked: cfg.always_on_top, action: () => toggle("always_on_top") },
    { sep: true },
    ...(tauri ? [{ text: `업데이트 확인 (v${appVersion})`, action: async () => { showBubble("새 버전 확인 중…", 20); showBubble(await invoke("check_update"), 6); } }] : []),
    { text: "종료", action: () => tauri ? invoke("quit_app") : window.close() },
  ];
  if (tauri?.menu) {
    const { Menu, MenuItem, CheckMenuItem, Submenu, PredefinedMenuItem } = tauri.menu;
    const build = async it => it.sep ? PredefinedMenuItem.new({ item: "Separator" })
      : it.sub ? Submenu.new({ text: it.sub, items: await Promise.all(it.items.map(build)) })
      : it.checked !== undefined ? CheckMenuItem.new({ text: it.text, checked: it.checked, action: it.action })
      : MenuItem.new({ text: it.text, action: it.action });
    const menu = await Menu.new({ items: await Promise.all(entries.map(build)) });
    await menu.popup();
    return;
  }
  // 브라우저 미리보기용 간단 메뉴
  const m = $("fallbackMenu");
  m.innerHTML = "";
  const flat = entries.flatMap(it => it.sub ? it.items.map(s => ({ ...s, text: "· " + s.text })) : [it]);
  for (const it of flat) {
    if (it.sep) continue;
    const d = document.createElement("div");
    d.textContent = (it.checked ? "✓ " : "") + it.text;
    d.onclick = () => { m.style.display = "none"; it.action(); };
    m.appendChild(d);
  }
  m.style.left = Math.min(e.clientX, innerWidth - 170) + "px"; m.style.top = Math.max(0, Math.min(e.clientY, innerHeight - m.childElementCount * 30)) + "px";
  m.style.display = "block";
  setTimeout(() => addEventListener("click", () => (m.style.display = "none"), { once: true }), 0);
}

// ── 설정/캐릭터 변경 알림 ──
function applyConfig() {
  cfg = loadConfig();
  layout(); restartPoseTimer(); refreshText();
}
channel.onmessage = ev => {
  if (ev.data?.type === "config") applyConfig();
  if (ev.data?.type === "character") loadPuppet().then(() => showBubble("새 캐릭터 준비 완료!", 6));
  if (ev.data?.type === "pose" && puppet) setPose(ev.data.pose);
  if (ev.data?.type === "offset?") channel.postMessage({ type: "offset", min: sessionOffset });
  if (ev.data?.type === "offset-set") setOffset(ev.data.min || 0);
};

// ── 자동 업데이트 알림 (Rust → 말풍선) ──
let appVersion = "";
if (tauri) {
  tauri.event?.listen("update-status", ev => showBubble(String(ev.payload), 15)).catch(() => {});
  tauri.event?.listen("update-busy", ev => {
    updatingText = ev.payload?.busy ? String(ev.payload.text || "업데이트 중이에요…") : "";
    refreshText();
  }).catch(() => {});
  const info = await invoke("app_info").catch(() => null);
  appVersion = info?.version || "";
  if (info?.updated) setTimeout(() => showBubble(`업데이트 완료! v${appVersion}`, 8), 1500);
}

// ── 시작 ──
layout();
await placeFirstTime();
await loadPuppet();
restartPoseTimer();
setInterval(refreshText, 15000);
requestAnimationFrame(frame);

