/**
 * Camera rep counting (pose detection, on-device). Live duels share video separately via WebRTC.
 * This file runs the camera and the pose model; the judging of each rep is in repEngine.ts.
 * MediaPipe ships inside the app (see below) and loads the first time it's used; any load failure
 * just falls back to tap counting.
 */
import { useEffect, useRef, useState } from "react";
import { BodyLock, MotionWindow, classify, hasMotion } from "./motionFeatures";
import { exerciseModel } from "./exerciseModel";
import { RepEngine, type Cue, type Evidence, type Movement, type Pt, type Reject } from "./repEngine";

export type { Family } from "./repEngine";
export { familyFor } from "./repEngine";

/**
 * Files live inside the app (public/mediapipe, copied there by `npm run fetch:mediapipe`) so counting works
 * offline. If they are missing, the same files are loaded from a CDN as a fallback.
 */
const LOCAL = "/mediapipe";
const CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const CDN_MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

// Mirror this transparent overlay exactly like the preview. Never draw into the
// outgoing WebRTC stream and never put frame data in React state.
const bones = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28]];
function drawBody(canvas:HTMLCanvasElement|null, aspect:number, points?:Pt[]) {
  const c=canvas?.getContext("2d");
  if(!canvas || !c) return;
  const w=Math.round(480*aspect), h=480;
  if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h;}
  c.clearRect(0,0,w,h);
  if(!points) return;
  c.lineCap="round";
  c.beginPath();
  for(const [a,b] of bones) {
    if((points[a]?.visibility??0)<.45 || (points[b]?.visibility??0)<.45) continue;
    c.moveTo(w*points[a].x,h*points[a].y); c.lineTo(w*points[b].x,h*points[b].y);
  }
  c.strokeStyle="#061929bb";c.lineWidth=6;c.stroke();
  c.strokeStyle="#56ffe0";c.lineWidth=3;c.stroke();
  for(const i of [11,12,13,14,15,16,23,24,25,26,27,28]) {
    if((points[i]?.visibility??0)<.45) continue;
    c.beginPath();c.arc(w*points[i].x,h*points[i].y,4.5,0,Math.PI*2);
    c.strokeStyle="#0d4554";c.lineWidth=2;c.stroke();c.fillStyle="#fcffab";c.fill();
  }
}

/** Low-end phone: under 3 GB RAM or fewer than 4 CPU cores (when the browser reports them). */
export function lowEndDevice(): boolean {
  const n = navigator as Navigator & { deviceMemory?: number };
  return (typeof n.deviceMemory === "number" && n.deviceMemory < 3) || (typeof n.hardwareConcurrency === "number" && n.hardwareConcurrency < 4);
}

// Consistent predictions can corroborate a measured turnaround. They cannot
// award a rep on their own or change the exercise selected by the two players.
const names: Record<string,string> = {
  pushup:"Push-ups", squat:"Squats", lunge:"Lunges", jack:"Jumping jacks",
  dip:"Dips", situp:"Sit-ups", legRaise:"Leg raises", pike:"Pike push-ups",
  highKnee:"High knees", climber:"Mountain climbers", bridge:"Glute bridges",
};

let landmarkerP: Promise<any> | null = null;
let softwareOnly = false;
function loadLandmarker(): Promise<any> {
  if (!landmarkerP) {
    landmarkerP = (async () => {
      const build = async (local: boolean) => {
        const base = local ? LOCAL : CDN;
        // the bundled copy is named .js (not .mjs) so every WebView serves it with a JavaScript MIME type.
        const bundleUrl = `${base}/vision_bundle.${local ? "js" : "mjs"}`;
        const resolvedUrl = local && typeof window !== "undefined" ? new URL(bundleUrl, window.location.href).href : bundleUrl;
        const mod: any = await import(/* @vite-ignore */ resolvedUrl);
        const fileset = await mod.FilesetResolver.forVisionTasks(`${base}/wasm`);
        const modelAssetPath = local ? `${LOCAL}/pose_landmarker_lite.task` : CDN_MODEL;
        const make = (delegate: "GPU" | "CPU") => mod.PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath, delegate },
          runningMode: "VIDEO", numPoses: lowEndDevice() ? 1 : 2,
          minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
        });
        if (softwareOnly || lowEndDevice()) return make("CPU");
        try { return await make("GPU"); } catch { return await make("CPU"); }
      };
      // Some Android asset handlers reject HEAD even when local GET works.
      try { return await build(true); } catch { /* only fall back if the actual load failed */ }
      return build(false);
    })();
    landmarkerP.catch(() => { landmarkerP = null; });
  }
  return landmarkerP;
}

export function preparePose() {
  void loadLandmarker().catch(() => { /* retry on stream start */ });
}

export type PoseStatus = "off" | "loading" | "tracking" | "lost" | "error" | "slow";

export interface PoseLive {
  status: PoseStatus;
  detected?: string;
  crowded?: boolean;
  /** 0 = top of the rep, 1 = deep enough */
  depth: number;
  cue: Cue | null;
  /** reps refused so far, and why the last one was */
  rejected: number;
  lastReject: Reject | null;
}
const IDLE: PoseLive = { status: "off", depth: 0, cue: null, rejected: 0, lastReject: null };

/**
 * Runs pose detection on a camera stream and judges every rep with the RepEngine.
 * `clock` returns milliseconds since the match went live; `onRep` gets the evidence record for each counted rep.
 * The score server gets only evidence records. The live duel stream is managed separately.
 */
export function usePoseCounter(stream: MediaStream | null, enabled: boolean, family: Movement | null, clock: () => number, onRep: (ev?: Evidence) => void, step = 0, scoring = true) {
  const [live, setLive] = useState<PoseLive>(IDLE);
  const skeleton = useRef<HTMLCanvasElement>(null);
  const stepRef = useRef(step);
  stepRef.current = step;
  const scoringRef = useRef(scoring);
  scoringRef.current = scoring;
  const repRef = useRef(onRep);
  repRef.current = onRep;
  const clockRef = useRef(clock);
  clockRef.current = clock;

  useEffect(() => {
    if (!enabled || !stream || !family) { setLive(IDLE); return; }
    let alive = true;
    let raf = 0;
    const video = document.createElement("video");
    video.muted = true; video.playsInline = true; video.autoplay=true;
    video.setAttribute("aria-hidden","true");
    video.style.cssText="position:fixed;width:2px;height:2px;left:0;bottom:0;opacity:.01;pointer-events:none";
    video.srcObject = stream;
    let engine = new RepEngine(family);
    const lock = new BodyLock();
    const history = new MotionWindow();
    let detected = "", streak = 0, crowded = false;
    const resetRecognition = () => {
      detected = ""; streak = 0; history.reset();
    };
    const track = stream.getVideoTracks()[0];
    const unavailable = () => {
      if (!alive) return;
      alive = false;
      cancelAnimationFrame(raf);
      setLive({ ...IDLE, status: "error" });
    };
    if (!track || track.readyState === "ended") { unavailable(); return; }
    document.body.appendChild(video);
    track.addEventListener("ended", unavailable);
    // Preflight uses the same stream and model, but never sends a countdown rep.
    let active = scoring;
    // Some WebViews present new camera frames while currentTime is rounded or stuck.
    // Use either signal to wake the judge. A frozen feed must never replay a rep.
    let presented = 0, frameHandle: number | undefined;
    const observeFrames = () => {
      if (!alive || !video.requestVideoFrameCallback) return;
      frameHandle = video.requestVideoFrameCallback(() => {
        presented++;
        observeFrames();
      });
    };
    observeFrames();
    let lastFrame = performance.now();
    const visibility = () => {
      lastFrame = performance.now();
      engine.interrupt();
      resetRecognition();
      if (!document.hidden && alive && video.paused) void video.play().catch(unavailable);
    };
    document.addEventListener("visibilitychange", visibility);
    const watchdog = window.setInterval(() => {
      if (alive && !document.hidden && performance.now() - lastFrame > (shown.startsWith("loading") ? 12000 : 4000)) unavailable();
    }, 1000);
    let lastReject: Reject | null = null;
    let shown = "";
    const show = (status: PoseStatus, depth: number, cue: Cue | null) => {
      // redraw only when something the player can see changed (depth in 5% steps)
      const d = Math.round(depth * 20) / 20;
      const key = [status,d,cue,engine.rejected,detected,crowded].join("|");
      if (key === shown) return;
      shown = key;
      setLive({ status, depth: d, cue, rejected: engine.rejected, lastReject, detected, crowded });
    };
    show("loading", 0, null);
    (async () => {
      try {
        let [lmk] = await Promise.all([loadLandmarker(), video.play()]);
        if (!alive) return;
        let lastTs = 0, lastVideoT = -1, lastPresented = -1, errors = 0;
        const fallback = async () => {
          if (!alive || softwareOnly) {unavailable();return;}
          softwareOnly=true; landmarkerP=null;
          try { lmk.close?.(); } catch { /* context already lost */ }
          show("loading",0,null);
          try {
            lmk=await loadLandmarker();
            engine.interrupt(); resetRecognition(); errors=0; lastFrame=performance.now();
            if(alive) raf=requestAnimationFrame(loop);
          } catch { unavailable(); }
        };
        // Keep camera mode on slower devices by reducing work before offering taps.
        let interval = lowEndDevice() ? 100 : 66;
        let seen = 0, win = 0, winMs = 0, slowWins = 0;
        const loop = () => {
          if (!alive || stepRef.current !== step) return;
          raf = requestAnimationFrame(loop);
          const now = performance.now();
          if (document.hidden || now - lastTs < interval || video.readyState < 2) return;
          if (presented === lastPresented && video.currentTime === lastVideoT) return;
          lastTs = now; lastVideoT = video.currentTime; lastPresented = presented;
          try {
            const t0 = performance.now();
            const res = lmk.detectForVideo(video, now);
            if (++seen > 3) {
              winMs += performance.now() - t0; win++;
              if (win >= 20) {
                const mean = winMs / win;
                interval = Math.max(lowEndDevice() ? 100 : 66, Math.min(260, mean*1.45));
                slowWins = mean > 165 ? slowWins + 1 : 0;
                win = 0; winMs = 0;
                if (slowWins >= 2) { alive = false; show("slow", 0, null); return; }
              }
            }
            lastFrame = now;
            if (active !== scoringRef.current) {
              engine = new RepEngine(family);
              active = scoringRef.current;
              resetRecognition();
              lastReject = null;
            }
            const aspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 1;
            const subject = lock.pick((res?.landmarks ?? []) as Pt[][],aspect,now);
            drawBody(skeleton.current,aspect,subject.points);
            crowded = subject.crowded;
            if (subject.reset) {
              engine.interrupt();
              resetRecognition();
            }
            if (!subject.points) resetRecognition();
            else {
              const row = history.feed(subject.points,aspect,now);
              const guess = row ? classify(exerciseModel,row) : null;
              // A held pose is ambiguous. Require movement and repeated agreement.
              const moving = row && hasMotion(row);
              // Templates from a few demo clips can confuse similar exercises.
              // Only confirm the selected family. Abstain on other predictions.
              const agrees = moving && guess?.label===family && guess.votes>=.55;
              streak = agrees ? Math.max(streak,0)+1 : Math.min(streak,0)-1;
              if (streak>=3) detected=names[family] ?? "";
              if (streak<=-3) detected="";
            }
            const f = engine.feed(subject.points, clockRef.current(), aspect, streak>=3);
            if (!f.tracking || f.cue==="position") detected="";
            errors=0;
            if (!active) { show(f.tracking ? "tracking" : "lost", 0, f.cue); return; }
            if (f.rep && !f.rep.ok) lastReject = f.rep.reason;
            if (f.rep?.ok) { lastReject = null; repRef.current(f.rep.ev); }
            show(f.tracking ? "tracking" : "lost", f.depth, f.cue);
          } catch {
            if (++errors>=3) {cancelAnimationFrame(raf);void fallback();}
          }
        };
        raf = requestAnimationFrame(loop);
      } catch {
        unavailable();
      }
    })();
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", visibility);
      clearInterval(watchdog);
      track.removeEventListener("ended", unavailable);
      cancelAnimationFrame(raf);
      if(frameHandle !== undefined) video.cancelVideoFrameCallback?.(frameHandle);
      video.pause();
      video.srcObject = null;
      video.remove();
      drawBody(skeleton.current,1);
    };
  }, [stream, enabled, family, step]);

  return {...live,skeleton};
}
