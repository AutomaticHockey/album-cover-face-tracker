import { FaceDetector, FilesetResolver, HandLandmarker, ImageSegmenter } from './vendor/vision.js';

async function create(Task, files, model, options) {
  const make = delegate => Task.createFromOptions(files, {
    baseOptions: { modelAssetPath: model, delegate }, runningMode: 'VIDEO', ...options,
  });
  try { return await make('GPU'); }
  catch (e) { console.warn('GPU unavailable, using CPU', e); return make('CPU'); }
}

export class Tracker {
  static async load() {
    const t = new Tracker();
    const files = t.files = await FilesetResolver.forVisionTasks('./vendor/wasm');
    t.hands = await create(HandLandmarker, files, './models/hand_landmarker.task', {
      numHands: 2, minHandDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    t.person = await create(ImageSegmenter, files, './models/selfie_segmenter.tflite', {
      outputConfidenceMasks: true, outputCategoryMask: false,
    });
    return t;
  }

  /** Only loaded once a cover has a cut-out to wear. */
  loadFace() {
    return this.loadingFace ??= create(FaceDetector, this.files, './models/face_detector.tflite', { minDetectionConfidence: 0.5 })
      .then(d => { this.face = d; });
  }

  /**
   * The largest face in view. The detector sees a tiny square, so a whole wide frame leaves too
   * little of you to find. It gets a square crop instead: around the last face, or searching across.
   */
  findFace(video, time) {
    if (!this.face) return null;
    const W = video.videoWidth, H = video.videoHeight, full = Math.min(W, H);
    this.crop ??= Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
    this.cropCtx ??= this.crop.getContext('2d');
    let side = full, cx = W / 2, cy = H / 2;
    if (this.last) {
      side = Math.min(full, Math.max(full * .3, this.last.w * 2.8)); cx = this.last.x; cy = this.last.y;
    } else {
      this.search = ((this.search ?? 0) + 1) % 4; // middle, one end, middle, other end
      if (this.search === 1) { cx = W - side / 2; cy = H - side / 2; } else if (this.search === 3) { cx = cy = side / 2; }
    }
    const x = Math.min(W - side, Math.max(0, cx - side / 2)), y = Math.min(H - side, Math.max(0, cy - side / 2)), k = side / 256;
    this.cropCtx.drawImage(video, x, y, side, side, 0, 0, 256, 256);
    const all = this.face.detectForVideo(this.crop, time).detections;
    const best = all.sort((a, b) => b.boundingBox.width - a.boundingBox.width)[0];
    if (!best) { this.last = null; return null; }
    const b = best.boundingBox, box = { originX: x + b.originX * k, originY: y + b.originY * k, width: b.width * k, height: b.height * k };
    this.last = { x: box.originX + box.width / 2, y: box.originY + box.height / 2, w: box.width };
    return { boundingBox: box, keypoints: best.keypoints.map(p => ({ x: (x + p.x * side) / W, y: (y + p.y * side) / H })) };
  }

  /** Every face on a still picture. Tried at several sizes, since the detector likes faces neither tiny nor huge. */
  facesOn(image, clock) {
    const W = image.width, H = image.height, c = document.createElement('canvas'), g = c.getContext('2d'), out = [];
    c.width = c.height = 256;
    const search = (x0, y0, side, fine) => {
      const k = 256 / side;
      g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256); g.drawImage(image, -x0 * k, -y0 * k, W * k, H * k);
      return this.face.detectForVideo(c, clock()).detections.map(d => {
        const b = d.boundingBox, at = p => [(p.x * side + x0) / W, (p.y * side + y0) / H];
        return { fine, score: d.categories[0].score, x: (b.originX / k + x0) / W, y: (b.originY / k + y0) / H, w: b.width / k / W, h: b.height / k / H, eyes: d.keypoints.slice(0, 2).map(at) };
      });
    };
    for (const zoom of [1, 1.5, 2.2]) { const side = Math.max(W, H) * zoom; out.push(...search((W - side) / 2, (H - side) / 2, side, false)); }
    // Look again the way your own face is measured, so positions on the cover and on you agree.
    let best = [...out].sort((a, b) => b.score - a.score)[0];
    for (let n = 0; n < 3 && best; n++) {
      const side = best.w * W * 2.8, found = search((best.x + best.w / 2) * W - side / 2, (best.y + best.h / 2) * H - side / 2, side, true).sort((a, b) => b.score - a.score)[0];
      if (!found) break;
      out.push(best = found);
    }
    return out;
  }

  findHands(video, time) { return this.hands.detectForVideo(video, time).landmarks ?? []; }

  /** Calls `use(data, width, height)` with the chance each pixel is a person. */
  findPerson(video, time, use) {
    this.person.segmentForVideo(video, time, r => {
      const masks = r.confidenceMasks;
      if (!masks?.length) return;
      const m = masks[masks.length - 1];
      use(m.getAsFloat32Array(), m.width, m.height);
    });
  }
}
