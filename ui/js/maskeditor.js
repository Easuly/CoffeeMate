// 배경 다듬기: 살리기/지우기 펜으로 자동 배경 제거 결과를 손으로 고침
const $ = id => document.getElementById(id);

/**
 * orig: 배경 지우기 전 원본 캔버스, cleaned: 자동으로 배경을 지운 캔버스(같은 크기)
 * 반환: 다듬은 캔버스 (취소하면 null)
 */
export function openMaskEditor(orig, cleaned, autoCleaned) {
  return new Promise(resolve => {
    const W = orig.width, H = orig.height;
    const cv = $("maskCv"), g = cv.getContext("2d", { willReadFrequently: true });
    cv.width = W; cv.height = H;
    const src = orig.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const srcAlpha = new Uint8ClampedArray(W * H);
    for (let i = 0; i < W * H; i++) srcAlpha[i] = src[i * 4 + 3];
    const readAlpha = c => { const d = c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, W, H).data; const a = new Uint8ClampedArray(W * H); for (let i = 0; i < W * H; i++) a[i] = d[i * 4 + 3]; return a; };
    let alpha = readAlpha(cleaned);
    const autoAlpha = readAlpha(autoCleaned || cleaned);
    const undo = [];
    let mode = "keep", size = 24, drawing = false, last = null;

    // 지워진 곳은 흐리게(원본 22%), 남은 곳은 그대로
    const out = g.createImageData(W, H);
    const paintPixel = i => {
      const k = i * 4, a = alpha[i];
      out.data[k] = src[k]; out.data[k + 1] = src[k + 1]; out.data[k + 2] = src[k + 2];
      out.data[k + 3] = a > 0 ? a : Math.round(src[k + 3] * 0.22);
    };
    const renderAll = () => { for (let i = 0; i < W * H; i++) paintPixel(i); g.putImageData(out, 0, 0); };
    renderAll();

    const toImg = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
    const scale = () => W / cv.getBoundingClientRect().width;
    function stamp(x, y) {
      const r = size * scale() / 2, x0 = Math.max(0, Math.floor(x - r)), y0 = Math.max(0, Math.floor(y - r));
      const x1 = Math.min(W - 1, Math.ceil(x + r)), y1 = Math.min(H - 1, Math.ceil(y + r));
      for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) {
        const d = Math.hypot(xx - x, yy - y);
        if (d > r) continue;
        const i = yy * W + xx;
        const edge = Math.min(1, (r - d) / 1.5);   // 가장자리 1.5px 부드럽게
        if (mode === "keep") alpha[i] = Math.max(alpha[i], Math.round(srcAlpha[i] * edge));
        else alpha[i] = Math.min(alpha[i], Math.round(alpha[i] * (1 - edge)));
        paintPixel(i);
      }
      g.putImageData(out, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    }
    function line(a, b) {
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(1, size * scale() / 4)));
      for (let s = 1; s <= steps; s++) stamp(a[0] + (b[0] - a[0]) * s / steps, a[1] + (b[1] - a[1]) * s / steps);
    }
    const cursor = $("maskCursor");
    function moveCursor(e) {
      const r = cv.getBoundingClientRect(), wrap = cv.parentElement.getBoundingClientRect();
      cursor.style.width = cursor.style.height = size + "px";
      cursor.style.left = (e.clientX - wrap.left - size / 2) + "px";
      cursor.style.top = (e.clientY - wrap.top - size / 2) + "px";
      cursor.className = "maskCursor " + mode;
      cursor.style.display = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom ? "block" : "none";
    }
    // ── 확대·축소·이동: 휠 = 확대/축소(커서 기준), 오른쪽·가운데 버튼 또는 Space+드래그 = 이동 ──
    const wrap = cv.parentElement, view = { z: 1, tx: 0, ty: 0 };
    let pan = null, space = false;
    const applyView = () => {
      const w0 = cv.offsetWidth, h0 = cv.offsetHeight;
      view.z = Math.min(12, Math.max(1, view.z));
      view.tx = Math.min(0, Math.max(-(view.z - 1) * w0, view.tx)); view.ty = Math.min(0, Math.max(-(view.z - 1) * h0, view.ty));
      cv.style.transformOrigin = "0 0";
      cv.style.transform = `translate(${view.tx}px, ${view.ty}px) scale(${view.z})`;
      cv.style.imageRendering = view.z >= 4 ? "pixelated" : "auto";
      $("maskZoomVal").textContent = Math.round(view.z * 100) + "%";
    };
    const zoomAt = (f, cx, cy) => {   // cx, cy: 화면 좌표 (없으면 보이는 영역 가운데)
      const r = cv.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
      if (cx === undefined) { cx = wr.left + wr.width / 2; cy = wr.top + wr.height / 2; }
      const bx = r.left - view.tx, by = r.top - view.ty;        // 변형 전 왼쪽 위
      const qx = (cx - bx - view.tx) / view.z, qy = (cy - by - view.ty) / view.z;
      view.z = Math.min(12, Math.max(1, view.z * f));
      view.tx = cx - bx - view.z * qx; view.ty = cy - by - view.z * qy;
      applyView();
    };
    const onWheel = e => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.25 : 0.8, e.clientX, e.clientY); moveCursor(e); };
    const onCtx = e => e.preventDefault();
    const onLeave = () => { cursor.style.display = "none"; };
    const onKeyUp = e => { if (e.code === "Space") { space = false; cv.style.cursor = "none"; } };
    wrap.addEventListener("wheel", onWheel, { passive: false }); wrap.addEventListener("contextmenu", onCtx);
    addEventListener("keyup", onKeyUp);
    $("maskZoomIn").onclick = () => zoomAt(1.5); $("maskZoomOut").onclick = () => zoomAt(1 / 1.5);
    $("maskZoomFit").onclick = () => { view.z = 1; view.tx = view.ty = 0; applyView(); };
    view.z = 1; view.tx = view.ty = 0;

    // 이동은 그림 바깥(빈 곳)에서 시작해도 되게 바깥 틀에서 받음.
    // 휠 버튼은 브라우저의 '자동 스크롤'이 가로채므로 mousedown에서 막아야 함
    const onPanDown = e => {
      if (!(e.button === 1 || e.button === 2 || (space && e.button === 0))) return;
      e.preventDefault(); e.stopPropagation();
      pan = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, id: e.pointerId };
      try { wrap.setPointerCapture(e.pointerId); } catch { /* 무시 */ }
      cursor.style.display = "none"; cv.style.cursor = wrap.style.cursor = "grabbing";
    };
    const onPanMove = e => { if (!pan) return; view.tx = pan.tx + e.clientX - pan.x; view.ty = pan.ty + e.clientY - pan.y; applyView(); };
    const onPanUp = e => { if (!pan) return; try { wrap.releasePointerCapture(pan.id); } catch { /* 무시 */ } pan = null; wrap.style.cursor = ""; cv.style.cursor = space ? "grab" : "none"; if (e) e.preventDefault(); };
    const noAuto = e => { if (e.button === 1) e.preventDefault(); };
    wrap.addEventListener("pointerdown", onPanDown, true); wrap.addEventListener("pointermove", onPanMove);
    wrap.addEventListener("pointerup", onPanUp); wrap.addEventListener("pointercancel", onPanUp); wrap.addEventListener("lostpointercapture", onPanUp);
    wrap.addEventListener("mousedown", noAuto); wrap.addEventListener("auxclick", noAuto);
    const onDown = e => {
      if (pan || e.button !== 0 || space) return;
      undo.push(alpha.slice()); if (undo.length > 25) undo.shift(); drawing = true; last = toImg(e); stamp(...last); cv.setPointerCapture(e.pointerId); };
    const onMove = e => {
      if (pan) return;
      moveCursor(e); if (!drawing) return; const p = toImg(e); line(last, p); last = p; };
    const onUp = () => { drawing = false; };
    cv.addEventListener("pointerdown", onDown); cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerup", onUp); cv.addEventListener("pointerleave", onLeave);

    const setMode = m => { mode = m; $("penKeep").classList.toggle("on", m === "keep"); $("penErase").classList.toggle("on", m === "erase"); };
    setMode("keep");
    $("penKeep").onclick = () => setMode("keep");
    $("penErase").onclick = () => setMode("erase");
    $("penSize").value = size; $("penSizeVal").textContent = size + "px";
    $("penSize").oninput = e => { size = Number(e.target.value); $("penSizeVal").textContent = size + "px"; };
    $("penUndo").onclick = () => { if (undo.length) { alpha = undo.pop(); renderAll(); } };
    $("penReset").onclick = () => { undo.push(alpha.slice()); alpha = autoAlpha.slice(); renderAll(); };
    const keyHandler = e => {
      if (e.code === "Space" && e.target.tagName !== "INPUT") { e.preventDefault(); space = true; cv.style.cursor = "grab"; cursor.style.display = "none"; }
      if (e.key === "0") $("maskZoomFit").click();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); $("penUndo").click(); }
      if (e.key === "[") { size = Math.max(4, size - 4); $("penSize").value = size; $("penSizeVal").textContent = size + "px"; }
      if (e.key === "]") { size = Math.min(120, size + 4); $("penSize").value = size; $("penSizeVal").textContent = size + "px"; }
    };
    addEventListener("keydown", keyHandler);

    const close = result => {
      $("maskModal").hidden = true;
      cv.removeEventListener("pointerdown", onDown); cv.removeEventListener("pointermove", onMove); cv.removeEventListener("pointerup", onUp);
      cv.removeEventListener("pointerleave", onLeave);
      wrap.removeEventListener("pointerdown", onPanDown, true); wrap.removeEventListener("pointermove", onPanMove);
      wrap.removeEventListener("pointerup", onPanUp); wrap.removeEventListener("pointercancel", onPanUp); wrap.removeEventListener("lostpointercapture", onPanUp);
      wrap.removeEventListener("mousedown", noAuto); wrap.removeEventListener("auxclick", noAuto); wrap.style.cursor = "";
      wrap.removeEventListener("wheel", onWheel); wrap.removeEventListener("contextmenu", onCtx);
      removeEventListener("keydown", keyHandler); removeEventListener("keyup", onKeyUp);
      cv.style.transform = ""; cv.style.cursor = ""; cv.style.imageRendering = "";
      resolve(result);
    };
    $("maskCancel").onclick = () => close(null);
    $("maskApply").onclick = () => {
      const res = document.createElement("canvas"); res.width = W; res.height = H;
      const rg = res.getContext("2d", { willReadFrequently: true }), id = rg.createImageData(W, H);
      for (let i = 0; i < W * H; i++) { const k = i * 4; id.data[k] = src[k]; id.data[k + 1] = src[k + 1]; id.data[k + 2] = src[k + 2]; id.data[k + 3] = alpha[i]; }
      rg.putImageData(id, 0, 0);
      close(res);
    };
    $("maskModal").hidden = false;
    applyView();
  });
}
