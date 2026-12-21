import { FilesetResolver, HandLandmarker, ImageSegmenter } from './vendor/vision.js';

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
    const files = await FilesetResolver.forVisionTasks('./vendor/wasm');
    t.hands = await create(HandLandmarker, files, './models/hand_landmarker.task', {
      numHands: 2, minHandDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    t.person = await create(ImageSegmenter, files, './models/selfie_segmenter.tflite', {
      outputConfidenceMasks: true, outputCategoryMask: false,
    });
    return t;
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
