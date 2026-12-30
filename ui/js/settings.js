// 설정 창
import * as E from "./engine.js";
import { enhanceWithLocalAI, releaseLocalAI } from "./localai.js";
import { saliency, alreadyCut } from "./cutout.js";
import { loadConfig, saveConfig, updateConfig, saveCharacter, saveRig, saveSource, loadSource, saveCanvas, loadCanvas, clearCharacter, loadCharacter, channel, tauri, invoke, listLibrary, saveToLibrary, loadFromLibrary, deleteFromLibrary, renameInLibrary, exportCharacter, importCharacterFile, currentLibraryId, forgetLibraryLink, getBuddies, setBuddies, MAX_BUDDIES, OS } from "./store.js";
import { openMaskEditor } from "./maskeditor.js";
import { BUBBLE_FONTS, BUBBLE_ANIMS, applyBubbleStyle, BUBBLE_ANIM_CSS } from "./bubblestyle.js";
import { workStatus, todayEnd, fmtOffset, COMMENTS } from "./status.js";

const $ = id => document.getElementById(id);
// 말풍선 글씨체·나오는 방식 목록 (설정값을 입력칸에 넣기 전에 채워 둬야 함)
document.head.appendChild(Object.assign(document.createElement("style"), { textContent: BUBBLE_ANIM_CSS }));
for (const [v, label] of BUBBLE_FONTS) $("bubFamily").add(new Option(label, v));
for (const [v, label] of BUBBLE_ANIMS) $("bubAnim").add(new Option(label, v));
for (const opt of $("bubFamily").options) if (opt.value) opt.style.fontFamily = `"${opt.value}"`;
document.body.classList.add("no-acrylic");   // 아크릴 대신 CSS 배경 (창 크기를 바꿔도 깨지지 않게)
let cfg = loadConfig();
let base = null, rig = null, overlay = null, puppet = null, galleryPups = [], previewPup = null;

// ── 탭 ──
for (const b of document.querySelectorAll(".nav")) b.onclick = () => {
  document.querySelectorAll(".nav").forEach(x => x.classList.toggle("on", x === b));
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("on", t.id === "tab-" + b.dataset.tab));
  if (b.dataset.tab === "rig") drawEditor();
};

// ── 설정값 자동 저장 ──
let savedTimer;
function flashSaved() { $("saved").classList.add("show"); clearTimeout(savedTimer); savedTimer = setTimeout(() => $("saved").classList.remove("show"), 1500); }
function commit(key) {
  // 바뀐 값만 최신 설정에 반영 (캐릭터 창 메뉴에서 바꾼 값 등을 덮어쓰지 않게)
  const val = cfg[key];
  cfg = key ? updateConfig(c => { c[key] = val; }) : (saveConfig(cfg), cfg);
  flashSaved(); showLabels(); updateNow();
  if (key && key.startsWith("bubble_")) replayPreview();
}

/** 말풍선 미리보기: 지금 설정으로 한 번 나타나게 */
function replayPreview() {
  const b = $("pvBubble");
  applyBubbleStyle(b, cfg);
  b.classList.remove("show");
  void b.offsetWidth;
  setTimeout(() => b.classList.add("show"), 120);
}
function showLabels() {
  $("sizeVal").textContent = cfg.size + "px"; $("opVal").textContent = Math.round(cfg.opacity * 100) + "%";
  applyBubbleStyle($("pvBubble"), cfg); $("pvBubble").classList.add("show");
  $("bubSecVal").textContent = cfg.bubble_seconds + "초"; $("bubFontVal").textContent = cfg.bubble_font + "px";
}
// 포즈별 한마디 (한 줄에 하나)
for (const k of E.POSE_KEYS) {
  const lab = document.createElement("label");
  const ta = document.createElement("textarea");
  ta.placeholder = COMMENTS[k].join("\n");
  ta.value = (cfg.comments?.[k] || []).join("\n");
  ta.dataset.pose = k;
  // 입력하는 즉시(잠깐 멈추면) 저장 → 창을 바로 닫아도 반영되게
  let tmr = null;
  const save = () => {
    clearTimeout(tmr);
    const lines = ta.value.split("\n").map(s => s.trim()).filter(Boolean).slice(0, 20);
    cfg = updateConfig(c => { c.comments = { ...(c.comments || {}), [k]: lines }; });
    flashSaved();
  };
  ta.addEventListener("input", () => { clearTimeout(tmr); tmr = setTimeout(save, 500); });
  ta.addEventListener("change", save);
  lab.append(E.POSE_LABEL[k], ta);
  $("comments").appendChild(lab);
}
/** 화면의 입력칸을 현재 설정값으로 맞춤 (다른 창에서 바꿨을 때도) */
function syncInputs() {
  for (const el of document.querySelectorAll("[data-cfg]")) {
    if (el === document.activeElement && el.type !== "checkbox") continue;   // 입력 중인 칸은 그대로
    const k = el.dataset.cfg;
    if (el.type === "checkbox") el.checked = !!cfg[k]; else el.value = cfg[k];
  }
  for (const b of document.querySelectorAll("#days .chip")) b.classList.toggle("on", cfg.work_days.includes(Number(b.dataset.d)));
  document.querySelector(".workOnly")?.classList.toggle("off", cfg.work_enabled === false);
}
for (const el of document.querySelectorAll("[data-cfg]")) {
  const k = el.dataset.cfg;
  if (el.type === "checkbox") el.checked = !!cfg[k]; else el.value = cfg[k];
  el.addEventListener(el.type === "range" ? "input" : "change", () => {
    cfg[k] = el.type === "checkbox" ? el.checked : (el.type === "range" || el.type === "number") ? Number(el.value) : el.value.trim();
    if (k === "pose_interval_min") cfg[k] = Math.min(60, Math.max(1, cfg[k] || 4));
    commit(k);
  });
}
const DAY_ORDER = [[1, "월"], [2, "화"], [3, "수"], [4, "목"], [5, "금"], [6, "토"], [0, "일"]];
for (const [d, label] of DAY_ORDER) {
  const b = document.createElement("button");
  b.className = "chip" + (cfg.work_days.includes(d) ? " on" : ""); b.textContent = label; b.dataset.d = d;
  b.onclick = () => {
    cfg.work_days = cfg.work_days.includes(d) ? cfg.work_days.filter(x => x !== d) : [...cfg.work_days, d];
    commit("work_days"); syncInputs();
  };
  $("days").appendChild(b);
}
let sessionOffset = 0;   // 캐릭터 창이 알려주는 이번 실행 동안의 조정값
function updateNow() {
  const c = { ...cfg, _offset: sessionOffset };
  $("nowStatus").textContent = cfg.work_enabled === false ? "근무 시간 기능이 꺼져 있어요" : workStatus(c).bubble;
  $("offRow").hidden = !sessionOffset;
  if (sessionOffset) $("offText").textContent = `이번 실행 동안만 퇴근 ${todayEnd(c)} (기본 ${cfg.work_end}보다 ${fmtOffset(sessionOffset)})`;
}
$("btnOffReset").onclick = () => channel.postMessage({ type: "offset-set", min: 0 });
showLabels(); updateNow(); setInterval(updateNow, 10000);

// 그림을 넣은 뒤: '부위 인식' 탭을 반짝이게 해서 다듬는 곳을 알려줌. 누르면 스르륵 사라짐
function showRigHint() {
  const nav = document.querySelector('.nav[data-tab="rig"]');
  if (!nav || nav.classList.contains("hint")) return;
  nav.classList.remove("hintOut"); nav.classList.add("hint");
  const tip = Object.assign(document.createElement("span"), { className: "hintTip", textContent: "여기서 인식을 다듬어요" });
  nav.appendChild(tip);
  nav.addEventListener("click", () => {
    nav.classList.add("hintOut"); nav.classList.remove("hint");
    setTimeout(() => { tip.remove(); nav.classList.remove("hintOut"); }, 700);
  }, { once: true });
}
// ── 캐릭터 가져오기 ──
const busy = (on, text = "처리 중…") => { $("busy").classList.toggle("on", on); $("busyText").textContent = text; };
const step = (name, st) => { const el = document.querySelector(`[data-step="${name}"]`); el.className = st || ""; };
const tick = () => new Promise(r => setTimeout(r, 30));   // 화면 갱신할 틈

/** 배경 제거: 로컬 AI로 주인공 위치를 먼저 찾고(실패하면 색 기준만), 가장자리는 색·선으로 정밀하게 */
let cutHow = "";   // 마지막 배경 제거가 어떤 방식으로 됐는지 (상태 줄에 보여줌 — AI가 조용히 꺼져 있어도 알 수 있게)
async function cutBackground(src, both = false) {
  const cut = alreadyCut(src), guide = cut ? null : await saliency(src);
  cutHow = cut ? "배경: 이미 투명한 그림" : guide ? "배경: AI로 주인공을 찾아 지움" : "배경: 색 기준으로만 지움 (주인공 찾기 AI가 실행되지 않았어요)";
  const shown = E.removeBackground(src, 40, guide);
  // both: 인식 전용 판(윤곽을 1px 깎고 작은 조각을 뺀 예전 방식)도 같이 돌려줌
  return both ? { shown, recog: E.removeBackground(src, 40, guide, { legacy: true }) } : shown;
}
/** 원본 캔버스 → 배경 제거·인식까지 (steps 표시는 show=true일 때) */
async function analyze(orig, show = true) {
  const st = (n, v) => show && step(n, v);
  st("bg", "run"); await tick();
  const cut = await cutBackground(E.ensureMinSize(orig), true);
  return analyzeCleaned(cut.shown, show, cut.recog);
}
/** 배경을 지운 캔버스 → 부위 인식 */
async function analyzeCleaned(cleaned, show = true, recog = null) {
  const st = (n, v) => show && step(n, v);
  const cutOff = E.touchesEdge(cleaned);
  // 화면에 쓰는 그림(shown)은 가는 선을 지키려고 깎지 않음. 인식은 예전처럼 윤곽을 1px 깎은 사본(b)으로 함:
  // 팔과 몸 사이의 좁은 틈이 또렷해야 부위가 제대로 갈리기 때문 (좌표 차이는 1px 이내)
  // (두 그림은 차지하는 상자가 조금 달라 정규화 좌표도 다르므로, 인식이 끝나면 결과를 화면용 그림의 좌표로 옮김)
  const recogSrc = recog || E.erodeAlpha(cleaned), shown = E.normalize(cleaned), b = E.normalize(recogSrc);
  st("bg", "ok"); st("sil", "run"); await tick();
  const heur = E.autoDetect(b);
  st("sil", "ok"); st("ai", "run"); await tick();
  let result = { rig: heur, used: 0, score: 0 };
  try { result = await enhanceWithLocalAI(b, heur); } catch (e) { console.warn("로컬 AI 실패", e); }
  finally { releaseLocalAI(); }   // 메모리 바로 반납
  st("ai", "ok"); st("fit", "run"); await tick();
  result.rig.cut_off = cutOff;
  result.rig.face = E.detectFace(b, E.segment(b, result.rig));
  result.rig.blink = !!result.rig.face;
  // 눈을 찾았으면 그걸 기준으로 목·머리 위치를 바로잡음 (머리 큰 캐릭터)
  const regions = E.flatRegions(b);   // 색 면 분석은 한 번만
  // (머리 범위가 바뀌면 눈을 다시 찾고, 눈이 달라졌으면 한 번 더 맞춤)
  for (let pass = 0; pass < 3 && result.rig.face; pass++) {
    const before = result.rig.face;
    if (!E.refineByFace(b, result.rig, before, regions)) break;
    const again = E.detectFace(b, E.segment(b, result.rig)) || before;
    result.rig.face = again;
    if (Math.hypot(again.l[0] - before.l[0], again.l[1] - before.l[1]) + Math.hypot(again.r[0] - before.r[0], again.r[1] - before.r[1]) < 6) break;
  }
  E.dropFaceArms(result.rig);
  // 자동 인식이 '얼굴만'이라고 해도 몸의 흔적(높은 눈, 두 발)이 있으면 몸이 있는 캐릭터
  if (result.rig.head_only && E.hasBodySigns(b, result.rig.face)) { result.rig.head_only = false; }
  if (E.isHeadOnly(b, result.rig.face, regions)) {
    result.rig.head_only = true; result.rig.has_arms = false; result.rig.has_legs = false;
    if (!result.rig.face) { result.rig.face = E.detectFace(b, E.segment(b, result.rig)); result.rig.blink = !!result.rig.face; }
  }
  else {
    // 다리를 못 찾았으면 맨 아래 돌출부 한 쌍을 발로 먼저 정함 (그 뒤에 팔을 찾아야 팔이 발까지 내려오지 않음)
    const legPaint = E.inferStubLegs(b, result.rig);
    if (legPaint) result.rig.paint = E.encodePaint(legPaint);
    E.refineArmsByRegions(b, result.rig, result.rig.face, regions);   // 짧은 앞발 캐릭터
    // 팔을 못 찾았거나 아주 짧게 잡혔으면: 몸 안쪽 선으로 '몸에 붙은 팔' 찾기
    if (!result.rig.paws && (result.rig.one_color || result.rig.has_arms === false || E.rigLevel(b, { ...result.rig, has_legs: false }) === "simple")) {
      const ap = E.inferAttachedArms(b, result.rig, result.rig.face, legPaint, regions);
      if (ap) result.rig.paint = E.encodePaint(ap);
    }
  }
  result.rig.side = E.looksSideways(b, result.rig.face, regions);
  const ia = E.normalizeInfo(recogSrc), ib = E.normalizeInfo(cleaned);
  if (JSON.stringify(ia) !== JSON.stringify(ib)) { const full = result.rig.paint_full; result.rig = remapRig(result.rig, ia, ib); if (!result.rig.paint) result.rig.paint_full = full; }
  return { base: shown, rig: result.rig, used: result.used, cleaned };
}

async function importImage(file) {
  if (!file || !(file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name))) {
    if (file) $("charStatus").textContent = "이미지 파일만 넣을 수 있어요 (PNG·JPG·WEBP 등)";
    return;
  }
  ["bg", "sil", "ai", "fit"].forEach(s => step(s, ""));
  busy(true, "캐릭터 분석 중…");
  const url = URL.createObjectURL(file);
  try {
    const orig = E.ensureMinSize(E.imageToCanvas(await E.loadImage(url), 1024));
    const res = await analyze(orig);
    await saveCharacter(res.base, res.rig);
    forgetLibraryLink(); libCurrent = null; renderLibrary();   // 새 그림은 아직 보관함에 없음
    await saveSource(orig);
    await saveCanvas("editsrc", orig); await saveCanvas("cleaned", res.cleaned);
    step("fit", "ok");
    setCharacter(res.base, res.rig);
    showRigHint();
    const parts = ["머리", "몸통", res.rig.has_arms && "팔", res.rig.has_legs && "다리"].filter(Boolean).join(" · ");
    $("charStatus").textContent = `인식 완료: ${parts}` + (res.used ? ` (로컬 AI가 관절 ${res.used}곳을 잡았어요)` : " (실루엣·색 분석으로 찾았어요)") + " — 어긋나면 '부위 인식'에서 고쳐주세요." + (cutHow ? ` · ${cutHow}` : "");
  } catch (e) {
    $("charStatus").textContent = "처리 실패: " + e.message;
  } finally {
    URL.revokeObjectURL(url); busy(false);
  }
}

// ── 리깅 적합도 + AI 다시 그리기 ──
function grade(score) {
  return score >= 80 ? ["good", "좋아요, 이대로 써도 돼요"] : score >= 60 ? ["ok", "괜찮아요, 다시 그리면 더 자연스러워요"] : ["bad", "다시 그리기를 추천해요"];
}
function showAssess() {
  const box = $("assess");
  if (!base || !rig) { box.hidden = true; return; }
  const { score, issues } = E.assessRig(base, rig, { cutOff: !!rig.cut_off });
  const [cls, label] = grade(score);
  box.hidden = false;
  box.classList.toggle("low", score < 75);
  $("assessScore").className = "score " + cls;
  $("assessScore").textContent = score + "점";
  $("assessLabel").textContent = "리깅 적합도 · " + label;
  $("assessIssues").innerHTML = issues.map(t => `<li>${t}</li>`).join("");
  syncRedrawButton();
}
function drawFit(canvas, b) {
  const g = canvas.getContext("2d"); g.clearRect(0, 0, canvas.width, canvas.height);
  g.drawImage(b, 0, 0, canvas.width, canvas.height);
}
let candidate = null;
/** 로컬로 할 수 있는 다시 그리기인지: 얼굴만 있거나 팔다리가 하나도 없는 그림 */
// 몸 붙이기는 '얼굴만 있는 그림'일 때만 (몸이 있는데 붙이면 몸이 두 개가 됨)
const needsBody = () => !!(rig && base && rig.head_only);
function syncRedrawButton() {
  if (!rig) return;
  const local = needsBody();
  $("btnRedraw").textContent = local ? "🧸 몸 만들어 붙이기 (이 PC에서 바로)" : "✨ 리깅용으로 다시 그리기 (온라인 AI)";
  $("btnRedraw").hidden = !local && !cfg.api_key;
  $("redrawNote").textContent = local ? "인터넷·키 없이, 캐릭터의 색과 선 굵기에 맞춰 몸통·팔·다리를 그려 붙여요."
    : cfg.api_key ? "같은 캐릭터를 정면·팔다리가 잘 보이는 자세로 AI가 다시 그려요 (온라인 AI 키 사용)"
    : "'부위 인식' 탭에서 칠해서 다듬으면 이 PC에서 바로 고칠 수 있어요.";
}
async function redraw() {
  if (!base) return;
  if (needsBody()) {   // 로컬: 몸 만들기
    $("redrawModal").hidden = true;
    busy(true, "몸을 그려 붙이는 중…");
    try {
      const made = E.synthBody(base);
      candidate = await analyzeCleaned(made.image, false);   // 배경이 이미 투명하니 바로 인식
      candidate.orig = made.image;
      // 우리가 그린 몸이라 부위를 정확히 앎 → 그대로 칠하기로 (인식 오차 없음)
      const lp = E.paintFromLabelMap(E.normalize(made.labels), candidate.base);
      const r2 = candidate.rig;
      r2.head_only = false;
      r2.paint = E.encodePaint(lp); r2.paint_full = true;
      E.rigFromPaint(candidate.base, r2, lp);
      if (!r2.face) { r2.face = E.detectFace(candidate.base, E.segment(candidate.base, r2)); r2.blink = !!r2.face; }
      drawFit($("cmpOld"), base); drawFit($("cmpNew"), candidate.base);
      const so = E.assessRig(base, rig, { cutOff: !!rig.cut_off }).score;
      const sn = E.assessRig(candidate.base, candidate.rig, { cutOff: !!candidate.rig.cut_off }).score;
      $("cmpOldScore").textContent = `· ${so}점`; $("cmpNewScore").textContent = `· ${sn}점`;
      $("btnAgain").style.display = "none";
      $("redrawModal").hidden = false;
    } catch (e) { $("redrawNote").textContent = "몸 만들기 실패: " + e.message; }
    finally { busy(false); }
    return;
  }
  $("btnAgain").style.display = "";
  if (!cfg.api_key) {
    document.querySelector('[data-tab="ai"]').click();
    $("aiHint").textContent = "다시 그리기를 쓰려면 여기에 OpenRouter API 키를 넣어주세요.";
    return;
  }
  $("redrawModal").hidden = true;
  busy(true, "AI가 다시 그리는 중… (보통 20~40초)");
  try {
    const ref = (await loadSource()) || base;
    const img = await E.aiRedraw(ref, cfg.api_key, cfg.image_model || "google/gemini-2.5-flash-image");
    $("busyText").textContent = "다시 그린 그림 분석 중…";
    const aiOrig = E.ensureMinSize(E.imageToCanvas(img, 1024));
    candidate = await analyze(aiOrig, false);
    candidate.orig = aiOrig;
    drawFit($("cmpOld"), base); drawFit($("cmpNew"), candidate.base);
    const so = E.assessRig(base, rig, { cutOff: !!rig.cut_off }).score;
    const sn = E.assessRig(candidate.base, candidate.rig, { cutOff: !!candidate.rig.cut_off }).score;
    $("cmpOldScore").textContent = `· ${so}점`; $("cmpNewScore").textContent = `· ${sn}점`;
    $("redrawModal").hidden = false;
  } catch (e) {
    $("redrawNote").textContent = "다시 그리기 실패: " + e.message;
  } finally { busy(false); }
}
$("btnRedraw").onclick = redraw;
$("btnAgain").onclick = redraw;
$("btnKeep").onclick = () => { $("redrawModal").hidden = true; candidate = null; };
$("btnUseNew").onclick = async () => {
  if (!candidate) return;
  $("redrawModal").hidden = true;
  await saveCharacter(candidate.base, candidate.rig);   // 원본(source)은 그대로 두고 다음 다시 그리기 참고용으로 씀
  await saveCanvas("editsrc", candidate.orig); await saveCanvas("cleaned", candidate.cleaned);   // 배경 다듬기는 다시 그린 그림 기준
  setCharacter(candidate.base, candidate.rig);
  $("charStatus").textContent = "새 그림으로 바꿨어요.";
  candidate = null;
};

/** 그림의 자리(크기·위치)가 바뀌어도 칠한 부위·관절·눈이 같은 곳을 가리키게 옮김. a: 예전 배치, b: 새 배치 */
function remapRig(old, a, b) {
  const r = structuredClone(old), W = E.CANVAS;
  const fx = x => ((x - a.ox) / a.sx + a.bx - b.bx) * b.sx + b.ox, fy = y => ((y - a.oy) / a.sy + a.by - b.by) * b.sy + b.oy;
  const kx = b.sx / a.sx, ky = b.sy / a.sy, r1 = v => Math.round(v * 10) / 10;
  for (const j in r.joints) r.joints[j] = [r1(fx(r.joints[j][0])), r1(fy(r.joints[j][1]))];
  if (r.face) for (const k of ["l", "r"]) { const e = r.face[k]; r.face[k] = [r1(fx(e[0])), r1(fy(e[1])), e[2] * kx, e[3] * ky]; }
  if (r.face && old.face.l === old.face.r) r.face.r = r.face.l;
  if (r.mouth) r.mouth = [r1(fx(r.mouth[0])), r1(fy(r.mouth[1])), r.mouth[2] * kx];
  delete r.face_fixed;
  const pa = E.decodePaint(old.paint);
  if (pa) {
    const out = new Uint8Array(W * W);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {   // 새 자리 → 예전 자리에서 가져옴
      const ox = Math.round(((x - b.ox) / b.sx + b.bx - a.bx) * a.sx + a.ox), oy = Math.round(((y - b.oy) / b.sy + b.by - a.by) * a.sy + a.oy);
      if (ox >= 0 && oy >= 0 && ox < W && oy < W) out[y * W + x] = pa[oy * W + ox];
    }
    r.paint = E.encodePaint(out);
  }
  r.paint_full = false;   // 새로 드러난 곳은 불러올 때 자동으로 채움
  return r;
}
// ── 배경 다듬기 (펜) ──
$("btnMask").onclick = async () => {
  if (!base) { $("charStatus").textContent = "먼저 캐릭터 이미지를 넣어주세요."; return; }
  busy(true, "편집기 여는 중…");
  let orig = await loadCanvas("editsrc") || await loadSource();
  let note = "";
  if (!orig) { orig = base; note = " (예전에 넣은 캐릭터라 원본이 없어서 지우기 위주로만 고칠 수 있어요)"; }
  const auto = await cutBackground(orig);
  const cleaned = (await loadCanvas("cleaned")) || auto;
  busy(false);
  const sameSize = cleaned.width === orig.width && cleaned.height === orig.height;
  const edited = await openMaskEditor(orig, sameSize ? cleaned : auto, auto);
  if (!edited) return;
  busy(true, "다듬은 그림 적용 중…");
  try {
    let res, kept = false;
    if (rig && rig.paint_full && sameSize) {
      // 다시 인식하지 않고 그림만 바꿈: 이미 칠해 둔 부위·눈·관절은 새 그림 자리에 맞춰 옮겨서 그대로 씀
      res = { base: E.normalize(edited), rig: remapRig(rig, E.normalizeInfo(cleaned), E.normalizeInfo(edited)) };
      res.rig.cut_off = E.touchesEdge(edited);
      kept = true;
    } else res = await analyzeCleaned(edited, false);   // 칠해 둔 게 없는 예전 캐릭터만 새로 인식
    await saveCharacter(res.base, res.rig);
    await saveCanvas("editsrc", orig); await saveCanvas("cleaned", edited);
    setCharacter(res.base, res.rig);   // 새로 살린 부분(아직 안 칠해진 곳)만 자동으로 채워짐
    $("charStatus").textContent = (kept ? "배경 다듬기를 적용했어요. 칠해 둔 부위는 그대로예요." : "배경을 다듬어서 인식했어요.") + note;
  } catch (e) { $("charStatus").textContent = "다시 인식 실패: " + e.message; }
  finally { busy(false); }
};

$("file").onchange = e => importImage(e.target.files[0]);
const drop = $("drop");
drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", e => {
  e.preventDefault(); drop.classList.remove("over");
  importDropped(e.dataTransfer.files[0]);
});
function importDropped(f) { if (f && /\.coffeemate$/i.test(f.name)) importLibFile(f); else importImage(f); }   // 캐릭터 파일도 끌어다 놓기
if (tauri && OS === "linux") {   // 리눅스는 앱(Rust)이 파일을 읽어서 넘겨줌
  const on = (name, fn) => tauri.event.listen(name, fn).catch(() => {});
  on("tauri://drag-enter", () => drop.classList.add("over"));
  on("tauri://drag-leave", () => drop.classList.remove("over"));
  on("tauri://drag-drop", () => drop.classList.remove("over"));
  on("dropped-file", ev => importDropped(new File([Uint8Array.from(atob(ev.payload.data), c => c.charCodeAt(0))], ev.payload.name)));
}
// 맥·리눅스 웹뷰의 기본 우클릭 메뉴(새로 고침 등)는 숨김. 글자 넣는 칸의 붙여넣기 메뉴는 남김
if (OS !== "windows") addEventListener("contextmenu", e => { if (!e.target.closest?.("input, textarea, [contenteditable=true]")) e.preventDefault(); });
let clearArmed = 0;   // 실수 방지: 3초 안에 한 번 더 누르면 지움
$("btnClear").onclick = async () => {
  if (Date.now() - clearArmed > 3000) {
    clearArmed = Date.now();
    $("btnClear").textContent = "한 번 더 누르면 지워져요";
    setTimeout(() => { $("btnClear").textContent = "캐릭터 지우기"; }, 3000);
    return;
  }
  clearArmed = 0; $("btnClear").textContent = "캐릭터 지우기";
  await clearCharacter(); setCharacter(null, null); $("charStatus").textContent = "지웠어요.";
};

// ── 캐릭터 보관함 ──
let libCurrent = currentLibraryId();   // 지금 쓰는 캐릭터가 보관함의 어느 칸인지
async function renderLibrary() {
  const box = $("library"), lib = await listLibrary();
  box.innerHTML = "";
  if (!lib.length) { box.innerHTML = '<div class="libEmpty">아직 저장한 캐릭터가 없어요. 지금 캐릭터를 저장해 두면 언제든 다시 꺼내 쓸 수 있어요.</div>'; return; }
  for (const it of lib) {
    const el = document.createElement("div"); el.className = "libItem" + (it.id === libCurrent ? " on" : "");
    el.innerHTML = `<img alt=""><div class="nm"></div><div class="acts"><button data-a="buddy" title="같이 띄우기 / 그만 띄우기">👯</button><button data-a="rename" title="이름 바꾸기">✏</button><button data-a="update" title="지금 캐릭터로 덮어쓰기">⟳</button><button data-a="export" title="파일로 내보내기">⬇</button><button data-a="del" class="warn" title="삭제 (두 번 누르기)">🗑</button></div>`;
    if (it.auto) el.classList.add("auto");
    el.querySelector('[data-a="buddy"]').classList.toggle("onb", getBuddies().includes(it.id));
    el.querySelector("img").src = it.thumb; el.querySelector(".nm").textContent = it.name;
    el.title = `${it.name} · ${new Date(it.saved).toLocaleString("ko-KR")}`;
    el.onclick = async e => {
      const a = e.target.closest("button")?.dataset.a;
      try {
        if (!a) {   // 바꿔 끼우기
          busy(true, "캐릭터 불러오는 중…");
          const kept = await loadFromLibrary(it.id); libCurrent = it.id;
          const ch = await loadCharacter(); if (ch) setCharacter(ch.base, ch.rig);
          $("libNote").textContent = `'${it.name}'(으)로 바꿨어요.` + (kept ? ` 쓰던 캐릭터는 '${kept.name}'(으)로 저장해 뒀어요.` : "");
        } else if (a === "buddy") {
          const cur = getBuddies();
          if (cur.includes(it.id)) { setBuddies(cur.filter(x => x !== it.id)); $("libNote").textContent = `'${it.name}'을(를) 그만 띄워요.`; }
          else if (cur.length >= MAX_BUDDIES) $("libNote").textContent = `친구는 ${MAX_BUDDIES}마리까지 같이 띄울 수 있어요.`;
          else { setBuddies([...cur, it.id]); $("libNote").textContent = `'${it.name}'을(를) 같이 띄웠어요. 그 캐릭터를 오른쪽 클릭하면 그만 띄울 수 있어요.` + (tauri ? "" : " (exe에서만 실제로 떠요)"); }
        } else if (a === "rename") {
          const nm = el.querySelector(".nm"); nm.contentEditable = "true"; nm.focus();
          document.getSelection().selectAllChildren(nm);
          const done = async () => { nm.contentEditable = "false"; const v = nm.textContent.trim().slice(0, 30) || it.name; await renameInLibrary(it.id, v); renderLibrary(); };
          nm.onblur = done; nm.onkeydown = ev => { if (ev.key === "Enter") { ev.preventDefault(); nm.blur(); } if (ev.key === "Escape") { nm.textContent = it.name; nm.blur(); } };
          return;
        } else if (a === "update") {
          const btn = e.target.closest("button");   // 저장된 걸 덮어쓰는 일이라 두 번 눌러야 함
          if (btn.dataset.armed !== "1") { btn.dataset.armed = "1"; btn.textContent = "덮어쓰기?"; setTimeout(() => { btn.dataset.armed = ""; btn.textContent = "⟳"; }, 3000); return; }
          await saveToLibrary(it.name, it.id); libCurrent = it.id; $("libNote").textContent = `'${it.name}'을(를) 지금 캐릭터로 덮어썼어요.`;
        } else if (a === "export") {
          const path = await downloadBlob(await exportCharacter(it.id, it.name), `${it.name}.coffeemate`); $("libNote").textContent = `'${path ? path.split("/").pop() : it.name + ".coffeemate"}' 파일로 내보냈어요 (다운로드 폴더).`;
        } else if (a === "del") {
          const btn = e.target.closest("button");
          if (btn.dataset.armed !== "1") { btn.dataset.armed = "1"; btn.textContent = "삭제?"; setTimeout(() => { btn.dataset.armed = ""; btn.textContent = "🗑"; }, 3000); return; }
          await deleteFromLibrary(it.id); if (libCurrent === it.id) libCurrent = null; $("libNote").textContent = `'${it.name}'을(를) 지웠어요.`;
        }
      } catch (err) { $("libNote").textContent = "실패: " + err.message; }
      finally { busy(false); }
      renderLibrary();
    };
    box.appendChild(el);
  }
}
/** 파일로 저장. 반환: 저장한 경로 (브라우저가 내려받게 한 경우는 "") */
async function downloadBlob(blob, name) {
  if (tauri && OS !== "windows") return invoke("save_download", { name, text: await blob.text() });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name.replace(/[\\/:*?"<>|]/g, "_");
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return "";
}
$("libSave").onclick = async () => {
  try {
    const it = await saveToLibrary($("libName").value.trim());
    libCurrent = it.id; $("libName").value = "";
    $("libNote").textContent = `'${it.name}'(으)로 저장했어요.`; renderLibrary();
  } catch (e) { $("libNote").textContent = e.message; }
};
$("libImport").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) importLibFile(f); };
async function importLibFile(f) {
  busy(true, "캐릭터 파일 불러오는 중…");
  try {
    const it = await importCharacterFile(f); libCurrent = it.id;
    const ch = await loadCharacter(); if (ch) setCharacter(ch.base, ch.rig);
    $("libNote").textContent = `'${it.name}'을(를) 불러왔어요.`; renderLibrary();
  } catch (err) { $("libNote").textContent = "불러오기 실패: " + err.message; }
  finally { busy(false); }
}
renderLibrary();

// ── 캐릭터 표시 (원본·갤러리·편집기) ──
function setCharacter(b, r) {
  base = b; rig = r ? structuredClone(r) : null;
  paintArr = null; paintUndo = []; basePix = null;
  if (base && rig && rig.face === undefined) {   // 예전 캐릭터: 눈 찾아서 저장
    rig.face = E.detectFace(base, E.segment(base, rig)); rig.blink = !!rig.face; saveRig(rig);
  }
  if (base && rig && !rig.paint_full) { ensureFullPaint(); saveRig(rig); }
  regs = null;
  rebuildPuppets();
  drawSrc();
  buildEyeLayer();
  drawEditor();
  showAssess();
  syncEyeUI();
}
/** 캐릭터 탭의 그림: 인식한 부위를 색으로 겹쳐 보여줌 (넣자마자 어떻게 인식했는지 보이게) */
function drawSrc() {
  const sc = $("srcCv").getContext("2d");
  sc.clearRect(0, 0, 320, 320);
  $("srcEmpty").style.display = base ? "none" : "";
  $("recogRow").hidden = !base;
  if (!base) return;
  sc.drawImage(base, 0, 0, 320, 320);
  if ($("showRecog").checked && overlay) { sc.globalAlpha = 0.5; sc.drawImage(overlay, 0, 0, 320, 320); sc.globalAlpha = 1; }
}
function rebuildPuppets() {
  for (const { p } of galleryPups) p.dispose(false);
  previewPup?.dispose(false); puppet?.dispose(); puppet = null;
  const g = $("gallery"); g.innerHTML = ""; galleryPups = []; previewPup = null; overlay = null;
  if (!base || !rig) { $("rigInfo").textContent = "먼저 '캐릭터'에서 이미지를 넣어주세요."; return; }
  puppet = new E.Puppet(base, rig);
  overlay = E.labelOverlay(base, rig, puppet.seg);
  for (const k of E.POSE_KEYS) {
    const card = document.createElement("div"); card.className = "pose";
    const c = document.createElement("canvas"); const dpr = devicePixelRatio || 1; c.width = c.height = Math.round(104 * dpr);
    card.append(c, Object.assign(document.createElement("span"), { textContent: E.POSE_LABEL[k] }));
    card.onclick = () => channel.postMessage({ type: "pose", pose: k });
    g.appendChild(card);
    const p = puppet.clone(); p.setPose(k, 0, true);
    galleryPups.push({ p, c });
  }
  previewPup = puppet.clone(); previewPup.setPose($("previewPose").value, 0, true);
  const src = { auto: "실루엣·색 분석", "local-ai": "로컬 AI + 실루엣 보정", ai: "온라인 AI", manual: "직접 수정", paint: "칠한 부위 기준" }[rig.source] || "자동";
  const lv = { simple: "단순 골격 (머리·몸 위주, 팔다리는 살짝만)", chibi: "꼬마 골격 (팔다리 한 마디)", full: "전신 골격 (팔꿈치·무릎까지)" }[E.rigLevel(base, rig)];
  $("rigInfo").textContent = `현재: ${src} · ${lv}`;
}

// ── 애니메이션 (보이는 것만 그림) ──
let lastAnim = 0;   // 설정 창 미리보기는 30fps로 (CPU 절약)
function animate(now) {
  requestAnimationFrame(animate);
  if (now - lastAnim < 33) return;
  lastAnim = now;
  const t = now / 1000, dpr = devicePixelRatio || 1;
  if ($("tab-character").classList.contains("on"))
    for (const { p, c } of galleryPups) p.draw(c.getContext("2d"), c.width / dpr, dpr, now, t, cfg.motion);
  if ($("tab-rig").classList.contains("on") && previewPup) {
    const c = $("rigPreview"), w = c.clientWidth || 220;
    if (c.width !== Math.round(w * dpr)) { c.width = c.height = Math.round(w * dpr); }
    previewPup.draw(c.getContext("2d"), w, dpr, now, t, cfg.motion);
  }
}
requestAnimationFrame(animate);

// ── 부위 인식 편집기: 🖌 칠하기 ──
const ed = $("editor"), ES = 460, K = ES / E.CANVAS;
const JCOL = j => j.endsWith("shoulder") || j.endsWith("elbow") || j.endsWith("hand") ? "#eb465a" : j.endsWith("hip") || j.endsWith("knee") || j.endsWith("foot") ? "#1eaa64" : j === "pelvis" ? "#3c82ff" : j.endsWith("eye") ? "#38d0ff" : "#ffb400";
const limbOn = j => /shoulder|elbow|hand/.test(j) ? rig.has_arms !== false : /hip|knee|foot/.test(j) ? rig.has_legs !== false : true;
let dragJ = null, hoverJ = null;
const mode = "brush";   // 부위 편집은 칠하기로만 (클릭 지정·관절 점은 결과가 들쭉날쭉해서 없앰)
let curBrush = "head", brushSize = 20;
let paintArr = null, paintUndo = [], stroking = false, lastPt = null;
const paintLayer = E.makeCanvas(E.CANVAS, E.CANVAS);
// 확대/이동: 휠로 확대·축소, 오른쪽(또는 가운데) 버튼이나 Space+드래그로 이동
const view = { z: 1, ox: 0, oy: 0 };
let panning = null, spaceDown = false;
function clampView() {
  view.z = Math.min(8, Math.max(1, view.z));
  const max = ES - ES / view.z;
  view.ox = Math.min(max, Math.max(0, view.ox)); view.oy = Math.min(max, Math.max(0, view.oy));
  $("zoomVal").textContent = Math.round(view.z * 100) + "%";
}
function zoomAt(f, sx = ES / 2, sy = ES / 2) {   // sx, sy: 화면(편집기) 좌표
  const wx = sx / view.z + view.ox, wy = sy / view.z + view.oy;
  view.z *= f; clampView();
  view.ox = wx - sx / view.z; view.oy = wy - sy / view.z; clampView(); drawEditor();
}
let basePix = null;
let smartPts = null;   // 스마트 그리기: 이번에 그린 선의 점들 (떼는 순간 한꺼번에 판단)
let regs = null, strokeRegion = -1;   // 색 면 지도(선 안에서만 칠하기), 이번 붓질이 시작한 면

/** 편집 가능한 점: 관절 + (눈을 찾았으면) 두 눈 */
function points() {
  const pts = E.JOINTS.map(j => [j, rig.joints[j]]);
  if (rig.face) { pts.push(["l_eye", rig.face.l], ["r_eye", rig.face.r]); }
  return pts;
}
const POINT_LABEL = j => j === "l_eye" ? "눈(왼쪽)" : j === "r_eye" ? "눈(오른쪽)" : E.JOINT_LABEL[j];

function drawEditor() {
  const dpr = devicePixelRatio || 1;
  ed.width = ed.height = Math.round(ES * dpr);
  const g = ed.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (let y = 0; y < ES; y += 16) for (let x = 0; x < ES; x += 16) { g.fillStyle = ((x + y) / 16) % 2 ? "rgba(255,255,255,.07)" : "rgba(255,255,255,.03)"; g.fillRect(x, y, 16, 16); }
  if (!base || !rig) { g.fillStyle = "#7f879b"; g.font = "14px " + getComputedStyle(document.body).fontFamily; g.textAlign = "center"; g.fillText("먼저 '캐릭터'에서 이미지를 넣어주세요", ES / 2, ES / 2); return; }
  const Z = view.z;
  g.setTransform(dpr * Z, 0, 0, dpr * Z, -view.ox * Z * dpr, -view.oy * Z * dpr);
  g.imageSmoothingEnabled = Z < 2.5;
  g.drawImage(base, 0, 0, ES, ES);
  if ($("showParts").checked && overlay) { g.globalAlpha = mode === "joints" ? 0.5 : 0.6; g.drawImage(overlay, 0, 0, ES, ES); g.globalAlpha = 1; }
  if ($("showParts").checked && eyeLayer) { g.globalAlpha = 0.7; g.drawImage(eyeLayer, 0, 0, ES, ES); g.globalAlpha = 1; }
  if (stroking) { g.globalAlpha = 0.75; g.drawImage(paintLayer, 0, 0, ES, ES); g.globalAlpha = 1; }
  // 눈꺼풀 범위
  if (rig.face && rig.blink !== false) {
    const sc = rig.eye_scale || 1;
    g.strokeStyle = "#38d0ff"; g.lineWidth = 1.5 / Z; g.setLineDash([3 / Z, 3 / Z]);
    for (const e of [rig.face.l, rig.face.r]) { g.beginPath(); g.ellipse(e[0] * K, e[1] * K, e[2] * 1.15 * sc * K, e[3] * 1.2 * sc * K, 0, 0, Math.PI * 2); g.stroke(); }
    g.setLineDash([]);
  }
  if (mode !== "joints") {   // 칠하는 중에는 점을 숨기고 붓 크기 원만
    if (cursorW) { g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 1.5 / Z; g.beginPath(); g.arc(cursorW[0], cursorW[1], mode === "brush" ? brushSize / 2 / Z : 5 / Z, 0, Math.PI * 2); g.stroke(); }
    return;
  }
  const J = rig.joints;
  for (const [a, b] of E.BONES) {
    g.lineCap = "round";
    g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 5 / Z; g.beginPath(); g.moveTo(J[a][0] * K, J[a][1] * K); g.lineTo(J[b][0] * K, J[b][1] * K); g.stroke();
    g.strokeStyle = limbOn(b) ? "#262a36" : "#b0b4bf"; g.lineWidth = 2 / Z; g.setLineDash(limbOn(b) ? [] : [4 / Z, 4 / Z]); g.stroke(); g.setLineDash([]);
  }
  for (const [j, p] of points()) {
    const r = (j === dragJ || j === hoverJ ? 8 : 6) / Z;
    g.beginPath(); g.arc(p[0] * K, p[1] * K, r, 0, Math.PI * 2);
    g.fillStyle = limbOn(j) ? JCOL(j) : "#b9bcc6"; g.fill(); g.lineWidth = 2.5 / Z; g.strokeStyle = "#fff"; g.stroke();
  }
}
const scrPos = e => { const r = ed.getBoundingClientRect(); return [(e.clientX - r.left) * ES / r.width, (e.clientY - r.top) * ES / r.height]; };
const evPos = e => { const [sx, sy] = scrPos(e); return [sx / view.z + view.ox, sy / view.z + view.oy]; };
let cursorW = null;
const nearest = ([x, y]) => { let best = null, bd = 14 / view.z; for (const [j, p] of points()) { const d = Math.hypot(p[0] * K - x, p[1] * K - y); if (d < bd) { bd = d; best = j; } } return best; };
function showTip(j, pos) {
  const tip = $("tip");
  if (!j || !pos) { tip.style.display = "none"; return; }
  const sc = ed.getBoundingClientRect().width / ES, x = (pos[0] - view.ox) * view.z * sc, y = (pos[1] - view.oy) * view.z * sc;
  tip.textContent = POINT_LABEL(j); tip.style.display = "block";
  tip.style.left = (x + 24) + "px"; tip.style.top = (y - 14) + "px";
}

// 붓 고르기
function setMode(_m, brush) {
  if (brush) curBrush = brush;
  ed.className = "brush";
  const info = E.BRUSHES.find(b => b[0] === curBrush);
  $("modeLabel").innerHTML = `🖌 칠하는 부위<i style="background:rgb(${info[2]})"></i>${info[1]}`;
  for (const row of document.querySelectorAll(".partRow")) row.classList.toggle("on", row.dataset.brush === curBrush);
  drawEditor();
}
for (const [k, label, col] of E.BRUSHES) {
  const row = document.createElement("button"); row.className = "partRow"; row.dataset.brush = k; row.type = "button";
  row.innerHTML = `<span class="sw2" style="background:rgb(${col})"></span><span class="nm">${label}</span>`;
  row.onclick = () => setMode("brush", k);
  $("partList").appendChild(row);
}
setMode("brush", "head");
$("brushSize").oninput = e => { brushSize = Number(e.target.value); $("brushSizeVal").textContent = brushSize + "px"; };

function ensurePaint() {
  // 처음 칠할 때 화면에 보이는 부위 그대로를 칠하기로 굳힘 → 그 뒤로는 칠한 대로 나옴 (꼬리·귀 위에 덧칠한 것이 되돌아가지 않게)
  if (!rig.paint_exact) { paintArr = E.bakePaint(base, rig); rig.paint = E.encodePaint(paintArr); rig.paint_exact = true; }
  if (!paintArr) { const d = E.decodePaint(rig.paint); paintArr = d ? d.slice() : new Uint8Array(E.CANVAS * E.CANVAS); }
}
function pushUndo() { ensurePaint(); paintUndo.push(paintArr.slice()); if (paintUndo.length > 30) paintUndo.shift(); }
function stamp(bx, by) {
  const code = E.BRUSH_CODE[curBrush], r = brushSize / 2 / K / view.z, W = E.CANVAS;
  const pg = paintLayer.getContext("2d"), col = E.BRUSHES[code][2];
  pg.fillStyle = `rgb(${col})`; pg.beginPath(); pg.arc(bx, by, r, 0, Math.PI * 2); pg.fill();
  if (smartPts) { smartPts.push([bx, by]); return; }   // 스마트 그리기는 선만 보여주고, 칠하기는 떼는 순간에
  for (let y = Math.max(0, Math.floor(by - r)); y <= Math.min(W - 1, Math.ceil(by + r)); y++)
    for (let x = Math.max(0, Math.floor(bx - r)); x <= Math.min(W - 1, Math.ceil(bx + r)); x++)
      if ((x - bx) ** 2 + (y - by) ** 2 <= r * r && (strokeRegion < 0 || regs.own[y * W + x] === strokeRegion)) paintArr[y * W + x] = code;
}
/**
 * 스마트 그리기: 그린 모양(동그라미·낙서)과 그 안쪽을 범위로 보고,
 * 그 범위에 '대부분 들어온 색 면'들을 통째로 칠함 (소매·손처럼 테두리로 나뉜 조각 = 부위).
 * 그런 면이 없으면(몸과 같은 색으로 이어진 부위 등) 그린 모양 그대로 칠함.
 */
function smartFill(pts) {
  const W = E.CANVAS, code = E.BRUSH_CODE[curBrush];
  if (!pts.length) return "";
  const c = E.makeCanvas(W, W), g = c.getContext("2d", { willReadFrequently: true });
  g.fillStyle = g.strokeStyle = "#fff"; g.lineJoin = g.lineCap = "round"; g.lineWidth = Math.max(2, brushSize / K / view.z);
  g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill(); g.stroke();
  const m = g.getImageData(0, 0, W, W).data;
  if (!regs) regs = E.flatRegions(base);
  if (!regs.ownTot) { regs.ownTot = new Map(); for (let i = 0; i < W * W; i++) { const id = regs.own[i]; if (id >= 0) regs.ownTot.set(id, (regs.ownTot.get(id) || 0) + 1); } }
  const inside = new Map(); let any = 0;
  for (let i = 0; i < W * W; i++) { if (m[i * 4 + 3] < 100) continue; const id = regs.own[i]; if (id < 0) continue; any++; inside.set(id, (inside.get(id) || 0) + 1); }
  if (!any) return "캐릭터 위에 그려 주세요.";
  const pick = new Set();
  for (const [id, n] of inside) { const tot = regs.ownTot.get(id); if (tot >= 20 && n / tot >= 0.6) pick.add(id); }
  const label = E.BRUSHES[code][1];
  if (pick.size) {
    for (let i = 0; i < W * W; i++) if (pick.has(regs.own[i]) && paintArr[i] !== E.BRUSH_CODE.eye) paintArr[i] = code;
    return `✨ 그린 범위에서 ${label}(으)로 보이는 조각 ${pick.size}개를 칠했어요. 틀리면 되돌리기(Ctrl+Z) 하거나 스마트 그리기를 풀고 직접 칠하세요.`;
  }
  for (let i = 0; i < W * W; i++) if (m[i * 4 + 3] >= 100 && regs.own[i] >= 0 && paintArr[i] !== E.BRUSH_CODE.eye) paintArr[i] = code;
  return `그 범위에 따로 나뉜 조각이 없어서, 그린 모양 그대로 ${label}(으)로 칠했어요.`;
}
function commitPaint(before = null) {   // before: 이번 붓질 전 칠하기 (되돌리기처럼 붓질이 아니면 없음)
  if (before) E.completeAppendages(base, before, paintArr);
  if (before) E.clipStubLegPaint(base, paintArr, before);   // 짧은 발: 다리 칠이 몸 아랫선 위로 올라간 부분은 몸통으로 (몸 외곽선이 뜯기지 않게)
  rig.paint = E.encodePaint(paintArr);
  // 팔·다리를 칠했으면 자동으로 '있음'
  for (const v of new Set(paintArr)) {
    const k = E.BRUSHES[v]?.[0];
    if (k === "l_arm" || k === "r_arm") rig.has_arms = true;
    if (k === "l_leg" || k === "r_leg") rig.has_legs = true;
  }
  rig.paint_full = true;
  E.rigFromPaint(base, rig, paintArr);   // 칠한 대로 관절을 다시 계산
  if (paintArr.includes(E.BRUSH_CODE.eye)) { rig.face = E.faceFromPaint(base, paintArr); rig.blink = !!rig.face; }   // 칠한 눈이 있으면 그게 깜빡일 곳
  else if (rig.face?.painted) { rig.face = null; rig.blink = false; }   // 눈 칠을 다 지웠으면 깜빡임 없음
  applyRig();
}

ed.addEventListener("pointerdown", e => {
  if (!rig) return;
  if (e.button === 1 || e.button === 2 || spaceDown) {
    e.preventDefault(); panning = { s: scrPos(e), ox: view.ox, oy: view.oy }; ed.setPointerCapture(e.pointerId); ed.style.cursor = "grabbing"; return;
  }
  if (e.button !== 0) return;
  const p = evPos(e);
  pushUndo();
  stroking = true; lastPt = [p[0] / K, p[1] / K];
  // 선 안에서만: 붓을 댄 곳의 색 면 밖으로는 안 칠함 (눈 붓·지우개는 자유롭게, 빈 곳에서 시작해도 자유롭게)
  strokeRegion = -1;
  smartPts = $("smartDraw").checked && curBrush !== "eye" && curBrush !== "auto" ? [] : null;
  if (!smartPts && $("snapLine").checked && curBrush !== "eye") {
    if (!regs) regs = E.flatRegions(base);
    const xi = Math.round(lastPt[0]), yi = Math.round(lastPt[1]);
    if (xi >= 0 && yi >= 0 && xi < E.CANVAS && yi < E.CANVAS) strokeRegion = regs.own[yi * E.CANVAS + xi];
  }
  paintLayer.getContext("2d").clearRect(0, 0, E.CANVAS, E.CANVAS);
  stamp(...lastPt); ed.setPointerCapture(e.pointerId); drawEditor();
});
ed.addEventListener("pointermove", e => {
  if (!rig) return;
  if (panning) {
    const s2 = scrPos(e);
    view.ox = panning.ox - (s2[0] - panning.s[0]) / view.z; view.oy = panning.oy - (s2[1] - panning.s[1]) / view.z; clampView(); drawEditor(); return;
  }
  const p = evPos(e);
  if (mode !== "joints") { cursorW = p; if (!stroking) drawEditor(); }
  if (mode === "brush") {
    if (!stroking) return;
    const b = [p[0] / K, p[1] / K], steps = Math.max(1, Math.ceil(Math.hypot(b[0] - lastPt[0], b[1] - lastPt[1]) / (brushSize / K / view.z / 4)));
    for (let s = 1; s <= steps; s++) stamp(lastPt[0] + (b[0] - lastPt[0]) * s / steps, lastPt[1] + (b[1] - lastPt[1]) * s / steps);
    lastPt = b; drawEditor(); return;
  }
});
ed.addEventListener("contextmenu", e => e.preventDefault());
ed.addEventListener("mousedown", e => { if (e.button === 1) e.preventDefault(); });   // 휠 버튼 자동 스크롤 막기 (이동이 끊기던 원인)
ed.addEventListener("auxclick", e => e.preventDefault());
ed.addEventListener("wheel", e => { if (!rig) return; e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, ...scrPos(e)); }, { passive: false });
$("zoomIn").onclick = () => zoomAt(1.4);
$("zoomOut").onclick = () => zoomAt(1 / 1.4);
$("zoomFit").onclick = () => { view.z = 1; view.ox = view.oy = 0; clampView(); drawEditor(); };
addEventListener("keydown", e => { if (e.code === "Space" && $("tab-rig").classList.contains("on") && e.target.tagName !== "INPUT") { spaceDown = true; ed.style.cursor = "grab"; e.preventDefault(); } });
addEventListener("keyup", e => { if (e.code === "Space") { spaceDown = false; ed.style.cursor = ""; } });
ed.addEventListener("pointerup", () => {
  if (panning) { panning = null; ed.style.cursor = ""; return; }
  if (mode === "brush" && stroking) {
    stroking = false;
    if (smartPts) { const pts = smartPts; smartPts = null; $("appNote").textContent = smartFill(pts); }
    commitPaint(paintUndo[paintUndo.length - 1]); return;
  }
});
ed.addEventListener("pointerleave", () => { hoverJ = null; cursorW = null; showTip(null); if (mode !== "joints") drawEditor(); });
$("findApp").onclick = () => {
  if (!rig || !base) return;
  ensurePaint(); pushUndo();
  const r = E.findAppendages(base, rig, rig.face, paintArr);
  if (!r || !r.paint) { paintUndo.pop(); $("appNote").textContent = "귀나 꼬리로 보이는 곳을 못 찾았어요. '귀'·'꼬리' 붓으로 직접 칠해 주세요."; return; }
  paintArr = r.paint; commitPaint(paintUndo[paintUndo.length - 1]);
  $("appNote").textContent = `귀 ${r.ears}개${r.tail ? ", 꼬리 1개" : ""}를 찾았어요. 틀리면 되돌리기나 '자동(지우개)'로 지워주세요.`;
};
$("paintUndo").onclick = () => { if (!paintUndo.length) return; paintArr = paintUndo.pop(); commitPaint(); };
$("paintClear").onclick = () => {   // 자동 인식 결과대로 처음부터 다시 칠하기
  if (!rig) return;
  ensurePaint(); pushUndo();
  const keepUndo = paintUndo;
  rig.paint = undefined; rig.paint_full = false; rig.paint_exact = false;
  const auto = E.autoDetect(base);
  rig.joints = auto.joints; rig.has_arms = auto.has_arms; rig.has_legs = auto.has_legs;
  if (rig.face) { E.refineByFace(base, rig, rig.face); E.refineArmsByRegions(base, rig, rig.face); }
  ensureFullPaint(); ensurePaint(); E.clipStubLegPaint(base, paintArr); paintUndo = keepUndo;
  commitPaint();
};
/** 칠하기 배열이 캐릭터 전체를 덮게: 비어 있는 곳은 자동 인식 부위로 채움 */
function ensureFullPaint() {
  const prev = E.decodePaint(rig.paint);
  const seg = E.segment(base, rig);
  paintArr = E.paintFromLabels(base, seg, prev);
  // 어림으로 찾은 팔·발은 찾은 만큼만: 안 칠해진 곳까지 팔다리로 번지지 않게 몸통으로 둠
  const C = E.BRUSH_CODE, lock = [...(rig.soft_arms ? [C.l_arm, C.r_arm] : []), ...(rig.stub_legs ? [C.l_leg, C.r_leg] : [])];
  if (lock.length && prev) for (let i = 0; i < paintArr.length; i++) if (!prev[i] && lock.includes(paintArr[i])) paintArr[i] = C.torso;
  // 자동으로 찾은 눈도 '눈' 색으로 칠해 둠 → 보이고, 틀리면 바로 고칠 수 있게
  if (rig.face && !paintArr.includes(E.BRUSH_CODE.eye)) {
    const W = E.CANVAS, code = E.BRUSH_CODE.eye;
    for (const [ex, ey, rx0, ry0] of [rig.face.l, rig.face.r]) {
      const rx = rx0 * 1.15, ry = ry0 * 1.2;
      for (let y = Math.max(0, Math.floor(ey - ry)); y <= Math.min(W - 1, Math.ceil(ey + ry)); y++)
        for (let x = Math.max(0, Math.floor(ex - rx)); x <= Math.min(W - 1, Math.ceil(ex + rx)); x++)
          if (((x - ex) / rx) ** 2 + ((y - ey) / ry) ** 2 <= 1 && paintArr[y * W + x]) paintArr[y * W + x] = code;
    }
    rig.face = E.faceFromPaint(base, paintArr) || rig.face;
  }
  rig.paint = E.encodePaint(paintArr);
  rig.paint_full = true;
}
addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && mode !== "joints" && $("tab-rig").classList.contains("on") && $("maskModal").hidden) { e.preventDefault(); $("paintUndo").click(); }
});

let eyeLayer = null;
/** 칠한 눈 자리만 하늘색으로 (부위 색 위에 겹쳐 보여줌) */
function buildEyeLayer() {
  const pa = rig && E.decodePaint(rig.paint);
  if (!pa || !pa.includes(E.BRUSH_CODE.eye)) { eyeLayer = null; return; }
  const W = E.CANVAS; eyeLayer = E.makeCanvas(W, W);
  const g = eyeLayer.getContext("2d"), id = g.createImageData(W, W), col = E.BRUSHES[E.BRUSH_CODE.eye][2];
  for (let i = 0; i < W * W; i++) if (pa[i] === E.BRUSH_CODE.eye) { id.data[i * 4] = col[0]; id.data[i * 4 + 1] = col[1]; id.data[i * 4 + 2] = col[2]; id.data[i * 4 + 3] = 255; }
  g.putImageData(id, 0, 0);
}
function applyRig() { saveRig(rig); flashSaved(); rebuildPuppets(); drawSrc(); buildEyeLayer(); drawEditor(); showAssess(); syncEyeUI(); }
$("showRecog").onchange = drawSrc;
$("goRig").onclick = () => document.querySelector('[data-tab="rig"]').click();

$("showParts").onchange = drawEditor;
$("stretchOn").onchange = e => { if (rig) { rig.stretch = e.target.checked; applyRig(); } };
// 눈 깜빡임
function syncEyeUI() {
  const has = !!(rig && rig.face);
  $("blinkOn").checked = has && rig.blink !== false; $("blinkOn").disabled = !has;
  $("stretchOn").checked = !rig || rig.stretch !== false;
  $("eyeScale").value = rig?.eye_scale || 1; $("eyeScaleVal").textContent = Math.round((rig?.eye_scale || 1) * 100) + "%";
  $("eyeInfo").textContent = !rig ? "" : has ? (rig.face.painted ? "칠한 눈이 깜빡여요. 파란 점선이 눈꺼풀이 덮는 범위예요." : "자동으로 찾은 눈이에요. 틀리면 '눈' 붓으로 눈을 직접 칠하세요.") : "눈을 찾지 못했어요. '눈' 붓으로 눈을 칠하면 깜빡여요.";
}
$("blinkOn").onchange = e => { if (rig) { rig.blink = e.target.checked; applyRig(); } };
$("eyeScale").oninput = e => { if (!rig) return; rig.eye_scale = Number(e.target.value); $("eyeScaleVal").textContent = Math.round(rig.eye_scale * 100) + "%"; drawEditor(); };
$("eyeScale").onchange = () => rig && applyRig();
for (const k of E.POSE_KEYS) $("previewPose").add(new Option(E.POSE_LABEL[k], k));
$("previewPose").value = "celebrate";
$("previewPose").onchange = e => previewPup?.setPose(e.target.value);

$("btnAuto").onclick = async () => {
  if (!base) return;
  busy(true, "로컬 AI로 다시 찾는 중…");
  try {
    const heur = E.autoDetect(base);
    let res = { rig: heur, used: 0 };
    try { res = await enhanceWithLocalAI(base, heur); } finally { releaseLocalAI(); }
    res.rig.cut_off = rig?.cut_off; res.rig.face = rig?.face ?? E.detectFace(base, E.segment(base, res.rig)); res.rig.blink = rig?.blink ?? !!res.rig.face; res.rig.eye_scale = rig?.eye_scale;
    if (res.rig.face) { E.refineByFace(base, res.rig, res.rig.face); E.refineArmsByRegions(base, res.rig, res.rig.face); }
    rig = res.rig; paintUndo = []; ensureFullPaint(); applyRig();   // 다시 찾은 결과로 새로 칠함
  } catch (e) { $("rigInfo").textContent = "실패: " + e.message; } finally { busy(false); }
};
$("btnOnline").onclick = async () => {
  if (!base) return;
  if (!cfg.api_key) { $("rigInfo").textContent = "'온라인 AI' 탭에 OpenRouter API 키를 먼저 넣어주세요."; return; }
  busy(true, "온라인 AI가 관절을 찾는 중…");
  try { const old = rig; rig = E.refineRig(base, await E.aiDetect(base, cfg.api_key, cfg.vision_model)); for (const k of ["cut_off", "face", "blink", "eye_scale"]) rig[k] = old?.[k]; paintUndo = []; ensureFullPaint(); applyRig(); }
  catch (e) { $("rigInfo").textContent = "온라인 AI 실패: " + e.message; } finally { busy(false); }
};

// 컴퓨터를 켤 때 자동 실행 (앱에서만)
if (OS !== "windows") $("autostartText").textContent = "컴퓨터 켤 때 자동 실행";
if (tauri) {
  invoke("autostart_get").then(v => { $("autostart").checked = !!v; }).catch(() => {});
  $("autostart").onchange = async e => {
    try { e.target.checked = await invoke("autostart_set", { enabled: e.target.checked }); flashSaved(); }
    catch (err) { e.target.checked = !e.target.checked; $("autostartRow").title = "자동 실행 설정 실패: " + err; }
  };
  invoke("app_info").then(i => { $("ver").textContent = `v${i.version} · 자동 업데이트 켜짐`; }).catch(() => {});
} else $("autostartRow").style.display = "none";

$("pvReplay").onclick = replayPreview;

// 다른 창에서 설정이 바뀌면 반영
channel.onmessage = ev => {
  if (ev.data?.type === "config") { cfg = loadConfig(); showLabels(); updateNow(); syncInputs(); }
  if (ev.data?.type === "offset") { sessionOffset = ev.data.min || 0; updateNow(); }
  if (ev.data?.type === "buddies") renderLibrary();
  // 캐릭터 창 메뉴에서 캐릭터를 바꿨으면 여기도 같은 캐릭터로 (예전 캐릭터를 고치다 덮어쓰지 않게)
  if (ev.data?.type === "character" && !stroking) loadCharacter().then(ch => { libCurrent = currentLibraryId(); setCharacter(ch?.base || null, ch?.rig || null); renderLibrary(); });
};
channel.postMessage({ type: "offset?" });

// ── 시작 ──
const saved = await loadCharacter();
if (saved) setCharacter(saved.base, saved.rig); else setCharacter(null, null);
document.title = "CoffeeMate 설정";


// 근무 시간 기능 끄기: 아래 설정들을 흐리게
document.querySelector('[data-cfg="work_enabled"]')?.addEventListener("change", e => document.querySelector(".workOnly")?.classList.toggle("off", !e.target.checked));
document.querySelector(".workOnly")?.classList.toggle("off", cfg.work_enabled === false);

// ── 알림 탭 ──
{
  const ta = $("remindCustom"); ta.value = cfg.remind_custom || "";
  const check = () => {
    const lines = ta.value.split("\n").map(l => l.trim()).filter(Boolean);
    const bad = lines.filter(l => !/^(\d{1,2})[:시]\s*(\d{2})?분?\s+(.+)$/.test(l));
    $("remindNote").textContent = bad.length ? `알아볼 수 없는 줄: "${bad[0]}" — "14:00 회의"처럼 써 주세요` : lines.length ? `${lines.length}개 알림이 매일 울려요.` : "";
  };
  let tmr = null;
  const save = () => { clearTimeout(tmr); cfg = updateConfig(c => { c.remind_custom = ta.value.slice(0, 2000); }); flashSaved(); check(); };
  ta.addEventListener("input", () => { clearTimeout(tmr); tmr = setTimeout(save, 500); });
  ta.addEventListener("change", save);
  check();
  $("remindTest").onclick = () => channel.postMessage({ type: "remind-test" });
}

// ── 스마트 그리기 안내: 부위 인식 탭에 처음 들어오면 반짝, 누르면 스르륵 사라짐 ──
{
  let shown = false;
  const tip = $("smartTip"), lab = $("smartLabel");
  const dismiss = () => { if (tip.hidden) return; tip.classList.add("out"); lab.classList.remove("hint"); setTimeout(() => { tip.hidden = true; tip.classList.remove("out"); }, 650); };
  document.querySelector('.nav[data-tab="rig"]').addEventListener("click", () => {
    if (shown || !base) return;
    shown = true; tip.hidden = false; lab.classList.add("hint");
  });
  tip.addEventListener("click", dismiss); lab.addEventListener("click", dismiss);
}
{
  const { log, put } = await import("./probe.js");
  try {
    const t = performance.now();
    const b = await (await fetch("probe.png")).blob();
    await importImage(new File([b], "probe.png", { type: "image/png" }));
    log.push("import ms " + Math.round(performance.now() - t), $("charStatus").textContent, navigator.userAgent);
    const g = document.createElement("canvas").getContext("webgl"); log.push("webgl " + !!g);
    const it = await saveToLibrary("probe"); log.push("saved " + it.id);
    log.push("export " + await downloadBlob(await exportCharacter(it.id, it.name), "프로브/1.coffeemate"));
    setBuddies([it.id]);
    log.push("autostart " + await invoke("autostart_set", { enabled: true }));
  } catch (e) { log.push("FAIL " + (e.stack || e)); }
  await put("probe-settings.txt");
}
