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
    let mode = "keep", size = 24, drawing = false, last = null, smart = false, loop = null;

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
    // ── 스마트: 대충 둘러싸면, 선을 가까운 경계(외곽선·색이 바뀌는 곳)에 맞춰서 그 안을 지우거나 살림 ──
    // 그린 선에서 d 이내의 띠만 "어느 쪽인지 모름"으로 두고, 확실한 안쪽·바깥쪽에서 각각 색이 덜 바뀌는 길로 번져 들어가 만나는 곳을 경계로 삼음.
    // 색 비교는 살짝 흐린 그림으로 함 → 사진의 자글자글한 무늬에 덜 흔들림. 한 번만 누르면 그 자리의 색 면 하나.
    function smartApply(pts) {
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      const tap = pts.length < 4 || (x1 - x0) * (y1 - y0) < 64;   // 그냥 한 번 누름 → 그 자리의 면 하나
      const d = Math.max(5, Math.round(14 * scale()));   // 선 양쪽으로 화면 기준 14px쯤 (확대하면 더 정밀)
      const m = tap ? Math.round(Math.max(W, H) * 0.35) : d + 3;
      const bx0 = Math.max(0, Math.floor(x0 - m)), by0 = Math.max(0, Math.floor(y0 - m)), bx1 = Math.min(W - 1, Math.ceil(x1 + m)), by1 = Math.min(H - 1, Math.ceil(y1 + m));
      const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1, n = bw * bh;
      const gi = i => (by0 + ((i / bw) | 0)) * W + bx0 + i % bw;   // 상자 안 번호 → 그림 전체 번호
      // 상자 안 그림을 5×5로 흐림
      const B = new Float32Array(n * 3), T = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const k = gi(i) * 4; B[i * 3] = src[k]; B[i * 3 + 1] = src[k + 1]; B[i * 3 + 2] = src[k + 2]; }
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) for (let c = 0; c < 3; c++) {
        let sum = 0, cnt = 0; for (let d = -2; d <= 2; d++) { const xx = x + d; if (xx >= 0 && xx < bw) { sum += B[(y * bw + xx) * 3 + c]; cnt++; } }
        T[(y * bw + x) * 3 + c] = sum / cnt;
      }
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) for (let c = 0; c < 3; c++) {
        let sum = 0, cnt = 0; for (let d = -2; d <= 2; d++) { const yy = y + d; if (yy >= 0 && yy < bh) { sum += T[(yy * bw + x) * 3 + c]; cnt++; } }
        B[(y * bw + x) * 3 + c] = sum / cnt;
      }
      const step = (a, b) => Math.max(Math.abs(B[a * 3] - B[b * 3]), Math.abs(B[a * 3 + 1] - B[b * 3 + 1]), Math.abs(B[a * 3 + 2] - B[b * 3 + 2]));
      // 바뀔 수 있는 칸: 지우기 = 지금 보이는 칸, 살리기 = 지워졌지만 원본에는 있는 칸
      const can = new Uint8Array(n);
      for (let i = 0; i < n; i++) { const k = gi(i); can[i] = mode === "keep" ? (alpha[k] < 128 && srcAlpha[k] > 0 ? 1 : 0) : (alpha[k] >= 128 ? 1 : 0); }
      const set = i => { const k = gi(i); alpha[k] = mode === "keep" ? srcAlpha[k] : 0; };
      const seen = new Uint8Array(n), q = new Int32Array(n);
      let qh = 0, qt = 0;
      const flood = (ok) => {
        while (qh < qt) {
          const i = q[qh++], x = i % bw, y = (i / bw) | 0;
          for (const j of [x > 0 ? i - 1 : -1, x < bw - 1 ? i + 1 : -1, y > 0 ? i - bw : -1, y < bh - 1 ? i + bw : -1])
            if (j >= 0 && !seen[j] && can[j] && ok(j) && step(i, j) <= 9) { seen[j] = 1; q[qt++] = j; }
        }
      };
      if (tap) {
        const px = Math.round(pts[0][0]) - bx0, py = Math.round(pts[0][1]) - by0, s0 = py * bw + px;
        if (px < 0 || py < 0 || px >= bw || py >= bh || !can[s0]) return 0;
        seen[s0] = 1; q[qt++] = s0; flood(() => true);
        let edge = false;
        for (let k = 0; k < qt && !edge; k++) { const x = q[k] % bw, y = (q[k] / bw) | 0; edge = (x === 0 && bx0 > 0) || (x === bw - 1 && bx1 < W - 1) || (y === 0 && by0 > 0) || (y === bh - 1 && by1 < H - 1); }
        if (edge || qt > W * H * 0.4) return -1;   // 너무 넓게 이어지는 면은 한 번에 바꾸지 않음
        for (let k = 0; k < qt; k++) set(q[k]);
        return qt;
      }
      const inside = new Uint8Array(n);
      {
        const c = document.createElement("canvas"); c.width = bw; c.height = bh;
        const cg = c.getContext("2d", { willReadFrequently: true });
        cg.beginPath(); pts.forEach(([x, y], k) => k ? cg.lineTo(x - bx0, y - by0) : cg.moveTo(x - bx0, y - by0)); cg.closePath(); cg.fill();
        const d = cg.getImageData(0, 0, bw, bh).data;
        for (let i = 0; i < n; i++) inside[i] = d[i * 4 + 3] > 127 ? 1 : 0;
      }
      // 선(안팎의 경계)에서 d칸까지의 띠를 구함
      const dist = new Int32Array(n).fill(-1);
      for (let i = 0; i < n; i++) {
        const x = i % bw, y = (i / bw) | 0, v = inside[i];
        if ((x > 0 && inside[i - 1] !== v) || (x < bw - 1 && inside[i + 1] !== v) || (y > 0 && inside[i - bw] !== v) || (y < bh - 1 && inside[i + bw] !== v)) { dist[i] = 0; q[qt++] = i; }
      }
      while (qh < qt) {
        const i = q[qh++], x = i % bw, y = (i / bw) | 0; if (dist[i] >= d) continue;
        for (const j of [x > 0 ? i - 1 : -1, x < bw - 1 ? i + 1 : -1, y > 0 ? i - bw : -1, y < bh - 1 ? i + bw : -1]) if (j >= 0 && dist[j] < 0) { dist[j] = dist[i] + 1; q[qt++] = j; }
      }
      // 띠 밖은 확정(1 = 안, 2 = 밖), 띠 안은 양쪽에서 번져서 정함
      const lab = new Uint8Array(n), cost = new Uint32Array(n).fill(0xffffffff), done = new Uint8Array(n);
      const NB = 1100, buckets = Array.from({ length: NB }, () => []);
      let pending = 0;
      for (let i = 0; i < n; i++) if (dist[i] < 0 || dist[i] >= d) { lab[i] = inside[i] ? 1 : 2; cost[i] = 0; }
      for (let i = 0; i < n; i++) {
        if (!lab[i]) continue;
        const x = i % bw, y = (i / bw) | 0;
        if ((x > 0 && !lab[i - 1]) || (x < bw - 1 && !lab[i + 1]) || (y > 0 && !lab[i - bw]) || (y < bh - 1 && !lab[i + bw])) { buckets[0].push(i); pending++; }
      }
      for (let cur = 0; pending > 0; cur++) {
        const b = buckets[cur % NB];
        for (let k = 0; k < b.length; k++) {
          const i = b[k]; pending--;
          if (done[i] || cost[i] !== cur) continue;
          done[i] = 1;
          const x = i % bw, y = (i / bw) | 0;
          for (const j of [x > 0 ? i - 1 : -1, x < bw - 1 ? i + 1 : -1, y > 0 ? i - bw : -1, y < bh - 1 ? i + bw : -1]) {
            if (j < 0 || done[j] || cost[j] === 0) continue;
            const nc = cur + 1 + Math.min(1000, Math.round(Math.max(0, step(i, j) - 3) * 6));
            if (nc < cost[j]) { cost[j] = nc; lab[j] = lab[i]; buckets[nc % NB].push(j); pending++; }
          }
        }
        b.length = 0;
      }
      let changed = 0;
      for (let i = 0; i < n; i++) if (lab[i] === 1 && can[i]) { set(i); changed++; }
      return changed;
    }
    const smartNote = t => { $("maskSmartNote").textContent = t; };
    function drawLoop() {
      g.putImageData(out, 0, 0);
      if (!loop || loop.length < 2) return;
      const lw = Math.max(1.5, 2 * scale());
      g.save(); g.lineJoin = "round"; g.lineWidth = lw; g.setLineDash([lw * 3, lw * 2]);
      g.strokeStyle = mode === "keep" ? "#7ee2a8" : "#ff8a8a";
      g.beginPath(); loop.forEach(([x, y], k) => k ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); g.restore();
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
      undo.push(alpha.slice()); if (undo.length > 25) undo.shift(); drawing = true; last = toImg(e); cv.setPointerCapture(e.pointerId);
      if (smart) loop = [last]; else stamp(...last); };
    const onMove = e => {
      if (pan) return;
      moveCursor(e); if (!drawing) return; const p = toImg(e);
      if (smart) { if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= 1.5 * scale()) { loop.push(p); last = p; drawLoop(); } return; }
      line(last, p); last = p; };
    const onUp = () => {
      if (drawing && smart && loop) {
        const pts = loop; loop = null;
        const nCh = smartApply(pts);
        if (nCh > 0) { renderAll(); smartNote(mode === "keep" ? "선을 가까운 경계에 맞춰서 살렸어요." : "선을 가까운 경계에 맞춰서 지웠어요."); }
        else { undo.pop(); g.putImageData(out, 0, 0); smartNote(nCh < 0 ? "너무 넓게 이어진 면이에요. 선으로 둘러싸서 범위를 정해 주세요." : "바뀐 곳이 없어요. 지우기/살리기 중 맞는 쪽인지 확인해 주세요."); }
      }
      drawing = false;
    };
    cv.addEventListener("pointerdown", onDown); cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerup", onUp); cv.addEventListener("pointerleave", onLeave);

    const setMode = m => { mode = m; $("penKeep").classList.toggle("on", m === "keep"); $("penErase").classList.toggle("on", m === "erase"); };
    setMode("keep");
    const setSmart = on => {
      smart = on; $("penSmart").classList.toggle("on", on);
      smartNote(on ? "스마트: 지우거나 살릴 곳을 대충 둘러싸면, 선을 가까운 경계(외곽선·색이 바뀌는 곳)에 맞춰 줘요. 한 번만 누르면 그 색 면 하나. 확대하면 더 정밀해요." : "");
    };
    setSmart(false);
    $("penSmart").onclick = () => setSmart(!smart);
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
