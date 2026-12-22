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

/** @returns quads: centre x, y, size w, h, angle, flip, and whether they pass behind you */
export function arrange(place, size, aspect, face, time) {
  const f = face.width, up = { x: Math.sin(face.tilt), y: -Math.cos(face.tilt) }, side = { x: -up.y, y: up.x };
  const at = (u, s) => ({ x: face.x + up.x * u * f + side.x * s * f, y: face.y + up.y * u * f + side.y * s * f });
  // Tall and wide cut-outs end up covering a similar area.
  const fit = k => { const a = Math.sqrt(Math.min(4, Math.max(.25, aspect))), w = k * size * f * a; return { w, h: w / aspect }; };
  if (place === 'Head') {
    const s = fit(1.15);
    return [{ ...at(.5 + s.h / f * .45, 0), ...s, angle: face.tilt }];
  }
  if (place === 'Horns') {
    const s = fit(.6);
    return [-1, 1].map(n => ({ ...at(.62 + s.h / f * .3, n * .42), ...s, angle: face.tilt + n * .32, flip: n > 0 }));
  }
  if (place === 'Orbit') {
    const s = fit(.5);
    return [0, 1, 2, 3].map(i => {
      const t = time / 1400 + i * Math.PI / 2, near = Math.sin(t), k = 1 + near * .22;
      return { ...at(.3 - near * .22, Math.cos(t) * 1.25), w: s.w * k, h: s.h * k, angle: face.tilt + Math.cos(t) * .15, behind: near < 0 };
    }).sort((p, q) => (q.behind ? 1 : 0) - (p.behind ? 1 : 0));
  }
  return [{ ...at(-.22, 0), ...fit(1.6), angle: face.tilt }];
}
