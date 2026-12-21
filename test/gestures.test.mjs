import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Gestures, coverFit } from '../app/src/main/assets/www/gestures.js';

const ASPECT = 2;
// Palm is 0.2 tall; `gap` is the thumb-index distance in palm lengths.
function hand(x, y, gap = 1) {
  const h = Array.from({ length: 21 }, () => ({ x, y }));
  h[0] = { x, y: y + 0.2 }; h[9] = { x, y };
  h[4] = { x: x - gap * 0.1 / ASPECT, y }; h[8] = { x: x + gap * 0.1 / ASPECT, y };
  return h;
}
function run(g, hands, from, ms) {
  const events = []; let r;
  for (let t = from; t <= from + ms; t += 33) { r = g.update(hands, t, ASPECT); events.push(...r.events); }
  return { ...r, events };
}

test('box spans both hands in either order', () => {
  for (const hs of [[hand(.2, .2), hand(.7, .8)], [hand(.7, .8), hand(.2, .2)]]) {
    const { box } = run(new Gestures(), hs, 0, 500);
    assert.ok(Math.abs(box.x - .2) < .01 && Math.abs(box.w - .5) < .01);
    assert.ok(Math.abs(box.y - .2) < .01 && Math.abs(box.h - .6) < .01);
  }
});
test('holding a pinch drops exactly one cover until released', () => {
  const g = new Gestures(), open = [hand(.2, .2), hand(.7, .8)], shut = [hand(.2, .2, .1), hand(.7, .8, .1)];
  assert.deepEqual(run(g, open, 0, 300).events, []);
  assert.deepEqual(run(g, shut, 400, 2000).events, ['stamp']);
  run(g, open, 2500, 200);
  assert.deepEqual(run(g, shut, 2800, 600).events, ['stamp']);
});
test('one pinched hand does nothing', () => {
  assert.deepEqual(run(new Gestures(), [hand(.2, .2, .1), hand(.7, .8)], 0, 1000).events, []);
});
test('hands together changes style once and never drops a cover', () => {
  assert.deepEqual(run(new Gestures(), [hand(.48, .5, .1), hand(.52, .5, .1)], 0, 2000).events, ['next']);
});
test('box survives a brief dropout, then clears', () => {
  const g = new Gestures(); run(g, [hand(.2, .2), hand(.7, .8)], 0, 300);
  assert.ok(g.update([], 400, ASPECT).box);
  assert.equal(g.update([], 1500, ASPECT).box, null);
});
test('level hands still give a usable shape', () => {
  const { box } = run(new Gestures(), [hand(.3, .5), hand(.7, .5)], 0, 300);
  assert.ok(box.h > .4 && Math.abs(box.y + box.h / 2 - .5) < .01);
});
test('cover fit mirrors and crops', () => {
  const f = coverFit(16 / 9, 2, true);
  assert.deepEqual(f.toScreen({ x: .5, y: .5 }), { x: .5, y: .5 });
  assert.ok(Math.abs(f.toScreen({ x: 0, y: .5 }).x - 1) < 1e-9);
  assert.ok(f.toScreen({ x: 0, y: 0 }).y < 0);
});
