# Album Hands

Point your phone's camera at yourself, stretch a frame between your hands, and everything inside it turns into a living album cover.

**[Download the latest APK](../../releases/latest)** (Android 8 or newer)

## How to use it

1. Prop the phone up sideways and tap **Start camera**.
2. Hold up both hands. The frame follows the gap between each thumb and index finger.
3. Pinch both hands for a moment to drop the cover in place. Up to three stay on screen.
4. Bring your hands together to change style.

Tap the screen for the controls. The picture on the left opens your covers. Set Detail to Low if it lags.

## Saving clips and photos

The buttons on the right record a clip (up to three minutes) or take a photo, after a 3-second countdown. Both save to an Album Hands folder in your gallery without any buttons in the picture. Clips have no sound. Needs Android 10 or newer.

## Music

Turn **Music** on and the covers, records and cut-outs pulse with the bass of whatever is playing in the room.

## Your own covers

Tap Covers > Add from phone. You appear in front of the picture, treated to match it. Pictures stay on the phone.

The match is measured, not generated: the app finds the person on the cover, takes their main colours, checks whether the art is flat or photographic, and lifts its surface texture. Tap **Effect** to override it with Smooth, Poster, Dots or Lines.

### You become the cover

When a cover has a person on it, the app takes them out and puts you in their place:

1. Finds the person with the same small model that cuts you out, plus loose hair and sleeves it missed.
2. Rebuilds the background behind them. Plain ones are blended; busy ones are rebuilt from patches of the rest of the picture.
3. Keeps things on their head, such as horns or dark glasses, and pins them to your face.
4. Colours your skin, hair and clothes from theirs, including face paint. Where the cover shows ordinary skin of any shade, your own skin shows instead.

5. Spots paper pasted over a face, as in a collage, by its different grain. The cut shapes stay crisp and your real face shows through them.
6. Moves and zooms you to fill the space the person left.

This happens once per cover, on the phone, in the background. Set **Original** to Shown to bring the person back. For covers starring a character, cut the character out: it leaves the cover and you wear it.

### Wear something from a cover

Tap Covers > Cut out, then draw a loop around an object with your finger, leaving a small gap. The app trims the background and sticks the object to you:

- **Face:** over your face, like a mask
- **Head:** on top, like a hat
- **Horns:** a mirrored pair
- **Orbit:** four copies circling your head, passing behind you

**Wear on** and **Size** on the main screen adjust it. Each cover can hold three cut-outs.

## Privacy

The app has no internet permission, so nothing can leave the phone. The microphone is only used while Music is on, and the sound is measured, never recorded.

## How it's built

A small Android wrapper around a web page in `app/src/main/assets/www`:

| File | Job |
|---|---|
| `tracker.js` | Finds hands and cuts you out from the background (MediaPipe) |
| `gestures.js` | Turns hand positions into the frame, pinch and hands-together |
| `styles.js` | The three cover looks, as shaders |
| `analyse.js` | Measures a cover's colours, flatness and texture |
| `covers.js` | Prepares and stores the pictures you add |
| `understand.js` | Works out who is on a cover, what they wear, and the colours of each part |
| `collage.js` | Finds paper pasted onto a cover photo by its grain, and shrinks pictures without losing it |
| `cut.js` | Snaps a rough outline to the real edges in a picture |
| `erase.js` | Rebuilds the background behind them |
| `scene.js`, `think.js`, `brain.js` | Prepare that for drawing, on a background thread |
| `cutout.js`, `cutter.js` | Trim an object off a cover, and the screen for circling it |
| `stickers.js` | Attaches cut-outs to your face |
| `capture.js` | Records clips and photos |
| `beat.js`, `motion.js` | Beat detection, and how sleeves flip, land and pulse |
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
