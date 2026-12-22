// Background thread for studying covers, so the camera never stutters.
import { understand } from './understand.js';

self.onmessage = ({ data: { id, args } }) => {
  try {
    const r = understand(...args);
    self.postMessage({ id, r }, [r.ground?.buffer, r.extras?.buffer].filter(Boolean));
  } catch (e) { self.postMessage({ id, error: String(e) }); }
};
