# Album Hands

Point your phone's camera at yourself, stretch a frame between your hands, and everything inside it turns into a living album cover.

**[Download the latest APK](../../releases/latest)** (Android 8 or newer)

## How to use it

1. Prop the phone up sideways and tap **Start camera**.
2. Hold up both hands. The frame follows the gap between each thumb and index finger.
3. Pinch both hands for a moment to drop the cover in place. Up to three stay on screen.
4. Bring your hands together to change style.

Tap the screen for the controls. The picture on the left opens your covers. Set Detail to Low if it lags.

## Your own covers

Tap Covers > Add from phone. You appear in front of the picture, treated to match it. Pictures stay on the phone.

The match is measured, not generated: the app finds the person on the cover, takes their main colours, checks whether the art is flat or photographic, and lifts its surface texture. Tap **Effect** to override it with Smooth, Poster, Dots or Lines.

### Wear something from a cover

Tap Covers > Cut out, then draw a loop around an object with your finger, leaving a small gap. The app trims the background and sticks the object to you:

- **Face:** over your face, like a mask
- **Head:** on top, like a hat
- **Horns:** a mirrored pair
- **Orbit:** four copies circling your head, passing behind you

**Wear on** and **Size** on the main screen adjust it. Each cover can hold three cut-outs.

## Privacy

The app has no internet permission, so camera video and pictures can't leave the phone.

## How it's built

A small Android wrapper around a web page in `app/src/main/assets/www`:

| File | Job |
|---|---|
| `tracker.js` | Finds hands and cuts you out from the background (MediaPipe) |
| `gestures.js` | Turns hand positions into the frame, pinch and hands-together |
| `styles.js` | The three cover looks, as shaders |
| `analyse.js` | Measures a cover's colours, flatness and texture |
| `covers.js` | Prepares and stores the pictures you add |
| `cutout.js`, `cutter.js` | Trim an object off a cover, and the screen for circling it |
| `stickers.js` | Attaches cut-outs to your face |
| `renderer.js` | Draws the camera and covers (WebGL 2) |

To add a cover, add an entry to `STYLES` and a matching function in `STYLE_GLSL`.

## Building

Every push to `main` builds an APK and publishes it under Releases. Locally, with the Android SDK installed:

```
npm ci && npm run assets
./gradlew assembleRelease
```

`app/personal.keystore` is a public test key that lets each build install over the last one. Because anyone can use it, only install APKs from this repo's own Releases page, and use a private key before sharing the app more widely.

## Credits

Hand, face and person tracking models and runtime: [MediaPipe](https://github.com/google-ai-edge/mediapipe) by Google, Apache License 2.0. Typefaces: Shrikhand and Hanken Grotesk, SIL Open Font License 1.1. The models in `www/models` come from the `mediapipe` 0.10.18 Python package.
