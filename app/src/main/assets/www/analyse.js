// Works out how a cover looks (colours, flat or photographic, outlines, surface texture)
// so the same treatment can be applied to you. Plain arithmetic, no extra model.
export const STEPS = 6;
const luma = c => c[0] * .299 + c[1] * .587 + c[2] * .114;
const gap = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

/** Groups weighted pixels into their main colours. Same picture in, same colours out. */
function mainColours(px, k) {
  const mean = [0, 0, 0]; let total = 0;
  for (const p of px) { total += p.w; for (let i = 0; i < 3; i++) mean[i] += p.c[i] * p.w; }
  let centres = [mean.map(v => v / total)];
  while (centres.length < k) { // start from colours that are common and far apart
    let best = null, score = 0;
    for (let i = 0; i < px.length; i += 7) {
      const s = px[i].w * Math.min(...centres.map(c => gap(c, px[i].c)));
      if (s > score) { score = s; best = px[i].c; }
    }
    if (!best) break;
    centres.push([...best]);
  }
  let share, error;
  for (let round = 0; round < 12; round++) {
    const sum = centres.map(() => [0, 0, 0]);
    share = centres.map(() => 0); error = 0;
    for (const p of px) {
      let at = 0, d = Infinity;
      centres.forEach((c, i) => { const g = gap(c, p.c); if (g < d) { d = g; at = i; } });
      share[at] += p.w; error += d * p.w;
      for (let i = 0; i < 3; i++) sum[at][i] += p.c[i] * p.w;
    }
    centres = centres.map((c, i) => share[i] ? sum[i].map(v => v / share[i]) : c);
  }
  return {
    colours: centres.map((c, i) => ({ c, share: share[i] / total })).filter(x => x.share > .025),
    spread: Math.sqrt(error / total),
  };
}

/**
 * @param rgba   pixels of the cover, `w` x `h`
 * @param person optional (u, v) => 0..1 chance that spot of the cover shows a person
 * @returns {{ramp: Float32Array, stops: Float32Array, count: number, flat: number, lines: number, subject: boolean}}
 */
export function analyse(rgba, w, h, person) {
  const px = []; let covered = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, u = (x + .5) / w, v = (y + .5) / h;
    const p = person ? person(u, v) : 0; covered += p > .5 ? 1 : 0;
    // Without a person to copy from, trust the middle of the cover over its background.
    px.push({ c: [rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255], p, mid: Math.exp(-6 * ((u - .5) ** 2 + (v - .5) ** 2)) });
  }
  covered /= px.length;
  const subject = covered > .06 && covered < .92;
  for (const q of px) q.w = subject ? (q.p > .5 ? 1 : .002) : .15 + q.mid;

  const { colours, spread } = mainColours(px, STEPS);
  colours.sort((a, b) => luma(a.c) - luma(b.c));
  if (colours.length < 2) colours.push({ c: [...colours[0].c], share: colours[0].share });
  if (colours.length < 3) {
    const [a, b] = colours;
    colours.splice(1, 0, { c: a.c.map((v, i) => (v + b.c[i]) / 2), share: .2 });
  }
  // Keep faces readable even when a cover is nearly one brightness.
  const first = colours[0], last = colours.at(-1), missing = clamp(.5 - (luma(last.c) - luma(first.c)), 0, .5);
  first.c = first.c.map(v => v * (1 - missing * 1.3));
  last.c = last.c.map(v => v + (1 - v) * missing * 1.1);

  const count = colours.length, whole = colours.reduce((s, x) => s + x.share, 0);
  const ramp = new Float32Array(STEPS * 3), stops = new Float32Array(STEPS).fill(2);
  let run = 0;
  colours.forEach((x, i) => {
    ramp.set(x.c, i * 3); run += x.share / whole;
    if (i < count - 1) stops[i] = clamp(run * .5 + (i + 1) / count * .5, .06, .94);
  });
  const flat = clamp((.085 - spread) / .05);
  return { ramp, stops, count, flat, lines: flat > .6 && luma(first.c) < .3 ? .8 : 0, subject };
}

/**
 * Cuts out the cover's surface (grain, brush marks, paper) without its picture.
 * Returns a size x size tile centred on 128, plus how strong the texture is.
 */
export function surface(rgba, w, h, size = 256) {
  const grey = new Float32Array(w * h);
  for (let i = 0; i < grey.length; i++) grey[i] = rgba[i * 4] * .299 + rgba[i * 4 + 1] * .587 + rgba[i * 4 + 2] * .114;
  // Summed-area table: the average of any square in constant time.
  const sat = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0, r = 0; x < w; x++)
    sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1] + (r += grey[y * w + x]);
  const mean = (x0, y0, x1, y1) => {
    x0 = clamp(x0, 0, w); x1 = clamp(x1, 0, w); y0 = clamp(y0, 0, h); y1 = clamp(y1, 0, h);
    return (sat[y1 * (w + 1) + x1] - sat[y0 * (w + 1) + x1] - sat[y1 * (w + 1) + x0] + sat[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  };
  const R = 5, side = Math.min(size, w, h), detail = (x, y) => grey[y * w + x] - mean(x - R, y - R, x + R + 1, y + R + 1);

  // Real surface texture is spread evenly; lettering, faces and shapes are not.
  // Split each candidate square into cells and favour the one where they all look alike.
  let best = null;
  const hop = Math.max(16, side >> 2), cell = side / 6;
  for (let y0 = 0; y0 + side <= h; y0 += hop) for (let x0 = 0; x0 + side <= w; x0 += hop) {
    const cells = [];
    for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) {
      let sum = 0, n = 0;
      for (let y = y0 + j * cell; y < y0 + (j + 1) * cell; y += 4) for (let x = x0 + i * cell; x < x0 + (i + 1) * cell; x += 4) {
        sum += Math.abs(detail(x | 0, y | 0)); n++;
      }
      cells.push(sum / n);
    }
    cells.sort((p, q) => p - q);
    const average = cells.reduce((p, q) => p + q, 0) / cells.length, top = cells.at(-1);
    const even = top > .3 ? Math.min(cells[4] / average, average / top) : 0;
    // Needs some texture to be useful; beyond that, extra strength usually means edges.
    const score = even * even * Math.min(average, 1.5) / (1 + average / 12);
    if (!best || score > best.score) best = { x0, y0, score, even, limit: Math.max(2, cells[18] * 2.6) };
  }
  const tile = new Uint8ClampedArray(size * size * 4); let power = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = clamp(detail(best.x0 + x % side, best.y0 + y % side), -Math.min(50, best.limit), Math.min(50, best.limit)), i = (y * size + x) * 4;
    power += d * d; tile[i] = tile[i + 1] = tile[i + 2] = 128 + d * 2; tile[i + 3] = 255;
  }
  return { tile, strength: Math.sqrt(power / (size * size)) / 255 * clamp((best.even - .3) / .25) };
}

/** Darkest and brightest useful brightness of you on camera, so dim rooms still fill the colours. */
export function levels(rgba, person) {
  const l = [];
  for (let i = 0; i < rgba.length; i += 4) if (person(i / 4)) l.push(luma([rgba[i], rgba[i + 1], rgba[i + 2]]) / 255);
  if (l.length < 12) return null;
  l.sort((a, b) => a - b);
  const lo = l[Math.floor(l.length * .04)], hi = l[Math.floor(l.length * .96)];
  return hi - lo < .15 ? [lo - .075, hi + .075] : [lo, hi];
}
