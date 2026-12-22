// Turns what `understand` found into pictures and numbers the renderer can use.
import { PAINT } from './understand.js';

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const luma = (r, g, b) => r * .299 + g * .587 + b * .114;

/** Skin, hair and clothing colours as three strips, dark to bright. Alpha says whether the cover has any. */
export function stripTexture(look) {
  const out = new Uint8Array(64 * 4 * 4);
  [look.skin, look.hair, look.wear].forEach((s, row) => {
    for (let x = 0; x < 64; x++) {
      const o = (row * 64 + x) * 4;
      for (let k = 0; k < 3; k++) out[o + k] = s ? clamp(s[x * 3 + k]) * 255 : 0;
      out[o + 3] = s ? 255 : 0;
    }
  });
  return out;
}

export const MAP = 256;
/**
 * The blocks of colour on the face, with smooth outlines. Two pictures, one above the other:
 * top: block colour, and the pale edge of cut paper; bottom: how much each spot is hair or glasses, real skin, or a second paint.
 */
export function faceTexture(look) {
  const P = PAINT, M = MAP, out = new Uint8Array(M * M * 2 * 4), src = look.paint;
  if (!src) return out;
  // Each distinct colour becomes a layer; blurring the layers and keeping the strongest rounds off the pixels.
  const layers = new Map();
  for (let i = 0; i < P * P; i++) if (src[i * 4 + 3]) {
    const key = src[i * 4] << 24 | src[i * 4 + 1] << 16 | src[i * 4 + 2] << 8 | src[i * 4 + 3];
    if (!layers.has(key)) layers.set(key, { c: [src[i * 4], src[i * 4 + 1], src[i * 4 + 2]], type: src[i * 4 + 3], m: new Float32Array(P * P) });
    layers.get(key).m[i] = 1;
  }
  const blur = (m, r) => {
    const t = new Float32Array(P * P), o = new Float32Array(P * P);
    for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) { let s = 0; for (let d = -r; d <= r; d++) s += m[y * P + clamp(x + d, 0, P - 1)]; t[y * P + x] = s; }
    for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) { let s = 0; for (let d = -r; d <= r; d++) s += t[clamp(y + d, 0, P - 1) * P + x]; o[y * P + x] = s / (2 * r + 1) ** 2; }
    return o;
  };
  const all = [...layers.values()]; all.forEach(l => { l.m = blur(blur(l.m, 1), 1); });
  const main = look.tone, second = l => l.type === 255 && Math.hypot(...l.c.map((v, k) => v / 255 - main[k])) > .34;
  const at = (m, x, y) => {
    const x0 = clamp(Math.floor(x), 0, P - 1), y0 = clamp(Math.floor(y), 0, P - 1), x1 = Math.min(P - 1, x0 + 1), y1 = Math.min(P - 1, y0 + 1), a = clamp(x - x0), b = clamp(y - y0);
    return (m[y0 * P + x0] * (1 - a) + m[y0 * P + x1] * a) * (1 - b) + (m[y1 * P + x0] * (1 - a) + m[y1 * P + x1] * a) * b;
  };
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
    const X = (x + .5) * P / M - .5, Y = (y + .5) * P / M - .5; let top = 0, next = 0, total = 0; const c = [0, 0, 0], w = [0, 0, 0];
    for (const l of all) {
      const v = at(l.m, X, Y); if (v > top) { next = top; top = v; } else if (v > next) next = v;
      const e = v ** 7 + 1e-12; total += e;
      for (let k = 0; k < 3; k++) c[k] += l.c[k] * e;
      if (l.type === 170) w[0] += e; else if (l.type === 85) w[1] += e; else if (second(l)) w[2] += e;
    }
    if (!total || !all.length) continue;
    const o = (y * M + x) * 4, q = (M * M + y * M + x) * 4, there = clamp(top * 2.2);
    for (let k = 0; k < 3; k++) { out[o + k] = c[k] / total; out[q + k] = w[k] / total * there * 255; }
    out[o + 3] = clamp((next / Math.max(top, .01) - .72) / .2) * there * 255;
    out[q + 3] = 255;
  }
  return out;
}

/** The tint of a cover's whites: neutral for a studio shot, warm or pink for old film. */
export function cast(rgba) {
  const px = []; for (let i = 0; i < rgba.length; i += 4 * 37) px.push([rgba[i], rgba[i + 1], rgba[i + 2]]);
  px.sort((a, b) => luma(...b) - luma(...a));
  const top = px.slice(0, Math.max(8, px.length * .04 | 0)), c = [0, 1, 2].map(k => top.reduce((s, p) => s + p[k], 0) / top.length), l = luma(...c) || 1;
  return c.map(v => clamp(v / l, .7, 1.3));
}

/**
 * Reads you from a small picture around your face, so each zone uses its full range of colours in any light.
 * @param local  index -> [x, y] in face widths from between the eyes, y down
 * @returns {{skin: number[], zones: number[][]} | null}
 */
export function readYou(rgba, person, local) {
  const n = rgba.length / 4, cheek = [];
  for (let i = 0; i < n; i++) { const [x, y] = local(i); if (person(i) && Math.abs(x) < .2 && y > .1 && y < .42) cheek.push([rgba[i * 4] / 255, rgba[i * 4 + 1] / 255, rgba[i * 4 + 2] / 255]); }
  if (cheek.length < 6) return null;
  cheek.sort((a, b) => luma(...a) - luma(...b));
  const core = cheek.slice(cheek.length * .3 | 0, Math.max(1, cheek.length * .85) | 0), skin = [0, 1, 2].map(k => core.reduce((s, c) => s + c[k], 0) / core.length);
  const L = luma(...skin) || .01, home = tint(...skin), found = [[], [], []];
  for (let i = 0; i < n; i++) if (person(i)) {
    const c = [rgba[i * 4] / 255, rgba[i * 4 + 1] / 255, rgba[i * 4 + 2] / 255], l = luma(...c), t = tint(...c), [x, y] = local(i);
    const face = (x / .4) ** 2 + ((y - .16) / .5) ** 2 < 1 && l > L * .3, crown = y < .4 && (x / .98) ** 2 + ((y + .12) / .95) ** 2 < 1;
    const like = !crown && Math.hypot(t[0] - home[0], t[1] - home[1]) < .4 && l > L * .4;
    found[face || like ? 0 : y < .62 ? 1 : 2].push(l);
  }
  const zones = found.map((v, z) => {
    if (v.length < 8) return z === 0 ? [L * .4, L * 1.35] : null;
    v.sort((a, b) => a - b);
    const lo = v[v.length * .04 | 0], hi = v[Math.min(v.length - 1, v.length * .96 | 0)], wide = z === 0 ? .22 : .16, m = (lo + hi) / 2;
    return hi - lo < wide ? [m - wide / 2, m + wide / 2] : [lo, hi];
  });
  return { skin, zones };
}
export const tint = (r, g, b) => { const l = luma(r, g, b) + .08; return [(r - g) / l, (g - b) / l]; };
