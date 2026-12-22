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
