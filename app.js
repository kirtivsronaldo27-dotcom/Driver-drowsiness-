
const v=document.querySelector("#video"),c=document.querySelector("#canvas"),ctx=c.getContext("2d");
let detector,stream,active=false,last=-1,history=[],base=null;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

async function loadDetector() {

    document.getElementById("message").innerText =
        "Loading face detection...";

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
}

function ear(p){const a=[33,160,158,133,153,144],b=[362,385,387,263,373,380];function e(x){return (dist(p[x[1]],p[x[5]])+dist(p[x[2]],p[x[4]]))/(2*dist(p[x[0]],p[x[3]])+1e-6)}return(e(a)+e(b))/2}
function mar(p){return dist(p[13],p[14])/(dist(p[78],p[308])+1e-6)}

async function start() {
    try {
        document.querySelector("#msg").textContent =
            "Requesting camera permission...";

        // Open phone camera first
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

        document.querySelector("#msg").textContent =
            "Camera started. Loading detection model...";

        // Load face detection model
        if (!detector) {
            await loadDetector();
        }

        active = true;
        history = [];
        base = null;

        document.querySelector("#msg").textContent =
            "Camera running successfully";

        requestAnimationFrame(loop);

    } catch (e) {
        console.error(e);

        document.querySelector("#msg").textContent =
            "Error: " + e.name + " - " + e.message;

        if (stream) {
            stream.getTracks().forEach(track => track.stop());
            stream = null;
        }
    }
}

function loop(){if(!active)return;if(v.currentTime!==last){last=v.currentTime;const r=detector.detectForVideo(v,performance.now());ctx.clearRect(0,0,c.width,c.height);if(r.faceLandmarks?.length){const p=r.faceLandmarks[0],E=ear(p),M=mar(p);base=base===null?E:base*.96+E*.04;let closed=E<Math.max(.18,base*.72);history.push(closed?1:0);if(history.length>180)history.shift();let P=history.reduce((a,b)=>a+b,0)/history.length;let S=Math.min(100,Math.round(P*65+Math.max(0,(base-E)/Math.max(base,.01))*35+(M>.65?10:0)));earEl.textContent=E.toFixed(3);marEl.textContent=M.toFixed(3);perEl.textContent=(P*100).toFixed(1)+"%";scoreEl.textContent=S+"/100";status.textContent=S>=70?"DROWSINESS WARNING":S>=40||closed?"Possible fatigue detected":"Alert — eyes open";status.style.background=S>=70?"#991b1b":S>=40||closed?"#854d0e":"#065f46";ctx.fillStyle="#00ff99";p.forEach(q=>{ctx.beginPath();ctx.arc(q.x*c.width,q.y*c.height,2,0,Math.PI*2);ctx.fill()})}else{status.textContent="Face not detected";status.style.background="#854d0e"}}requestAnimationFrame(loop)}
function stop(){active=false;if(stream)stream.getTracks().forEach(t=>t.stop());v.srcObject=null;ctx.clearRect(0,0,c.width,c.height);status.textContent="Stopped";status.style.background="#334155"}
const earEl=document.querySelector("#ear"),marEl=document.querySelector("#mar"),perEl=document.querySelector("#perclos"),scoreEl=document.querySelector("#score"),status=document.querySelector("#status");
document.querySelector("#start").onclick=start;document.querySelector("#stop").onclick=stop;
if("serviceWorker"in navigator)navigator.serviceWorker.register("./sw.js").catch(()=>{});
