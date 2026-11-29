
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

    setMessage("Face detection model loaded successfully!");
}

// Start camera and monitoring
async function start() {
    if (active) return;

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

// Register service worker
if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js")
        .catch(error => {
            console.log("Service worker error:", error);
        });
}
