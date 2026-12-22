// Everything that turns a picture into something the renderer can use.
import { analyse, surface } from './analyse.js';
import { average } from './collage.js';
import { cast, faceTexture, stripTexture } from './scene.js';
import { think } from './think.js';

export const KIND = { photo: 3 };
const MAX = 1024;

function shrink(source, w, h, max) {
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  // Browsers skip pixels when shrinking, which fakes extra grain. Averaging them keeps the picture's own.
  if (max >= 512 && k < .95) {
    const big = document.createElement('canvas'), q = Math.min(1, max * 2 / Math.max(w, h)), b = big.getContext('2d', { willReadFrequently: true });
    big.width = Math.max(1, Math.round(w * q)); big.height = Math.max(1, Math.round(h * q)); b.imageSmoothingQuality = 'high'; b.drawImage(source, 0, 0, big.width, big.height);
    const out = g.createImageData(c.width, c.height); out.data.set(average(b.getImageData(0, 0, big.width, big.height).data, big.width, big.height, c.width, c.height));
    g.putImageData(out, 0, 0);
  } else g.drawImage(source, 0, 0, c.width, c.height);
  return c;
}

/** Ways to treat you. Auto copies the cover; the rest override it. */
export const EFFECTS = ['Auto', 'Smooth', 'Poster', 'Dots', 'Lines'];

export function setEffect(look, name) {
  look.effect = EFFECTS.includes(name) ? name : 'Auto';
  const { flat, lines } = look.match, t = look.texture;
  look.fx = {
    Auto: [flat, 0, lines, t], Smooth: [0, 0, 0, t], Poster: [1, 0, 0, t], Dots: [.8, 1, 0, 0], Lines: [1, 0, 1, t],
  }[look.effect];
}

/** Studies the cover. `person` says where someone appears on it, once tracking has loaded. */
export function study(look, person) {
  const c = shrink(look.image, look.image.width, look.image.height, 96);
  look.match = analyse(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height, person);
  setEffect(look, look.effect);
}

const canvasOf = (rgba, w, h) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
  return c;
};

/**
 * Works out who is on the cover, removes them, and keeps what you need to take their place.
 * `look.scene` is null when there is nobody to replace.
 */
export async function makeScene(look, mask, mw, mh, faces) {
  const { width: w, height: h } = look.image, rgba = look.image.getContext('2d').getImageData(0, 0, w, h).data;
  // Cutting a character out of a cover is a good sign that it is the star of it.
  const cuts = look.stickers.filter(t => t.rect); let taken = null;
  if (cuts.length) {
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 256;
    for (const t of cuts) g.drawImage(t.image, t.rect.x * 256, t.rect.y * 256, t.rect.w * 256, t.rect.h * 256);
    taken = { w: 256, h: 256, a: g.getImageData(0, 0, 256, 256).data.filter((_, i) => i % 4 === 3) };
  }
  const r = await think(rgba, w, h, mask, mw, mh, faces, look.stickers.length > 0, taken);
  if (!r.found) return null;
  return {
    ground: canvasOf(r.ground, w, h), face: r.face,
    extras: r.extras && r.face ? { image: canvasOf(r.extras, w, h) } : null,
    strips: r.look && stripTexture(r.look), map: r.look && (r.window ? new Uint8Array(256 * 512 * 4) : faceTexture(r.look)),
    window: r.window && { ...r.window, data: Uint8Array.from({ length: r.window.a.length * 4 }, (_, i) => i % 4 ? i % 4 === 1 ? r.window.edge[i >> 2] : 255 : r.window.a[i >> 2]) }, slot: r.slot,
    natural: r.look?.natural ? 1 : 0, cut: Math.min(1, Math.max(0, ((r.look?.cut ?? 0) - .12) / .1)), cast: cast(rgba),
  };
}

async function toCanvas(blob) {
  const b = await createImageBitmap(blob), c = shrink(b, b.width, b.height, MAX);
  b.close();
  return c;
}

export async function makeSticker({ image, rect }) {
  const small = shrink(image, image.width, image.height, 700);
  return { image: small, rect, place: 'Face', size: 1, blob: await new Promise(ok => small.toBlob(ok, 'image/png')) };
}

export async function lookFromBlob(blob, info) {
  const b = await createImageBitmap(blob);
  const look = { kind: KIND.photo, image: shrink(b, b.width, b.height, MAX), ...info };
  b.close();
  const { width: w, height: h } = look.image;
  const s = surface(look.image.getContext('2d').getImageData(0, 0, w, h).data, w, h);
  look.grain = document.createElement('canvas'); look.grain.width = look.grain.height = 256;
  look.grain.getContext('2d').putImageData(new ImageData(s.tile, 256, 256), 0, 0);
  look.texture = .7 * Math.min(1, s.strength / .01, .05 / Math.max(s.strength, .001)); // the tile is stored at double strength
  study(look);
  look.stickers = [];
  for (const t of info.saved ?? []) look.stickers.push({ image: await toCanvas(t.blob), place: t.place, size: t.size, rect: t.rect, blob: t.blob });
  delete look.saved;
  return look;
}

/** Fits artwork in its own shape inside the stretched frame. */
export function wholeCover(box, imageAspect, screenW, screenH) {
  let h = Math.min(box.h, 1), w = h * screenH * imageAspect / screenW;
  if (w > box.w) { w = box.w; h = w * screenW / imageAspect / screenH; }
  const y = box.y + (box.h - h) / 2;
  return { x: box.x + (box.w - w) / 2, y: Math.max(0, Math.min(y, 1 - h)), w, h };
}

// Pictures you add are kept on the phone in IndexedDB.
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('covers', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id', autoIncrement: true });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function store(mode, act) {
  const db = await open();
  try {
    return await new Promise((ok, no) => {
      const t = db.transaction('photos', mode), r = act(t.objectStore('photos'));
      t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error);
    });
  } finally { db.close(); }
}
export const photos = {
  all: () => store('readonly', s => s.getAll()),
  /** Remembers the chosen effect and cut-outs for a cover. */
  async update(look) {
    const item = await store('readonly', s => s.get(look.id));
    if (!item) return;
    const stickers = look.stickers.map(({ blob, place, size, rect }) => ({ blob, place, size, rect }));
    await store('readwrite', s => s.put({ ...item, effect: look.effect, shown: look.shown, stickers }));
  },
  remove: id => store('readwrite', s => s.delete(id)),
  async add(file) {
    const b = await createImageBitmap(file), c = shrink(b, b.width, b.height, MAX);
    b.close();
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .92));
    const item = { blob, name: file.name.replace(/\.[^.]+$/, '') || 'My cover' };
    return { ...item, id: await store('readwrite', s => s.add(item)) };
  },
};
