// Where a cut-out goes on you. Everything is in screen pixels.
export const PLACES = ['Face', 'Head', 'Horns', 'Orbit'];
export const SIZES = [.7, 1, 1.35, 1.8];

/** Turns a detected face into position, tilt and width on screen. `toScreen` maps camera points to 0..1. */
export function readFace(found, videoW, videoH, toScreen, W, H) {
  const k = found?.keypoints, b = found?.boundingBox;
  if (!k || k.length < 4 || !b) return null;
  const at = p => { const s = toScreen(p); return { x: s.x * W, y: s.y * H }; };
  const [l, r] = [at(k[0]), at(k[1])].sort((p, q) => p.x - q.x); // the view may be mirrored
  const p = at({ x: b.originX / videoW, y: b.originY / videoH }), q = at({ x: (b.originX + b.width) / videoW, y: b.originY / videoH });
  const eyes = Math.hypot(r.x - l.x, r.y - l.y);
  return {
    x: (l.x + r.x) / 2, y: (l.y + r.y) / 2,
    tilt: Math.atan2(r.y - l.y, r.x - l.x),
    width: Math.max(Math.abs(q.x - p.x), eyes * 2.1), // the box holds steady when you turn your head
  };
}

/** Steadies the face: still when you are, quick when you move. */
export function follow(old, now, dt) {
  if (!old) return now;
  const move = Math.hypot(now.x - old.x, now.y - old.y) / now.width;
  const k = 1 - Math.exp(-dt / (70 / (1 + move * 12))), out = {};
  for (const n of ['x', 'y', 'tilt', 'width']) out[n] = old[n] + (now[n] - old[n]) * k;
  return out;
}

/** Lets cut-outs swing when you move your head, then settle, like something loosely attached. */
export class Swing {
  constructor() { this.angle = 0; this.speed = 0; this.x = null; this.vx = 0; }
  step(face, dt) {
    if (!face) { this.x = null; this.vx = 0; return this.angle = this.speed = 0; }
    const s = Math.min(.05, Math.max(.001, dt / 1000));
    if (this.x !== null) this.vx += ((face.x - this.x) / face.width / s - this.vx) * .35; // head widths per second
    this.x = face.x;
    const rest = Math.max(-.4, Math.min(.4, -this.vx * .09));
    this.speed += ((rest - this.angle) * 190 - this.speed * 11) * s;
    this.angle = Math.max(-.7, Math.min(.7, this.angle + this.speed * s));
    return this.angle;
  }
}

// Accessories sit slightly proud of the face, or they look shrunken.
export const GROW = 1.1;

/** Something lifted off the cover's own head, put on yours in the same position. `on` is the face it came from. */
export function transplant(on, aspect, face, swing = 0) {
  const w = face.width / on.w * GROW, h = w / aspect, a = face.tilt - on.tilt + swing, x = (.5 - on.x) * w, y = (.5 - on.y) * h;
  return [{ x: face.x + x * Math.cos(a) - y * Math.sin(a), y: face.y + x * Math.sin(a) + y * Math.cos(a), w, h, angle: a }];
}

/** @returns quads: centre x, y, size w, h, angle, flip, and whether they pass behind you */
export function arrange(place, size, aspect, face, time, swing = 0) {
  const f = face.width, up = { x: Math.sin(face.tilt), y: -Math.cos(face.tilt) }, side = { x: -up.y, y: up.x };
  const at = (u, s) => ({ x: face.x + up.x * u * f + side.x * s * f, y: face.y + up.y * u * f + side.y * s * f });
  // Tall and wide cut-outs end up covering a similar area.
  const fit = k => { const a = Math.sqrt(Math.min(4, Math.max(.25, aspect))), w = k * size * f * a; return { w, h: w / aspect }; };
  // Things on your head turn about where they touch it, not about their middle.
  const stand = (u, s, box, lean) => {
    const base = at(u, s), a = face.tilt + lean + swing;
    return { x: base.x + Math.sin(a) * box.h * .44, y: base.y - Math.cos(a) * box.h * .44, ...box, angle: a };
  };
  if (place === 'Head') return [stand(.6, 0, fit(1.3), 0)];
  if (place === 'Horns') return [-1, 1].map(n => ({ ...stand(.56, n * .4, fit(.68), n * .3), flip: n > 0 }));
  if (place === 'Orbit') {
    const s = fit(.5);
    return [0, 1, 2, 3].map(i => {
      const t = time / 1400 + i * Math.PI / 2, near = Math.sin(t), k = 1 + near * .22;
      return { ...at(.66 - near * .16, Math.cos(t) * 1.2), w: s.w * k, h: s.h * k, angle: face.tilt + Math.cos(t) * .15, behind: near < 0 };
    }).sort((p, q) => (q.behind ? 1 : 0) - (p.behind ? 1 : 0));
  }
  return [{ ...at(-.14, 0), ...fit(1.85), angle: face.tilt + swing * .3 }];
}
