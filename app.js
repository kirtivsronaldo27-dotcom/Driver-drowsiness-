
const v = document.querySelector("#video");
const c = document.querySelector("#canvas");
const ctx = c.getContext("2d");

const earEl = document.querySelector("#ear");
const marEl = document.querySelector("#mar");
const perEl = document.querySelector("#perclos");
const scoreEl = document.querySelector("#score");
const statusEl = document.querySelector("#status");
const msgEl = document.querySelector("#msg");

let detector = null;
let stream = null;
let active = false;
let lastVideoTime = -1;
let history = [];
let base = null;

// Calculate distance between two facial landmarks
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Load MediaPipe face detection model
async function loadDetector() {
    msgEl.textContent = "Loading face detection model...";

    const { FaceLandmarker, FilesetResolver } =
        await import(
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22"
        );

    const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm"
    );

    detector = await FaceLandmarker.createFromOptions(
        vision,
        {
            baseOptions: {
                modelAssetPath:
                    "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
                delegate: "CPU"
            },
            runningMode: "VIDEO",
            numFaces: 1
        }
    );

    msgEl.textContent = "Face detection model loaded!";
}

// Calculate Eye Aspect Ratio (EAR)
function ear(p) {
    const a = [33, 160, 158, 133, 153, 144];
    const b = [362, 385, 387, 263, 373, 380];

    function e(x) {
        return (
            dist(p[x[1]], p[x[5]]) +
            dist(p[x[2]], p[x[4]])
        ) / (
            2 * dist(p[x[0]], p[x[3]]) + 0.000001
        );
    }

    return (e(a) + e(b)) / 2;
}

// Calculate Mouth Aspect Ratio (MAR)
function mar(p) {
    return dist(p[13], p[14]) /
        (dist(p[78], p[308]) + 0.000001);
}

// Start camera and monitoring
async function start() {
    if (active) return;

    try {
        msgEl.textContent = "Requesting camera permission...";

        stream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: "user"
            },
            audio: false
        });

        v.srcObject = stream;
        await v.play();

        c.width = v.videoWidth;
        c.height = v.videoHeight;

        msgEl.textContent = "Camera started. Loading model...";

        if (!detector) {
            await loadDetector();
        }

        active = true;
        history = [];
        base = null;
        lastVideoTime = -1;

        msgEl.textContent = "Camera running successfully";
        statusEl.textContent = "Monitoring";
        statusEl.style.background = "#065f46";

        requestAnimationFrame(loop);

    } catch (e) {
        console.error(e);

        msgEl.textContent =
            "Error: " + e.name + " - " + e.message;

        statusEl.textContent = "Camera / Model Error";
        statusEl.style.background = "#991b1b";

        if (stream) {
            stream.getTracks().forEach(track => track.stop());
            stream = null;
        }

        v.srcObject = null;
        active = false;
    }
}

// Main monitoring loop
function loop() {
    if (!active) return;

    if (v.currentTime !== lastVideoTime) {
        lastVideoTime = v.currentTime;

        const results = detector.detectForVideo(
            v,
            performance.now()
        );

        ctx.clearRect(0, 0, c.width, c.height);

        if (results.faceLandmarks &&
            results.faceLandmarks.length > 0) {

            const p = results.faceLandmarks[0];

            const E = ear(p);
            const M = mar(p);

            // Calculate baseline EAR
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

            // Calculate drowsiness score
            let S = Math.min(
                100,
                Math.round(
                    P * 65 +
                    Math.max(
                        0,
                        (base - E) / Math.max(base, 0.01)
                    ) * 35 +
                    (M > 0.65 ? 10 : 0)
                )
            );

            // Update metrics
            earEl.textContent = E.toFixed(3);
            marEl.textContent = M.toFixed(3);
            perEl.textContent = (P * 100).toFixed(1) + "%";
            scoreEl.textContent = S + "/100";

            // Update warning status
            if (S >= 70) {
                statusEl.textContent = "DROWSINESS WARNING!";
                statusEl.style.background = "#991b1b";
            } else if (S >= 40 || closed) {
                statusEl.textContent = "Possible fatigue detected";
                statusEl.style.background = "#854d0e";
            } else {
                statusEl.textContent = "Alert — eyes open";
                statusEl.style.background = "#065f46";
            }

            // Draw facial landmarks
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
            statusEl.textContent = "Face not detected";
            statusEl.style.background = "#854d0e";
        }
    }

    requestAnimationFrame(loop);
}

// Stop camera and monitoring
function stop() {
    active = false;

    if (stream) {
        stream.getTracks().forEach(track => track.stop());
        stream = null;
    }

    v.srcObject = null;

    ctx.clearRect(0, 0, c.width, c.height);

    earEl.textContent = "—";
    marEl.textContent = "—";
    perEl.textContent = "—";
    scoreEl.textContent = "—";

    history = [];
    base = null;
    lastVideoTime = -1;

    statusEl.textContent = "Stopped";
    statusEl.style.background = "#334155";

    msgEl.textContent = "Camera stopped";
}

// Connect buttons
document.querySelector("#start").addEventListener("click", start);
document.querySelector("#stop").addEventListener("click", stop);

// Register service worker
if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js")
        .catch(error => console.log("Service Worker:", error));
}


