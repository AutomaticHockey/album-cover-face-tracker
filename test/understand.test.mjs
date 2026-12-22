import { bestCut } from '../app/src/main/assets/www/cut.js';
import { average, findCollage } from '../app/src/main/assets/www/collage.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { busyness, erase, smoothFill } from '../app/src/main/assets/www/erase.js';
import { readYou, faceTexture, stripTexture } from '../app/src/main/assets/www/scene.js';
import { transplant } from '../app/src/main/assets/www/stickers.js';
import { lifelike, understand } from '../app/src/main/assets/www/understand.js';

const N = 256;
let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const inside = (x, y, cx, cy, rx, ry = rx) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
/** A painted cover: red person, black hair, white shirt, grey horns, on a chosen background. */
function cover({ ground = () => [20, 120, 200], skin = [215, 60, 45], horns = true, shades = false } = {}) {
  const px = new Uint8ClampedArray(N * N * 4), mask = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let c = ground(x, y), person = 0;
    if (y > 200 && Math.abs(x - 128) < 30 + (y - 200)) { c = [240, 240, 238]; person = 1; }
    if (inside(x, y, 128, 105, 62, 70)) { c = [22, 20, 22]; person = 1; }
    if (inside(x, y, 128, 125, 44, 58)) { c = skin; person = 1; }
    if (shades && inside(x, y, 128 + (x < 128 ? -22 : 22), 112, 20, 14)) c = [25, 26, 32];
    if (horns && !person && (inside(x, y, 72, 45, 10, 26) || inside(x, y, 184, 45, 10, 26))) c = [185, 185, 178];
    const j = rnd() * 8 - 4, i = y * N + x; px.set([c[0] + j, c[1] + j, c[2] + j, 255], i * 4); mask[i] = person;
  }
  const face = { fine: true, score: .95, x: .33, y: .28, w: .34, h: .34, eyes: [[.42, .43], [.58, .43]] };
  return { run: (faces = [face]) => understand(px, N, N, mask, N, N, faces), px };
}
const at = (rgba, x, y) => [...rgba.subarray((y * N + x) * 4, (y * N + x) * 4 + 3)];
const close = (a, b, d) => a.every((v, i) => Math.abs(v - b[i]) < d);

test('removes the person and leaves a clean background', () => {
  const r = cover().run();
  assert.ok(r.found);
  for (const [x, y] of [[128, 125], [128, 50], [128, 240], [72, 45]]) assert.ok(close(at(r.ground, x, y), [20, 120, 200], 14), `${x},${y}: ${at(r.ground, x, y)}`);
});
test('lifts horns off the head, and invents none', () => {
  const r = cover().run(), a = (x, y) => r.extras[(y * N + x) * 4 + 3];
  assert.ok(a(72, 45) > 200 && a(184, 45) > 200 && a(128, 125) === 0 && a(20, 20) === 0);
  assert.equal(cover({ horns: false }).run().extras, null);
});
test('spots dark glasses, but not ordinary eyes', () => {
  assert.equal(cover({ shades: true }).run().shades, true);
  assert.equal(cover().run().shades, false);
});
test('reads each part of the person on its own', () => {
  const { look } = cover().run(), mid = s => [s[96], s[97], s[98]];
  assert.ok(mid(look.skin)[0] > .7 && mid(look.skin)[1] < .35, 'red skin');
  assert.ok(Math.max(...mid(look.hair)) < .2, 'black hair'); assert.ok(Math.min(...mid(look.wear)) > .8, 'white shirt');
  assert.equal(look.natural, false);
  assert.equal(stripTexture(look).length, 64 * 4 * 4); assert.equal(faceTexture(look).length, 256 * 512 * 4);
});
test('real skin of any shade is recognised, paint is not', () => {
  for (const c of [[.95, .8, .72], [.87, .67, .55], [.68, .47, .35], [.45, .29, .2], [.3, .19, .14]]) assert.ok(lifelike(...c), String(c));
  for (const c of [[.82, .26, .21], [.95, .45, .1], [.2, .5, .9], [.3, .7, .3], [.5, .5, .5]]) assert.ok(!lifelike(...c), String(c));
});
test('covers without a person are left alone', () => {
  const px = new Uint8ClampedArray(N * N * 4).map(() => rnd() * 255);
  assert.equal(understand(px, N, N, new Float32Array(N * N).map(() => rnd() * .6), N, N, []).found, false);
});
test('something you cut out is removed even when the model sees nothing', () => {
  const px = new Uint8ClampedArray(N * N * 4), a = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const star = inside(x, y, 150, 140, 40); px.set([...(star ? [230, 20, 10] : [250, 180, 40]), 255], (y * N + x) * 4); a[y * N + x] = star ? 255 : 0; }
  const r = understand(px, N, N, new Float32Array(N * N), N, N, [], true, { w: N, h: N, a });
  assert.ok(r.found && close(at(r.ground, 150, 140), [250, 180, 40], 12));
});
test('patterned backgrounds are rebuilt from pattern, plain ones blended', () => {
  const stripes = new Float32Array(96 * 96 * 3), hole = new Uint8Array(96 * 96);
  for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) { const v = (x >> 3) % 2 ? .9 : .1; stripes.set([v, v, v], (y * 96 + x) * 3); if (inside(x, y, 48, 48, 14)) hole[y * 96 + x] = 1; }
  assert.ok(busyness(stripes, 96, 96, hole) > .1);
  const { px } = erase(stripes, 96, 96, hole); let good = 0, n = 0;
  hole.forEach((v, i) => { if (v) { n++; if (Math.abs(px[i * 3] - stripes[i * 3]) < .3) good++; } });
  assert.ok(good / n > .8, String(good / n));
  const plain = new Float32Array(96 * 96 * 3).fill(.4); assert.ok(smoothFill(plain, 96, 96, hole).px.every(v => Math.abs(v - .4) < 1e-4));
});
test('finds your skin tone and light range', () => {
  const px = new Uint8ClampedArray(64 * 64 * 4), local = i => [(i % 64 - 32) / 21, ((i / 64 | 0) - 27) / 21];
  for (let i = 0; i < 4096; i++) { const [x, y] = local(i); px.set([...(inside(x, y, 0, .16, .4, .5) ? [190, 140, 115] : y < .4 ? [40, 30, 25] : [60, 90, 160]), 255], i * 4); }
  const r = readYou(px, () => true, local);
  assert.ok(Math.abs(r.skin[0] - .745) < .02 && r.zones.length === 3 && r.zones[1][1] < .4);
  assert.equal(readYou(px, () => false, local), null);
});
test('accessories land in the same place on another face', () => {
  const on = { x: .5, y: .4, w: .4, tilt: 0 }, [q] = transplant(on, 1, { x: 300, y: 200, width: 100, tilt: 0 });
  assert.ok(Math.abs(q.x - 300) < 1e-6 && q.y > 200 && q.w > 250);
});

test('paper pasted onto a face is told apart by its grain', () => {
  const S = 768, px = new Uint8ClampedArray(S * S * 4), near = new Uint8Array(512 * 512).fill(1), at = (u, v) => [(u - .5) / .7, (v - .4) / .7];
  const paint = pasted => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const out = pasted && Math.hypot(x - S / 2, y - S * .5) > S * .17, e = (rnd() - .5) * (out ? 50 : 6), c = out ? [120, 70, 50] : [200, 50, 40]; px.set([c[0] + e, c[1] + e, c[2] + e, 255], (y * S + x) * 4); } };
  paint(true); const r = findCollage(px, S, S, near, near, at); assert.ok(r.found, JSON.stringify(r.info));
  const spot = (u, v) => r.mask[(v * r.H | 0) * r.W + (u * r.W | 0)]; assert.equal(spot(.5, .5), 0); assert.equal(spot(.15, .5), 1); assert.equal(spot(.5, .3), 1); assert.equal(r.glasses, false);
  paint(false); assert.ok(!findCollage(px, S, S, near, near, at).found);
  assert.equal(findCollage(px, 400, 400, near, near, at), null);
});
test('shrinking a picture averages it', () => {
  const px = new Uint8ClampedArray(9 * 9 * 4).map((_, i) => i % 4 === 3 ? 255 : (i >> 2) % 2 * 200), o = average(px, 9, 9, 3, 3);
  for (let i = 0; i < 9; i++) { assert.ok(Math.abs(o[i * 4] - 100) < 15); assert.equal(o[i * 4 + 3], 255); }
});

test('the cut runs along the real edge even when the hints are rough', () => {
  const N = 60, px = new Float32Array(N * N * 3), lean = new Float32Array(N * N), on = new Uint8Array(N * N).fill(1);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, inside = Math.hypot(x - 30, y - 30) < 18; px.fill(inside ? .8 : .2, i * 3, i * 3 + 3); lean[i] = Math.hypot(x - 32, y - 29) < 12 ? 1 : Math.hypot(x - 30, y - 30) > 25 ? -1 : (rnd() - .5) * .6; }
  const m = bestCut(lean, on, px, N, N); let wrong = 0;
  for (let i = 0; i < N * N; i++) wrong += m[i] !== +(Math.hypot(i % N - 30, (i / N | 0) - 30) < 18); assert.ok(wrong < 12, wrong + ' wrong');
});
