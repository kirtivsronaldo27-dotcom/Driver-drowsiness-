
const v = document.querySelector("#video");
const c = document.querySelector("#canvas");
const ctx = c.getContext("2d");

const earEl = document.querySelector("#ear");
const marEl = document.querySelector("#mar");
const perEl = document.querySelector("#perclos");
const scoreEl = document.querySelector("#score");
const statusEl = document.querySelector("#status");

let detector = null;
let stream = null;
let active = false;
let lastVideoTime = -1;
let history = [];
let base = null;

// ---------------- Alert alarm system ----------------
const ALARM_EYES_CLOSED_MS = 1500; // eyes shut this long -> alarm
const ALARM_FACE_LOST_MS = 4000;   // face missing this long (head nodded down) -> alarm
const ALARM_SCORE = 70;            // drowsiness score that triggers alarm
const CLEAR_SCORE = 50;            // score must drop below this to auto-stop
const CLEAR_HOLD_MS = 1500;        // ...and stay awake this long
const SNOOZE_MS = 5000;            // pause after "I'm awake" is tapped

const overlayEl = document.querySelector("#alarmOverlay");
const reasonEl = document.querySelector("#alarmReason");
const soundOnEl = document.querySelector("#soundOn");

let audioCtx = null;
let alarmGain = null;
let alarmOsc = null;
let beepTimer = null;
let alarmOn = false;
let closedSince = null;
let faceLostSince = null;
let awakeSince = null;
let snoozeUntil = 0;
let wakeLock = null;

// Browsers only allow audio after a user tap, so call this from a click
function unlockAudio() {
    try {
        if (!audioCtx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            audioCtx = new AC();
        }
        if (audioCtx.state === "suspended") audioCtx.resume();
    } catch (e) {
        console.log("Audio unavailable:", e);
    }
}

function startAlarm(reason) {
    if (reasonEl) reasonEl.textContent = reason;
    if (alarmOn) return;
    alarmOn = true;

    if (overlayEl) overlayEl.classList.add("show");

    if (soundOnEl && !soundOnEl.checked) return;

    // Loud two-tone siren generated in the browser (no audio file needed)
    unlockAudio();
    if (audioCtx) {
        alarmOsc = audioCtx.createOscillator();
        alarmGain = audioCtx.createGain();
        alarmOsc.type = "square";
        alarmOsc.frequency.value = 880;
        alarmGain.gain.value = 0;
        alarmOsc.connect(alarmGain).connect(audioCtx.destination);
        alarmOsc.start();

        let high = false;
        let on = true;
        beepTimer = setInterval(() => {
            if (!alarmOsc) return;
            const t = audioCtx.currentTime;
            high = !high;
            on = !on;
            alarmOsc.frequency.setValueAtTime(high ? 1320 : 880, t);
            alarmGain.gain.setTargetAtTime(on ? 0 : 0.6, t, 0.01);
        }, 220);
    }

    if (navigator.vibrate) {
        navigator.vibrate([600, 200, 600, 200, 600, 200, 600, 200, 600]);
    }
}

function stopAlarm() {
    if (!alarmOn) return;
    alarmOn = false;

    if (overlayEl) overlayEl.classList.remove("show");
    if (beepTimer) clearInterval(beepTimer);
    beepTimer = null;

    if (alarmOsc) {
        try { alarmOsc.stop(); } catch (e) {}
        alarmOsc.disconnect();
        alarmOsc = null;
    }
    alarmGain = null;

    if (navigator.vibrate) navigator.vibrate(0);
}

// Keep vibrating while the alarm is on
setInterval(() => {
    if (alarmOn && navigator.vibrate && (!soundOnEl || soundOnEl.checked)) {
        navigator.vibrate([600, 200, 600, 200, 600, 200, 600, 200, 600]);
    }
}, 4000);

// Decide each frame whether the alarm should sound
function updateAlarm({ faceFound, closed, score }) {
    const now = performance.now();

    if (faceFound) {
        faceLostSince = null;
        closedSince = closed ? (closedSince ?? now) : null;
    } else {
        closedSince = null;
        faceLostSince = faceLostSince ?? now;
    }

    if (now < snoozeUntil) return;

    let reason = null;
    if (closedSince !== null && now - closedSince >= ALARM_EYES_CLOSED_MS) {
        reason = "Eyes closed for too long";
    } else if (faceFound && score >= ALARM_SCORE) {
        reason = "High drowsiness score (" + score + "/100)";
    } else if (faceLostSince !== null && now - faceLostSince >= ALARM_FACE_LOST_MS) {
        reason = "Face not visible - head may have dropped";
    }

    if (reason) {
        awakeSince = null;
        startAlarm(reason);
    } else if (alarmOn) {
        // Auto-stop once the driver has been clearly awake for a moment
        if (faceFound && !closed && score < CLEAR_SCORE) {
            awakeSince = awakeSince ?? now;
            if (now - awakeSince >= CLEAR_HOLD_MS) stopAlarm();
        } else {
            awakeSince = null;
        }
    }
}

function resetAlarmState() {
    stopAlarm();
    closedSince = null;
    faceLostSince = null;
    awakeSince = null;
    snoozeUntil = 0;
}

// Keep the screen on while monitoring
async function requestWakeLock() {
    try {
        if ("wakeLock" in navigator) {
            wakeLock = await navigator.wakeLock.request("screen");
        }
    } catch (e) {
        console.log("Wake lock unavailable:", e);
    }
}

document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && active) requestWakeLock();
});
// ----------------------------------------------------

// Safely update message, even if the HTML element is missing
function setMessage(text) {
    let msg = document.querySelector("#msg");

    if (!msg) {
        msg = document.createElement("p");
        msg.id = "msg";

        const camera = document.querySelector(".camera");

        if (camera) {
            camera.insertAdjacentElement("afterend", msg);
        } else {
            document.body.appendChild(msg);
        }
    }

    msg.textContent = text;
}

// Update status box
function setStatus(text, color = "#334155") {
    if (statusEl) {
        statusEl.textContent = text;
        statusEl.style.background = color;
    }
}

// Distance between two facial landmarks
function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

// Calculate Eye Aspect Ratio (EAR)
function ear(p) {
    const left = [33, 160, 158, 133, 153, 144];
    const right = [362, 385, 387, 263, 373, 380];

    function calculate(points) {
        return (
            dist(p[points[1]], p[points[5]]) +
            dist(p[points[2]], p[points[4]])
        ) / (
            2 * dist(p[points[0]], p[points[3]]) + 0.000001
        );
    }

    return (calculate(left) + calculate(right)) / 2;
}

// Calculate Mouth Aspect Ratio (MAR)
function mar(p) {
    return dist(p[13], p[14]) /
        (dist(p[78], p[308]) + 0.000001);
}

// Load MediaPipe face detection model
async function loadDetector() {
    setMessage("Loading face detection model...");

    const { FaceLandmarker, FilesetResolver } = await import(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs"
    );

    const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
    );

    detector = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
            modelAssetPath:
                "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
            delegate: "CPU"
        },
        runningMode: "VIDEO",
        numFaces: 1
    });

    setMessage("Face detection model loaded successfully!");
}


// Start camera and monitoring
async function start() {
    if (active) return;

    unlockAudio(); // must happen during the button tap

    try {
        setMessage("Requesting camera permission...");
        setStatus("Starting camera...", "#334155");

        // Request front camera
        stream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: "user",
                width: { ideal: 640 },
                height: { ideal: 480 }
            },
            audio: false
        });

        v.srcObject = stream;

        await v.play();

        // Set canvas dimensions
        c.width = v.videoWidth || 640;
        c.height = v.videoHeight || 480;

        setMessage("Camera started. Loading AI model...");

        // Load model only once
        if (!detector) {
            await loadDetector();
        }

        active = true;
        lastVideoTime = -1;
        history = [];
        base = null;

        resetAlarmState();
        requestWakeLock();

        setMessage("Monitoring started successfully!");
        setStatus("Looking for face...", "#334155");

        requestAnimationFrame(loop);

    } catch (error) {
        console.error("Camera/model error:", error);

        setMessage(
            "Error: " + error.name + " - " + error.message
        );

        setStatus("Unable to start", "#991b1b");

        if (stream) {
            stream.getTracks().forEach(track => track.stop());
            stream = null;
        }

        v.srcObject = null;
        active = false;
    }
}

// Main face detection loop
function loop() {
    if (!active) return;

    if (v.readyState >= 2 && v.currentTime !== lastVideoTime) {
        lastVideoTime = v.currentTime;

        try {
            const result = detector.detectForVideo(
                v,
                performance.now()
            );

            ctx.clearRect(0, 0, c.width, c.height);

            if (result.faceLandmarks &&
                result.faceLandmarks.length > 0) {

                const p = result.faceLandmarks[0];

                // Calculate metrics
                const E = ear(p);
                const M = mar(p);

                // Baseline EAR calibration
                base = base === null
                    ? E
                    : base * 0.96 + E * 0.04;

                // Detect closed eyes
                const closed = E < Math.max(0.18, base * 0.72);

                // Store eye closure history
                history.push(closed ? 1 : 0);

                if (history.length > 180) {
                    history.shift();
                }

                // Calculate PERCLOS
                const P = history.reduce(
                    (sum, value) => sum + value,
                    0
                ) / history.length;

                // Calculate simplified drowsiness score
                const eyeDrop = Math.max(
                    0,
                    (base - E) / Math.max(base, 0.01)
                );

                const S = Math.min(
                    100,
                    Math.round(
                        P * 65 +
                        eyeDrop * 35 +
                        (M > 0.65 ? 10 : 0)
                    )
                );

                // Update metric displays
                if (earEl) earEl.textContent = E.toFixed(3);
                if (marEl) marEl.textContent = M.toFixed(3);

                if (perEl) {
                    perEl.textContent =
                        (P * 100).toFixed(1) + "%";
                }

                if (scoreEl) {
                    scoreEl.textContent = S + "/100";
                }

                // Update alert
                if (S >= 70) {
                    setStatus(
                        "DROWSINESS WARNING!",
                        "#991b1b"
                    );
                } else if (S >= 40 || closed) {
                    setStatus(
                        "Possible fatigue detected",
                        "#854d0e"
                    );
                } else {
                    setStatus(
                        "Alert - Eyes open",
                        "#065f46"
                    );
                }

                updateAlarm({ faceFound: true, closed, score: S });

                // Draw face landmarks
                ctx.fillStyle = "#00ff99";

                p.forEach(point => {
                    ctx.beginPath();

                    ctx.arc(
                        point.x * c.width,
                        point.y * c.height,
                        2,
                        0,
                        Math.PI * 2
                    );

                    ctx.fill();
                });

            } else {
                setStatus(
                    "Face not detected - look at camera",
                    "#854d0e"
                );

                updateAlarm({ faceFound: false, closed: false, score: 0 });
            }

        } catch (error) {
            console.error("Detection error:", error);

            setMessage("Detection error: " + error.message);
        }
    }

    if (active) {
        requestAnimationFrame(loop);
    }
}

// Stop camera
function stop() {
    active = false;

    resetAlarmState();

    if (wakeLock) {
        wakeLock.release().catch(() => {});
        wakeLock = null;
    }

    if (stream) {
        stream.getTracks().forEach(track => track.stop());
        stream = null;
    }

    v.srcObject = null;

    ctx.clearRect(0, 0, c.width, c.height);

    // Reset displayed metrics
    if (earEl) earEl.textContent = "—";
    if (marEl) marEl.textContent = "—";
    if (perEl) perEl.textContent = "—";
    if (scoreEl) scoreEl.textContent = "—";

    history = [];
    base = null;
    lastVideoTime = -1;

    setStatus("Stopped", "#334155");
    setMessage("Camera stopped.");
}

// Connect buttons
document.querySelector("#start").addEventListener(
    "click",
    start
);

document.querySelector("#stop").addEventListener(
    "click",
    stop
);

// Alarm buttons
document.querySelector("#dismissAlarm").addEventListener("click", () => {
    stopAlarm();
    snoozeUntil = performance.now() + SNOOZE_MS;
    closedSince = null;
    faceLostSince = null;
});

document.querySelector("#testAlarm").addEventListener("click", () => {
    unlockAudio();
    startAlarm("Test alarm - tap \"I'm awake\" to stop");
});

// Register service worker
if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js")
        .catch(error => {
            console.log("Service worker error:", error);
        });
}
