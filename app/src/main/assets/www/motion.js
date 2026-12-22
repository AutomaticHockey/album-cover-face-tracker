// How sleeves move. Pure sums, so they can be tested.
export const FLIP = 340;

/** Turning from one cover to the next: how wide it looks, and whether the new side is showing yet. */
export function flip(since) {
  if (since >= FLIP) return { width: 1, turned: true };
  const t = Math.max(0, since) / FLIP, eased = t < .5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2;
  return { width: Math.max(.02, Math.abs(Math.cos(eased * Math.PI))), turned: eased >= .5 };
}

/** A dropped sleeve lands and settles. */
export function land(since) {
  if (since > 900) return 1;
  since = Math.max(0, since);
  return 1 + .075 * Math.exp(-since / 170) * Math.cos(since / 62);
}

/** Resizes a rectangle about its middle. `squash` tells the renderer to squeeze the picture, not crop it. */
export function around(r, sx, sy = sx) {
  return { ...r, squash: (r.squash ?? 1) * sx / sy, x: r.x + r.w * (1 - sx) / 2, y: r.y + r.h * (1 - sy) / 2, w: r.w * sx, h: r.h * sy };
}

/** Lowers the drawing resolution a step when the phone can't keep up. */
export class Pace {
  constructor() { this.slow = 0; this.last = null; this.mean = 25; }
  /** @returns true when it is time to go down a step */
  step(now) {
    const gap = this.last === null ? 25 : now - this.last; this.last = now;
    if (gap > 400) return false; // the app was away, not slow
    this.mean += (gap - this.mean) * .04;
    this.slow = this.mean > 42 ? this.slow + gap : 0;
    if (this.slow < 3500) return false;
    this.slow = 0; this.mean = 25;
    return true;
  }
}

/**
 * Frames you like the star of the cover: closer if you are far away, and near where they stood.
 * Within that spot you still move freely, and stepping out of the cover leaves it empty.
 * @param face  you on screen, in pixels
 * @param r     the cover on screen, in pixels
 * @param slot  where the star was, 0..1 of the cover
 */
export function frameYou(old, face, r, slot, dt) {
  const v = old ?? { zoom: 1, dx: 0, dy: 0 }; if (!face) return v;
  const size = Math.min(.40, Math.max(.27, slot.w * .72)) * r.w;
  let zoom = Math.min(2.3, Math.max(1, size / face.width));
  const cx = r.x + r.w * Math.min(.62, Math.max(.38, slot.x)), cy = r.y + r.h * Math.min(.5, Math.max(.37, slot.y));
  const out = Math.max(Math.abs(face.x - r.x - r.w / 2) / r.w, Math.abs(face.y - r.y - r.h / 2) / r.h), inside = Math.min(1, Math.max(0, (.78 - out) / .2));
  const hold = (p, c, room) => Math.min(c + room, Math.max(c - room, p)) - p;
  zoom = 1 + (zoom - 1) * inside;
  const to = { zoom, dx: hold(face.x, cx, r.w * .09) * inside, dy: hold(face.y, cy, r.h * .06) * inside };
  const ease = (a, b, t) => old ? a + (b - a) * (1 - Math.exp(-dt / t)) : b;
  return { zoom: ease(v.zoom, to.zoom, 420), dx: ease(v.dx, to.dx, 200), dy: ease(v.dy, to.dy, 200) };
}
