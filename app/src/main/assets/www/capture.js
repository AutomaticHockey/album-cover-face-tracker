// Saves clips and photos of the picture only: no buttons, no corner marks.
const phone = window.AlbumHandsSave; // provided by the Android app
const inApp = /; wv\)/.test(navigator.userAgent);
export const canSave = !!phone || !inApp;
export const canRecord = canSave && 'MediaRecorder' in window && 'captureStream' in HTMLCanvasElement.prototype;

const base64 = blob => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error);
  r.readAsDataURL(blob);
});
const stampName = ext => {
  const d = new Date(), two = n => String(n).padStart(2, '0');
  return `Album Hands ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}.${ext}`;
};

/** Writes a file piece by piece, so a long clip never has to fit in memory. */
class Output {
  constructor(name, mime) {
    this.name = name; this.mime = mime; this.parts = []; this.queue = Promise.resolve(); this.ok = true;
    if (phone && !phone.begin(name, mime)) throw new Error('Could not create the file. Is your storage full?');
  }
  add(blob) {
    if (!phone) { this.parts.push(blob); return; }
    this.queue = this.queue.then(async () => { if (this.ok) this.ok = phone.write(await base64(blob)); }).catch(() => { this.ok = false; });
  }
  async close() {
    await this.queue;
    if (phone) {
      if (this.ok && phone.finish()) return;
      phone.cancel(); throw new Error('Could not save. Is your storage full?');
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(this.parts, { type: this.mime })); a.download = this.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
}

export async function savePhoto(blob) {
  const out = new Output(stampName('jpg'), 'image/jpeg');
  out.add(blob); await out.close();
}

export class Clip {
  constructor(canvas) {
    const type = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
      .find(t => MediaRecorder.isTypeSupported(t));
    if (!type) throw new Error('This phone cannot record video here.');
    const mime = type.split(';')[0];
    this.out = new Output(stampName(mime === 'video/mp4' ? 'mp4' : 'webm'), mime);
    this.stream = canvas.captureStream(30);
    this.rec = new MediaRecorder(this.stream, { mimeType: type, videoBitsPerSecond: 12e6 });
    this.rec.ondataavailable = e => { if (e.data.size) this.out.add(e.data); };
    this.ended = new Promise(ok => { this.rec.onstop = ok; this.rec.onerror = () => { this.out.ok = false; ok(); }; });
    this.rec.start(1000);
  }
  async stop() {
    if (this.rec.state !== 'inactive') this.rec.stop();
    await this.ended;
    this.stream.getTracks().forEach(t => t.stop());
    await this.out.close();
  }
}
