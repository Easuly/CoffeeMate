// 화면에 떠 있는 캐릭터 창
import { Puppet, POSE_KEYS, POSE_LABEL } from "./engine.js";
import { loadConfig, updateConfig, loadCharacter, channel, tauri, currentWindow, invoke, listLibrary, loadFromLibrary, loadLibraryCharacter, getBuddies, setBuddies, OS } from "./store.js";
import { workStatus as baseStatus, COMMENTS, pickPose, pick, todayEnd, fmtOffset } from "./status.js";
import { applyBubbleStyle, BUBBLE_ANIM_CSS } from "./bubblestyle.js";
document.head.appendChild(Object.assign(document.createElement("style"), { textContent: BUBBLE_ANIM_CSS }));

const ONBOARD = "우클릭해서 설정에서 원하는 캐릭터를\n넣고 설정을 해주세요";
const BUBBLE_ROOM = 92, TAG_ROOM = 40;
const $ = id => document.getElementById(id);
const root = $("root"), cv = $("cv"), bubble = $("bubble"), tagText = $("tagText"), tag = $("tag"), barFill = document.querySelector("#bar i");

// 친구 창이면 보관함의 어느 캐릭터인지 (창 이름 buddy-<id>, 브라우저 미리보기는 ?buddy=<id>)
const winLabel = (() => { try { return currentWindow()?.label || ""; } catch { return ""; } })();
const buddyId = winLabel.startsWith("buddy-") ? winLabel.slice(6) : new URLSearchParams(location.search).get("buddy");
let PL = [];
let cfg = loadConfig();
let puppet = null, ctx = cv.getContext("2d");
let state = null, bubbleUntil = 0, comment = "", hover = false;
let poseTimer = null, dirty = true, lastDraw = 0;
let updatingText = "";   // 업데이트 중이면 말풍선을 이 문구로 고정
// 퇴근 시간 조정: 이번 실행 동안만 (설정에 저장하지 않음)
let sessionOffset = 0;
const withOffset = () => ({ ...cfg, _offset: sessionOffset });
// 근무 기능을 끄면 시간·퇴근 관련은 전부 없음 (그냥 데스크 친구)
const workStatus = c => buddyId || c.work_enabled === false ? { state: "free", tag: "", bubble: "", progress: null } : baseStatus({ ...c, _offset: sessionOffset });
let poseLine = "";   // 지금 포즈의 한마디 (포즈 바뀔 때 한 번 고름 → 호버할 때마다 바뀌지 않게)

// ── 창 크기/배치 ──
function layout() {
  const S = cfg.size;
  const W = Math.max(S + 40, 240), H = BUBBLE_ROOM + S + TAG_ROOM;
  document.documentElement.style.setProperty("--S", S + "px");
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(S * dpr); cv.height = Math.round(S * dpr);
  root.style.opacity = cfg.opacity;
  applyBubbleStyle(bubble, cfg);
  const w = currentWindow();
  if (w && tauri.dpi) {
    w.setSize(new tauri.dpi.LogicalSize(W, H)).catch(() => {});
    w.setAlwaysOnTop(!!cfg.always_on_top).catch(() => {});
  }
  dirty = true;
}

async function placeFirstTime() {
  const w = currentWindow();
  if (!w) return;
  // 저장된 위치가 화면 밖(모니터 분리 등)이면 다시 오른쪽 아래로
  const placedKey = buddyId ? "deskmate.placed." + buddyId : "deskmate.placed";
  if (localStorage.getItem(placedKey)) {
    try {
      const [pos, mons] = await Promise.all([w.outerPosition(), tauri.window.availableMonitors()]);
      const inside = mons.some(m => pos.x >= m.position.x - 50 && pos.y >= m.position.y - 50 &&
        pos.x < m.position.x + m.size.width - 50 && pos.y < m.position.y + m.size.height - 50);
      if (inside || !mons.length) return;
    } catch { return; }
  }
  try {
    const mon = await tauri.window.currentMonitor();
    if (mon) {
      const sf = mon.scaleFactor, S = cfg.size;
      const W = Math.max(S + 40, 240) * sf, H = (BUBBLE_ROOM + S + TAG_ROOM) * sf;
      const nth = buddyId ? Math.max(0, getBuddies().indexOf(buddyId)) + 1 : 0;   // 친구는 왼쪽으로 한 칸씩
      const x = Math.max(mon.position.x, mon.position.x + mon.size.width - W - 24 * sf - nth * (W * 0.8));
      // 맥·리눅스는 Dock/패널 크기가 제각각이라 그걸 뺀 영역의 바닥에 맞춤
      const wa = OS !== "windows" && mon.workArea;
      const y = wa ? wa.position.y + wa.size.height - H - 8 * sf : mon.position.y + mon.size.height - H - 56 * sf;
      await w.setPosition(new tauri.dpi.PhysicalPosition(Math.round(x), Math.round(y)));
    }
  } catch { /* 기본 위치 유지 */ }
  localStorage.setItem(placedKey, "1");
}

// ── 캐릭터 ──
async function loadPuppet() {
  const ch = buddyId ? await loadLibraryCharacter(buddyId) : await loadCharacter();
  if (buddyId && !ch) { closeSelf(); return; }   // 보관함에서 지워진 친구
  puppet?.dispose();   // 예전 캐릭터의 그래픽 메모리 반납
  puppet = ch ? new Puppet(ch.base, ch.rig) : null;
  poseLine = "";
  globalThis.__cmPuppet = puppet;   // 진단용
  root.classList.toggle("empty", !puppet);
  if (puppet) nextPose(false, true);
  refreshText(true);
  dirty = true;
}

/** 포즈별 한마디 (설정에서 직접 쓴 문구가 있으면 그것) */
const commentFor = key => { const own = cfg.comments?.[key]; return pick(own && own.length ? own : COMMENTS[key] || [""]); };
const bubbleSec = () => Math.max(2, Number(cfg.bubble_seconds) || 6);

function setPose(key, announce = true, instant = false) {
  if (!puppet) return;
  puppet.setPose(key, performance.now(), instant);
  poseLine = commentFor(key);
  if (announce && cfg.bubble_on_pose !== false) showBubble(poseLine, bubbleSec());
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
let forceUntil = 0;   // 알림은 말풍선을 꺼 놨어도 보임
function showBubble(text = "", seconds = 5, force = false) {
  comment = text;
  bubbleUntil = Date.now() + seconds * 1000;
  if (force) forceUntil = bubbleUntil;
  if (text && cfg.motion) puppet?.talk(Math.min(seconds, 2.2) * 1000);   // 말할 때 입 오물오물
  refreshText();
  setTimeout(refreshText, seconds * 1000 + 60);
}
function refreshText(force = false) {
  // 퇴근 시간 표시 끄기 / 근무 기능 꺼짐 (캐릭터가 아직 없을 때도 적용)
  tag.style.display = buddyId || cfg.show_tag === false || cfg.work_enabled === false ? "none" : "";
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
  tagText.textContent = st.tag;
  tagText.classList.toggle("changed", !!sessionOffset);   // 시간을 바꾼 동안엔 노란 글씨
  $("adjTime").textContent = todayEnd(withOffset());
  $("adjTime").classList.toggle("changed", !!sessionOffset);
  tag.classList.toggle("hot", st.state === "done" || st.state === "almost");
  barFill.parentElement.style.display = st.progress === null || ["done", "off", "before"].includes(st.state) ? "none" : "";
  barFill.style.width = `${Math.round((st.progress || 0) * 100)}%`;
  const showing = Date.now() < forceUntil || (cfg.bubble_enabled !== false &&
    (cfg.bubble_always || (hover && cfg.bubble_on_hover !== false) || Date.now() < bubbleUntil));
  const showTime = cfg.bubble_show_time !== false;
  // 시간 끄기: 상태 문구에서 '…까지 …' 줄을 빼고, 남는 게 없으면 지금 포즈 한마디
  // 평소엔 '내 한마디(사용자 문구) + 남은 시간 한 줄', 퇴근·쉬는 날 같은 특별한 때는 그 안내를 같이
  if (!poseLine) poseLine = commentFor(puppet.pose);
  const timeLine = st.bubble ? st.bubble.split("\n").find(l => l.includes("까지") || l.includes("전!")) || "" : "";
  const special = ["done", "off", "almost", "lunch", "before"].includes(st.state) ? st.bubble.split("\n")[0] : "";
  const line = comment && Date.now() < bubbleUntil ? comment : poseLine;
  let text;
  if (st.state === "free") text = line;
  else if (st.state === "done" || st.state === "off") text = `${line}\n${special}`;
  else text = [special && special !== timeLine ? special : "", line, showTime ? timeLine : ""].filter(Boolean).join("\n");
  bubble.textContent = text;
  bubble.classList.toggle("show", !!showing);
}

function setOffset(min) {
  sessionOffset = Math.max(-12 * 60, Math.min(12 * 60, min));
  channel.postMessage({ type: "offset", min: sessionOffset });   // 설정 창 '지금 상태'에 표시
  refreshText(true);
}

// ── 오늘 퇴근 시간 조절 (태그에 마우스를 올리면) ──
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
// 화면 갱신 신호(rAF)가 멈춰도(창이 가려졌다고 브라우저가 쉬게 할 때) 타이머로 계속 그림
let lastRaf = 0;
function rafLoop(now) { lastRaf = performance.now(); requestAnimationFrame(rafLoop); frame(now); }
setInterval(() => { if (performance.now() - lastRaf > 180) { try { frame(performance.now()); } catch (e) { console.warn(e); } } }, 50);
function frame(now) {
  if (!puppet) return;
  const moving = cfg.motion || puppet.transitioning(now) || puppet.busy();
  const dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(cfg.size * dpr)) { cv.width = cv.height = Math.round(cfg.size * dpr); dirty = true; }
  if (!moving && !dirty) return;
  if (now - lastDraw < 33) return;
  lastDraw = now; dirty = false;
  puppet.draw(ctx, cfg.size, window.devicePixelRatio || 1, now, now / 1000, cfg.motion);
}

// ── 마우스: 드래그 이동 / 클릭 한마디 / 더블클릭 포즈 / 우클릭 메뉴 ──
let down = null;
// 볼·배는 잡아당기기, 귀·꼬리·머리는 톡 건드리면 반응
const TOUCH_TALK = {
  cheek: ["말랑말랑…", "볼 늘어나요!", "으에에", "그만 당겨요~"],
  belly: ["간지러워요!", "배 찌르지 마요 ㅋㅋ", "꾹!", "점심 먹어서 빵빵해요"],
  ear: ["귀 간지러워요", "쫑긋!", "잘 듣고 있어요"],
  tail: ["살랑살랑~", "꼬리는 왜요?", "신난다!"],
  head: ["쓰담쓰담?", "헤헤", "오늘도 고생 많아요"],
};
const talk = k => { if (cfg.bubble_enabled !== false && Math.random() < 0.6) { const a = TOUCH_TALK[k]; showBubble(a[(Math.random() * a.length) | 0], 3); } };
function canvasXY(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cfg.size / r.width, (e.clientY - r.top) * cfg.size / r.height]; }
let squish = null;
window.addEventListener("mousedown", e => {
  if (e.button !== 0) return;
  down = { x: e.screenX, y: e.screenY, moved: false, t: performance.now() };
  if (puppet && zone === "char" && cfg.touch !== false) {
    const h = puppet.pick(...canvasXY(e));
    down.hit = h;
    if (h && (h.zone === "cheek" || h.zone === "belly")) { squish = puppet.grab(h); dirty = true; }
  }
});
window.addEventListener("mousemove", e => {
  if (down && !(e.buttons & 1)) { endSquish(false); down = null; return; }   // 버튼을 뗀 걸 놓쳤으면 정리
  if (squish) {   // 볼·배를 잡은 동안엔 창을 끌지 않고 늘림
    puppet.dragTo(squish, ...canvasXY(e));
    if (Math.hypot(e.screenX - down.x, e.screenY - down.y) > 4) down.stretched = true;
    return;
  }
  if (!down || down.moved) return;
  if (Math.hypot(e.screenX - down.x, e.screenY - down.y) > 4) {
    down.moved = true;
    // 창 끌기는 운영체제가 맡아서 끝나도 mouseup이 안 올 수 있음 → 끝나면 직접 정리
    if (!cfg.locked) currentWindow()?.startDragging().catch(() => {}).finally(() => { down = null; });
  }
});
function endSquish(click) {
  if (!squish) return;
  puppet.release(squish, click); squish = null;
}
window.addEventListener("mouseup", e => {
  if (e.button === 0 && down && !down.moved && puppet && zone === "char") {
    const h = down.hit;
    if (squish) { const click = !down.stretched; endSquish(click); talk(h.zone); }
    else if (h?.zone === "ear") { puppet.flickEar(h.side); talk("ear"); }
    else if (h?.zone === "tail") { puppet.wagTail(); talk("tail"); }
    else if (h?.zone === "head" && cfg.touch !== false) { puppet.bop(); talk("head"); }
    else showBubble(commentFor(puppet.pose), bubbleSec());
  }
  endSquish(false);
  down = null;
});
window.addEventListener("dblclick", () => { if (zone === "char") nextPose(true); });

// ── 반응 범위: 캐릭터 그림·태그·말풍선 위에서만 (빈 곳은 클릭이 뒤 창으로 통과) ──
let hit = false, ignoring = false;
function hitTest(x, y) {   // 창 안 CSS 좌표 → 반응 구역 이름 또는 ""
  if (!puppet) return pointIn($("stage"), x, y) || pointIn(bubble, x, y) ? "char" : "";
  if (cfg.show_tag !== false && pointIn(tag, x, y)) return "tag";
  if (bubble.classList.contains("show") && pointIn(bubble, x, y)) return "bubble";
  const r = cv.getBoundingClientRect();
  if (x < r.left || y < r.top || x >= r.right || y >= r.bottom) return "";
  const dpr = cv.width / r.width, px = Math.floor((x - r.left) * dpr), py = Math.floor((y - r.top) * dpr);
  // 손가락 끝 정도 여유: 주변 몇 픽셀 중 하나라도 그림이면 캐릭터 위로 봄
  const pad = Math.round(4 * dpr);
  const d = ctx.getImageData(Math.max(0, px - pad), Math.max(0, py - pad), pad * 2 + 1, pad * 2 + 1).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 24) return "char";
  return "";
}
function pointIn(el, x, y) { const r = el.getBoundingClientRect(); return r.width > 0 && x >= r.left && x < r.right && y >= r.top && y < r.bottom; }
let zone = "";   // "char" | "tag" | "bubble" | ""
function setHit(v, z = "") {
  if (v === hit && z === zone) return;
  hit = v; zone = v ? z : "";
  hover = zone === "char" || zone === "bubble";   // 태그 위에서는 말풍선을 띄우지 않음
  if (zone === "tag" && puppet) tag.classList.add("adjusting"); else tag.classList.remove("adjusting");
  refreshText();
}
if (tauri && OS === "linux") {
  // 리눅스: 캐릭터·태그·말풍선 모양만 마우스를 받게 창 모양을 정해 둠 → 그 위에서만 마우스 이벤트가 옴
  let sent = "";
  const small = document.createElement("canvas"), sg = small.getContext("2d", { willReadFrequently: true }), CELL = 5;
  const rectOf = (el, pad = 0) => { const r = el.getBoundingClientRect(); return r.width ? [Math.floor(r.left - pad), Math.floor(r.top - pad), Math.ceil(r.width + pad * 2), Math.ceil(r.height + pad * 2)] : null; };
  const region = () => {
    if (down || updatingText) return [[0, 0, innerWidth, innerHeight]];   // 잡아당기는 동안엔 창 전체
    if (!puppet) return [rectOf($("stage")), rectOf(bubble)].filter(Boolean);
    const out = [];
    if (tag.style.display !== "none") out.push(rectOf(tag, 2));
    if (bubble.classList.contains("show")) out.push(rectOf(bubble));
    // 캐릭터: 작게 줄인 그림에서 칠해진 칸을 가로줄 단위로 묶음
    const r = cv.getBoundingClientRect(), n = Math.ceil(r.width / CELL);
    if (small.width !== n) small.width = small.height = n;
    sg.clearRect(0, 0, n, n); sg.drawImage(cv, 0, 0, n, n);
    const d = sg.getImageData(0, 0, n, n).data;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (d[(y * n + x) * 4 + 3] <= 10) continue;
      const x0 = x; while (x < n && d[(y * n + x) * 4 + 3] > 10) x++;
      out.push([Math.floor(r.left + x0 * CELL), Math.floor(r.top + y * CELL), (x - x0) * CELL + 1, CELL + 1]);
    }
    return out.filter(Boolean);
  };
  const sync = () => {
    try {
      const rects = region(), key = JSON.stringify(rects);
      if (key !== sent) { sent = key; invoke("set_hit_region", { rects }).catch(() => { sent = ""; }); }
    } catch { /* 다음 번에 다시 */ }
    setTimeout(sync, hit || down ? 80 : 250);
  };
  sync();
  addEventListener("mousemove", e => { const z = updatingText ? "char" : hitTest(e.clientX, e.clientY); setHit(!!z, z); });
} else if (tauri) {
  // 창이 클릭을 무시하는 동안엔 마우스 이벤트가 안 오므로, 커서 위치를 직접 확인
  const win = currentWindow();
  // 맥은 커서 위치를 주 모니터 배율로, 창 위치를 그 창이 있는 모니터 배율로 알려줌 (레티나 + 외장 모니터면 서로 다름)
  let mainSf = 0, mainAt = -1e9;
  const cursorScale = async sf => {
    if (OS !== "mac") return sf;
    if (performance.now() - mainAt > 5000) { mainAt = performance.now(); mainSf = (await tauri.window.primaryMonitor())?.scaleFactor || sf; }
    return mainSf || sf;
  };
  const poll = async () => {
    try {
      const [cur, pos, sf] = await Promise.all([tauri.window.cursorPosition(), win.outerPosition(), win.scaleFactor()]);
      const csf = await cursorScale(sf), x = cur.x / csf - pos.x / sf, y = cur.y / csf - pos.y / sf;
      const inside = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight;
      const z = inside && !updatingText ? hitTest(x, y) : (updatingText && inside ? "char" : "");
      // 눌린 상태가 남아 있어도 커서가 창 밖에 오래 있으면 끝난 것으로 봄 (호버가 안 닫히던 문제)
      if (down && !inside && performance.now() - down.t > 400) { endSquish(false); down = null; }
      const dragging = down && down.moved;
      setHit(!!z || !!dragging, z || (dragging ? zone : ""));
      const ignore = !(z || dragging || down);
      if (ignore !== ignoring) { ignoring = ignore; (PL.push("ignore "+ignore+" z="+z+" cur="+cur.x+","+cur.y+" pos="+pos.x+","+pos.y+" sf="+sf+"/"+csf),win.setIgnoreCursorEvents(ignore)).catch(() => {}); }
    } catch { /* 다음 번에 다시 */ }
    setTimeout(poll, hit ? 60 : 90);
  };
  poll();
} else {
  addEventListener("mousemove", e => { const z = hitTest(e.clientX, e.clientY); setHit(!!z, z); });
}
document.documentElement.addEventListener("mouseleave", () => { if (!down) setHit(false); });
addEventListener("blur", () => { endSquish(false); down = null; });
window.addEventListener("contextmenu", e => { e.preventDefault(); if (hit || !puppet) showMenu(e); });

function openSettings() {
  if (tauri) invoke("open_settings");
  else window.open("settings.html", "settings", "width=900,height=700");
}
function setSize(v) { cfg = updateConfig(c => { c.size = Math.max(80, Math.min(400, Math.round(v))); }); applyConfig(); }
// Ctrl + 휠: 캐릭터 위에서 크기 바로 조절
window.addEventListener("wheel", e => {
  if (!(e.ctrlKey || e.metaKey) || !(zone === "char" || zone === "tag")) return;
  e.preventDefault();
  setSize((cfg.size || 150) + (e.deltaY < 0 ? 10 : -10));
  showBubble(`크기 ${cfg.size}`, 1.2);
}, { passive: false });
function toggle(key) { cfg = updateConfig(c => { c[key] = !c[key]; }); applyConfig(); }

function closeSelf() {   // 친구 창 닫기 + 목록에서 빼기
  if (!buddyId) return;
  if (getBuddies().includes(buddyId)) setBuddies(getBuddies().filter(x => x !== buddyId));
  if (tauri) invoke("close_buddy", { id: buddyId }); else window.close();
}
async function showMenu(e) {
  const lib = await listLibrary().catch(() => []);
  const entries = buddyId ? [
    ...(puppet ? [{ sub: "포즈 바꾸기", items: POSE_KEYS.map(k => ({ text: POSE_LABEL[k], checked: puppet.pose === k, action: () => setPose(k) })) }] : []),
    { text: "설정…", action: openSettings },
    { sep: true },
    { text: "이 친구 그만 띄우기", action: closeSelf },
  ] : [
    { text: "설정…", action: openSettings },
    ...(lib.length > 1 ? [{ sub: "캐릭터 바꾸기", items: lib.map(it => ({ text: it.name, action: async () => { try { await loadFromLibrary(it.id); await loadPuppet(); showBubble(`${it.name}(으)로 바꿨어요!`, 4); } catch {} } })) }] : []),
    ...(puppet ? [{ sub: "포즈 바꾸기", items: POSE_KEYS.map(k => ({ text: POSE_LABEL[k], checked: puppet.pose === k, action: () => setPose(k) })) }] : []),
    { sep: true },
    { text: "퇴근 시간 표시", checked: cfg.show_tag !== false, action: () => { cfg = updateConfig(c => { c.show_tag = c.show_tag === false; }); applyConfig(); } },
    { sub: "캐릭터 크기", items: [["작게", 110], ["보통", 150], ["크게", 200], ["아주 크게", 260], ["최대", 360]].map(([t, v]) => ({ text: `${t} (${v})`, checked: cfg.size === v, action: () => setSize(v) })) },
    { text: "애니메이션 실행", checked: cfg.motion, action: () => toggle("motion") },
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
  if (puppet) poseLine = commentFor(puppet.pose);   // 문구를 바꿨으면 바로 반영
  layout(); restartPoseTimer(); refreshText();
}
function syncBuddies() {   // 메인 창: 목록에 있는 친구 창을 띄움
  if (buddyId || !tauri) return;
  for (const id of getBuddies()) invoke("open_buddy", { id }).then(() => PL.push("buddy ok " + id)).catch(e => PL.push("buddy ERR " + e));
}
channel.onmessage = ev => {
  if (ev.data?.type === "config") applyConfig();
  if (ev.data?.type === "buddies") { if (buddyId) { if (!ev.data.list?.includes(buddyId)) closeSelf(); } else syncBuddies(); }
  if (buddyId && ev.data?.type === "lib-changed" && ev.data.id === buddyId) loadPuppet();   // 덮어쓴 캐릭터 다시 읽기
  if (buddyId) return;   // 아래는 메인 캐릭터만
  if (ev.data?.type === "character") loadPuppet().then(() => showBubble("새 캐릭터 준비 완료!", 6));
  if (ev.data?.type === "pose" && puppet) setPose(ev.data.pose);
  if (ev.data?.type === "remind-test") fireReminder("알림은 이렇게 보여요!", "stretch");
  if (ev.data?.type === "offset?") channel.postMessage({ type: "offset", min: sessionOffset });
  if (ev.data?.type === "offset-set") setOffset(ev.data.min || 0);
};

// ── 자동 업데이트 알림 (Rust → 말풍선) ──
let appVersion = "";
if (tauri && !buddyId) {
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
syncBuddies();
if (buddyId) setTimeout(() => nextPose(false), 1500 + Math.random() * 4000);   // 친구들끼리 포즈가 겹치지 않게
setInterval(refreshText, 15000);

// ── 알림: 물 마시기 · 스트레칭 · 정해둔 시각 (메인 캐릭터만) ──
const remind = { water: Date.now(), stretch: Date.now(), fired: new Set() };
function fireReminder(text, pose) {
  if (!puppet) return;
  if (pose) setPose(pose, false);
  puppet.react.squash.v += 2.2;   // 폴짝
  showBubble("🔔 " + text, 25, true);
}
function checkReminders() {
  if (buddyId || updatingText) return;
  const now = Date.now(), d = new Date();
  if (cfg.remind_water && now - remind.water >= Math.max(5, Number(cfg.remind_water_min) || 60) * 60000) { remind.water = now; fireReminder("물 한 잔 마실 시간이에요!", "coffee"); }
  if (cfg.remind_stretch && now - remind.stretch >= Math.max(5, Number(cfg.remind_stretch_min) || 50) * 60000) { remind.stretch = now; fireReminder("잠깐 일어나서 스트레칭해요!", "stretch"); }
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`, day = d.toDateString();
  for (const line of String(cfg.remind_custom || "").split("\n")) {
    const m = line.trim().match(/^(\d{1,2})[:시]\s*(\d{2})?분?\s+(.+)$/);
    if (!m) continue;
    const t = `${m[1].padStart(2, "0")}:${m[2] || "00"}`, key = day + "|" + line.trim();
    if (t === hm && !remind.fired.has(key)) { remind.fired.add(key); fireReminder(m[3].slice(0, 60)); }
  }
}
setInterval(checkReminders, 15000);
globalThis.__cmRemind = { remind, checkReminders };   // 진단용
requestAnimationFrame(rafLoop);


{
  const p = await import("./probe.js"); PL.forEach(x => p.log.push(x)); PL = p.log;
  if (buddyId) { p.log.push("buddy puppet=" + !!puppet); p.put("probe-buddy.txt"); }
  if (!buddyId) {
    if (!localStorage.getItem("probed")) { localStorage.setItem("probed", "1"); invoke("open_settings"); }
    addEventListener("mousedown", e => p.log.push("mousedown " + zone)); addEventListener("contextmenu", () => p.log.push("ctx"));
    for (const s of [20, 45, 80]) setTimeout(async () => { try { for (const w of await tauri.window.getAllWindows()) { const q = await w.outerPosition(); p.log.push(w.label + " " + q.x + "," + q.y + " vis=" + await w.isVisible().catch(e => e)); } const q = await currentWindow().outerPosition(), f = window.devicePixelRatio; p.log.push("dpr " + f + " buddies=" + getBuddies()); p.log.push("POS " + Math.round(q.x / f + innerWidth / 2) + " " + Math.round(q.y / f + 92 + 25)); } catch (e) { p.log.push("E " + e); } p.log.push("t" + s + " puppet=" + !!puppet + " bubble=" + bubble.textContent.replace(/\n/g, "/")); p.put("probe-mate.txt"); }, s * 1000);
  }
}
