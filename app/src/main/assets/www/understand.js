// Reads a cover the way you would: who is on it, what they are wearing on their head,
// what colours their face is painted, and what the background would look like without them.
import { findCollage } from './collage.js';
import { busyness, enlarge, erase, smoothFill } from './erase.js';

const N = 256; // everything is worked out on a small copy, then applied to the full picture
const luma = (r, g, b) => r * .299 + g * .587 + b * .114;
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

export function shrinkTo(rgba, w, h, W, H) {
  const out = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.floor(x * w / W), x1 = Math.max(x0 + 1, Math.floor((x + 1) * w / W)), y0 = Math.floor(y * h / H), y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / H));
    let n = 0; const c = [0, 0, 0];
    for (let Y = y0; Y < y1; Y++) for (let X = x0; X < x1; X++) { const i = (Y * w + X) * 4; n++; c[0] += rgba[i]; c[1] += rgba[i + 1]; c[2] += rgba[i + 2]; }
    for (let k = 0; k < 3; k++) out[(y * W + x) * 3 + k] = c[k] / n / 255;
  }
  return out;
}

const grid = (w, h) => ({
  /** Grows (r > 0) or shrinks (r < 0) a mask by a round brush. */
  grow(m, r) {
    const out = Uint8Array.from(m), want = r > 0 ? 1 : 0, R = Math.ceil(Math.abs(r)), dots = [];
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (dx * dx + dy * dy <= r * r + .5) dots.push([dx, dy]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (m[y * w + x] !== want) continue;
      if (!((x && m[y * w + x - 1] !== want) || (x < w - 1 && m[y * w + x + 1] !== want) || (y && m[y * w + x - w] !== want) || (y < h - 1 && m[y * w + x + w] !== want))) continue;
      for (const [dx, dy] of dots) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) out[Y * w + X] = want; }
    }
    return out;
  },
  pieces(m) {
    const seen = new Uint8Array(w * h), all = [];
    for (let s = 0; s < m.length; s++) if (m[s] && !seen[s]) {
      const p = [s]; seen[s] = 1;
      for (let q = 0; q < p.length; q++) {
        const i = p[q], x = i % w;
        for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < m.length && m[j] && !seen[j]) { seen[j] = 1; p.push(j); }
      }
      all.push(p);
    }
    return all;
  },
});

/** The cutout model's answer is coarse; pull its edge onto the real edges in the picture. */
function sharpen(px, w, h, mask, mw, mh) {
  const at = (u, v) => {
    const x = clamp(u * mw - .5, 0, mw - 1), y = clamp(v * mh - .5, 0, mh - 1), x0 = x | 0, y0 = y | 0, x1 = Math.min(mw - 1, x0 + 1), y1 = Math.min(mh - 1, y0 + 1), a = x - x0, b = y - y0;
    return (mask[y0 * mw + x0] * (1 - a) + mask[y0 * mw + x1] * a) * (1 - b) + (mask[y1 * mw + x0] * (1 - a) + mask[y1 * mw + x1] * a) * b;
  };
  const raw = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw[y * w + x] = at((x + .5) / w, (y + .5) / h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; let s = 0, n = 0;
    for (let dy = -4; dy <= 4; dy += 2) for (let dx = -4; dx <= 4; dx += 2) {
      const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X, d = (px[i * 3] - px[j * 3]) ** 2 + (px[i * 3 + 1] - px[j * 3 + 1]) ** 2 + (px[i * 3 + 2] - px[j * 3 + 2]) ** 2;
      const e = Math.exp(-(dx * dx + dy * dy) * .06 - d * 40); s += raw[j] * e; n += e;
    }
    out[i] = s / n;
  }
  return out;
}

/** A lightly blurred copy, so film grain and halftone dots don't read as separate colours. */
function soften(px, w, h, R = 1) {
  const out = new Float32Array(px.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) {
    let s = 0, n = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) { s += px[(Y * w + X) * 3 + k]; n++; } }
    out[(y * w + x) * 3 + k] = s / n;
  }
  return out;
}

/** How common a colour is in a set of pixels: the share lying close to it. */
function commonness(px, list, limit = 700) {
  const step = Math.max(1, list.length / limit), pick = [];
  for (let q = 0; q < list.length; q += step) pick.push(list[q | 0]);
  return (r, g, b) => {
    let n = 0;
    for (const j of pick) if ((px[j * 3] - r) ** 2 + (px[j * 3 + 1] - g) ** 2 + (px[j * 3 + 2] - b) ** 2 < .017) n++;
    return pick.length ? n / pick.length : 0;
  };
}

/** The brightness that best separates dark from light in a list (Otsu's method). */
function split(list) {
  const bins = new Float32Array(64); for (const v of list) bins[Math.min(63, v * 64 | 0)]++;
  let sum = 0; bins.forEach((v, i) => { sum += v * i; });
  let below = 0, part = 0, best = 0, at = 32;
  bins.forEach((v, i) => {
    below += v; part += v * i; const above = list.length - below; if (!below || !above) return;
    const gap = below * above * (part / below - (sum - part) / above) ** 2; if (gap > best) { best = gap; at = i + 1; }
  });
  return at / 64;
}

/** Skin as skin really looks, in any shade: warm, and neither grey nor neon. */
export function lifelike(r, g, b) {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), s = hi ? (hi - lo) / hi : 0;
  if (r < g || r < b || hi < .12) return false;
  const hue = hi === lo ? 0 : 60 * (g - b) / (hi - lo);
  // Film often leans pink, so pale skin may drift that way; strong red or orange is paint.
  if (hue < 14) return hue > (s < .42 ? -24 : 7) && s > .08 && s < .5;
  return hue < 48 && s > .08 && s < .68;
}

/** Only the pixels in a zone's main colour: a white shirt, not the hair falling over it. */
function mainly(px, list, reach) {
  if (list.length < 30) return list;
  // The most typical pixel is the one with the most others close by.
  const hop = Math.max(1, list.length / 160), some = []; for (let q = 0; q < list.length; q += hop) some.push(list[q | 0]);
  const apart = (a, b) => (px[a * 3] - px[b * 3]) ** 2 + (px[a * 3 + 1] - px[b * 3 + 1]) ** 2 + (px[a * 3 + 2] - px[b * 3 + 2]) ** 2;
  let best = some[0], most = -1; for (const a of some) { let v = 0; for (const b of some) if (apart(a, b) < .012) v++; if (v > most) { most = v; best = a; } }
  const kept = list.filter(i => apart(i, best) < reach * reach); return kept.length > 20 ? kept : list;
}

/** Colours of a set of pixels from darkest to brightest, as a strip `size` long. */
function strip(px, list, size = 64) {
  const all = list.map(i => ({ i, l: luma(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]) })).sort((a, b) => a.l - b.l);
  const out = new Float32Array(size * 3), reach = Math.max(1, all.length * .035);
  for (let t = 0; t < size; t++) {
    const mid = (.02 + .96 * t / (size - 1)) * (all.length - 1), c = [0, 0, 0]; let n = 0;
    const from = Math.max(0, Math.round(mid - reach)), to = Math.min(all.length - 1, Math.round(mid + reach)), hop = Math.max(1, (to - from) / 60);
    for (let q = from; q <= to; q += hop) {
      const i = all[q | 0].i * 3, e = .05 + Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]);
      n += e; for (let k = 0; k < 3; k++) c[k] += px[i + k] * e;
    }
    for (let k = 0; k < 3; k++) out[t * 3 + k] = c[k] / n;
  }
  // A flat colour has no shading of its own to borrow, so leave room for yours.
  const lo = luma(out[0], out[1], out[2]), hi = luma(out[size * 3 - 3], out[size * 3 - 2], out[size * 3 - 1]), flat = clamp(1 - (hi - lo) / .5);
  for (let t = 0; t < size; t++) { const e = 1 - flat * .72 * (1 - t / (size - 1)) ** 3; for (let k = 0; k < 3; k++) out[t * 3 + k] *= e; }
  return out;
}

export const PAINT = 128, SPAN = 1.15; // the face map covers this many face widths each way from between the eyes

/** Flattens the face into its blocks of colour: make-up, collage, tinted light. Features vanish, blocks stay. */
function facePaint(px, w, h, person, face, skin) {
  const P = PAINT, src = new Float32Array(P * P * 3), inside = new Uint8Array(P * P);
  const c = Math.cos(face.tilt), s = Math.sin(face.tilt);
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
    const a = ((x + .5) / P * 2 - 1) * SPAN * face.w, b = ((y + .5) / P * 2 - 1) * SPAN * face.w;
    const X = Math.round(face.x + a * c - b * s), Y = Math.round(face.y + a * s + b * c), o = y * P + x;
    if (X < 0 || Y < 0 || X >= w || Y >= h || !person[Y * w + X]) continue;
    inside[o] = 1; for (let k = 0; k < 3; k++) src[o * 3 + k] = px[(Y * w + X) * 3 + k];
  }
  // Compare colour more than brightness, so ordinary shading doesn't become a block.
  const feat = i => { const r = src[i * 3], g = src[i * 3 + 1], b = src[i * 3 + 2], l = luma(r, g, b); return [l * .75, (r - g) * 1.25, (g - b) * 1.25]; };
  const list = []; for (let i = 0; i < P * P; i++) if (inside[i]) list.push(i);
  if (list.length < 400) return null;
  const F = new Float32Array(P * P * 3); for (const i of list) F.set(feat(i), i * 3);
  const near = (cs, i) => { let at = 0, d = 9; cs.forEach((q, n) => { const e = (q[0] - F[i * 3]) ** 2 + (q[1] - F[i * 3 + 1]) ** 2 + (q[2] - F[i * 3 + 2]) ** 2; if (e < d) { d = e; at = n; } }); return [at, d]; };
  let cs = [[luma(...skin) * .75, (skin[0] - skin[1]) * 1.25, (skin[1] - skin[2]) * 1.25]];
  while (cs.length < 5) { let best = 0, d = .02; for (let q = 0; q < list.length; q += 5) { const e = near(cs, list[q])[1]; if (e > d) { d = e; best = list[q]; } } if (!best) break; cs.push([...F.subarray(best * 3, best * 3 + 3)]); }
  const label = new Int8Array(P * P).fill(-1);
  for (let r = 0; r < 10; r++) {
    const sum = cs.map(() => [0, 0, 0, 0]);
    for (const i of list) { const n = near(cs, i)[0]; label[i] = n; for (let k = 0; k < 3; k++) sum[n][k] += F[i * 3 + k]; sum[n][3]++; }
    cs = cs.map((q, n) => sum[n][3] ? sum[n].slice(0, 3).map(v => v / sum[n][3]) : q);
  }
  // Majority vote over a neighbourhood wide enough to swallow eyes, nostrils and lips.
  const votes = (from, R) => {
    const out = from.slice(), tables = cs.map((_, n) => { const t = new Int32Array((P + 1) * (P + 1)); for (let y = 0; y < P; y++) for (let x = 0, q = 0; x < P; x++) t[(y + 1) * (P + 1) + x + 1] = t[y * (P + 1) + x + 1] + (q += from[y * P + x] === n ? 1 : 0); return t; });
    for (const i of list) {
      const x = i % P, y = i / P | 0, x0 = Math.max(0, x - R), x1 = Math.min(P, x + R + 1), y0 = Math.max(0, y - R), y1 = Math.min(P, y + R + 1); let top = -1;
      tables.forEach((t, n) => { const v = t[y1 * (P + 1) + x1] - t[y0 * (P + 1) + x1] - t[y1 * (P + 1) + x0] + t[y0 * (P + 1) + x0]; if (v > top) { top = v; out[i] = n; } });
    }
    return out;
  };
  let clean = votes(votes(votes(label, 2), 3), 2);
  const g = grid(P, P);
  for (let n = 0; n < cs.length; n++) for (const p of g.pieces(Uint8Array.from(clean, v => v === n ? 1 : 0))) if (p.length < P * P * .012) {
    const around = {}; const set = new Set(p);
    for (const i of p) for (const j of [i - 1, i + 1, i - P, i + P]) if (j >= 0 && j < P * P && !set.has(j) && clean[j] >= 0) around[clean[j]] = (around[clean[j]] ?? 0) + 1;
    const to = Object.entries(around).sort((a, b) => b[1] - a[1])[0]; if (to) for (const i of p) clean[i] = Number(to[0]);
  }
  const colour = cs.map(() => [0, 0, 0, 0]);
  for (const i of list) { const q = colour[clean[i]]; for (let k = 0; k < 3; k++) q[k] += src[i * 3 + k]; q[3]++; }
  const flat = colour.map(q => q[3] ? q.slice(0, 3).map(v => v / q[3]) : null);
  // Cut paper shows a pale line where blocks meet. Shading and make-up don't.
  let meets = 0, pale = 0;
  for (const i of list) {
    const x = i % P, y = i / P | 0; if (x < 3 || y < 3 || x > P - 4 || y > P - 4) continue;
    const j = i + 1; if (clean[j] < 0 || clean[i] === clean[j]) continue;
    const both = Math.max(luma(...src.subarray((i - 3) * 3, (i - 3) * 3 + 3)), luma(...src.subarray((i + 3) * 3, (i + 3) * 3 + 3)));
    let top = 0; for (let d = -1; d <= 2; d++) top = Math.max(top, luma(...src.subarray((i + d) * 3, (i + d) * 3 + 3)));
    meets++; if (top > both + .05) pale++;
  }
  return { label: clean, flat, share: colour.map(q => q[3] / list.length), cut: meets > 20 ? pale / meets : 0 };
}

/**
 * @param rgba    the cover, w x h
 * @param mask    chance of a person, mw x mh, 0..1
 * @param faces   detected faces: {score, x, y, w, h, eyes: [[x,y],[x,y]]} in 0..1 of the cover
 * @param trust   something was cut out of this cover, so it probably has a star
 * @param taken   what was cut out: {w, h, a} with a = 0..255 per pixel
 */
export function understand(rgba, w, h, mask, mw, mh, faces, trust = false, taken = null) {
  const k = N / Math.max(w, h), W = Math.max(32, Math.round(w * k)), H = Math.max(32, Math.round(h * k)), n = W * H;
  const px = shrinkTo(rgba, w, h, W, H), g = grid(W, H), sure = sharpen(px, W, H, mask, mw, mh), calm = soften(px, W, H);
  let covered = 0, solid = 0, touched = 0;
  for (const v of sure) { if (v > .5) covered++; if (v > .9) solid++; if (v > .12) touched++; }

  const inMask = f => sure[Math.min(H - 1, Math.round((f.y + f.h / 2) * H)) * W + Math.min(W - 1, Math.round((f.x + f.w / 2) * W))] > .5;
  const best = faces.filter(f => f.score > .58 && f.w > .05 && inMask(f)).sort((a, b) => b.score - a.score)[0];
  // With no face to go on, the outline itself has to be crisp: abstract art gives a smear.
  const crisp = touched ? solid / touched : 0;
  const found = covered > n * .04 && covered < n * .93 && (best ? true : crisp > (trust ? .4 : .55) && covered < n * .5);
  if (!found && !taken) return { found: false, crisp };

  let face = null;
  if (best) {
    // Prefer the close-up looks, and let them agree: any single one can be off.
    const near = faces.filter(f => f.score > .55 && Math.abs(f.x + f.w / 2 - best.x - best.w / 2) < best.w * .3 && Math.abs(f.y + f.h / 2 - best.y - best.h / 2) < best.h * .3);
    const same = near.some(f => f.fine) ? near.filter(f => f.fine) : [best], total = same.length;
    let a = [0, 0], b = [0, 0], wide = 0;
    for (const f of same) {
      const [l, r] = [...f.eyes].sort((p, q) => p[0] - q[0]); wide += f.w * W / total;
      a = [a[0] + l[0] * W / total, a[1] + l[1] * H / total]; b = [b[0] + r[0] * W / total, b[1] + r[1] * H / total];
    }
    const eyes = Math.hypot(b[0] - a[0], b[1] - a[1]);
    face = { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, w: Math.max(wide, eyes * 2.1), tilt: clamp(Math.atan2(b[1] - a[1], b[0] - a[0]), -.6, .6) };
  }

  // Colours the person has and the background doesn't: loose hair and sleeves the model missed.
  let person = Uint8Array.from(sure, v => found && v > .5 ? 1 : 0);
  // Whatever you cut out leaves the cover, whether or not the model would have spotted it.
  if (taken) for (let i = 0; i < n; i++) if (taken.a[Math.floor((i / W | 0) / H * taken.h) * taken.w + Math.floor(i % W / W * taken.w)] > 60) person[i] = 1;
  const mine = [], theirs = [], keepOut = g.grow(person, W * .05);
  for (let i = 0; i < n; i++) { if (taken ? person[i] : sure[i] > .75) mine.push(i); else if (sure[i] < .08 && !keepOut[i]) theirs.push(i); }
  if (theirs.length < n * .015) for (let i = 0; i < n; i++) if (sure[i] < .2 && !person[i]) theirs.push(i);
  const isPerson = commonness(calm, mine), isGround = commonness(calm, theirs), kind = new Uint8Array(n);
  const reach = g.grow(person, W * .24);
  for (let i = 0; i < n; i++) if (!person[i] && reach[i]) {
    const p = isPerson(calm[i * 3], calm[i * 3 + 1], calm[i * 3 + 2]), b = isGround(calm[i * 3], calm[i * 3 + 1], calm[i * 3 + 2]);
    kind[i] = p > .05 && p > b * 2.6 ? 1 : b < .13 && p < .07 ? 2 : 0;
  }
  const queue = []; for (let i = 0; i < n; i++) if (person[i]) queue.push(i);
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q], x = i % W;
    for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < n && !person[j] && kind[j] === 1) { person[j] = 1; queue.push(j); }
  }

  const worn = new Uint8Array(n), sure0 = person.slice();
  let shades = false;
  if (face) {
    const c = Math.cos(face.tilt), s = Math.sin(face.tilt);
    const local = i => { const dx = i % W - face.x, dy = (i / W | 0) - face.y; return [(dx * c + dy * s) / face.w, (dy * c - dx * s) / face.w]; };
    // Things on the head: joined to it, but coloured like neither the person nor the background.
    const rim = g.grow(person, 2), odd = Uint8Array.from(kind, (v, i) => v === 2 && !person[i] ? 1 : 0);
    const elsewhere = commonness(calm, theirs.filter(i => !odd[i])); // an object must not vouch for itself
    const objects = g.pieces(g.grow(g.grow(odd, -1.5), 1.5)); // hairline halos drop out here
    const largest = Math.max(0, ...objects.filter(p => p.length < n * .09).map(p => p.length));
    for (const p of objects) {
      if (p.length < Math.max(n * .0012, largest * .25) || p.length > n * .09 || p.filter(i => rim[i]).length < 4) continue;
      let same = 0; for (let q = 0; q < p.length; q += 5) same += elsewhere(...calm.subarray(p[q] * 3, p[q] * 3 + 3));
      if (same / Math.ceil(p.length / 5) > .02) continue;
      let a = 0, b = 0; for (const i of p) { const [x, y] = local(i); a += x / p.length; b += y / p.length; }
      if (Math.abs(a) < 1.15 && b > -1.3 && b < .35) for (const i of p) worn[i] = 1;
    }
    // Dark glasses: both eyes sit in something far darker than the skin.
    const cheek = [];
    for (let i = 0; i < n; i++) { const [x, y] = local(i); if (Math.abs(x) < .17 && y > .12 && y < .42) cheek.push(luma(calm[i * 3], calm[i * 3 + 1], calm[i * 3 + 2])); }
    cheek.sort((p, q) => p - q);
    const steady = soften(px, W, H, 2), band = [];
    for (let i = 0; i < n; i++) { const [x, y] = local(i); if (Math.abs(x) < .47 && y > -.17 && y < .27) band.push(luma(steady[i * 3], steady[i * 3 + 1], steady[i * 3 + 2])); }
    const dark = Math.min(split(band), (cheek[cheek.length >> 1] ?? .5) * .62), lens = new Uint8Array(n), hits = [[0, 0], [0, 0]];
    for (let i = 0; i < n; i++) {
      const [x, y] = local(i), l = luma(steady[i * 3], steady[i * 3 + 1], steady[i * 3 + 2]);
      if (Math.abs(x) < .47 && y > -.17 && y < .27 && l < dark) lens[i] = 1;
// Judged around and just under each eye: brows and lashes can't fill that much, lenses do.
      if (Math.abs(x) > .17 && Math.abs(x) < .43 && y > -.05 && y < .16) { const e = hits[x < 0 ? 0 : 1]; e[1]++; if (l < dark) e[0]++; }
    }
    if (hits.every(e => e[1] && e[0] / e[1] > .4)) {
      const b = face.w * .03, tidy = g.grow(g.grow(g.grow(lens, b), -b * 2), b); // close speckle, then drop stray hairs
      for (const p of g.pieces(tidy)) if (p.length > face.w * face.w * .02) { shades = true; for (const i of p) worn[i] = 1; }
    }
  }

  // Zones: skin, hair, and what is worn below the chin.
  let look = null;
  if (face) {
    const c = Math.cos(face.tilt), s = Math.sin(face.tilt), middle = [], zones = { skin: [], hair: [], wear: [] };
    const local = i => { const dx = i % W - face.x, dy = (i / W | 0) - face.y; return [(dx * c + dy * s) / face.w, (dy * c - dx * s) / face.w]; };
    for (let i = 0; i < n; i++) { const [x, y] = local(i); if (person[i] && !worn[i] && Math.abs(x) < .2 && y > .1 && y < .45) middle.push(i); }
    middle.sort((a, b) => luma(...px.subarray(a * 3, a * 3 + 3)) - luma(...px.subarray(b * 3, b * 3 + 3)));
    const core = middle.slice(middle.length * .35 | 0, middle.length * .85 | 0), skin = [0, 1, 2].map(q => core.reduce((v, i) => v + px[i * 3 + q], 0) / Math.max(1, core.length));
    const L = luma(...skin), tint = (r, a, b) => { const l = luma(r, a, b) + .08; return [(r - a) / l, (a - b) / l]; }, home = tint(...skin);
    for (let i = 0; i < n; i++) if (person[i] && !worn[i]) {
      const [x, y] = local(i), r = px[i * 3], a = px[i * 3 + 1], b = px[i * 3 + 2], q = tint(r, a, b), l = luma(r, a, b);
      const face0 = (x / .4) ** 2 + ((y - .16) / .5) ** 2 < 1;
      const crown = y < .4 && (x / .98) ** 2 + ((y + .12) / .95) ** 2 < 1;
      const like = (face0 || !crown) && Math.hypot(q[0] - home[0], q[1] - home[1]) < .42 && l > L * .4;
      if (like) zones.skin.push(i); else if (!face0) zones[y < .62 ? 'hair' : 'wear'].push(i);
    }
    // Long hair falls over clothes. Set it aside when something else is there too.
    if (zones.hair.length > 60) {
      const top = mainly(px, zones.hair, .3), hair = [0, 1, 2].map(k => top.reduce((v, i) => v + px[i * 3 + k], 0) / top.length);
      const other = zones.wear.filter(i => Math.hypot(px[i * 3] - hair[0], px[i * 3 + 1] - hair[1], px[i * 3 + 2] - hair[2]) > .35 && Math.hypot(...tint(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]).map((v, k) => v - home[k])) > .5);
      if (other.length > zones.wear.length * .15 && other.length > n * .004) zones.wear = other;
    }
    // Bare shoulders in shadow are not clothes.
    const cloth = zones.wear.length > n * .008 ? [0, 1, 2].map(k => zones.wear.reduce((v, i) => v + px[i * 3 + k], 0) / zones.wear.length) : null;
    const bare = cloth && Math.hypot(...tint(...cloth).map((v, k) => v - home[k])) < .3 && luma(...cloth) > .12;
    const paint = facePaint(px, W, H, person, face, skin);
    look = {
      skin: strip(px, zones.skin.length > 40 ? mainly(px, zones.skin, .5) : middle), hair: zones.hair.length > n * .006 ? strip(px, mainly(px, zones.hair, .3)) : null,
      wear: cloth && !bare ? strip(px, mainly(px, zones.wear, .22)) : null, natural: lifelike(...skin), tone: skin, paint: null, cut: 0,
    };
    if (paint) {
      // Red, green, blue: the block's colour. Alpha: 0 none, 85 real skin (yours shows through), 170 dark hair or glasses, 255 painted.
      const map = new Uint8ClampedArray(PAINT * PAINT * 4);
      const type = paint.flat.map(q => !q ? 0 : luma(...q) < L * .45 && luma(...q) < .2 ? 170 : lifelike(...q) ? 85 : 255);
      paint.label.forEach((v, i) => { if (v >= 0 && paint.flat[v]) { for (let q = 0; q < 3; q++) map[i * 4 + q] = paint.flat[v][q] * 255; map[i * 4 + 3] = type[v]; } });
      look.paint = map; look.cut = paint.cut; look.blocks = paint.flat.map((q, i) => q && { colour: q.map(v => +v.toFixed(2)), share: +paint.share[i].toFixed(2), type: type[i] }).filter(Boolean);
    }
  }

  // Take them out, with a margin for soft edges and the light around them.
  const gone = g.grow(Uint8Array.from(person, (v, i) => v || worn[i] ? 1 : 0), Math.max(2.5, W * .014));
  const busy = busyness(px, W, H, gone);
  // On a plain background, any scrap in an odd colour is a leftover of the person.
  if (busy < .022) {
    const odd = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (!gone[i] && isGround(calm[i * 3], calm[i * 3 + 1], calm[i * 3 + 2]) < .035) odd[i] = 1;
    const more = g.grow(odd, 5); let left = 0;
    for (let i = 0; i < n; i++) if (!gone[i] && !more[i]) left++;
    if (left > n * .02) for (let i = 0; i < n; i++) if (more[i]) gone[i] = 1;
  }
  let fill = (busy < .022 ? smoothFill : erase)(px, W, H, gone);
  if (busy < .022) {
    // Second look: specks that stand out from the finished blend go too.
    const even = soften(fill.px, W, H, 7), speck = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (!gone[i] && Math.hypot(calm[i * 3] - even[i * 3], calm[i * 3 + 1] - even[i * 3 + 1], calm[i * 3 + 2] - even[i * 3 + 2]) > .075) speck[i] = 1;
    const more = g.grow(speck, 3); let add = 0; for (const v of more) add += v;
    if (add < n * .25) { for (let i = 0; i < n; i++) if (more[i]) gone[i] = 1; fill = smoothFill(px, W, H, gone); }
  }
  const ground = enlarge(rgba, w, h, fill.px, W, H, gone, fill.from);
  // A pasted-on layer gets lifted whole: its solid parts hide you, the rest is a window onto the real you.
  let extras = null, window = null, collage = null;
  if (face) {
    const S = 512 / Math.max(w, h), cw = Math.round(w * S), ch = Math.round(h * S), c = Math.cos(face.tilt), s = Math.sin(face.tilt), at = (u, v) => { const dx = u * W - face.x, dy = v * H - face.y; return [(dx * c + dy * s) / face.w, (dy * c - dx * s) / face.w]; };
    const big = m => { const o = new Uint8Array(cw * ch); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) o[y * cw + x] = m[Math.min(H - 1, (y + .5) * H / ch | 0) * W + Math.min(W - 1, (x + .5) * W / cw | 0)]; return o; };
    const items = Uint8Array.from(worn, (v, i) => v && !sure0[i] ? 1 : 0), any = Uint8Array.from(person, (v, i) => v || items[i] ? 1 : 0);
    collage = findCollage(rgba, w, h, big(any), big(person), at, big(g.grow(items, 1)));
  }
  if (collage?.found) {
    const { W: cw, H: ch, solid, edge, mask: sheet } = collage;
    window = { w: cw, h: ch, a: Uint8Array.from(sheet, v => v * 255), edge: Uint8Array.from(edge, v => v * 255) }; shades = collage.glasses;
    extras = new Uint8ClampedArray(w * h * 4);
    const blur = m => { const o = new Float32Array(cw * ch); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { let v = 0, q = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < cw && Y < ch) { v += m[Y * cw + X]; q++; } } o[y * cw + x] = v / q; } return o; };
    const a = blur(solid), read = (m, x, y) => {
      const fx = clamp((x + .5) * cw / w - .5, 0, cw - 1), fy = clamp((y + .5) * ch / h - .5, 0, ch - 1), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(cw - 1, x0 + 1), y1 = Math.min(ch - 1, y0 + 1), p = fx - x0, q = fy - y0;
      return (m[y0 * cw + x0] * (1 - p) + m[y0 * cw + x1] * p) * (1 - q) + (m[y1 * cw + x0] * (1 - p) + m[y1 * cw + x1] * p) * q;
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, over = clamp((read(a, x, y) - .5) / .25);
      if (over > 0) { for (let q = 0; q < 3; q++) extras[i + q] = rgba[i + q]; extras[i + 3] = over * 255; }
    }
  } else if (worn.includes(1)) {
    const soft = soften(Float32Array.from({ length: n * 3 }, (_, i) => worn[i / 3 | 0]), W, H, 1); extras = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const fx = clamp((x + .5) * W / w - .5, 0, W - 1), fy = clamp((y + .5) * H / h - .5, 0, H - 1), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), a = fx - x0, b = fy - y0;
      const v = (soft[(y0 * W + x0) * 3] * (1 - a) + soft[(y0 * W + x1) * 3] * a) * (1 - b) + (soft[(y1 * W + x0) * 3] * (1 - a) + soft[(y1 * W + x1) * 3] * a) * b;
      if (v < .4) continue;
      const i = (y * w + x) * 4; for (let q = 0; q < 3; q++) extras[i + q] = rgba[i + q];
      extras[i + 3] = clamp((v - .4) / .25) * 255;
    }
  }
  // Where the star stood and how big they were, so you can fill the same space.
  const slotOf = () => {
    if (face) return { x: face.x / W, y: face.y / H, w: face.w / W };
    let x0 = W, x1 = 0, y0 = H, y1 = 0, c = 0; for (let i = 0; i < n; i++) if (person[i]) { const x = i % W, y = i / W | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); c++; }
    return c ? { x: (x0 + x1) / 2 / W, y: (y0 + (y1 - y0) * .42) / H, w: Math.sqrt((x1 - x0) * (y1 - y0)) / W / 2 } : { x: .5, y: .42, w: .3 };
  };
  return {
    found: true, crisp, busy, ground, extras, window, collage: collage?.info, look, slot: slotOf(), shades, W, H, person, worn,
    face: face && { x: face.x / W, y: face.y / H, w: face.w / W, tilt: face.tilt },
  };
}
