// Everything that turns a picture into something the renderer can use.
export const KIND = { photo: 3, spotify: 4 };
const MAX = 1024;

/** Three colours from a picture: dark, characteristic, light. Flat array of 0..1 values. */
export function palette(rgba) {
  const px = [];
  for (let i = 0; i < rgba.length; i += 4) {
    const c = [rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255];
    px.push({ c, l: c[0] * .299 + c[1] * .587 + c[2] * .114, s: Math.max(...c) - Math.min(...c) });
  }
  px.sort((a, b) => a.l - b.l);
  const average = (list, weight) => {
    const sum = [0, 0, 0]; let total = 0;
    for (const p of list) { const w = weight(p); total += w; p.c.forEach((v, i) => { sum[i] += v * w; }); }
    return sum.map(v => v / total);
  };
  const n = Math.max(1, Math.round(px.length * .2));
  const dark = average(px.slice(0, n), () => 1).map(v => v * .55);
  const main = average(px, p => .02 + p.s * p.s);
  const light = average(px.slice(-n), () => 1).map(v => v + (1 - v) * .35);
  return new Float32Array([...dark, ...main, ...light]);
}

function shrink(source, w, h, max) {
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d').drawImage(source, 0, 0, c.width, c.height);
  return c;
}

function makeLook(kind, source, w, h, info) {
  const image = shrink(source, w, h, MAX), tiny = shrink(image, image.width, image.height, 32);
  const data = tiny.getContext('2d').getImageData(0, 0, tiny.width, tiny.height).data;
  return { kind, image, palette: palette(data), ...info };
}

export async function lookFromBlob(blob, info) {
  const b = await createImageBitmap(blob);
  const look = makeLook(KIND.photo, b, b.width, b.height, info);
  b.close();
  return look;
}

export async function lookFromSpotify(cover) {
  const img = new Image();
  img.crossOrigin = 'anonymous'; img.src = cover.image;
  await img.decode();
  return makeLook(KIND.spotify, img, img.naturalWidth, img.naturalHeight,
    { name: cover.album, sub: cover.artist, link: cover.link });
}

/** Fits artwork in its own shape inside the stretched frame, leaving room for the credit line. */
export function wholeCover(box, imageAspect, screenW, screenH, bottom = 44) {
  const maxH = 1 - bottom / screenH;
  let h = Math.min(box.h, maxH), w = h * screenH * imageAspect / screenW;
  if (w > box.w) { w = box.w; h = w * screenW / imageAspect / screenH; }
  const y = box.y + (box.h - h) / 2;
  return { x: box.x + (box.w - w) / 2, y: Math.max(0, Math.min(y, maxH - h)), w, h };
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
  remove: id => store('readwrite', s => s.delete(id)),
  async add(file) {
    const b = await createImageBitmap(file), c = shrink(b, b.width, b.height, MAX);
    b.close();
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .92));
    const item = { blob, name: file.name.replace(/\.[^.]+$/, '') || 'My cover' };
    return { ...item, id: await store('readwrite', s => s.add(item)) };
  },
};
