// 설정 창
import * as E from "./engine.js";
import { enhanceWithLocalAI, releaseLocalAI } from "./localai.js";
import { loadConfig, saveConfig, updateConfig, saveCharacter, saveRig, saveSource, loadSource, clearCharacter, loadCharacter, channel, tauri, invoke } from "./store.js";
import { workStatus, todayEnd, fmtOffset } from "./status.js";

const $ = id => document.getElementById(id);
if (!tauri) document.body.classList.add("no-acrylic");   // 브라우저 미리보기: 아크릴 대신 배경 그림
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
  // 바뀐 값만 최신 설정에 반영 (캐릭터 창에서 바꾼 오늘 퇴근 시간 등을 덮어쓰지 않게)
  const val = cfg[key];
  cfg = key ? updateConfig(c => { c[key] = val; }) : (saveConfig(cfg), cfg);
  flashSaved(); showLabels(); updateNow();
}
function showLabels() { $("sizeVal").textContent = cfg.size + "px"; $("opVal").textContent = Math.round(cfg.opacity * 100) + "%"; }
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
  b.className = "chip" + (cfg.work_days.includes(d) ? " on" : ""); b.textContent = label;
  b.onclick = () => {
    cfg.work_days = cfg.work_days.includes(d) ? cfg.work_days.filter(x => x !== d) : [...cfg.work_days, d];
    b.classList.toggle("on"); commit("work_days");
  };
  $("days").appendChild(b);
}
let sessionOffset = 0;   // 캐릭터 창이 알려주는 이번 실행 동안의 조정값
function updateNow() {
  const c = { ...cfg, _offset: sessionOffset };
  $("nowStatus").textContent = workStatus(c).bubble;
  $("offRow").hidden = !sessionOffset;
  if (sessionOffset) $("offText").textContent = `이번 실행 동안만 퇴근 ${todayEnd(c)} (기본 ${cfg.work_end}보다 ${fmtOffset(sessionOffset)})`;
}
$("btnOffReset").onclick = () => channel.postMessage({ type: "offset-set", min: 0 });
showLabels(); updateNow(); setInterval(updateNow, 10000);

// ── 캐릭터 가져오기 ──
const busy = (on, text = "처리 중…") => { $("busy").classList.toggle("on", on); $("busyText").textContent = text; };
const step = (name, st) => { const el = document.querySelector(`[data-step="${name}"]`); el.className = st || ""; };
const tick = () => new Promise(r => setTimeout(r, 30));   // 화면 갱신할 틈

/** 원본 캔버스 → 배경 제거·인식까지 (steps 표시는 show=true일 때) */
async function analyze(orig, show = true) {
  const st = (n, v) => show && step(n, v);
  st("bg", "run"); await tick();
  const cleaned = E.removeBackground(orig);
  const cutOff = E.touchesEdge(cleaned);
  const b = E.normalize(cleaned);
  st("bg", "ok"); st("sil", "run"); await tick();
  const heur = E.autoDetect(b);
  st("sil", "ok"); st("ai", "run"); await tick();
  let result = { rig: heur, used: 0, score: 0 };
  try { result = await enhanceWithLocalAI(b, heur); } catch (e) { console.warn("로컬 AI 실패", e); }
  finally { releaseLocalAI(); }   // 메모리 바로 반납
  st("ai", "ok"); st("fit", "run"); await tick();
  result.rig.cut_off = cutOff;
  return { base: b, rig: result.rig, used: result.used };
}

async function importImage(file) {
  if (!file || !file.type.startsWith("image/")) return;
  ["bg", "sil", "ai", "fit"].forEach(s => step(s, ""));
  busy(true, "캐릭터 분석 중…");
  const url = URL.createObjectURL(file);
  try {
    const orig = E.imageToCanvas(await E.loadImage(url), 1024);
    const res = await analyze(orig);
    await saveCharacter(res.base, res.rig);
    await saveSource(orig);
    step("fit", "ok");
    setCharacter(res.base, res.rig);
    const parts = ["머리", "몸통", res.rig.has_arms && "팔", res.rig.has_legs && "다리"].filter(Boolean).join(" · ");
    $("charStatus").textContent = `인식 완료: ${parts}` + (res.used ? ` (로컬 AI가 관절 ${res.used}곳을 잡았어요)` : " (실루엣·색 분석으로 찾았어요)") + " — 어긋나면 '부위 인식'에서 고쳐주세요.";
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
}
function drawFit(canvas, b) {
  const g = canvas.getContext("2d"); g.clearRect(0, 0, canvas.width, canvas.height);
  g.drawImage(b, 0, 0, canvas.width, canvas.height);
}
let candidate = null;
async function redraw() {
  if (!base) return;
  if (!cfg.api_key) {
    alert("다시 그리기는 '온라인 AI' 탭의 OpenRouter API 키가 필요해요.");
    document.querySelector('[data-tab="ai"]').click();
    return;
  }
  $("redrawModal").hidden = true;
  busy(true, "AI가 다시 그리는 중… (보통 20~40초)");
  try {
    const ref = (await loadSource()) || base;
    const img = await E.aiRedraw(ref, cfg.api_key, cfg.image_model || "google/gemini-2.5-flash-image");
    $("busyText").textContent = "다시 그린 그림 분석 중…";
    candidate = await analyze(E.imageToCanvas(img, 1024), false);
    drawFit($("cmpOld"), base); drawFit($("cmpNew"), candidate.base);
    const so = E.assessRig(base, rig, { cutOff: !!rig.cut_off }).score;
    const sn = E.assessRig(candidate.base, candidate.rig, { cutOff: !!candidate.rig.cut_off }).score;
    $("cmpOldScore").textContent = `· ${so}점`; $("cmpNewScore").textContent = `· ${sn}점`;
    $("redrawModal").hidden = false;
  } catch (e) {
    alert("다시 그리기 실패: " + e.message);
  } finally { busy(false); }
}
$("btnRedraw").onclick = redraw;
$("btnAgain").onclick = redraw;
$("btnKeep").onclick = () => { $("redrawModal").hidden = true; candidate = null; };
$("btnUseNew").onclick = async () => {
  if (!candidate) return;
  $("redrawModal").hidden = true;
  await saveCharacter(candidate.base, candidate.rig);   // 원본(source)은 그대로 두고 다음 다시 그리기 참고용으로 씀
  setCharacter(candidate.base, candidate.rig);
  $("charStatus").textContent = "다시 그린 그림으로 바꿨어요.";
  candidate = null;
};

$("file").onchange = e => importImage(e.target.files[0]);
const drop = $("drop");
drop.addEventListener("dragover", e => { e.preventDefault(); drop.classList.add("over"); });
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("over"); importImage(e.dataTransfer.files[0]); });
$("btnClear").onclick = async () => {
  if (!confirm("캐릭터를 지울까요? 처음의 하얀 박스로 돌아가요.")) return;
  await clearCharacter(); setCharacter(null, null); $("charStatus").textContent = "지웠어요.";
};

// ── 캐릭터 표시 (원본·갤러리·편집기) ──
function setCharacter(b, r) {
  base = b; rig = r ? structuredClone(r) : null;
  const sc = $("srcCv").getContext("2d");
  sc.clearRect(0, 0, 320, 320);
  $("srcEmpty").style.display = base ? "none" : "";
  if (base) sc.drawImage(base, 0, 0, 320, 320);
  rebuildPuppets();
  drawEditor();
  showAssess();
}
function rebuildPuppets() {
  const g = $("gallery"); g.innerHTML = ""; galleryPups = []; previewPup = null; overlay = null;
  if (!base || !rig) { $("rigInfo").textContent = "먼저 '캐릭터'에서 이미지를 넣어주세요."; return; }
  overlay = E.labelOverlay(base, rig);
  puppet = new E.Puppet(base, rig);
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
  $("hasArms").checked = rig.has_arms !== false; $("hasLegs").checked = rig.has_legs !== false;
  const src = { auto: "실루엣·색 분석", "local-ai": "로컬 AI + 실루엣 보정", ai: "온라인 AI", manual: "직접 수정" }[rig.source] || "자동";
  $("rigInfo").textContent = `현재: ${src}`;
}

// ── 애니메이션 (보이는 것만 그림) ──
function animate(now) {
  requestAnimationFrame(animate);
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

// ── 부위 인식 편집기 ──
const ed = $("editor"), ES = 460, K = ES / E.CANVAS;
const JCOL = j => j.endsWith("shoulder") || j.endsWith("elbow") || j.endsWith("hand") ? "#eb465a" : j.endsWith("hip") || j.endsWith("knee") || j.endsWith("foot") ? "#1eaa64" : j === "pelvis" ? "#3c82ff" : "#ffb400";
const limbOn = j => /shoulder|elbow|hand/.test(j) ? rig.has_arms !== false : /hip|knee|foot/.test(j) ? rig.has_legs !== false : true;
let dragJ = null, hoverJ = null;
function drawEditor() {
  const dpr = devicePixelRatio || 1;
  ed.width = ed.height = Math.round(ES * dpr);
  const g = ed.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (let y = 0; y < ES; y += 16) for (let x = 0; x < ES; x += 16) { g.fillStyle = ((x + y) / 16) % 2 ? "rgba(255,255,255,.07)" : "rgba(255,255,255,.03)"; g.fillRect(x, y, 16, 16); }
  if (!base || !rig) { g.fillStyle = "#7f879b"; g.font = "14px " + getComputedStyle(document.body).fontFamily; g.textAlign = "center"; g.fillText("먼저 '캐릭터'에서 이미지를 넣어주세요", ES / 2, ES / 2); return; }
  g.drawImage(base, 0, 0, ES, ES);
  if ($("showParts").checked && overlay) { g.globalAlpha = 0.5; g.drawImage(overlay, 0, 0, ES, ES); g.globalAlpha = 1; }
  const J = rig.joints;
  for (const [a, b] of E.BONES) {
    g.lineCap = "round";
    g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 5; g.beginPath(); g.moveTo(J[a][0] * K, J[a][1] * K); g.lineTo(J[b][0] * K, J[b][1] * K); g.stroke();
    g.strokeStyle = limbOn(b) ? "#262a36" : "#b0b4bf"; g.lineWidth = 2; g.setLineDash(limbOn(b) ? [] : [4, 4]); g.stroke(); g.setLineDash([]);
  }
  for (const j of E.JOINTS) {
    const r = j === dragJ || j === hoverJ ? 8 : 6;
    g.beginPath(); g.arc(J[j][0] * K, J[j][1] * K, r, 0, Math.PI * 2);
    g.fillStyle = limbOn(j) ? JCOL(j) : "#b9bcc6"; g.fill(); g.lineWidth = 2.5; g.strokeStyle = "#fff"; g.stroke();
  }
}
const evPos = e => { const r = ed.getBoundingClientRect(); return [(e.clientX - r.left) * ES / r.width, (e.clientY - r.top) * ES / r.height]; };
const nearest = ([x, y]) => { let best = null, bd = 14; for (const j of E.JOINTS) { const d = Math.hypot(rig.joints[j][0] * K - x, rig.joints[j][1] * K - y); if (d < bd) { bd = d; best = j; } } return best; };
function showTip(j, pos) {
  const tip = $("tip");
  if (!j || !pos) { tip.style.display = "none"; return; }
  const sc = ed.getBoundingClientRect().width / ES, x = pos[0] * sc, y = pos[1] * sc;
  tip.textContent = E.JOINT_LABEL[j]; tip.style.display = "block";
  tip.style.left = (x + 24) + "px"; tip.style.top = (y - 14) + "px";
}
ed.addEventListener("pointerdown", e => { if (!rig) return; dragJ = nearest(evPos(e)); if (dragJ) ed.setPointerCapture(e.pointerId); drawEditor(); });
ed.addEventListener("pointermove", e => {
  if (!rig) return;
  const p = evPos(e);
  if (dragJ) {
    rig.joints[dragJ] = [Math.round(Math.min(511, Math.max(0, p[0] / K)) * 10) / 10, Math.round(Math.min(511, Math.max(0, p[1] / K)) * 10) / 10];
    showTip(dragJ, p); drawEditor();
  } else {
    const h = nearest(p);
    if (h !== hoverJ) { hoverJ = h; ed.style.cursor = h ? "grab" : "crosshair"; drawEditor(); }
    showTip(h, p);
  }
});
ed.addEventListener("pointerup", () => { if (!dragJ) return; dragJ = null; rig.source = "manual"; applyRig(); });
ed.addEventListener("pointerleave", () => { hoverJ = null; showTip(null); });
function applyRig() { saveRig(rig); flashSaved(); rebuildPuppets(); drawEditor(); showAssess(); }
$("hasArms").onchange = e => { if (rig) { rig.has_arms = e.target.checked; applyRig(); } };
$("hasLegs").onchange = e => { if (rig) { rig.has_legs = e.target.checked; applyRig(); } };
$("showParts").onchange = drawEditor;
for (const k of E.POSE_KEYS) $("previewPose").add(new Option(E.POSE_LABEL[k], k));
$("previewPose").value = "celebrate";
$("previewPose").onchange = e => previewPup?.setPose(e.target.value);
for (const [label, color] of [["머리", "head"], ["몸통", "torso"], ["윗팔", "l_uarm"], ["아랫팔", "l_farm"], ["허벅지", "l_thigh"], ["종아리", "l_shin"]])
  $("legend").insertAdjacentHTML("beforeend", `<div><span style="background:rgb(${E.PART_COLOR[color]})"></span>${label}</div>`);

$("btnAuto").onclick = async () => {
  if (!base) return;
  busy(true, "로컬 AI로 다시 찾는 중…");
  try {
    const heur = E.autoDetect(base);
    let res = { rig: heur, used: 0 };
    try { res = await enhanceWithLocalAI(base, heur); } finally { releaseLocalAI(); }
    rig = res.rig; applyRig();
  } catch (e) { $("rigInfo").textContent = "실패: " + e.message; } finally { busy(false); }
};
$("btnOnline").onclick = async () => {
  if (!base) return;
  if (!cfg.api_key) { alert("'온라인 AI' 탭에 OpenRouter API 키를 먼저 넣어주세요."); return; }
  busy(true, "온라인 AI가 관절을 찾는 중…");
  try { rig = E.refineRig(base, await E.aiDetect(base, cfg.api_key, cfg.vision_model)); applyRig(); }
  catch (e) { $("rigInfo").textContent = "온라인 AI 실패: " + e.message; } finally { busy(false); }
};

// Windows 시작 시 자동 실행 (exe에서만)
if (tauri) {
  invoke("autostart_get").then(v => { $("autostart").checked = !!v; }).catch(() => {});
  $("autostart").onchange = async e => {
    try { e.target.checked = await invoke("autostart_set", { enabled: e.target.checked }); flashSaved(); }
    catch (err) { alert("자동 실행 설정 실패: " + err); e.target.checked = !e.target.checked; }
  };
  invoke("app_info").then(i => { $("ver").textContent = `v${i.version} · 자동 업데이트 켜짐`; }).catch(() => {});
} else $("autostartRow").style.display = "none";

// 다른 창에서 설정이 바뀌면 반영
channel.onmessage = ev => {
  if (ev.data?.type === "config") { cfg = loadConfig(); showLabels(); updateNow(); }
  if (ev.data?.type === "offset") { sessionOffset = ev.data.min || 0; updateNow(); }
};
channel.postMessage({ type: "offset?" });

// ── 시작 ──
const saved = await loadCharacter();
if (saved) setCharacter(saved.base, saved.rig); else setCharacter(null, null);
document.title = "CoffeeMate 설정";

