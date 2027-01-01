import { shareContent } from "../../core/nativeBridge";
import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  Scan,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
  RotateCcw,
  Activity,
  Camera,
  AlertCircle,
} from "lucide-react";
import { audio } from "../../core/audio";
import { tapFeedback, celebrateFeedback } from "../../core/haptics";
import { familyFor, usePoseCounter } from "../arena/poseCounter";
import { cueText, rejectText, setupText, type Evidence } from "../arena/repEngine";

interface SmartFormScannerProps {
  isOpen: boolean;
  onClose: () => void;
  exerciseName?: string;
}

const TARGET_REPS = 10;

const MOVEMENTS = [
  {
    id: "squat",
    name: "Bodyweight Squat",
    targetAngle: 105,
    unit: "knee angle",
  },
  {
    id: "pushup",
    name: "Classic Push-ups",
    targetAngle: 100,
    unit: "elbow angle",
  },
  {
    id: "lunge",
    name: "Reverse Lunges",
    targetAngle: 105,
    unit: "knee angle",
  },
  {
    id: "jack",
    name: "Jumping Jacks",
    targetAngle: 55,
    unit: "shoulder arc",
  },
];

export default function SmartFormScanner({
  isOpen,
  onClose,
  exerciseName,
}: SmartFormScannerProps) {
  const [selectedMove, setSelectedMove] = useState(MOVEMENTS[0]);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [camError, setCamError] = useState<string | null>(null);
  const [camAttempt, setCamAttempt] = useState(0);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [lastAngle, setLastAngle] = useState<number | null>(null);
  const [formScore, setFormScore] = useState<number>(100);
  const [isMuted, setIsMuted] = useState(false);
  const [completedScan, setCompletedScan] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [practiceMode, setPracticeMode] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const startTimeRef = useRef<number>(Date.now());

  // Sync initial exercise if passed
  useEffect(() => {
    if (!exerciseName) return;
    const match =
      MOVEMENTS.find((m) => m.name.toLowerCase().includes(exerciseName.toLowerCase())) ||
      (familyFor(exerciseName)
        ? MOVEMENTS.find((m) => familyFor(m.name) === familyFor(exerciseName))
        : undefined);
    if (match) setSelectedMove(match);
  }, [exerciseName]);

  // Open real front camera stream when modal opens; clean up tracks on close
  useEffect(() => {
    if (!isOpen) {
      setStream((prev) => {
        prev?.getTracks().forEach((t) => t.stop());
        return null;
      });
      return;
    }

    let cancelled = false;
    setCamError(null);
    startTimeRef.current = Date.now();

    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError("Camera API is unavailable on this device/browser.");
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        setStream(s);
      })
      .catch((err: any) => {
        if (cancelled) return;
        const msg =
          err?.name === "NotAllowedError"
            ? "Camera permission denied. Allow camera access in device settings to run live pose tracking."
            : err?.name === "NotFoundError"
            ? "No camera detected on this device."
            : "Could not start the camera for live pose detection.";
        setCamError(msg);
        setStream(null);
      });

    return () => {
      cancelled = true;
      setStream((prev) => {
        prev?.getTracks().forEach((t) => t.stop());
        return null;
      });
    };
  }, [isOpen, camAttempt]);

  // Attach MediaStream to <video> whenever either mounts
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (stream) {
      if (el.srcObject !== stream) el.srcObject = stream;
      void el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [stream, completedScan]);

  const family = familyFor(selectedMove.name);
  const clock = useCallback(() => Date.now() - startTimeRef.current, []);

  const handleRep = useCallback(
    (ev?: Evidence) => {
      if(!ev) return;
      setEvidence((prev) => {
        const next = [...prev, ev];
        const count = next.length;
        const avgForm = Math.round(
          next.reduce((sum, item) => sum + (item[4] ?? 0), 0) / Math.max(1, count)
        );
        setFormScore(avgForm);
        setLastAngle(Math.round(ev[2]));
        audio.playBeastClick();
        tapFeedback();

        if (count === 4 && !isMuted) {
          audio.speak("Good pacing. Keep your form consistent.");
        } else if (count === 8 && !isMuted) {
          audio.speak("Strong control. Two reps remaining.");
        } else if (count >= TARGET_REPS) {
          setCompletedScan(true);
          celebrateFeedback();
          audio.playBeastHypeFanfare();
        }
        return next;
      });
    },
    [isMuted]
  );

  const pose = usePoseCounter(
    stream,
    Boolean(isOpen && stream && !completedScan && !practiceMode && family),
    family,
    clock,
    handleRep
  );

  const handleResetScan = () => {
    tapFeedback();
    startTimeRef.current = Date.now();
    setCompletedScan(false);
    setEvidence([]);
    setLastAngle(null);
    setFormScore(100);
  };

  const handleShareCertificate = async () => {
    tapFeedback();
    const shareText = `Verified ${evidence.length} reps (${formScore}% form accuracy) on ${selectedMove.name} using live on-device pose analysis in Apex Pulse.`;
    const result = await shareContent({ title: "AI Form Check Result", text: shareText });
    if (result === "copied") {
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2400);
    }
  };

  if (!isOpen) return null;

  const repCount = evidence.length;
  const depthPct = Math.round(pose.depth * 100);
  const isGuidedPractice = practiceMode && !stream;
  const liveCue = isGuidedPractice
    ? `Guided practice active — tap once after each full ${selectedMove.name.toLowerCase()} rep.`
    : camError
    ? camError
    : pose.status === "loading"
    ? "Loading on-device pose model..."
    : pose.status === "error"
    ? "Pose detector could not initialize in this WebView."
    : pose.status === "slow"
    ? "Pose model paused to preserve frame rate on this device."
    : pose.crowded ? "One athlete at a time"
    : pose.lastReject && family
    ? rejectText(family, pose.lastReject)
    : (pose.status === "tracking" || pose.status === "lost") && pose.cue && family
    ? cueText(family, pose.cue)
    : family
    ? setupText(family)
    : "Align full body in camera frame.";

  const statusLabel = isGuidedPractice
    ? "Guided Practice"
    : camError
    ? "Camera Needed"
    : pose.status === "tracking"
    ? "Live Pose Tracking"
    : pose.status === "loading"
    ? "Form Coach"
    : pose.status === "lost"
    ? "Step Into Frame"
    : pose.status === "slow"
    ? "Low FPS"
    : "Ready";

  return createPortal(
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[105] flex items-center justify-center bg-void lg:bg-black/95 select-none px-2.5 pt-[max(env(safe-area-inset-top,0px),36px)] pb-[max(env(safe-area-inset-bottom,0px),12px)] lg:p-5"
      >
        <div className="relative w-full max-w-md overflow-hidden bg-carbon flex flex-col justify-between rounded-2xl border border-line shadow-2xl">
          {/* Top Bar Navigation */}
          <div className="relative z-20 flex items-center justify-between border-b border-line bg-carbon p-3.5">
            <div className="flex items-center gap-2.5">
              <div
                className={`h-2.5 w-2.5 rounded-full ${
                  pose.status === "tracking" || isGuidedPractice ? "bg-emerald animate-pulse" : camError ? "bg-crimson" : "bg-gold"
                }`}
              />
              <div>
                <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-volt">
                  <Scan className="h-3 w-3" strokeWidth={1.5} /> {statusLabel}
                </span>
                <span className="block max-w-[200px] truncate text-xs font-bold text-ink">
                  {selectedMove.name}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  tapFeedback();
                  setIsMuted(!isMuted);
                }}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-ink-3 hover:text-ink transition-colors cursor-pointer"
                title={isMuted ? "Unmute" : "Mute"}
              >
                {isMuted ? <VolumeX className="h-4 w-4" strokeWidth={1.5} /> : <Volume2 className="h-4 w-4" strokeWidth={1.5} />}
              </button>
              <button
                type="button"
                onClick={() => {
                  tapFeedback();
                  onClose();
                }}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-ink-3 hover:text-ink transition-colors cursor-pointer"
                title="Close"
              >
                <X className="h-5 w-5" strokeWidth={1.5} />
              </button>
            </div>
          </div>

          {/* Locked Viewport Container: Strict 4:5 Aspect Ratio — Live Camera */}
          <div data-overlay="true" className="keep-dark relative aspect-[4/5] w-full overflow-hidden bg-black">
            {stream ? (<>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="absolute inset-0 h-full w-full object-contain scale-x-[-1]"
              />
              <canvas ref={pose.skeleton} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full object-contain scale-x-[-1]"/>
              </>
            ) : practiceMode ? (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-gradient-to-b from-[#161920] to-[#0c0e12] p-6 text-center text-white">
                <span className="rounded-full border border-volt/35 bg-volt/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-volt">
                  Guided Practice Mode
                </span>
                <p className="mt-3 max-w-[260px] text-xs leading-relaxed text-white/75">
                  Perform each {selectedMove.name} with full range, then tap after lockout to log your tempo and rep count.
                </p>
                <button
                  type="button"
                  disabled={completedScan}
                  onClick={() => {
                    handleRep([clock(), 1200, selectedMove.targetAngle, 170, 95, 100]);
                  }}
                  className="mt-5 flex h-28 w-28 flex-col items-center justify-center rounded-full bg-volt text-void shadow-lg transition active:scale-95 disabled:opacity-50"
                >
                  <span className="font-numeric text-2xl font-extrabold tabular-nums">{repCount}/{TARGET_REPS}</span>
                  <span className="text-[11px] font-bold uppercase tracking-wide">Tap Rep</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    tapFeedback();
                    setPracticeMode(false);
                    setCamAttempt((n) => n + 1);
                  }}
                  className="mt-4 rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-[11px] font-semibold text-white/85 hover:text-white active:scale-95"
                >
                  Try Live Camera
                </button>
              </div>
            ) : (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center text-white">
                <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-white/10">
                  {camError ? (
                    <AlertCircle className="h-6 w-6 text-rose-400" />
                  ) : (
                    <Camera className="h-6 w-6 text-white/80 animate-pulse" />
                  )}
                </div>
                <p className="text-sm font-bold text-white">
                  {camError ? "Camera Required for Live Pose Check" : "Starting Front Camera..."}
                </p>
                <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-white/70">
                  {camError || "All video processing stays on your device."}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {camError && (
                    <button
                      type="button"
                      onClick={() => {
                        tapFeedback();
                        setCamAttempt((n) => n + 1);
                      }}
                      className="rounded-full bg-white px-4 py-2 text-xs font-bold text-[#141416] active:scale-95"
                    >
                      Retry Camera
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      tapFeedback();
                      setPracticeMode(true);
                      startTimeRef.current = Date.now();
                    }}
                    className="rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white active:scale-95"
                  >
                    Practice Without Camera
                  </button>
                </div>
              </div>
            )}

            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/40" />

            {/* Live Framing Guide */}
            {stream && !completedScan && (
              <div className="pointer-events-none absolute inset-x-7 bottom-14 top-16 rounded-3xl border border-dashed border-white/25" />
            )}

            {/* UN-OBSTRUCTED HUD OVERLAYS */}
            {!completedScan && (
              <>
                <div className="absolute left-3 top-3 z-20 rounded-xl border border-white/15 bg-black/65 px-3 py-1.5 backdrop-blur-md">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-white/70">
                    Reps Verified
                  </span>
                  <p className="font-numeric text-xl font-bold leading-tight text-white tabular-nums">
                    {repCount} <span className="text-xs font-normal text-white/60">/ {TARGET_REPS}</span>
                  </p>
                </div>

                <div className="absolute right-3 top-3 z-20 rounded-xl border border-white/15 bg-black/65 px-3 py-1.5 text-right backdrop-blur-md">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-white/70">
                    Rep Depth
                  </span>
                  <p className="font-numeric text-xl font-bold leading-tight text-[#7DE0BA] tabular-nums">
                    {depthPct}%
                  </p>
                </div>

                {/* Live Depth Meter Bar */}
                {stream && (
                  <div className="pointer-events-none absolute inset-x-4 bottom-3 z-20">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                      <div
                        className="h-full rounded-full bg-[#7DE0BA] transition-[width] duration-75"
                        style={{ width: `${depthPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Completed Certification Overlay (only after genuine reps) */}
            {completedScan && (
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="absolute inset-4 z-30 flex flex-col items-center justify-center rounded-2xl border border-line bg-carbon/95 p-5 text-center backdrop-blur-md"
              >
                <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-volt text-void">
                  <Sparkles className="h-5 w-5" strokeWidth={1.5} />
                </div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald">
                  {isGuidedPractice ? "Guided Practice Complete" : "Live Pose Verified"}
                </span>
                <h3 className="font-display font-numeric mt-0.5 text-lg font-bold text-ink tabular-nums">
                  {isGuidedPractice ? `Practice Tempo: ${formScore}%` : `Form Accuracy: ${formScore}%`}
                </h3>
                <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-ink-2">
                  {isGuidedPractice
                    ? `Completed ${repCount} guided practice reps. Enable camera for biometric form scoring.`
                    : `Completed ${repCount} camera-tracked reps${lastAngle !== null ? ` (peak ${selectedMove.unit}: ${lastAngle}°)` : ""}.`}
                </p>

                <div className="mt-4 flex w-full max-w-[260px] gap-2">
                  <button
                    type="button"
                    onClick={handleShareCertificate}
                    className="flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-volt py-2.5 text-xs font-bold uppercase tracking-wider text-void transition active:scale-[0.98]"
                  >
                    <Share2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    {copiedShare ? "Copied!" : "Share Pass"}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetScan}
                    className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-xl border border-line bg-graphite text-ink-2 hover:text-ink transition active:scale-[0.98]"
                    title="Rescan"
                  >
                    <RotateCcw className="h-4 w-4" strokeWidth={1.5} />
                  </button>
                </div>
              </motion.div>
            )}
          </div>

          {/* Bottom Control Bar & Real-time Cues */}
          <div className="relative z-20 space-y-3 border-t border-line bg-carbon p-4">
            <div className="flex items-center gap-2 rounded-xl border border-line bg-graphite px-3 py-2.5 text-xs font-semibold text-ink">
              <Activity className="h-4 w-4 shrink-0 text-volt" strokeWidth={1.5} />
              <span className="line-clamp-2">{liveCue}</span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-xl border border-line bg-void p-2.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                  Peak {selectedMove.unit}
                </span>
                <span className="font-numeric text-base font-bold text-ink tabular-nums">
                  {lastAngle !== null ? `${lastAngle}°` : "—"}
                </span>
              </div>
              <div className="rounded-xl border border-line bg-void p-2.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                  Rejected
                </span>
                <span className="font-numeric text-base font-bold text-gold tabular-nums">
                  {pose.rejected}
                </span>
              </div>
              <div className="rounded-xl border border-line bg-void p-2.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                  Form Score
                </span>
                <span className="font-numeric text-base font-bold text-emerald tabular-nums">
                  {repCount > 0 ? `${formScore}%` : "—"}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {MOVEMENTS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    tapFeedback();
                    setSelectedMove(m);
                    handleResetScan();
                  }}
                  className={`min-h-[40px] cursor-pointer select-none truncate rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    selectedMove.id === m.id
                      ? "bg-volt text-void"
                      : "border border-line bg-graphite text-ink-2 hover:text-ink"
                  }`}
                >
                  {m.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
}
