// CoffeeMate 그물 변형 엔진
// 그림을 삼각형 그물로 덮고, 뼈가 끄는 점들을 따라 "모양을 최대한 지키면서(ARAP)" 늘려 그림.
// 방식은 Meta Animated Drawings(MIT)의 ARAP 변형을 참고해 단순하게 다시 만든 것.
// 부위마다 그물을 따로 두고(팔이 몸통에 붙어 있어도 따로 움직이게), 관절에서만 꿰매 붙임.

const CANVAS = 512;

/** 자식 → [부모, 꿰매는 방식] ("all": 맞닿은 경계 전체, "joint": 관절 둘레만) */
const PARENT = {
  head: ["torso", "all"], l_ear: ["head", "all"], r_ear: ["head", "all"], tail: ["torso", "all"],
  // 모든 부위를 맞닿은 경계 전체로 꿰맴 → 끊기지 않고 고무처럼 늘어남
  l_uarm: ["torso", "all"], r_uarm: ["torso", "all"], l_farm: ["l_uarm", "all"], r_farm: ["r_uarm", "all"],
  l_thigh: ["torso", "all"], r_thigh: ["torso", "all"], l_shin: ["l_thigh", "all"], r_shin: ["r_thigh", "all"],
};
const ALSO = { tail: ["head", "l_uarm", "r_uarm", "l_thigh", "r_thigh"] };   // 꼬리가 추가로 꿰매지는 이웃
const ROOT_JOINT = { l_uarm: "l_shoulder", r_uarm: "r_shoulder", l_thigh: "l_hip", r_thigh: "r_hip" };
const BONE = {
  l_uarm: ["l_shoulder", "l_elbow"], l_farm: ["l_elbow", "l_hand"], r_uarm: ["r_shoulder", "r_elbow"], r_farm: ["r_elbow", "r_hand"],
  l_thigh: ["l_hip", "l_knee"], l_shin: ["l_knee", "l_foot"], r_thigh: ["r_hip", "r_knee"], r_shin: ["r_knee", "r_foot"],
};

function segInfo(x, y, a, b) {
  const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1;
  const t = ((x - a[0]) * vx + (y - a[1]) * vy) / L2, tc = Math.max(0, Math.min(1, t));
  return { t, d: Math.hypot(x - a[0] - vx * tc, y - a[1] - vy * tc) };
}

/**
 * 띠(외곽선, skyline) 촐레스키: 꼭짓점을 위→아래, 왼→오 순으로 놓으면 행마다 0이 아닌 칸이
 * 가까운 앞쪽에만 몰려서, 밀집 행렬보다 메모리·계산이 수십 배 적음.
 * rows[i]: first[i]..i 칸만 저장
 */
function skylineCholesky(n, first, rows) {
  for (let i = 0; i < n; i++) {
    const fi = first[i], Ri = rows[i];
    for (let j = fi; j <= i; j++) {
      const fj = first[j], Rj = rows[j], k0 = Math.max(fi, fj);
      let s = Ri[j - fi];
      for (let k = k0; k < j; k++) s -= Ri[k - fi] * Rj[k - fj];
      if (j < i) Ri[j - fi] = s / Rj[j - fj];
      else { if (s <= 1e-12) return false; Ri[i - fi] = Math.sqrt(s); }
    }
  }
  return true;
}
function skylineSolve(n, first, rows, b, x) {
  for (let i = 0; i < n; i++) { const fi = first[i], Ri = rows[i]; let s = b[i]; for (let k = fi; k < i; k++) s -= Ri[k - fi] * x[k]; x[i] = s / Ri[i - fi]; }
  for (let i = n - 1; i >= 0; i--) { const fi = first[i], Ri = rows[i]; const xi = (x[i] /= Ri[i - fi]); for (let k = fi; k < i; k++) x[k] -= Ri[k - fi] * xi; }
}

/**
 * 그물 만들기. seg: segment() 결과, parts: buildParts() 결과, J: 관절, extra: { headR, pivots }
 * 반환: 공유 가능한 그물(불변) — 상태(현재 꼭짓점 위치)는 Deformer가 따로 가짐
 */
export function buildMesh(seg, parts, J, headR) {
  const W = CANVAS, masks = seg.masks, names = Object.keys(parts);
  let area = 0;
  for (const p of names) { const m = masks[p]; for (let i = 0; i < W * W; i += 4) area += m[i]; }
  area *= 4;
  const step = Math.max(6, Math.ceil(Math.sqrt(area / 1500)));
  const G = Math.ceil(W / step) + 1;

  // 1) 부위마다 그림이 걸친 칸 → 삼각형, 꼭짓점 키 = (격자점, 부위)
  const keyId = new Map(), rest = [], vPart = [];
  const vid = (gx, gy, pi) => {
    const k = (pi * G + gy) * G + gx;
    let id = keyId.get(k);
    if (id === undefined) { id = rest.length / 2; keyId.set(k, id); rest.push(Math.min(W, gx * step), Math.min(W, gy * step)); vPart.push(pi); }
    return id;
  };
  const tris = {};   // 부위 → [a,b,c,...]
  names.forEach((p, pi) => {
    const m = masks[p], list = [];
    // 픽셀 하나라도 걸친 칸은 모두 (얇은 선이 빠지지 않게, 칸 경계의 픽셀은 이웃 칸도)
    const cell = new Uint8Array(G * G);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      if (!m[y * W + x]) continue;
      const cx = Math.floor(x / step), cy = Math.floor(y / step);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= G - 1 || ny >= G - 1) continue;
        if (x + 1 >= nx * step && x - 1 <= (nx + 1) * step && y + 1 >= ny * step && y - 1 <= (ny + 1) * step) cell[ny * G + nx] = 1;
      }
    }
    for (let gy = 0; gy < G - 1; gy++) for (let gx = 0; gx < G - 1; gx++) {
      if (!cell[gy * G + gx]) continue;
      const a = vid(gx, gy, pi), b = vid(gx + 1, gy, pi), c = vid(gx, gy + 1, pi), d = vid(gx + 1, gy + 1, pi);
      list.push(a, b, c, b, d, c);
    }
    tris[p] = list;
  });

  // 2) 관절 꿰매기: 부모와 같은 격자점에 둘 다 있으면 한 꼭짓점으로 합침
  const n0 = rest.length / 2, uf = new Int32Array(n0).map((_, i) => i);
  const find = i => { while (uf[i] !== i) { uf[i] = uf[uf[i]]; i = uf[i]; } return i; };
  names.forEach((p, pi) => {
    const rel = PARENT[p]; if (!rel) return;
    // 꼬리는 몸통뿐 아니라 머리 옆에도 붙어 있는 일이 많음 → 맞닿은 쪽 모두에 꿰맴 (한쪽만 꿰매면 흔들 때 다른 쪽이 벌어짐)
    for (const parent of [rel[0], ...(ALSO[p] || [])]) {
      const qi = names.indexOf(parent); if (qi < 0) continue;
      if (p === "tail" && seg.softLimbs?.has(parent)) continue;   // 덮개처럼 움직이는 팔: 꼬리는 팔 밑까지 채워져 있으니 꿰매지 않음 (꿰매면 팔 테두리가 꼬리에 끌려 찢김)
      let jc = null, jr = 0;
      if ((rel[1] === "joint" || seg.softLimbs?.has(p)) && ROOT_JOINT[p]) { jc = J[ROOT_JOINT[p]]; jr = Math.max(step * 1.6, (seg.radius[p] || 10) * 2.2); }
      for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
        const a = keyId.get((pi * G + gy) * G + gx), b = keyId.get((qi * G + gy) * G + gx);
        if (a === undefined || b === undefined) continue;
        if (jc && Math.hypot(gx * step - jc[0], gy * step - jc[1]) > jr) continue;
        uf[find(a)] = find(b);
      }
    }
  });
  const remap = new Int32Array(n0).fill(-1); let n = 0;
  for (let i = 0; i < n0; i++) { const r = find(i); if (remap[r] < 0) remap[r] = n++; }
  const P = new Float64Array(n * 2), owner = new Int16Array(n).fill(-1);
  for (let i = 0; i < n0; i++) {
    const r = remap[find(i)];
    P[r * 2] = rest[i * 2]; P[r * 2 + 1] = rest[i * 2 + 1];
    if (owner[r] < 0 || names[vPart[i]] === (PARENT[names[owner[r]]] || [])[0]) owner[r] = vPart[i];   // 꿰맨 점은 부모 쪽 소속
  }
  const triIdx = {};
  for (const p of names) triIdx[p] = Uint16Array.from(tris[p].map(i => remap[find(i)]));
  // 텍스처 좌표용 원래 위치(부위별로 같은 점이라도 위치는 같음)
  // 3) 이웃(간선)
  const nb = Array.from({ length: n }, () => new Set());
  for (const p of names) { const t = triIdx[p]; for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i], t[i + 1], t[i + 2]]; nb[a].add(b).add(c); nb[b].add(a).add(c); nb[c].add(a).add(b); } }
  const adj = nb.map(s => Int32Array.from(s));

  // 4) 손잡이(뼈가 직접 끄는 점): 부위의 "심" 부분만 고정, 관절 둘레는 자유롭게 늘어나게
  const handle = new Int16Array(n).fill(-1);   // 끄는 부위 번호
  const cnt = new Array(names.length).fill(0);
  const torsoW = Math.max(20, Math.abs(J.r_shoulder[0] - J.l_shoulder[0]) * 0.5);
  for (let v = 0; v < n; v++) {
    const pi = owner[v], p = names[pi], x = P[v * 2], y = P[v * 2 + 1];
    let ok = false;
    if (BONE[p]) {
      const s = segInfo(x, y, J[BONE[p][0]], J[BONE[p][1]]), r = seg.radius[p] || 10;
      ok = s.d <= Math.max(r * 0.75, step * 0.8) && s.t >= (p.includes("uarm") || p.includes("thigh") ? 0.38 : 0.3);
    } else if (p === "torso") {
      const s = segInfo(x, y, J.neck, J.pelvis);
      ok = s.d <= torsoW * 0.9 && s.t >= 0.3;
    } else if (p === "head") {
      ok = Math.hypot(x - J.head[0], y - J.head[1]) <= headR * 0.75 && Math.hypot(x - J.neck[0], y - J.neck[1]) >= headR * 0.5;
    } else {   // 귀·꼬리: 뿌리에서 먼 쪽 절반
      const pv = seg.pivots?.[p];
      if (pv) { let far = 0; for (let u = 0; u < n; u++) if (owner[u] === pi) far = Math.max(far, Math.hypot(P[u * 2] - pv[0], P[u * 2 + 1] - pv[1])); ok = Math.hypot(x - pv[0], y - pv[1]) >= far * 0.5; }
      // 다른 부위와 맞닿은 곳 가까이는 손잡이에서 뺌: 꼬리가 머리 옆에 길게 붙어 있을 때 꼬리를 흔들면 볼까지 통째로 끌려가던 것을
      // 이음새 둘레가 완만하게 늘어나며 받아 주게 함
      if (ok && p === "tail") {
        outer: for (const u of adj[v]) { if (owner[u] !== pi) { ok = false; break; } for (const w of adj[u]) if (owner[w] !== pi) { ok = false; break outer; } }
      }
      else ok = true;
    }
    if (ok) { handle[v] = pi; cnt[pi]++; }
  }
  // 손잡이가 하나도 없는 부위(아주 작음)는 전부 손잡이로
  for (let v = 0; v < n; v++) if (cnt[owner[v]] === 0) handle[v] = owner[v];
  // 손잡이 없는 섬(어느 손잡이와도 이어지지 않은 조각)은 자기 부위로 고정해야 계산이 안정됨
  const seen = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (seen[s]) continue;
    const comp = [s]; seen[s] = 1; let has = false;
    for (let k = 0; k < comp.length; k++) { const v = comp[k]; if (handle[v] >= 0) has = true; for (const u of adj[v]) if (!seen[u]) { seen[u] = 1; comp.push(u); } }
    if (!has) for (const v of comp) handle[v] = owner[v];
  }

  // 5) 전역 단계 행렬: 라플라시안 + 손잡이 가중치. 위→아래 순서로 번호를 다시 매겨 띠 모양으로 분해
  const WC = 8;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => P[a * 2 + 1] - P[b * 2 + 1] || P[a * 2] - P[b * 2]);
  const pos = new Int32Array(n); order.forEach((v, i) => { pos[v] = i; });
  const first = new Int32Array(n), rows = new Array(n);
  for (let i = 0; i < n; i++) { const v = order[i]; let f = i; for (const u of adj[v]) if (pos[u] < f) f = pos[u]; first[i] = f; rows[i] = new Float64Array(i - f + 1); }
  for (let i = 0; i < n; i++) {
    const v = order[i];
    rows[i][i - first[i]] = adj[v].length + (handle[v] >= 0 ? WC : 0);
    for (const u of adj[v]) { const j = pos[u]; if (j < i) rows[i][j - first[i]] -= 1; }
  }
  if (!skylineCholesky(n, first, rows)) return null;
  // 6) 말랑함: 손잡이에서 멀수록(그물 몇 칸 떨어졌는지) 크게 출렁 — 머리카락 끝·배·볼 같은 곳
  const hops = new Int16Array(n).fill(-1), qq = []; 
  for (let v = 0; v < n; v++) if (handle[v] >= 0) { hops[v] = 0; qq.push(v); }
  for (let k = 0; k < qq.length; k++) { const v = qq[k]; for (const u of adj[v]) if (hops[u] < 0) { hops[u] = hops[v] + 1; qq.push(u); } }
  const soft = new Float32Array(n);
  for (let v = 0; v < n; v++) soft[v] = Math.min(1, Math.max(0, hops[v]) / 4);
  return { n, P, owner, handle, adj, triIdx, names, first, rows, order, pos, WC, step, soft };
}

/** 그물 하나의 현재 상태 (미리보기 여러 개는 그물을 공유하고 이것만 따로) */
export class Deformer {
  constructor(mesh) {
    this.m = mesh;
    this.Q = Float64Array.from(mesh.P);
    this.T = new Float64Array(mesh.n * 2);
    this.rot = new Float64Array(mesh.n * 2);
    this.bx = new Float64Array(mesh.n); this.by = new Float64Array(mesh.n);
    this.x = new Float64Array(mesh.n); this.y = new Float64Array(mesh.n);
    this.px = new Float64Array(mesh.n); this.py = new Float64Array(mesh.n);
    this.warm = false;
    this.prevQ = null; this.off = new Float64Array(mesh.n * 2); this.vel = new Float64Array(mesh.n * 2); this.R = new Float32Array(mesh.n * 2);
  }
  /** (x,y) 둘레 그물 점들이 실제로 어떻게 움직였는지를 가장 잘 맞추는 2x3 행렬 (눈꺼풀을 늘어난 얼굴에 맞춤) */
  localAffine(x, y, r) {
    const { n, P } = this.m, Q = this.lastR || this.Q;
    let S = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0, su = 0, sv = 0, sxu = 0, syu = 0, sxv = 0, syv = 0;
    for (let rad = r; rad < r * 4 && S < 6; rad *= 1.6) {
      S = sx = sy = sxx = sxy = syy = su = sv = sxu = syu = sxv = syv = 0;
      for (let i = 0; i < n; i++) {
        const px = P[i * 2] - x, py = P[i * 2 + 1] - y, d2 = px * px + py * py;
        if (d2 > rad * rad) continue;
        const w = 1 - Math.sqrt(d2) / rad, u = Q[i * 2], v = Q[i * 2 + 1];
        S += w; sx += w * px; sy += w * py; sxx += w * px * px; sxy += w * px * py; syy += w * py * py;
        su += w * u; sv += w * v; sxu += w * px * u; syu += w * py * u; sxv += w * px * v; syv += w * py * v;
      }
    }
    if (S < 3) return null;
    // [a c e; b d f] · [px py 1] ≈ [u v]  (정규방정식 3x3)
    const A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, S]];
    const det = A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
    if (Math.abs(det) < 1e-6) return null;
    const solve = (b0, b1, b2) => {
      const d = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
      const col = (k) => A.map((row, i) => row.map((v, j) => (j === k ? [b0, b1, b2][i] : v)));
      return [d(col(0)) / det, d(col(1)) / det, d(col(2)) / det];
    };
    const [a, c, e0] = solve(sxu, syu, su), [b, dd, f0] = solve(sxv, syv, sv);
    // 기준점을 (x,y)로 옮겨둔 것을 되돌림: u = a(X-x) + c(Y-y) + e0
    return [a, b, c, dd, e0 - a * x - c * y, f0 - b * x - dd * y];
  }
  /** 그릴 좌표에만 덧붙이는 작은 변형(말하는 입). 계산 상태(Q)는 건드리지 않고 복사본을 돌려줌 */
  nudge(Q, list) {   // list: [{ pi(부위 번호), ax, ay, R, lin(부위 행렬), off, sq }]
    const { n, P, owner } = this.m, out = this.scratch || (this.scratch = new Float32Array(n * 2));
    out.set(Q);
    for (const e of list) {
      const R = Math.max(e.R, this.m.step * 2.2);
      for (let v = 0; v < n; v++) {
        if (owner[v] !== e.pi) continue;
        const rx = P[v * 2] - e.ax, ry = P[v * 2 + 1] - e.ay, d = Math.hypot(rx, ry) / R;
        if (d >= 1) continue;
        const f = (1 - d * d) ** 2, bx = e.off[0] * f - rx * e.sq * f * 0.32, by = e.off[1] * f - ry * e.sq * f * 0.32;
        out[v * 2] += e.lin[0] * bx + e.lin[2] * by; out[v * 2 + 1] += e.lin[1] * bx + e.lin[3] * by;
      }
    }
    return out;
  }
  /** 출렁임(관성): 빨리 움직인 만큼 말랑한 곳이 뒤처졌다가 스프링처럼 돌아옴. 그릴 위치를 돌려줌 */
  jiggle(dt, amount = 1, gy = 0) {   // gy: 화면에서 통째로 위아래로 움직인 양(점프)
    const { n, soft, step } = this.m, Q = this.Q, o = this.off, v = this.vel, R = this.R;
    if (!this.prevQ) this.prevQ = Float64Array.from(Q);
    const pq = this.prevQ, k = 260, c = 13, max = step * 0.9;
    let moving = 0;
    for (let i = 0; i < n * 2; i++) {
      const w = soft[i >> 1] * amount;
      const d = Q[i] - pq[i] + ((i & 1) ? gy : 0);
      if (w > 0) {
        o[i] -= d * w * 0.85;                       // 몸이 움직인 반대쪽으로 남음
        v[i] += (-k * o[i] - c * v[i]) * dt;
        o[i] += v[i] * dt;
        if (o[i] > max) { o[i] = max; v[i] = 0; } else if (o[i] < -max) { o[i] = -max; v[i] = 0; }
        moving += Math.abs(o[i]) + Math.abs(v[i]) * 0.05;
      } else { o[i] = 0; v[i] = 0; }
      R[i] = Q[i] + o[i];
      pq[i] = Q[i];
    }
    this.lastR = R;
    this.moving = moving / n > 0.02;
    return R;
  }
  /** M: 부위 이름 → 2x3 행렬 (기본 좌표 → 기본 좌표). iters: 반복 횟수 */
  solve(M, iters = 2) {
    const { n, P, owner, handle, adj, names, WC } = this.m, Q = this.Q, T = this.T;
    // 손잡이 목표 위치(+처음엔 각 점을 자기 부위 행렬로 옮겨서 출발점으로)
    for (let v = 0; v < n; v++) {
      const pi = handle[v] >= 0 ? handle[v] : owner[v], m = M[names[pi]];
      const x = P[v * 2], y = P[v * 2 + 1];
      T[v * 2] = m[0] * x + m[2] * y + m[4]; T[v * 2 + 1] = m[1] * x + m[3] * y + m[5];
    }
    if (!this.warm) { Q.set(T); this.warm = true; }
    const rc = this.rot, bx = this.bx, by = this.by;
    for (let it = 0; it < iters; it++) {
      // 지역 단계: 점마다 가장 잘 맞는 회전
      for (let v = 0; v < n; v++) {
        let a = 0, b = 0;
        const px = P[v * 2], py = P[v * 2 + 1], qx = Q[v * 2], qy = Q[v * 2 + 1];
        for (const u of adj[v]) {
          const ex = px - P[u * 2], ey = py - P[u * 2 + 1], fx = qx - Q[u * 2], fy = qy - Q[u * 2 + 1];
          a += ex * fx + ey * fy; b += ex * fy - ey * fx;
        }
        const l = Math.hypot(a, b) || 1;
        rc[v * 2] = a / l; rc[v * 2 + 1] = b / l;   // cos, sin
      }
      // 전역 단계
      for (let v = 0; v < n; v++) {
        let sx = 0, sy = 0;
        const px = P[v * 2], py = P[v * 2 + 1], cv = rc[v * 2], sv = rc[v * 2 + 1];
        for (const u of adj[v]) {
          const c = (cv + rc[u * 2]) / 2, s = (sv + rc[u * 2 + 1]) / 2;
          const ex = px - P[u * 2], ey = py - P[u * 2 + 1];
          sx += c * ex - s * ey; sy += s * ex + c * ey;
        }
        if (handle[v] >= 0) { sx += WC * T[v * 2]; sy += WC * T[v * 2 + 1]; }
        bx[v] = sx; by[v] = sy;
      }
      const { first, rows, order } = this.m, px = this.px, py = this.py;
      for (let i = 0; i < n; i++) { px[i] = bx[order[i]]; py[i] = by[order[i]]; }
      skylineSolve(n, first, rows, px, this.x); skylineSolve(n, first, rows, py, this.y);
      for (let i = 0; i < n; i++) { const v = order[i]; Q[v * 2] = this.x[i]; Q[v * 2 + 1] = this.y[i]; }
    }
    return Q;
  }
}

// ───────────────────────── WebGL 그리기 (모든 퍼펫이 하나를 같이 씀) ─────────────────────────
let GL = null;
function initGL() {
  if (GL !== null) return GL;
  try {
    const opt = { premultipliedAlpha: true, alpha: true, antialias: true, preserveDrawingBuffer: true };
    let c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(4, 4) : document.createElement("canvas");
    let gl = c.getContext("webgl", opt);
    if (!gl) { c = document.createElement("canvas"); gl = c.getContext("webgl", opt); }   // 조금 옛날 맥: OffscreenCanvas는 있는데 WebGL은 안 됨
    if (!gl) return (GL = false);
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, `
      attribute vec2 aPos; attribute vec2 aRest;
      uniform vec2 uSize; uniform vec4 uV; uniform vec2 uVt; uniform vec4 uTex;
      varying vec2 vUv;
      void main() {
        vec2 d = vec2(uV.x * aPos.x + uV.z * aPos.y + uVt.x, uV.y * aPos.x + uV.w * aPos.y + uVt.y);
        gl_Position = vec4(d.x / uSize.x * 2.0 - 1.0, 1.0 - d.y / uSize.y * 2.0, 0.0, 1.0);
        vUv = (aRest - uTex.xy) / uTex.zw;
      }`));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `
      precision mediump float; uniform sampler2D uImg; varying vec2 vUv;
      void main() {
        if (vUv.x < 0.0 || vUv.y < 0.0 || vUv.x > 1.0 || vUv.y > 1.0) { gl_FragColor = vec4(0.0); return; }
        gl_FragColor = texture2D(uImg, vUv);
      }`));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return (GL = false);
    gl.useProgram(prog);
    const loc = n => gl.getUniformLocation(prog, n);
    GL = { c, gl, prog, aPos: gl.getAttribLocation(prog, "aPos"), aRest: gl.getAttribLocation(prog, "aRest"),
      uSize: loc("uSize"), uV: loc("uV"), uVt: loc("uVt"), uTex: loc("uTex"),
      posBuf: gl.createBuffer(), restBuf: gl.createBuffer(), idxBuf: gl.createBuffer(), tex: new WeakMap(),
      // 캔버스가 버려지면 그 텍스처도 GPU에서 지움 (칠할 때마다 캐릭터를 다시 만들어도 메모리가 안 쌓이게)
      reg: typeof FinalizationRegistry !== "undefined" ? new FinalizationRegistry(t => { try { gl.deleteTexture(t); } catch { /* 문맥이 이미 없어짐 */ } }) : null };
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    return GL;
  } catch (e) { console.warn("WebGL 사용 불가, 기본 그리기로", e); return (GL = false); }
}
export const glAvailable = () => !!initGL();

function texFor(G, canvas, dynamic) {
  const gl = G.gl;
  let t = G.tex.get(canvas);
  if (!t) { t = gl.createTexture(); G.tex.set(canvas, t); G.reg?.register(canvas, t, canvas); dynamic = true; gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
  gl.bindTexture(gl.TEXTURE_2D, t);
  if (dynamic) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  return t;
}

/** 더 안 쓰는 캔버스들의 텍스처를 바로 지움 */
export function dropTextures(canvases) {
  const G = GL; if (!G) return;
  for (const c of canvases) { const t = c && G.tex.get(c); if (!t) continue; G.gl.deleteTexture(t); G.tex.delete(c); G.reg?.unregister(c); }
}

/**
 * 그물을 그려서 ctx에 붙임. order: 그릴 부위 순서, Q: 변형된 꼭짓점, V: 기본좌표→화면(장치 픽셀) 행렬,
 * tex: 부위 → { canvas, x0, y0, dynamic }, between(p): 부위 하나 그린 뒤 2D로 덧그릴 것(눈꺼풀)
 */
export function renderMesh(ctx, mesh, Q, V, order, tex, between) {
  const G = initGL(); if (!G) return false;
  const gl = G.gl, W = ctx.canvas.width, H = ctx.canvas.height;
  // 절전 복귀·그래픽 드라이버 재시작 등으로 GPU 문맥을 잃으면: 이번 프레임은 조각 방식으로, 다음에 다시 만듦
  if (gl.isContextLost()) { GL = null; return false; }
  if (G.c.width !== W || G.c.height !== H) { G.c.width = W; G.c.height = H; }
  gl.viewport(0, 0, W, H);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform2f(G.uSize, W, H); gl.uniform4f(G.uV, V[0], V[1], V[2], V[3]); gl.uniform2f(G.uVt, V[4], V[5]);
  if (!G.pos || G.pos.length !== Q.length) G.pos = new Float32Array(Q.length);   // 매 프레임 새 배열을 만들지 않게
  G.pos.set(Q);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.posBuf); gl.bufferData(gl.ARRAY_BUFFER, G.pos, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(G.aPos); gl.vertexAttribPointer(G.aPos, 2, gl.FLOAT, false, 0, 0);
  if (G.lastRest !== mesh) { gl.bindBuffer(gl.ARRAY_BUFFER, G.restBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.P), gl.STATIC_DRAW); G.lastRest = mesh; }
  gl.bindBuffer(gl.ARRAY_BUFFER, G.restBuf);
  gl.enableVertexAttribArray(G.aRest); gl.vertexAttribPointer(G.aRest, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, G.idxBuf);
  // 눈꺼풀처럼 중간에 2D로 그릴 게 있으면 거기서 끊어서 붙임
  const flush = () => { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(G.c, 0, 0); ctx.restore(); gl.clear(gl.COLOR_BUFFER_BIT); };
  for (const p of order) {
    const idx = mesh.triIdx[p], t = tex[p];
    if (!idx || !idx.length || !t) continue;
    texFor(G, t.canvas, t.dynamic);
    gl.uniform4f(G.uTex, t.x0, t.y0, t.canvas.width, t.canvas.height);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.DYNAMIC_DRAW);
    gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
    if (between && between(p, false)) { flush(); between(p, true); }
  }
  flush();
  return true;
}
