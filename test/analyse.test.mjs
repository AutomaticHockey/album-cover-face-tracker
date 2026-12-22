import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyse, levels, surface } from '../app/src/main/assets/www/analyse.js';

const make = (w, h, f) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...f(x, y), 255], (y * w + x) * 4);
  return d;
};
const inside = (u, v) => Math.hypot(u - .5, v - .5) < .3 ? 1 : 0;
let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

test('copies the person on the cover, not the background', () => {
  // green and dark green person on an orange cover
  const d = make(96, 96, (x, y) => inside((x + .5) / 96, (y + .5) / 96) ? (x % 32 < 16 ? [20, 180, 60] : [5, 60, 20]) : [250, 140, 20]);
  const m = analyse(d, 96, 96, inside);
  assert.ok(m.subject);
  for (let i = 0; i < m.count; i++) assert.ok(m.ramp[i * 3 + 1] > m.ramp[i * 3] * .95, 'no orange in the ramp');
});
test('tells flat art from a photo', () => {
  const flat = make(96, 96, (x, y) => [[10, 10, 30], [230, 60, 60], [250, 240, 200]][(x >> 4) % 3]);
  const photo = make(96, 96, (x, y) => [x * 2.6, y * 2.6, 255 - (x + y) * 1.3]);
  assert.ok(analyse(flat, 96, 96).flat > .9);
  assert.ok(analyse(photo, 96, 96).flat < .4);
});
test('a one-colour cover still gives a usable range', () => {
  const m = analyse(make(96, 96, () => [120, 120, 200]), 96, 96), l = i => m.ramp[i * 3] + m.ramp[i * 3 + 1] + m.ramp[i * 3 + 2];
  assert.ok(m.count >= 3 && l(m.count - 1) - l(0) > .9);
  assert.ok([...m.ramp, ...m.stops].every(Number.isFinite));
});
test('texture comes from the grain and not from the lettering', () => {
  const grainy = make(400, 400, (x, y) => y < 120 && x % 40 < 20 ? [255, 255, 255] : Array(3).fill(100 + rnd() * 30));
  const s = surface(grainy, 400, 400);
  assert.ok(s.strength > .02 && s.strength < .06, String(s.strength));
  assert.ok(surface(make(400, 400, () => [90, 90, 90]), 400, 400).strength < .001);
  assert.ok(surface(make(100, 60, () => [90, 90, 90]), 100, 60).tile.length === 256 * 256 * 4);
});
test('shapes in flat art are not mistaken for texture', () => {
  const art = make(500, 500, (x, y) => Math.hypot(x - 250, y - 250) < 140 ? [20, 60, 20] : Math.hypot(x - 80, y - 90) < 30 ? [255, 255, 255] : [240, 150, 40]);
  assert.ok(surface(art, 500, 500).strength < .001);
});
test('objects on a small cover are not mistaken for texture', () => {
  // 300px grainy cover full of shapes: the tile should be as calm as the grain alone
  const shapes = (x, y) => Math.hypot(x % 100 - 50, y % 100 - 50) < 30 ? 40 : 200;
  const grain = make(300, 300, () => Array(3).fill(150 + rnd() * 24)), busy = make(300, 300, (x, y) => Array(3).fill(shapes(x, y) + rnd() * 24));
  const a = surface(grain, 300, 300).strength, b = surface(busy, 300, 300).strength;
  assert.ok(b < a * 1.6, `${a} ${b}`);
});
test('a strong dark colour is brightened without turning pastel', () => {
  const m = analyse(make(96, 96, (x, y) => (x >> 4) % 2 ? [15, 15, 15] : [150, 20, 30]), 96, 96), i = (m.count - 1) * 3;
  assert.ok(m.ramp[i] > .7 && m.ramp[i + 1] < m.ramp[i] * .45, [...m.ramp.slice(i, i + 3)].join());
});
test('an unsure cutout is ignored', () => {
  assert.equal(analyse(make(96, 96, x => [x, x, x]), 96, 96, (u, v) => inside(u, v) * .6).subject, false);
});
test('levels ignore an empty mask and widen a dim one', () => {
  const dim = make(48, 27, () => [40, 40, 40]);
  assert.equal(levels(dim, () => false), null);
  const [lo, hi] = levels(dim, () => true); assert.ok(hi - lo >= .149);
});
