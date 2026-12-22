// Works out how a cover looks (colours, flat or photographic, outlines, surface texture)
// so the same treatment can be applied to you. Plain arithmetic, no extra model.
export const STEPS = 6;
const luma = c => c[0] * .299 + c[1] * .587 + c[2] * .114;
const gap = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

/** Raises a colour to a brightness by strengthening it first, adding white only for what's left. */
function brighten(c, target) {
  const k = Math.min(target / Math.max(luma(c), .01), .98 / Math.max(...c, .01));
  if (k <= 1) return c;
  const strong = c.map(v => v * k), left = clamp((target - luma(strong)) / (1 - luma(strong)));
  return strong.map(v => v + (1 - v) * left * .5);
}

/** Groups weighted pixels into their main colours. Same picture in, same colours out. */
export function mainColours(px, k) {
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
  // Averaging a painted or grainy area gives mud, so lean on its most vivid pixels.
  const vivid = centres.map(() => [0, 0, 0, 0]);
  for (const p of px) {
    let at = 0, d = Infinity;
    centres.forEach((c, i) => { const g = gap(c, p.c); if (g < d) { d = g; at = i; } });
    const w = p.w * (.06 + Math.max(...p.c) - Math.min(...p.c)) ** 2;
    for (let i = 0; i < 3; i++) vivid[at][i] += p.c[i] * w;
    vivid[at][3] += w;
  }
  return {
    colours: centres.map((c, i) => ({ c: share[i] ? vivid[i].slice(0, 3).map(v => v / vivid[i][3]) : c, share: share[i] / total })).filter(x => x.share > .025),
    spread: Math.sqrt(error / total),
  };
}

/**
 * @param rgba   pixels of the cover, `w` x `h`
 * @param person optional (u, v) => 0..1 chance that spot of the cover shows a person
 * @returns {{ramp: Float32Array, stops: Float32Array, count: number, flat: number, lines: number, subject: boolean}}
 */
export function analyse(rgba, w, h, person) {
  const px = []; let covered = 0, sure = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, u = (x + .5) / w, v = (y + .5) / h;
    const p = person ? person(u, v) : 0; if (p > .5) { covered++; sure += p; }
    // Without a person to copy from, trust the middle of the cover over its background.
    px.push({ c: [rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255], p, mid: Math.exp(-6 * ((u - .5) ** 2 + (v - .5) ** 2)) });
  }
  // The cutout model half-sees people in abstract art, so only trust a confident answer.
  const subject = sure / Math.max(1, covered) > .85 && covered > px.length * .06 && covered < px.length * .92;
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
  last.c = brighten(last.c, luma(last.c) + missing * .75);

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
  // Everything scales with the picture: on a small cover a big patch would be a whole object.
  const small = Math.min(w, h), R = clamp(Math.round(small / 200), 2, 5);
  const side = Math.min(small, Math.round(clamp(small / 8, 24, 128)));
  const detail = (x, y) => grey[y * w + x] - mean(x - R, y - R, x + R + 1, y + R + 1);

  // Real surface texture is spread evenly; lettering, faces and shapes are not.
  // Split each candidate patch into cells and favour those whose cells all look alike.
  const patches = [], hop = Math.max(8, side >> 1), cell = side / 4;
  for (let y0 = 0; y0 + side <= h; y0 += hop) for (let x0 = 0; x0 + side <= w; x0 += hop) {
    const cells = []; let steep = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      let sum = 0, n = 0;
      for (let y = y0 + j * cell; y < y0 + (j + 1) * cell; y += 2) for (let x = x0 + i * cell; x < x0 + (i + 1) * cell; x += 2) {
        const d = Math.abs(detail(x | 0, y | 0)); sum += d; n++; steep = Math.max(steep, d);
      }
      cells.push(sum / n);
    }
    cells.sort((p, q) => p - q);
    const average = cells.reduce((p, q) => p + q, 0) / 16;
    const even = cells[15] > .3 ? Math.min(cells[2] / average, average / cells[15]) : 0;
    patches.push({ x0, y0, average, even, score: even * even * Math.min(average, 1.5) / (1 + average / 12) / (1 + steep / 60) });
  }
  // How rough the cover is overall, so one busy corner can't make flat art look textured.
  const typical = patches.map(p => p.average).sort((p, q) => p - q)[patches.length >> 1];
  patches.sort((p, q) => q.score - p.score);
  const good = patches.slice(0, Math.max(1, Math.min(10, patches.length >> 3)));
  const average = good.reduce((n, p) => n + p.average, 0) / good.length;
  const even = good.reduce((n, p) => n + p.even, 0) / good.length;
  const limit = Math.max(2, average * 2.6);

  // Quilt the best patches into a seamless tile, cross-fading where they overlap.
  const sum = new Float32Array(size * size), weight = new Float32Array(size * size);
  const count = Math.max(1, Math.round(size / (side * .75))), step = size / count, fade = Math.max(1, side - step);
  const ramp = t => clamp(Math.min(t + 1, side - t) / fade);
  let seed = 7;
  for (let j = 0; j < count; j++) for (let i = 0; i < count; i++) {
    seed = seed * 48271 % 2147483647;
    const p = good[seed % good.length];
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const at = (Math.round(j * step) + y) % size * size + (Math.round(i * step) + x) % size, k = ramp(x) * ramp(y);
      sum[at] += clamp(detail(p.x0 + x, p.y0 + y), -limit, limit) * k; weight[at] += k * k;
    }
  }
  const tile = new Uint8ClampedArray(size * size * 4); let power = 0;
  for (let i = 0; i < sum.length; i++) {
    const d = clamp(weight[i] ? sum[i] / Math.sqrt(weight[i]) : 0, -limit, limit);
    power += d * d; tile[i * 4] = tile[i * 4 + 1] = tile[i * 4 + 2] = 128 + d * 2; tile[i * 4 + 3] = 255;
  }
  const share = average > 0 ? Math.min(1, typical / average) : 0;
  return { tile, strength: Math.sqrt(power / sum.length) / 255 * share * clamp((even - .2) / .25) };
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
