// Finds the best place to cut a picture in two: every pixel leans one way or the other, and the cut
// prefers to run along real edges. (Minimum cut by growing two search trees, after Boykov & Kolmogorov.)

/**
 * @param lean  per pixel: above 0 wants in, below 0 wants out
 * @param on    1 where a pixel may take part; everything else is out
 * @param px    colours, 3 per pixel, 0..1
 * @param pull  how much smooth, edge-following outlines matter
 * @returns {Uint8Array} 1 = in
 */
export function bestCut(lean, on, px, W, H, pull = 2.2, floor = .12) {
  const n = W * H, DX = [1, 0, 1, 1], DY = [0, 1, 1, -1];
  // Arc d of pixel i leads to i + step[d]; d + 4 leads back.
  const step = new Int32Array(8), cap = Array.from({ length: 8 }, () => new Float32Array(n));
  for (let d = 0; d < 4; d++) { step[d] = DY[d] * W + DX[d]; step[d + 4] = -step[d]; }
  const back = d => d ^ 4, diff = (i, j) => (px[i * 3] - px[j * 3]) ** 2 + (px[i * 3 + 1] - px[j * 3 + 1]) ** 2 + (px[i * 3 + 2] - px[j * 3 + 2]) ** 2;
  let sum = 0, c = 0; for (let i = 0; i < n - 1; i++) if (on[i] && on[i + 1]) { sum += diff(i, i + 1); c++; }
  const beta = 1 / (2 * sum / Math.max(1, c) + 1e-7);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!on[i]) continue;
    for (let d = 0; d < 4; d++) {
      const X = x + DX[d], Y = y + DY[d]; if (X >= W || Y < 0 || Y >= H) continue; const j = Y * W + X; if (!on[j]) continue;
      cap[d][i] = cap[d + 4][j] = pull * (floor + Math.exp(-beta * diff(i, j))) / (d < 2 ? 1 : Math.SQRT2);
    }
  }
  const NONE = 9, ROOT = 8, tree = new Int8Array(n), up = new Uint8Array(n).fill(NONE), rest = Float32Array.from(lean, (v, i) => on[i] ? v : 0);
  const age = new Int32Array(n), far = new Int32Array(n), queued = new Uint8Array(n); let now = 0;
  let queue = []; const push = i => { if (!queued[i]) { queued[i] = 1; queue.push(i); } };
  for (let i = 0; i < n; i++) if (rest[i]) { tree[i] = rest[i] > 0 ? 1 : -1; up[i] = ROOT; far[i] = 1; push(i); }
  // Room left on the arc from i along d, seen in the direction the tree of `i` sends flow.
  const room = (i, d) => tree[i] > 0 ? cap[d][i] : cap[back(d)][i + step[d]];

  let head = 0, orphans = [];
  const adopt = i => {
    let best = NONE, bestFar = Infinity; const side = tree[i];
    for (let d = 0; d < 8; d++) {
      const j = i + step[d]; if (j < 0 || j >= n || tree[j] !== side || up[j] === NONE) continue;
      if ((side > 0 ? cap[back(d)][j] : cap[d][i]) <= 1e-6) continue;
      let k = j, hops = 0, ok = false; // does it still lead to a root?
      for (;;) { if (age[k] === now) { hops += far[k]; ok = true; break; } const u = up[k]; if (u === NONE) break; hops++; if (u === ROOT) { age[k] = now; far[k] = 1; ok = true; break; } k += step[u]; }
      if (!ok) continue;
      if (hops < bestFar) { bestFar = hops; best = d; }
      for (let q = j, h = hops; age[q] !== now; q += step[up[q]]) { age[q] = now; far[q] = h--; }
    }
    if (best !== NONE) { up[i] = best; age[i] = now; far[i] = bestFar + 1; return; }
    for (let d = 0; d < 8; d++) {
      const j = i + step[d]; if (j < 0 || j >= n || tree[j] !== side) continue;
      if ((side > 0 ? cap[back(d)][j] : cap[d][i]) > 1e-6) push(j);
      if (up[j] < 8 && j + step[up[j]] === i) { up[j] = NONE; orphans.push(j); }
    }
    tree[i] = 0; age[i] = 0;
  };
  while (head < queue.length) {
    const i = queue[head]; if (!tree[i]) { queued[i] = 0; head++; continue; }
    if (head > 1e6) { queue = queue.slice(head); head = 0; }
    let a = -1, b = -1, via = 0;
    for (let d = 0; d < 8; d++) {
      const j = i + step[d]; if (j < 0 || j >= n || !on[j]) continue;
      const left = cap[d][i] + cap[back(d)][j]; if (left <= 1e-6 || room(i, d) <= 1e-6) continue;
      if (!tree[j]) { tree[j] = tree[i]; up[j] = back(d); age[j] = age[i]; far[j] = far[i] + 1; push(j); }
      else if (tree[j] !== tree[i]) { if (tree[i] > 0) { a = i; b = j; via = d; } else { a = j; b = i; via = back(d); } break; }
      else if (age[j] <= age[i] && far[j] > far[i] + 1 && up[j] < 8) { up[j] = back(d); age[j] = age[i]; far[j] = far[i] + 1; }
    }
    if (a < 0) { queued[i] = 0; head++; continue; }
    now++;
    let flow = cap[via][a];
    for (let k = a; ;) { const u = up[k]; if (u === ROOT) { flow = Math.min(flow, rest[k]); break; } const p = k + step[u]; flow = Math.min(flow, cap[back(u)][p]); k = p; }
    for (let k = b; ;) { const u = up[k]; if (u === ROOT) { flow = Math.min(flow, -rest[k]); break; } flow = Math.min(flow, cap[u][k]); k += step[u]; }
    cap[via][a] -= flow; cap[back(via)][b] += flow;
    for (let k = a; ;) { const u = up[k]; if (u === ROOT) { rest[k] -= flow; if (rest[k] <= 1e-6) { rest[k] = 0; up[k] = NONE; orphans.push(k); } break; } const p = k + step[u]; cap[back(u)][p] -= flow; cap[u][k] += flow; if (cap[back(u)][p] <= 1e-6) { cap[back(u)][p] = 0; up[k] = NONE; orphans.push(k); } k = p; }
    for (let k = b; ;) { const u = up[k]; if (u === ROOT) { rest[k] += flow; if (rest[k] >= -1e-6) { rest[k] = 0; up[k] = NONE; orphans.push(k); } break; } const p = k + step[u]; cap[u][k] -= flow; cap[back(u)][p] += flow; if (cap[u][k] <= 1e-6) { cap[u][k] = 0; up[k] = NONE; orphans.push(k); } k = p; }
    while (orphans.length) { const list = orphans; orphans = []; for (const o of list) adopt(o); }
  }
  return Uint8Array.from(tree, v => v > 0 ? 1 : 0);
}
