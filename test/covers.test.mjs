import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickCovers } from '../app/src/main/assets/www/spotify.js';
import { palette, wholeCover } from '../app/src/main/assets/www/covers.js';

const NOW = Date.parse('2026-12-21T12:00:00Z'), DAY = 864e5;
const track = (artist, album) => ({
  artists: [{ id: artist, name: artist }],
  album: { id: album, name: album, images: [{ url: album + '.jpg' }], external_urls: { spotify: 'x/' + album } },
});
const play = (artist, album, days) => ({ played_at: new Date(NOW - days * DAY).toISOString(), track: track(artist, album) });

test('ranks this week by plays, one album per artist, then fills from the month', () => {
  const recent = [play('A', 'a1', 1), play('B', 'b1', 1), play('B', 'b2', 2), play('B', 'b2', 3), play('OLD', 'o1', 9)];
  const out = pickCovers(recent, [track('A', 'a9'), track('C', 'c1'), track('D', 'd1'), track('D', 'd1')], NOW);
  assert.deepEqual(out.map(c => c.album), ['b2', 'a1', 'c1', 'd1']);
  assert.deepEqual(out.map(c => c.from), ['week', 'week', 'month', 'month']);
});
test('respects the limit and skips anything without artwork', () => {
  const bare = track('X', 'x'); bare.album.images = [];
  assert.equal(pickCovers([], [bare, null, ...Array.from({ length: 20 }, (_, i) => track('t' + i, 'l' + i))], NOW).length, 8);
});
test('Spotify artwork keeps its shape inside the frame', () => {
  for (const box of [{ x: .1, y: .1, w: .8, h: .5 }, { x: .3, y: 0, w: .1, h: 1 }, { x: 0, y: .6, w: .9, h: .5 }]) {
    const r = wholeCover(box, 1, 915, 412);
    assert.ok(Math.abs(r.w * 915 - r.h * 412) < 1e-6);
    assert.ok(r.w <= box.w + 1e-9 && r.y >= 0 && (r.y + r.h) * 412 <= 412 - 44 + 1e-6);
  }
});
test('palette runs from dark to light', () => {
  const p = palette(Uint8ClampedArray.from([0, 0, 40, 255, 200, 30, 30, 255, 250, 240, 230, 255]));
  assert.equal(p.length, 9);
  assert.ok(p[0] + p[1] + p[2] < p[6] + p[7] + p[8] && p[3] > p[4]);
});
