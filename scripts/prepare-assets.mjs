// Copies the MediaPipe runtime out of node_modules into the app's assets.
import { copyFileSync, mkdirSync } from 'node:fs';
const src = 'node_modules/@mediapipe/tasks-vision/';
const dst = 'app/src/main/assets/www/vendor/';
mkdirSync(dst + 'wasm', { recursive: true });
copyFileSync(src + 'vision_bundle.mjs', dst + 'vision.js');
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  copyFileSync(src + 'wasm/' + f, dst + 'wasm/' + f);
}
console.log('MediaPipe runtime copied to', dst);
