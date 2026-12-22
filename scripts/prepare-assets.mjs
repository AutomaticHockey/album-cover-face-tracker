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

// Fonts ship inside the app because it has no internet access.
mkdirSync(dst + 'fonts', { recursive: true });
for (const [pkg, file, name] of [
  ['@fontsource/shrikhand', 'shrikhand-latin-400-normal.woff2', 'shrikhand'],
  ['@fontsource-variable/hanken-grotesk', 'hanken-grotesk-latin-wght-normal.woff2', 'hanken-grotesk'],
]) {
  copyFileSync(`node_modules/${pkg}/files/${file}`, `${dst}fonts/${name}.woff2`);
  copyFileSync(`node_modules/${pkg}/LICENSE`, `${dst}fonts/${name}-LICENSE.txt`);
}
