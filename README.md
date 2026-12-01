# Mobile Driver Drowsiness Monitor
Phone-first PWA prototype using the phone's front camera and MediaPipe Face Landmarker.

## Run on Android
1. Upload these files to a static HTTPS host (GitHub Pages is a free option).
2. Open the deployed HTTPS page in Chrome on Android.
3. Allow camera permission and tap Start monitoring.
4. Chrome menu → Install app / Add to Home screen.

Camera access requires HTTPS (or localhost). MediaPipe and its model download from the internet when first opened.

## Files
- index.html: responsive mobile UI
- app.js: camera access, landmarks, EAR/MAR and approximate drowsiness score
- manifest.json: installable web app metadata
- sw.js: offline cache (network-first, so updates load)

## Alert alarm
When drowsiness is detected the app sounds a loud two-tone siren, vibrates the phone and flashes a full-screen red "WAKE UP!" warning.

The alarm triggers when:
- eyes stay closed for 1.5 seconds or more
- the drowsiness score reaches 70/100
- the face disappears for 4 seconds (for example, the head drops forward)

It stops on its own once the eyes are open and the score is below 50 for 1.5 seconds, or when you tap **I'm awake** (that pauses it for 5 seconds). Use **Test alarm** to check the sound, and the checkbox to turn sound and vibration on or off. The screen stays on while monitoring. All thresholds are constants at the top of the alarm section in app.js.

This is a learning demo, not a validated driver safety system. Do not use while driving.
