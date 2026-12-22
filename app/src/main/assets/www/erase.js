// Takes something out of a picture and rebuilds what was behind it, by borrowing small
// patches from the rest of the picture (PatchMatch). No model involved.

/** Shrinks RGB planes and the hole by half. */
function half(img) {
  const { w, h, px, hole } = img, W = w >> 1, H = h >> 1, out = new Float32Array(W * H * 3), gone = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = y * W + x; let n = 0; const c = [0, 0, 0];
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const i = (y * 2 + dy) * w + x * 2 + dx;
      if (!hole[i]) { n++; for (let k = 0; k < 3; k++) c[k] += px[i * 3 + k]; }
    }
    if (n < 2) gone[o] = 1;
    for (let k = 0; k < 3; k++) out[o * 3 + k] = n ? c[k] / n : 0;
  }
  return { w: W, h: H, px: out, hole: gone };
}

/** A smooth first guess: the edges of the hole bleed inwards. */
function bleed({ w, h, px, hole }) {
  const todo = []; for (let i = 0; i < hole.length; i++) if (hole[i]) todo.push(i);
  const known = Uint8Array.from(hole, v => v ? 0 : 1);
  let ring = todo;
  while (ring.length) {
    const next = [], done = [];
    for (const i of ring) {
      const x = i % w, y = i / w | 0; let n = 0; const c = [0, 0, 0];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, j = Y * w + X;
        if (X >= 0 && Y >= 0 && X < w && Y < h && known[j]) { n++; for (let k = 0; k < 3; k++) c[k] += px[j * 3 + k]; }
      }
      if (n) { for (let k = 0; k < 3; k++) px[i * 3 + k] = c[k] / n; done.push(i); } else next.push(i);
    }
    if (!done.length) break;
    done.forEach(i => { known[i] = 1; }); ring = next;
  }
  for (let r = 0; r < 60; r++) for (const i of todo) {
    const x = i % w, y = i / w | 0, l = x ? i - 1 : i, q = x < w - 1 ? i + 1 : i, u = y ? i - w : i, d = y < h - 1 ? i + w : i;
    for (let k = 0; k < 3; k++) px[i * 3 + k] = (px[l * 3 + k] + px[q * 3 + k] + px[u * 3 + k] + px[d * 3 + k]) / 4;
  }
}

/** For plain backgrounds (sky, studio paper): one seamless blend, worked out from coarse to fine. */
export function smoothFill(rgb, w, h, hole) {
  const levels = [{ w, h, px: Float32Array.from(rgb), hole }];
  while (Math.min(levels.at(-1).w, levels.at(-1).h) > 12) levels.push(half(levels.at(-1)));
  for (let l = levels.length - 1; l >= 0; l--) {
    const L = levels[l], P = levels[l + 1];
    if (!P) { bleed(L); continue; }
    const todo = []; for (let i = 0; i < L.hole.length; i++) if (L.hole[i]) todo.push(i);
    for (const i of todo) {
      const fx = Math.min(P.w - 1, Math.max(0, (i % L.w + .5) / 2 - .5)), fy = Math.min(P.h - 1, Math.max(0, ((i / L.w | 0) + .5) / 2 - .5));
      const x0 = fx | 0, y0 = fy | 0, x1 = Math.min(P.w - 1, x0 + 1), y1 = Math.min(P.h - 1, y0 + 1), a = fx - x0, b = fy - y0;
      for (let k = 0; k < 3; k++) L.px[i * 3 + k] = (P.px[(y0 * P.w + x0) * 3 + k] * (1 - a) + P.px[(y0 * P.w + x1) * 3 + k] * a) * (1 - b) + (P.px[(y1 * P.w + x0) * 3 + k] * (1 - a) + P.px[(y1 * P.w + x1) * 3 + k] * a) * b;
    }
    for (let r = 0; r < 24; r++) for (const i of todo) {
      const x = i % L.w, y = i / L.w | 0, p = x ? i - 1 : i, q = x < L.w - 1 ? i + 1 : i, u = y ? i - L.w : i, d = y < L.h - 1 ? i + L.w : i;
      for (let k = 0; k < 3; k++) L.px[i * 3 + k] = (L.px[p * 3 + k] + L.px[q * 3 + k] + L.px[u * 3 + k] + L.px[d * 3 + k]) / 4;
    }
  }
  return { px: levels[0].px, from: new Int32Array(w * h).fill(-1) };
}

/** @returns how busy the picture is outside the hole: about 0.01 for plain paper, 0.05 and up for a room */
export function busyness(px, w, h, hole) {
  let s = 0, n = 0;
  for (let y = 0; y < h - 3; y++) for (let x = 0; x < w - 3; x++) {
    const i = y * w + x, a = i + 3, b = i + 3 * w; if (hole[i] || hole[a] || hole[b]) continue;
    for (let k = 0; k < 3; k++) s += Math.abs(px[i * 3 + k] - px[a * 3 + k]) + Math.abs(px[i * 3 + k] - px[b * 3 + k]); n += 6;
  }
  return n ? s / n : 0;
}

/**
 * @param rgb  Float32Array w*h*3, any scale
 * @param hole Uint8Array, 1 where the picture must be rebuilt
 * @returns {{px: Float32Array, from: Int32Array}} the picture, and where each hole pixel was borrowed from
 */
export function erase(rgb, w, h, hole, seed = 11) {
  const R = 3, levels = [{ w, h, px: Float32Array.from(rgb), hole }];
  while (Math.min(levels.at(-1).w, levels.at(-1).h) > 48) levels.push(half(levels.at(-1)));
  const random = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  let from = null, prev = null;

  for (let l = levels.length - 1; l >= 0; l--) {
    const L = levels[l], { w: W, h: H, px } = L, n = W * H;
    // A patch can be borrowed only if none of it is missing.
    const ok = new Uint8Array(n); const good = [];
    for (let y = R; y < H - R; y++) for (let x = R; x < W - R; x++) {
      let clean = 1;
      for (let dy = -R; dy <= R && clean; dy++) for (let dx = -R; dx <= R; dx++) if (L.hole[(y + dy) * W + x + dx]) { clean = 0; break; }
      if (clean) { ok[y * W + x] = 1; good.push(y * W + x); }
    }
    const holes = []; for (let i = 0; i < n; i++) if (L.hole[i]) holes.push(i);
    if (!holes.length) return { px: levels[0].px, from: new Int32Array(w * h).fill(-1) };
    if (good.length < 30) { bleed(L); from = null; prev = null; continue; }

    const map = new Int32Array(n).fill(-1);
    if (from && prev) {
      for (const i of holes) {
        const x = i % W, y = i / W | 0, j = Math.min(prev.h - 1, y >> 1) * prev.w + Math.min(prev.w - 1, x >> 1), f = from[j];
        let t = f < 0 ? -1 : Math.min(H - 1, (f / prev.w | 0) * 2 + (y & 1)) * W + Math.min(W - 1, (f % prev.w) * 2 + (x & 1));
        if (t < 0 || !ok[t]) t = good[random() * good.length | 0];
        map[i] = t; for (let k = 0; k < 3; k++) px[i * 3 + k] = px[t * 3 + k];
      }
    } else { bleed(L); for (const i of holes) map[i] = good[random() * good.length | 0]; }

    const cost = (i, t, best) => {
      const x = i % W, y = i / W | 0; let s = (((t % W) - x) ** 2 + ((t / W | 0) - y) ** 2) / (W * W) * 3; // prefer what is nearby
      for (let dy = -R; dy <= R; dy++) {
        const Y = y + dy; if (Y < 0 || Y >= H) continue;
        for (let dx = -R; dx <= R; dx++) {
          const X = x + dx; if (X < 0 || X >= W) continue;
          const a = (Y * W + X) * 3, b = (t + dy * W + dx) * 3, e = L.hole[Y * W + X] ? 1 : 2.5; // trust the real picture more
          s += e * ((px[a] - px[b]) ** 2 + (px[a + 1] - px[b + 1]) ** 2 + (px[a + 2] - px[b + 2]) ** 2);
        }
        if (s >= best) return s;
      }
      return s;
    };
    const rounds = l === 0 ? 2 : l === 1 ? 4 : 7, score = new Float32Array(n);
    for (let r = 0; r < rounds; r++) {
      for (const i of holes) score[i] = cost(i, map[i], Infinity);
      for (let sweep = 0; sweep < 2; sweep++) {
        const back = sweep === 1, step = back ? 1 : -1;
        for (let q = 0; q < holes.length; q++) {
          const i = holes[back ? holes.length - 1 - q : q], x = i % W;
          let t = map[i], best = score[i];
          const attempt = c => { if (c >= 0 && c < n && ok[c] && c !== t) { const s = cost(i, c, best); if (s < best) { best = s; t = c; } } };
          const a = i + step, b = i + step * W;
          if (a >= 0 && a < n && (a / W | 0) === (i / W | 0) && map[a] >= 0) attempt(map[a] - step);
          if (b >= 0 && b < n && map[b] >= 0) attempt(map[b] - step * W);
          for (let reach = Math.max(W, H); reach > 1; reach >>= 1) {
            const X = (t % W) + ((random() * 2 - 1) * reach | 0), Y = (t / W | 0) + ((random() * 2 - 1) * reach | 0);
            if (X >= 0 && Y >= 0 && X < W && Y < H) attempt(Y * W + X);
          }
          map[i] = t; score[i] = best;
        }
      }
      // Every overlapping patch votes on what each missing pixel should be.
      const next = new Float32Array(holes.length * 3);
      holes.forEach((i, q) => {
        const x = i % W, y = i / W | 0; let total = 0; const c = [0, 0, 0];
        for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
          const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
          const j = Y * W + X; if (map[j] < 0) continue;
          const s = map[j] - dy * W - dx, v = Math.exp(-score[j] * 14 / 49) + 1e-5;
          total += v; for (let k = 0; k < 3; k++) c[k] += px[s * 3 + k] * v;
        }
        for (let k = 0; k < 3; k++) next[q * 3 + k] = total ? c[k] / total : px[i * 3 + k];
      });
      holes.forEach((i, q) => { for (let k = 0; k < 3; k++) px[i * 3 + k] = next[q * 3 + k]; });
    }
    from = map; prev = L;
  }
  return { px: levels[0].px, from: from ?? new Int32Array(w * h).fill(-1) };
}

/** Repeats a rebuild made on a small copy at full size, so the borrowed detail stays sharp. */
export function enlarge(rgba, w, h, small, sw, sh, hole, from) {
  const out = Uint8ClampedArray.from(rgba), kx = w / sw, ky = h / sh;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = (x + .5) / kx - .5, fy = (y + .5) / ky - .5, x0 = Math.floor(fx), y0 = Math.floor(fy), c = [0, 0, 0];
    let a = 0, total = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const X = Math.min(sw - 1, Math.max(0, x0 + dx)), Y = Math.min(sh - 1, Math.max(0, y0 + dy)), j = Y * sw + X;
      const e = (dx ? fx - x0 : 1 - fx + x0) * (dy ? fy - y0 : 1 - fy + y0);
      if (!hole[j]) continue;
      a += e; total += e;
      if (from[j] >= 0) {
        // The same spot in the borrowed patch, then nudged to the agreed colour.
        const sx = Math.min(w - 1, Math.max(0, Math.round(x + ((from[j] % sw) - X) * kx))), sy = Math.min(h - 1, Math.max(0, Math.round(y + ((from[j] / sw | 0) - Y) * ky)));
        const s = (sy * w + sx) * 4;
        for (let k = 0; k < 3; k++) c[k] += e * (rgba[s + k] + (small[j * 3 + k] - small[from[j] * 3 + k]) * 255);
      } else for (let k = 0; k < 3; k++) c[k] += e * small[j * 3 + k] * 255;
    }
    if (!total) continue;
    const i = (y * w + x) * 4;
    for (let k = 0; k < 3; k++) out[i + k] = rgba[i + k] * (1 - a) + c[k] / total * a;
  }
  return out;
}
