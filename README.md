# Album Hands

Point your phone's camera at yourself, stretch a frame between your hands, and everything inside it turns into a living album cover.

**[Download the latest APK](../../releases/latest)** (Android 8 or newer)

## How to use it

1. Prop the phone up sideways and tap **Start camera**.
2. Hold up both hands. The frame follows the gap between each thumb and index finger.
3. Pinch both hands for a moment to drop the cover in place. Up to three stay on screen.
4. Bring your hands together to change style.

Tap the screen for the buttons: Style, Clear, Flip camera, and Quality (use the smoother setting if it lags).

The app has no internet permission, so video can't leave the phone.

## How it's built

A small Android wrapper around a web page in `app/src/main/assets/www`:

| File | Job |
|---|---|
| `tracker.js` | Finds hands and cuts you out from the background (MediaPipe) |
| `gestures.js` | Turns hand positions into the frame, pinch and hands-together |
| `styles.js` | The three cover looks, as shaders |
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

Hand and person tracking models and runtime: [MediaPipe](https://github.com/google-ai-edge/mediapipe) by Google, Apache License 2.0. The models in `www/models` come from the `mediapipe` 0.10.18 Python package.
