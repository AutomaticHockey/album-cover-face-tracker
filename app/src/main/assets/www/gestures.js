// Pure gesture logic: no DOM, so it can be unit tested.
// Points are screen-normalised (0..1, y down); `aspect` is width / height.

const dist = (a, b, aspect) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export const LIMITS = {
  pinchOn: 0.32, pinchOff: 0.5,   // thumb-to-index gap relative to palm length
  stampHold: 220,                 // ms both hands stay pinched
  joinOn: 0.7, joinOff: 1.4,      // hand separation relative to palm length
  joinHold: 180,
  lost: 350,                      // ms before the frame disappears
  minSide: 0.09,
};

export class Gestures {
  constructor() { this.reset(); }

  reset() {
    this.box = null; this.pinched = [false, false];
    this.lastSeen = -1e9; this.lastTime = 0;
    this.pinchSince = null; this.stamped = false;
    this.joinSince = null; this.joined = false;
  }

  /** @returns {{box: object|null, events: string[], pinched: boolean}} */
  update(hands, now, aspect) {
    const events = [];
    const dt = Math.min(100, Math.max(1, now - this.lastTime));
    this.lastTime = now;

    if (hands.length < 2) {
      this.pinchSince = this.joinSince = null;
      if (now - this.lastSeen > LIMITS.lost) {
        this.box = null; this.pinched = [false, false]; this.stamped = false;
      }
      return { box: this.box, events, pinched: false };
    }
    this.lastSeen = now;

    // Order by position so left/right state never swaps when detection order does.
    const two = hands.slice(0, 2).sort((a, b) => a[9].x - b[9].x);
    const palm = two.map(h => Math.max(1e-4, dist(h[0], h[9], aspect)));
    two.forEach((h, i) => {
      const gap = dist(h[4], h[8], aspect) / palm[i];
      this.pinched[i] = this.pinched[i] ? gap < LIMITS.pinchOff : gap < LIMITS.pinchOn;
    });

    const [a, b] = two.map(h => mid(h[4], h[8]));
    const raw = {
      x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
      w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y),
    };
    // Hands level with each other would give a sliver, so fall back to a wide cover shape.
    const minH = Math.max(LIMITS.minSide, raw.w * aspect * 0.6);
    if (raw.h < minH) { raw.y -= (minH - raw.h) / 2; raw.h = minH; }
    if (raw.w < LIMITS.minSide) { raw.x -= (LIMITS.minSide - raw.w) / 2; raw.w = LIMITS.minSide; }

    if (!this.box) this.box = raw;
    else {
      // Steady when still, quick when moving.
      const move = Math.abs(raw.x - this.box.x) + Math.abs(raw.y - this.box.y)
                 + Math.abs(raw.w - this.box.w) + Math.abs(raw.h - this.box.h);
      const k = 1 - Math.exp(-dt / (90 / (1 + move * 14)));
      const next = {};
      for (const p of ['x', 'y', 'w', 'h']) next[p] = this.box[p] + (raw[p] - this.box[p]) * k;
      this.box = next;
    }

    // Hands together -> next style. Checked first so it can't also drop a cover.
    const apart = dist(two[0][9], two[1][9], aspect) / ((palm[0] + palm[1]) / 2);
    if (this.joined) {
      if (apart > LIMITS.joinOff) this.joined = false;
    } else if (apart < LIMITS.joinOn) {
      this.joinSince ??= now;
      if (now - this.joinSince >= LIMITS.joinHold) {
        this.joined = true; this.joinSince = null; events.push('next');
      }
    } else this.joinSince = null;

    // Both hands pinched -> drop the cover once, until both let go.
    const both = this.pinched[0] && this.pinched[1];
    if (both && !this.joined && this.joinSince === null && apart > LIMITS.joinOff) {
      this.pinchSince ??= now;
      if (!this.stamped && now - this.pinchSince >= LIMITS.stampHold) {
        this.stamped = true; events.push('stamp');
      }
    } else {
      this.pinchSince = null;
      if (!this.pinched[0] && !this.pinched[1]) this.stamped = false;
    }
    return { box: this.box, events, pinched: both };
  }
}

/** Maps camera-frame points to the screen for a cover-fitted, optionally mirrored view. */
export function coverFit(videoAspect, screenAspect, mirror) {
  const sx = videoAspect > screenAspect ? screenAspect / videoAspect : 1;
  const sy = videoAspect > screenAspect ? 1 : videoAspect / screenAspect;
  return {
    sx, sy, mirror,
    toScreen(p) {
      const x = (p.x - 0.5) / sx + 0.5;
      return { x: mirror ? 1 - x : x, y: (p.y - 0.5) / sy + 0.5 };
    },
  };
}
