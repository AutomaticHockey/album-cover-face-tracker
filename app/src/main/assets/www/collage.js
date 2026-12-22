// Finds paper stuck onto a photo. Two pictures printed or scanned separately never share the
// same grain, so a pasted layer gives itself away even where its colours blend in.
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const luma = (r, g, b) => r * .299 + g * .587 + b * .114;
export const SIZE = 512;

function box(src, w, h, r) {
  const t = new Float32Array(src.length), o = new Float32Array(src.length), n = 2 * r + 1;
  for (let y = 0; y < h; y++) { let s = 0; for (let d = -r; d <= r; d++) s += src[y * w + clamp(d, 0, w - 1)]; for (let x = 0; x < w; x++) { t[y * w + x] = s / n; s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let d = -r; d <= r; d++) s += t[clamp(d, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { o[y * w + x] = s / n; s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } }
  return o;
}
/** Shrinks a picture by averaging everything each new pixel covers, part-pixels included. */
export function average(rgba, w, h, W, H) {
  const mid = new Float32Array(W * h * 4), out = new Uint8ClampedArray(W * H * 4);
  const run = (n, N, add) => { for (let t = 0; t < N; t++) { const a = t * n / N, b = (t + 1) * n / N; for (let s = Math.floor(a); s < b && s < n; s++) add(t, s, (Math.min(b, s + 1) - Math.max(a, s)) * N / n); } };
  run(w, W, (x, s, e) => { for (let y = 0; y < h; y++) for (let k = 0; k < 4; k++) mid[(y * W + x) * 4 + k] += rgba[(y * w + s) * 4 + k] * e; });
  const sum = new Float32Array(W * H * 4);
  run(h, H, (y, s, e) => { for (let i = 0; i < W * 4; i++) sum[y * W * 4 + i] += mid[s * W * 4 + i] * e; });
  out.set(sum); return out;
}
const median = list => { const s = Float32Array.from(list).sort(); return s.length ? s[s.length >> 1] : 0; };

/** How grainy each spot is, on a W x H grid. Outlines are capped so they don't count as grain. */
export function grain(rgba, w, h, W, H) {
  const g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = luma(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
  const soft = box(box(g, w, h, 1), w, h, 1), d = new Float32Array(g.length);
  for (let i = 0; i < g.length; i++) d[i] = Math.abs(g[i] - soft[i]);
  // Compare each spot with the typical one around it: grain fills an area, an outline is a thin line.
  const wide = box(d, w, h, 7); for (let i = 0; i < d.length; i++) d[i] = Math.min(d[i], wide[i] * 1.6 + .3);
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = x * w / W | 0, x1 = Math.max(x0 + 1, (x + 1) * w / W | 0), y0 = y * h / H | 0, y1 = Math.max(y0 + 1, (y + 1) * h / H | 0); let s = 0;
    for (let Y = y0; Y < y1; Y++) for (let X = x0; X < x1; X++) s += d[Y * w + X];
    out[y * W + x] = s / ((x1 - x0) * (y1 - y0));
  }
  return box(box(out, W, H, 3), W, H, 2);
}

/** Drops scraps and fills pinholes. */
function tidy(m, w, h, least) {
  for (const want of [1, 0]) {
    const seen = new Uint8Array(m.length);
    for (let s = 0; s < m.length; s++) if (m[s] === want && !seen[s]) {
      const p = [s]; seen[s] = 1;
      for (let q = 0; q < p.length; q++) { const i = p[q], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < m.length && m[j] === want && !seen[j]) { seen[j] = 1; p.push(j); } }
      if (p.length < least) for (const i of p) m[i] = 1 - want;
    }
  }
  return m;
}

/**
 * @param at      (x, y) on the W x H grid -> position in face widths from between the eyes
 * @param near    1 where the person is, or could be wearing something
 * @param person  1 where the person is
 * @param worn    1 where something already stood out from both the person and the background
 * @returns {{mask: Float32Array, lens: Float32Array, W, H, solid: Float32Array} | null}
 */
export function findCollage(rgba, w, h, near, person, at, worn = null) {
  if (Math.min(w, h) < 640) return null; // grain doesn't survive in small pictures
  const k = SIZE / Math.max(w, h), W = Math.round(w * k), H = Math.round(h * k), n = W * H, g = grain(rgba, w, h, W, H);
  const px = new Float32Array(n * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = x * w / W | 0, x1 = Math.max(x0 + 1, (x + 1) * w / W | 0), y0 = y * h / H | 0, y1 = Math.max(y0 + 1, (y + 1) * h / H | 0); let q = 0; const c = [0, 0, 0];
    for (let Y = y0; Y < y1; Y++) for (let X = x0; X < x1; X++) { const i = (Y * w + X) * 4; q++; c[0] += rgba[i]; c[1] += rgba[i + 1]; c[2] += rgba[i + 2]; }
    for (let j = 0; j < 3; j++) px[(y * W + x) * 3 + j] = c[j] / q / 255;
  }
  const where = new Float32Array(n * 2), core = [], off = [];
  for (let i = 0; i < n; i++) {
    const [a, b] = at((i % W + .5) / W, ((i / W | 0) + .5) / H); where[i * 2] = a; where[i * 2 + 1] = b;
    if (Math.abs(a) < .14 && b > .06 && b < .34) core.push(g[i]); else if (!near[i]) off.push(g[i]);
  }
  // The middle of the face and the background belong to the photo; anything clearly grainier was added.
  const photo = Math.max(median(core), off.length > n * .02 ? median(off) : 0), limit = photo * 1.4 + .15;
  // Ink shows more grain in the dark than in the light, so each brightness gets its own dividing line,
  // placed where its spots fall into two groups.
  const light = i => luma(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]), T = 9, lines = new Float32Array(T).fill(limit);
  for (let t = 0; t < T; t++) {
    const v = []; for (let i = 0; i < n; i++) if (near[i] && Math.abs(light(i) * (T - 1) - t) < .8) v.push(Math.log(g[i] + .2));
    if (v.length < n * .01) continue;
    const bins = new Float32Array(48), lo = Math.log(photo * .3 + .2), hi = Math.log(photo * 8 + .2); for (const q of v) bins[clamp((q - lo) / (hi - lo) * 48 | 0, 0, 47)]++;
    let sum = 0, below = 0, part = 0, best = 0, cut = 0, up = 0, down = 0; bins.forEach((q, b) => { sum += q * b; });
    bins.forEach((q, b) => { below += q; part += q * b; const above = v.length - below; if (!below || !above) return; const x = part / below, y = (sum - part) / above, e = below * above * (x - y) ** 2; if (e > best) { best = e; cut = b + 1; down = x; up = y; } });
    if ((up - down) / 48 * (hi - lo) > Math.log(1.55)) lines[t] = clamp(Math.max(Math.exp(lo + cut / 48 * (hi - lo)) - .2, (Math.exp(lo + (up + .5) / 48 * (hi - lo)) - .2) * .6), limit * .85, limit * (t < 2.6 ? 2.4 : 1.12));
  }
  const line = i => { const t = clamp(light(i) * (T - 1), 0, T - 1.001), a = t | 0; return lines[a] * (1 - t + a) + lines[a + 1] * (t - a); };

  // Learn the colours of each layer from the spots grain is sure about, then weigh both clues together.
  const B = 14, bin = i => Math.min(B - 1, px[i * 3] * B | 0) * B * B + Math.min(B - 1, px[i * 3 + 1] * B | 0) * B + Math.min(B - 1, px[i * 3 + 2] * B | 0);
  const paper = new Float32Array(B ** 3), rest = new Float32Array(B ** 3); let a = 0, b = 0;
  for (let i = 0; i < n; i++) if (near[i]) { const q = g[i] / line(i); if (q > 1.2) { paper[bin(i)]++; a++; } else if (q < .85) { rest[bin(i)]++; b++; } }
  if (a < n * .01 || b < n * .01) return { found: false, info: { photo, limit } };
  const blend = t => { // neighbouring colours count a little too
    const o = new Float32Array(t.length);
    for (let x = 0; x < B; x++) for (let y = 0; y < B; y++) for (let z = 0; z < B; z++) {
      let v = 0; for (const [X, Y, Z, e] of [[0, 0, 0, 1], [1, 0, 0, .4], [-1, 0, 0, .4], [0, 1, 0, .4], [0, -1, 0, .4], [0, 0, 1, .4], [0, 0, -1, .4]]) { const p = x + X, q = y + Y, c = z + Z; if (p >= 0 && q >= 0 && c >= 0 && p < B && q < B && c < B) v += t[(p * B + q) * B + c] * e; }
      o[(x * B + y) * B + z] = v;
    }
    return o;
  };
  const P = blend(paper), Q = blend(rest);
  let score = Float32Array.from({ length: n }, (_, i) => near[i] ? clamp(Math.log(g[i] / line(i)) * 3.2, -2.6, 2.2) + clamp(Math.log((P[bin(i)] / a + 3e-4) / (Q[bin(i)] / b + 3e-4)), -2.6, 2.6) * .8 : -4);
  score = box(score, W, H, 2);
  let m = tidy(Uint8Array.from(score, v => v > 0 ? 1 : 0), W, H, n * .006);
  // Break hairline bridges, so stray outlines fall away from the real pieces.
  const firm = box(Float32Array.from(m), W, H, 3), back = box(Float32Array.from(firm, v => v > .8 ? 1 : 0), W, H, 4);
  m = tidy(m.map((v, i) => v && back[i] > .02 ? 1 : 0), W, H, n * .003);

  // Grain only says roughly where; colour finds the exact cut.
  let soft = Float32Array.from(m);
  for (let pass = 0; pass < 3; pass++) {
    const next = new Float32Array(n), R = pass ? 4 : 7, step = pass ? 1 : 2;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; let edge = false;
      for (const j of [i - 6, i + 6, i - 6 * W, i + 6 * W]) if (j >= 0 && j < n && (soft[j] > .5) !== (soft[i] > .5)) { edge = true; break; }
      if (!edge) { next[i] = soft[i] > .5 ? 1 : 0; continue; }
      let s = 0, t = 0;
      for (let dy = -R; dy <= R; dy += step) for (let dx = -R; dx <= R; dx += step) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const j = Y * W + X, d = (px[i * 3] - px[j * 3]) ** 2 + (px[i * 3 + 1] - px[j * 3 + 1]) ** 2 + (px[i * 3 + 2] - px[j * 3 + 2]) ** 2;
        const e = Math.exp(-(dx * dx + dy * dy) / (R * R) - d * 90); s += soft[j] * e; t += e;
      }
      next[i] = s / t;
    }
    soft = next;
  }
  m = tidy(Uint8Array.from(soft, v => v > .5 ? 1 : 0), W, H, n * .004);
  // Paper is cut in broad shapes, so thin hooks and whiskers are left behind.
  const wide = box(Float32Array.from(m), W, H, 5), again = box(Float32Array.from(wide, v => v > .86 ? 1 : 0), W, H, 6);
  m = tidy(m.map((v, i) => v && again[i] > .03 ? 1 : 0), W, H, n * .004);
  for (let k = 0; k < 2; k++) { const s = box(Float32Array.from(m), W, H, 3); m = Uint8Array.from(s, v => v > .5 ? 1 : 0); }
  if (worn) { // Pieces that stick out past the person come in rough; trim them to the exact cut by colour.
    const inner = box(Float32Array.from(worn), W, H, 4), R = 11, fit = new Uint8Array(n);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (inner[i] > .995) { fit[i] = 1; continue; } if (inner[i] < .02) continue;
      let a = 0, b = 0, best = 9, off = 9;
      for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const j = Y * W + X, d = Math.hypot(px[i * 3] - px[j * 3], px[i * 3 + 1] - px[j * 3 + 1], px[i * 3 + 2] - px[j * 3 + 2]) + Math.hypot(dx, dy) * .002;
        if (inner[j] > .995) { a++; best = Math.min(best, d); } else if (!worn[j]) { b++; off = Math.min(off, d); }
      }
      fit[i] = a && b ? +(best < off) : worn[i];
    }
    const even = box(Float32Array.from(fit), W, H, 1); worn = Uint8Array.from(even, v => v > .5 ? 1 : 0);
    m = m.map((v, i) => v || worn[i]);
  }

  // Is it really a pasted layer? It must cover part of the face, not all of it, and end in clean cuts.
  let face = 0, covered = 0, cuts = 0, clean = 0;
  for (let i = 0; i < n; i++) {
    const a = where[i * 2], b = where[i * 2 + 1], inFace = (a / .4) ** 2 + ((b - .16) / .5) ** 2 < 1;
    if (inFace) { face++; covered += m[i]; }
    const x = i % W; if (x < 5 || x > W - 6 || !m[i] || m[i + 1] || (a / .7) ** 2 + ((b - .1) / .8) ** 2 > 1) continue;
    const p = (i - 4) * 3, q = (i + 5) * 3; cuts++; if (Math.hypot(px[p] - px[q], px[p + 1] - px[q + 1], px[p + 2] - px[q + 2]) > .13) clean++;
  }
  const part = covered / Math.max(1, face), info = { part, clean: clean / Math.max(1, cuts), photo, limit, lines: [...lines].map(v => +v.toFixed(1)) };
  if (part < .12 || part > .88 || cuts < H * .1 || clean / cuts < .5) return { found: false, info };

  // Within the paper: what hides you (horns, glasses) and what is just another face, where yours shows through.
  const solid = new Uint8Array(n), dark = [];
  for (let i = 0; i < n; i++) if (m[i]) { const a = where[i * 2], b = where[i * 2 + 1]; if ((a / .5) ** 2 + ((b - .15) / .6) ** 2 < 1) dark.push(luma(px[i * 3], px[i * 3 + 1], px[i * 3 + 2])); }
  dark.sort((a, b) => a - b); const mid = median(dark.slice(dark.length * .4 | 0)), l = box(Float32Array.from({ length: n }, (_, i) => luma(px[i * 3], px[i * 3 + 1], px[i * 3 + 2])), W, H, 2);
  let left = 0, right = 0;
  for (let i = 0; i < n; i++) if (m[i]) {
    const a = where[i * 2], b = where[i * 2 + 1];
    if ((worn ? worn[i] : !person[i]) && b < .35) solid[i] = 1;
    else if (l[i] < mid * .74 && g[i] > line(i) * .8 && Math.abs(a) < .47 && b > -.2 && b < .3) { solid[i] = 2; a < 0 ? left++ : right++; }
  }
  const lensLeast = n * .004, glasses = left > lensLeast && right > lensLeast;
  // Dark hair often runs straight into the glasses, so they end in the curve of a wraparound pair.
  let lens = new Uint8Array(n);
  if (glasses) {
    const rows = []; for (let i = 0; i < n; i++) if (solid[i] === 2 && Math.abs(where[i * 2]) < .34) rows.push(where[i * 2 + 1]);
    const at = median(rows) + .02;
    lens = Uint8Array.from(solid, (v, i) => v === 2 && Math.abs(where[i * 2] / .46) ** 2.2 + Math.abs((where[i * 2 + 1] - at) / .25) ** 2.2 < 1 ? 1 : 0);
    tidy(lens, W, H, n * .003);
    for (const r of [4, 2]) { const s = box(Float32Array.from(lens), W, H, r); lens = Uint8Array.from(s, (v, i) => v > .5 && m[i] ? 1 : 0); }
    tidy(lens, W, H, n * .003);
  }
  const stick = tidy(Uint8Array.from(solid, v => v === 1 ? 1 : 0), W, H, n * .0012);
  // The white core of the card shows wherever it was cut. Keep it where the cover really has it.
  const rim = new Float32Array(n);
  for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) {
    const i = y * W + x; if (!m[i] || (m[i - 1] && m[i + 1] && m[i - W] && m[i + W])) continue;
    let top = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) top = Math.max(top, light(i + dy * W + dx));
    const sides = Math.max(Math.min(light(i - 4), light(i + 4)), Math.min(light(i - 4 * W), light(i + 4 * W)));
    if (top > sides + .09) rim[i] = 1;
  }
  const along = box(rim, W, H, 5), edge = new Float32Array(n);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (m[i] && !(m[i - 1] && m[i + 1] && m[i - W] && m[i + W])) edge[i] = clamp(along[i] * 16); }
  return { found: true, W, H, mask: m, edge, solid: Uint8Array.from(lens, (v, i) => v || stick[i] ? 1 : 0), glasses, info };
}
