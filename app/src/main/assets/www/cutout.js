// Lifts an object off a cover: you circle it, this trims away the background around it.
import { mainColours } from './analyse.js';

/** Fills a polygon (points in pixels) into a w x h grid of 0 and 1. */
export function fillPolygon(points, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const cross = [], yc = y + .5;
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      if ((a.y <= yc) !== (b.y <= yc)) cross.push(a.x + (yc - a.y) / (b.y - a.y) * (b.x - a.x));
    }
    cross.sort((p, q) => p - q);
    for (let i = 0; i + 1 < cross.length; i += 2)
      for (let x = Math.max(0, Math.ceil(cross[i] - .5)); x < Math.min(w, cross[i + 1] - .5); x++) out[y * w + x] = 1;
  }
  return out;
}

function soften(src, w, h, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (const [from, to, step, len, other] of [[src, tmp, 1, w, h], [tmp, out, w, h, w]])
    for (let o = 0; o < other; o++) {
      const start = step === 1 ? o * w : o;
      for (let i = 0; i < len; i++) {
        let s = 0, n = 0;
        for (let k = Math.max(0, i - r); k <= Math.min(len - 1, i + r); k++) { s += from[start + k * step]; n++; }
        to[start + i * step] = s / n;
      }
    }
  return out;
}

/**
 * @param snap 0 keeps exactly what was circled; higher trims more background
 * @returns {{mask: Float32Array, box: {x,y,w,h}} | null} mask is 0..1 per pixel
 */
export function cutout(rgba, w, h, points, snap) {
  if (points.length < 3) return null;
  const loop = fillPolygon(points, w, h);
  let area = 0; for (const v of loop) area += v;
  if (area < w * h * .001) return null;
  let keep = loop.slice();

  if (snap > 0) {
    const ch = [0, 1, 2].map(c => soften(Float32Array.from({ length: w * h }, (_, i) => rgba[i * 4 + c] / 255), w, h, Math.max(1, Math.round(w / 200))));
    // Whatever the loop passes over is background.
    const border = [], reach = Math.max(2, Math.round(w / 130));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!loop[i]) continue;
      if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1 || !loop[i - 1] || !loop[i + 1] || !loop[i - w] || !loop[i + w]) border.push(i);
    }
    const px = [];
    for (const i of border) for (let d = -reach; d <= reach; d += reach) {
      const x = Math.min(w - 1, Math.max(0, i % w + d)), y = Math.min(h - 1, Math.max(0, (i / w | 0) + d)), j = y * w + x;
      px.push({ c: [ch[0][j], ch[1][j], ch[2][j]], w: 1 });
    }
    const ground = mainColours(px, 10).colours.map(c => c.c), limit = snap * snap;
    const near = (r, g, b) => ground.some(c => (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2 < limit);
    // Smoothed colours see through grain; raw ones handle the line where two backgrounds meet.
    const isGround = i => near(ch[0][i], ch[1][i], ch[2][i]) || near(rgba[i * 4] / 255, rgba[i * 4 + 1] / 255, rgba[i * 4 + 2] / 255);
    // Eat inwards from the loop. Matching colours inside the object are safe because they aren't connected.
    const queue = border.filter(isGround); queue.forEach(i => { keep[i] = 0; });
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q], x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (j >= 0 && j < keep.length && keep[j] && isGround(j)) { keep[j] = 0; queue.push(j); }
    }
    // Drop crumbs, keep every sizeable piece.
    const seen = new Uint8Array(w * h), pieces = [];
    for (let s = 0; s < keep.length; s++) if (keep[s] && !seen[s]) {
      const piece = [s]; seen[s] = 1;
      for (let q = 0; q < piece.length; q++) {
        const i = piece[q], x = i % w;
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
          if (j >= 0 && j < keep.length && keep[j] && !seen[j]) { seen[j] = 1; piece.push(j); }
      }
      pieces.push(piece);
    }
    const biggest = Math.max(0, ...pieces.map(p => p.length));
    // Trimmed almost everything: the object matches its background, so trust the loop instead.
    if (biggest < area * .04) keep = loop;
    else for (const p of pieces) if (p.length < biggest * .04) for (const i of p) keep[i] = 0;
  }

  // Soft edge, pulled in slightly so no background shows around it.
  const mask = soften(Float32Array.from(keep), w, h, Math.max(1, Math.round(w / 300)));
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0; i < mask.length; i++) {
    const v = mask[i] = Math.min(1, Math.max(0, (mask[i] - .4) / .5));
    if (v > 0) { const x = i % w, y = i / w | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  return x1 < 0 ? null : { mask, box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
}
