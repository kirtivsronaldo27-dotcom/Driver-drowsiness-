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
- sw.js: simple shell cache

This is a learning demo, not a validated driver safety system. Do not use while driving.
