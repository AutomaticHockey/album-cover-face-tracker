# Album Hands

Point your phone's camera at yourself, stretch a frame between your hands, and everything inside it turns into a living album cover.

**[Download the latest APK](../../releases/latest)** (Android 8 or newer)

## How to use it

1. Prop the phone up sideways and tap **Start camera**.
2. Hold up both hands. The frame follows the gap between each thumb and index finger.
3. Pinch both hands for a moment to drop the cover in place. Up to three stay on screen.
4. Bring your hands together to change style.

Tap the screen for the buttons: Covers, Next, Clear, Flip camera, and Quality (use the smoother setting if it lags).

## Real covers

**From your phone.** Covers > Add from phone. You appear in front of the picture, treated to match it. Pictures stay on the phone.

The match is measured, not generated: the app finds the person on the cover, takes their main colours, checks whether the art is flat or photographic, and lifts its surface texture. Tap **Effect** to override it with Smooth, Poster, Dots or Lines.

**From Spotify.** Shows covers from your most played artists of the last 7 days. Spotify only shares your last 50 plays, so gaps are filled from your top songs of the last 4 weeks. Spotify's design rules say its artwork can't be cropped, covered or altered, so you hold these up whole while the room takes on their colours.

To connect Spotify (Premium needed):

1. Create an app at [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) and tick **Web API**.
2. Add this redirect URI exactly: `com.lucas.albumhands://callback`
3. Copy the **Client ID** into Covers > Your week on Spotify, then tap Connect. Never use or share the client secret; the app doesn't need it.

## Privacy

Camera video is processed on the phone and never saved or uploaded. The page's security policy only allows connections to Spotify, which also blocks MediaPipe's usage logging.

## How it's built

A small Android wrapper around a web page in `app/src/main/assets/www`:

| File | Job |
|---|---|
| `tracker.js` | Finds hands and cuts you out from the background (MediaPipe) |
| `gestures.js` | Turns hand positions into the frame, pinch and hands-together |
| `styles.js` | The three cover looks, as shaders |
| `analyse.js` | Measures a cover's colours, flatness and texture |
| `covers.js` | Prepares pictures, picks their colours, stores the ones you add |
| `spotify.js` | Logs in to Spotify and chooses your covers |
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
