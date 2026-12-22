import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wholeCover } from '../app/src/main/assets/www/covers.js';

test('covers keep its shape inside the frame', () => {
  for (const box of [{ x: .1, y: .1, w: .8, h: .5 }, { x: .3, y: 0, w: .1, h: 1 }, { x: 0, y: .6, w: .9, h: .5 }]) {
    const r = wholeCover(box, 1, 915, 412);
    assert.ok(Math.abs(r.w * 915 - r.h * 412) < 1e-6);
    assert.ok(r.w <= box.w + 1e-9 && r.y >= 0 && r.y + r.h <= 1 + 1e-9);
  }
});
