// Finds paper stuck onto a photo. Two pictures printed or scanned separately never share the
// same grain, so a pasted layer gives itself away even where its colours blend in.
import { bestCut } from './cut.js';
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

/** How grainy each spot is, on a W x H grid. Outlines run one way and grain runs every way, so only grain counts. */
export function grain(rgba, w, h, W, H) {
  const n = w * h, g = new Float32Array(n); for (let i = 0; i < n; i++) g[i] = luma(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
  const soft = box(box(g, w, h, 1), w, h, 1); for (let i = 0; i < n; i++) g[i] = clamp(g[i] - soft[i], -25, 25);
  let xx = new Float32Array(n), yy = new Float32Array(n), xy = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, a = g[y * w + Math.min(w - 1, x + 1)] - g[y * w + Math.max(0, x - 1)], b = g[Math.min(h - 1, y + 1) * w + x] - g[Math.max(0, y - 1) * w + x];
    xx[i] = a * a; yy[i] = b * b; xy[i] = a * b;
  }
  [xx, yy, xy] = [xx, yy, xy].map(q => box(box(q, w, h, 3), w, h, 3));
  const out = new Float32Array(W * H), c = new Uint8Array(W * H);
  for (let i = 0; i < n; i++) { const t = (i / w | 0) * H / h | 0, o = t * W + ((i % w) * W / w | 0); out[o] += Math.sqrt(Math.max(0, (xx[i] + yy[i] - Math.sqrt((xx[i] - yy[i]) ** 2 + 4 * xy[i] ** 2)) / 2)); c[o]++; }
  for (let i = 0; i < out.length; i++) out[i] /= c[i] || 1;
  return out;
}

const colours = (rgba, w, h, W, H) => { const a = W === w && H === h ? rgba : average(rgba, w, h, W, H), px = new Float32Array(W * H * 3); for (let i = 0; i < W * H; i++) for (let k = 0; k < 3; k++) px[i * 3 + k] = a[i * 4 + k] / 255; return px; };

/** Redraws a rough cut on a finer grid: only a narrow band along it is open to change. */
function sharpen(m, W, H, px, w, h, allow = null) {
  const at = (x, y) => Math.min(H - 1, (y + .5) * H / h | 0) * W + Math.min(W - 1, (x + .5) * W / w | 0), R = Math.max(2, Math.round(w / W * 2));
  const big = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) big[y * w + x] = m[at(x, y)];
  const near = box(big, w, h, R), on = new Uint8Array(w * h), lean = new Float32Array(w * h);
  for (let i = 0; i < near.length; i++) { const v = near[i]; on[i] = v > .001 && (!allow || allow[i]) ? 1 : 0; lean[i] = v > .999 ? 9 : v < .02 ? -9 : (v - .5) * .5; }
  // Outside the band too, or there is nothing to compare with.
  const wide = box(near, w, h, 2); for (let i = 0; i < on.length; i++) if (!on[i] && wide[i] > 0 && (!allow || allow[i])) { on[i] = 1; lean[i] = -9; }
  const o = Float32Array.from(bestCut(lean, on, px, w, h, 1.6, .16)), even = box(o, w, h, 1);
  return Uint8Array.from(even, v => v > .5 ? 1 : 0);
}

/** The separate pieces of a shape, each as a list of its pixels. */
function pieces(m, w) {
  const seen = new Uint8Array(m.length), out = [];
  for (let s = 0; s < m.length; s++) if (m[s] && !seen[s]) {
    const p = [s]; seen[s] = 1; out.push(p);
    for (let q = 0; q < p.length; q++) { const i = p[q], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < m.length && m[j] && !seen[j]) { seen[j] = 1; p.push(j); } }
  }
  return out;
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
 * @param at      position on the cover, 0..1 -> position in face widths from between the eyes
 * @param near    1 where the person is, or could be wearing something (512 grid)
 * @param person  1 where the person is
 * @param worn    1 where something already stood out from both the person and the background
 * @returns the paper layer as `mask`, its cut `edge`, and the `solid` parts that hide you, on a W x H grid
 */
export function findCollage(rgba, w, h, near, person, at, worn = null) {
  if (Math.min(w, h) < 640) return null; // grain doesn't survive in small pictures
  const k = SIZE / Math.max(w, h), W = Math.round(w * k), H = Math.round(h * k), n = W * H, g = grain(rgba, w, h, W, H).map(v => Math.log(v + .3)), px = colours(rgba, w, h, W, H);
  const light = box(box(Float32Array.from({ length: n }, (_, i) => luma(px[i * 3], px[i * 3 + 1], px[i * 3 + 2])), W, H, 1), W, H, 1);
  const where = new Float32Array(n * 2), inFace = new Uint8Array(n); let face = 0;
  for (let i = 0; i < n; i++) { const [a, b] = at((i % W + .5) / W, ((i / W | 0) + .5) / H); where[i * 2] = a; where[i * 2 + 1] = b; if ((a / .4) ** 2 + ((b - .16) / .5) ** 2 < 1) { inFace[i] = 1; face++; } }
  const on = Uint8Array.from(box(Float32Array.from(near), W, H, 5), v => v > 0 ? 1 : 0);

  // Dark ink shows more grain than light ink, so each brightness gets its own dividing line,
  // placed where its spots fall into two groups.
  const T = 9, lines = new Float32Array(T), split = new Uint8Array(T);
  for (let t = 0; t < T; t++) {
    const v = []; for (let i = 0; i < n; i++) if (on[i] && Math.abs(light[i] * (T - 1) - t) < .8) v.push(g[i]);
    if (v.length < n * .01) continue;
    const lo = -.6, hi = 4, N = 64, bins = new Float32Array(N); for (const q of v) bins[clamp((q - lo) / (hi - lo) * N | 0, 0, N - 1)]++;
    let sum = 0, below = 0, part = 0, best = 0; bins.forEach((q, b) => { sum += q * b; });
    let cut = 0, up = 0, down = 0;
    bins.forEach((q, b) => { below += q; part += q * b; const above = v.length - below; if (!below || !above) return; const x = part / below, y = (sum - part) / above, e = below * above * (x - y) ** 2; if (e > best) { best = e; cut = b + 1; down = x; up = y; } });
    const s = (hi - lo) / N; if ((up - down) * s < .55) continue;
    split[t] = 1; lines[t] = Math.max(lo + cut * s, lo + (up + .5) * s - .4);
    // Where the paper's grain forms a clear peak of its own, stay close to it: fine detail such as an eye comes near.
    let peak = cut; for (let b = cut; b < N; b++) if (bins[b] > bins[peak]) peak = b;
    if ((up - down) * s > .75) lines[t] = Math.max(lines[t], lo + (peak + .5) * s - .3);
  }
  if (!split.includes(1)) return { found: false, info: { lines: [] } };
  for (let t = 0; t < T; t++) if (!split[t]) { let best = -1; for (let q = 0; q < T; q++) if (split[q] && (best < 0 || Math.abs(q - t) < Math.abs(best - t))) best = q; lines[t] = lines[best]; }
  const line = i => { const t = clamp(light[i] * (T - 1), 0, T - 1.001), a = t | 0; return lines[a] * (1 - t + a) + lines[a + 1] * (t - a); };

  // Grain says which side each spot is on; the cut itself follows the real edges.
  const over = Float32Array.from({ length: n }, (_, i) => g[i] - line(i));
  let m = tidy(bestCut(over.map(v => clamp(v * 4, -2, 3)), on, px, W, H, 2.6, .24), W, H, n * .004);
  // Compression wipes grain off smooth patches. A hole with no visible edge around it was never a hole.
  // The same goes for pockets with a narrow mouth.
  const swell = (q, r) => Uint8Array.from(box(Float32Array.from(q), W, H, r), v => v > 1e-5 ? 1 : 0), shut = swell(swell(m, 14).map(v => 1 - v), 14);
  for (const p of [...pieces(m.map(v => 1 - v), W), ...pieces(m.map((v, i) => v || shut[i] ? 0 : 1), W)]) if (p.length < n * .05) {
    let step = 0, c = 0;
    for (const i of p) for (const [d, back] of [[1, -1], [-1, 1], [W, -W], [-W, W]]) if (m[i + d]) {
      const a = (i + back * 3) * 3, b = (i + d * 4) * 3; if (a < 0 || b < 0 || a >= n * 3 || b >= n * 3) continue;
      step += Math.hypot(px[a] - px[b], px[a + 1] - px[b + 1], px[a + 2] - px[b + 2]); c++;
    }
    if (c && step / c < .1) for (const i of p) m[i] = 1;
  }
  // Paper that never touches the face is just a grainy patch elsewhere.
  for (const p of pieces(m, W)) if (p.reduce((c, i) => c + inFace[i], 0) < n * .003) for (const i of p) m[i] = 0;

  // Is it really a pasted layer? It must cover part of the face, not all of it, and end in clean cuts.
  let covered = 0, cuts = 0, clean = 0;
  for (let i = 0; i < n; i++) {
    const a = where[i * 2], b = where[i * 2 + 1]; if (inFace[i]) covered += m[i];
    const x = i % W; if (x < 5 || x > W - 6 || !m[i] || m[i + 1] || (a / .7) ** 2 + ((b - .1) / .8) ** 2 > 1) continue;
    const p = (i - 4) * 3, q = (i + 5) * 3; cuts++; if (Math.hypot(px[p] - px[q], px[p + 1] - px[q + 1], px[p + 2] - px[q + 2]) > .13) clean++;
  }
  const part = covered / Math.max(1, face), info = { part, clean: clean / Math.max(1, cuts), lines: [...lines].map(v => +v.toFixed(2)) };
  if (part < .12 || part > .88 || cuts < H * .1 || clean / cuts < .5) return { found: false, info };

  // Now the same cut on the fine grid.
  const fw = Math.min(1024, w), fh = Math.round(fw * h / w), fine = colours(rgba, w, h, fw, fh);

  // Within the paper: what hides you (horns, glasses) and what is just another face, where yours shows through.
  const grown = (q, r, t) => Uint8Array.from(box(Float32Array.from(q), W, H, r), v => v > t ? 1 : 0), sticks = worn ?? Uint8Array.from(person, (v, i) => m[i] && !v ? 1 : 0);
  const sure = grown(sticks, 3, .98), body = grown(sticks, 4, .02);
  let horns = bestCut(Float32Array.from({ length: n }, (_, i) => where[i * 2 + 1] > .35 ? -3 : sure[i] ? 3 : body[i] ? 0 : -3), m, px, W, H, 1.6, .05);
  horns = tidy(horns, W, H, n * .0012);
  // An accessory sticks out past the head. An oddly coloured eye or lip does not.
  for (const p of pieces(horns, W)) if (p.reduce((c, i) => c + (person[i] || inFace[i] ? 0 : 1), 0) < p.length * .4) for (const i of p) horns[i] = 0;
  const tones = []; for (let i = 0; i < n; i++) if (m[i] && (where[i * 2] / .5) ** 2 + ((where[i * 2 + 1] - .15) / .6) ** 2 < 1) tones.push(light[i]);
  tones.sort((a, b) => a - b); const dim = median(tones.slice(tones.length * .4 | 0)) * .74;
  const rows = [[], []]; for (let i = 0; i < n; i++) { const a = where[i * 2], b = where[i * 2 + 1]; if (m[i] && !horns[i] && light[i] < dim && Math.abs(a) < .34 && b > -.2 && b < .3) rows[a < 0 ? 0 : 1].push(b); }
  const glasses = rows.every(r => r.length > n * .004); let lens = new Uint8Array(n);
  if (glasses) {
    // Dark hair often runs straight into the glasses, so measure how tall they are nearer the nose
    // and close them off in the curve of a wraparound pair. Glints on the glass count as glass.
    const side = [], tall = q => side[Math.min(side.length - 1, side.length * q | 0)];
    for (let i = 0; i < n; i++) { const a = Math.abs(where[i * 2]), b = where[i * 2 + 1]; if (m[i] && light[i] < dim && a > .2 && a < .33 && b > -.24 && b < .32) side.push(b); }
    side.sort((a, b) => a - b); const mid = (tall(.02) + tall(.98)) / 2, half = Math.max(.08, (tall(.98) - tall(.02)) / 2) * 1.06;
    const lean = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = Math.abs(where[i * 2] / .455) ** 3.2 + Math.abs((where[i * 2 + 1] - mid) / half) ** 3.2, d = (dim - light[i]) * 14;
      lean[i] = v > 1 || horns[i] ? -4 : d > 0 ? Math.min(1.2, d) : v < .55 ? Math.max(-.12, d) : Math.max(-1.4, d);
    }
    lens = bestCut(lean, m, px, W, H, 1.8, .2);
    for (const r of [5, 3]) { const s = box(Float32Array.from(lens), W, H, r), t = box(Float32Array.from(m), W, H, r); lens = Uint8Array.from(s, (v, i) => m[i] && v > .5 * t[i] ? 1 : 0); }
    tidy(lens, W, H, n * .003);
  }
  const both = Uint8Array.from(lens, (v, i) => v || horns[i] ? 1 : 0), hug = grown(both, 2, 0);
  // Slivers left between the pieces, such as half an eye beside the glasses, belong to the photo.
  const open = Uint8Array.from(m, (v, i) => v && !hug[i] ? 1 : 0), kept = grown(tidy(open.slice(), W, H, n * .006), 3, 0);
  m = m.map((v, i) => v && (both[i] || kept[i]) ? 1 : 0);
  const mask = sharpen(m, W, H, fine, fw, fh), solid = sharpen(both, W, H, fine, fw, fh, mask);

  // The white core of the card shows wherever it was cut. Keep it where the cover really has it.
  const N = fw * fh, lum = Float32Array.from({ length: N }, (_, i) => luma(fine[i * 3], fine[i * 3 + 1], fine[i * 3 + 2])), rim = new Float32Array(N), D = Math.round(fw / 128);
  const border = (i, x, y) => mask[i] && x && y && x < fw - 1 && y < fh - 1 && !(mask[i - 1] && mask[i + 1] && mask[i - fw] && mask[i + fw]);
  for (let y = D; y < fh - D; y++) for (let x = D; x < fw - D; x++) {
    const i = y * fw + x; if (!border(i, x, y)) continue;
    let top = 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) top = Math.max(top, lum[i + dy * fw + dx]);
    const sides = Math.max(Math.min(lum[i - D], lum[i + D]), Math.min(lum[i - D * fw], lum[i + D * fw])); if (top > sides + .1) rim[i] = 1;
  }
  const along = box(rim, fw, fh, 9), edge = new Float32Array(N);
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) { const i = y * fw + x; if (border(i, x, y)) edge[i] = clamp(along[i] * 24); }
  const drawn = box(edge, fw, fh, 1).map(v => Math.min(1, v * 2.6));
  return { found: true, W: fw, H: fh, mask, edge: drawn, solid, glasses, info };
}
