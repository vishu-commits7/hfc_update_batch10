import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Clipboard,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Share2,
  SkipForward,
  Volume2,
  VolumeX,
  X,
  Sparkles,
  Zap,
  Clock,
  BatteryLow,
  Lightbulb,
  Mic,
  MicOff,
  WifiOff,
} from "lucide-react";

import type { UserProfile, Workout, WorkoutLog } from "../../types";
import { audio } from "../../core/audio";
import { lofiMusic } from "../../core/lofiMusic";
import { useOnline } from "../../core/useOnline";
import { useT } from "../../i18n";
import { usePendingReports } from "./reportQueue";
import { withWarmupCooldown, readWrapOn, writeWrapOn } from "./warmup";
import { coachSay, coachSayNow, stopCoach, useVoiceCoach, useSilentPhone } from "./voiceCoach";
import { estimateCaloriesBurned } from "./fitness";
import { getScientificRest } from "./scientificRest";
import { registerWorkoutExercises } from "../exercises/customExercises";
import RestWindow from "./RestWindow";
import LofiMusicButton from "../../shared/LofiMusicButton";
import {
  celebrateFeedback,
  successFeedback,
  tapFeedback,
  warnFeedback,
} from "../../core/haptics";
import ExerciseThumb from "../exercises/ExerciseThumb";
import FlexCardSheet from "../progress/FlexCardSheet";
import ViralFlexStudio from "../reels/ViralFlexStudio";
import { sessionCard } from "../progress/flexCard";
import type { FigureGender } from "../exercises/HumanFigure";
import { readDemoGender, readDemoModel } from "../exercises/demoPrefs";
import SessionPacing, { type PacingSegment } from "./SessionPacing";
import { MagneticButton, ProgressRing } from "../../shared/ui";
import { accent } from "../../design/accents";
import {
  dialogVariants,
  scrimVariants,
  SPRING_BOUNCE,
  SPRING_SNAP,
  SPRING_WEIGHTED,
  staggerChild,
  staggerParent,
} from "../../design/motion";
import { clock, ratio } from "../../design/format";
import { useWakeLock } from "../../hooks/useWakeLock";
import gymWorkoutVictory from "../../assets/ui/gym-workout-victory.jpg";
import gymHeroImg from "../../assets/ui/gym-hero-dashboard.jpg";

interface ActiveWorkoutProps {
  workout: Workout;
  onBack: () => void;
  onLogWorkout: (log: WorkoutLog) => void;
  profile?: UserProfile;
  initialCheckpoint?: WorkoutCheckpoint | null;
}

type WorkoutState = "ready" | "active" | "rest" | "completed";

/** Rep-based moves have no duration of their own; this is their block. */
const REP_BLOCK_SECONDS = 45;

const FEELINGS: { value: WorkoutLog["feeling"]; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: "Energetic", icon: Zap },
  { value: "Satisfied", icon: CheckCircle2 },
  { value: "Sore", icon: Flame },
  { value: "Tired", icon: Clock },
  { value: "Exhausted", icon: BatteryLow },
];

/**
 * Active Workout — session mode.
 *
 * The timing engine, TTS cues, audio chimes and logging behaviour are
 * carried over intact; what changed is everything around them.
 *
 * The screen is built around one rule: while a set is running, exactly
 * one thing should be readable from two metres away, and that is the
 * clock. Everything else — form guidance, the up-next strip, the pacing
 * curve — is deliberately secondary in size, weight and contrast, and
 * rest states invert the emphasis because during a rest the question
 * changes from "how long left" to "what is coming".
 *
 * Three behavioural fixes over the previous version:
 *
 *  - A WAKE LOCK holds the screen on. A timer that dims mid-plank is a
 *    functional failure, not a cosmetic one.
 *  - `window.confirm()` is gone. It froze the timer thread, could not be
 *    styled, and on Android WebView renders as a system alert that looks
 *    like a crash. Replaced with an in-app dialog.
 *  - The mid-set progress bar now reflects the true elapsed fraction of
 *    the current block, which for rep-based moves the old version
 *    computed against a duration of zero and rendered as NaN.
 */
import { matchPhotoExerciseId } from "../exercises/exercisePhotos";
import { prefetchClips } from "../exercises/clipCache";
import {
  clearWorkoutCheckpoint,
  saveWorkoutCheckpoint,
  type WorkoutCheckpoint,
} from "./sessionCheckpoint";

/** Small badge while the phone has no connection. The session keeps working; the result is sent when it is back. */
function OfflinePill() {
  const online = useOnline();
  const waiting = usePendingReports();
  if (online) return null;
  return (
    <div className="flex justify-center pt-[calc(var(--safe-t)+4px)]">
      <span role="status" className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-[11px] font-bold text-amber-300">
        <WifiOff className="h-3 w-3" aria-hidden /> Offline · workout saves on this phone{waiting > 0 ? ` · ${waiting} waiting to sync` : ""}
      </span>
    </div>
  );
}

function ActiveWorkoutInner({
  workout: workoutProp,
  onBack,
  onLogWorkout,
  profile,
  initialCheckpoint,
}: ActiveWorkoutProps) {
  const reduced = useReducedMotion();
  const t = useT();
  const [wrapOn, setWrapOn] = useState(readWrapOn);
  const workout = useMemo(() => (wrapOn ? withWarmupCooldown(workoutProp) : workoutProp), [workoutProp, wrapOn]);

  const validCp =
    initialCheckpoint && initialCheckpoint.workout?.id === workoutProp.id
      ? initialCheckpoint
      : null;

  const [gameState, setGameState] = useState<WorkoutState>(() => validCp?.gameState ?? "ready");
  const [currentExerciseIndex, setCurrentExerciseIndex] = useState(() =>
    validCp
      ? Math.max(0, Math.min(workout.exercises.length - 1, validCp.currentExerciseIndex))
      : 0,
  );
  const [timeLeft, setTimeLeft] = useState(() => (validCp ? Math.max(1, validCp.timeLeft) : 0));
  const [totalRestDuration, setTotalRestDuration] = useState(45);
  const [isPaused, setIsPaused] = useState(() => Boolean(validCp));
  const [currentSet, setCurrentSet] = useState(() => (validCp ? Math.max(1, validCp.currentSet) : 1));
  const [isMuted, setIsMuted] = useState(
    () => localStorage.getItem("kinetic_sound_muted") === "true",
  );
  const [voiceOn, setVoiceOn] = useVoiceCoach();
  const silentPhone = useSilentPhone();
  const [totalSecondsActive, setTotalSecondsActive] = useState(() => validCp?.totalSecondsActive ?? 0);
  const [feeling, setFeeling] = useState<WorkoutLog["feeling"]>("Satisfied");
  const [userNotes, setUserNotes] = useState("");
  const [caption, setCaption] = useState<string | null>(null);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showViralFlex, setShowViralFlex] = useState(false);
  const [showTips, setShowTips] = useState(false);

  useEffect(() => {
    if (gameState !== "active" && gameState !== "rest") return;
    saveWorkoutCheckpoint({
      workout: workoutProp,
      currentExerciseIndex,
      currentSet,
      gameState,
      timeLeft,
      totalSecondsActive,
      savedAt: Date.now(),
    });
  }, [workoutProp, currentExerciseIndex, currentSet, gameState, timeLeft, totalSecondsActive]);

  const figureGender: FigureGender = readDemoGender(profile?.gender);
  const demoModel = readDemoModel();

  const currentExercise = workout.exercises[currentExerciseIndex];
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const handleTimerExpiryRef = useRef<() => void>(() => {});

  const isRunning = gameState === "active" || gameState === "rest";
  useWakeLock(isRunning && !isPaused);

  // Pre-mount and pre-cache all workout exercise images into memory upon start
  useEffect(() => {
    if (!workout?.exercises) return;
    workout.exercises.forEach((ex) => {
      const matchedId = matchPhotoExerciseId(ex.name);
      const slug = ex.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      const urls = [
        matchedId ? `/thumbnails/${matchedId}.jpg` : null,
        `/thumbnails/${slug}.jpg`,
      ].filter(Boolean) as string[];

      urls.forEach((u) => {
        const img = new Image();
        img.src = u;
      });
    });
  }, [workout]);

  // Pre-mount and pre-buffer the upcoming set/exercise media before set transitions
  const nextExercise = useMemo(() => {
    if (!currentExercise) return undefined;
    return currentSet < currentExercise.sets
      ? currentExercise
      : workout.exercises[currentExerciseIndex + 1];
  }, [currentExercise, currentSet, currentExerciseIndex, workout.exercises]);

  // Fetch every demo clip for this session up front (online only), so a full session can run with no connection.
  useEffect(() => {
    void prefetchClips(workout.exercises.map((e) => e.name));
  }, [workout]);

  useEffect(() => {
    if (!nextExercise) return;
    const matchedId = matchPhotoExerciseId(nextExercise.name);
    const slug = nextExercise.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    const imgUrl = matchedId ? `/thumbnails/${matchedId}.jpg` : `/thumbnails/${slug}.jpg`;
    const img = new Image();
    img.src = imgUrl;

    void prefetchClips([nextExercise.name]);
  }, [nextExercise]);

  /* ---------------------------------------------------------------- */
  /*  Timing engine & background audio                                */
  /* ---------------------------------------------------------------- */

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  useEffect(() => {
    audio.setMute(isMuted);
    if (isMuted) {
      audio.stopSpeaking();
      setCaption(null);
      lofiMusic.pause(true);
    }
  }, [isMuted]);

  useEffect(() => {
    if (!isMuted) {
      lofiMusic.play("cinematic");
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      audio.stopSpeaking();
      lofiMusic.pause(true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isPaused || isMuted) {
      lofiMusic.pause(true);
    } else if (gameState === "active" || gameState === "rest") {
      lofiMusic.play(gameState === "active" ? "cinematic" : "soothing");
    }
  }, [isPaused, gameState, isMuted]);

  // Depends only on whether a timer *should* be running — never on
  // `timeLeft` — so one interval ticks steadily instead of being torn
  // down and rebuilt every second, which is what caused drift before.
  useEffect(() => {
    const shouldRun = isRunning && !isPaused;

    if (shouldRun && !timerRef.current) {
      timerRef.current = setInterval(() => {
        setTotalSecondsActive((prev) => prev + 1);
        setTimeLeft((prev) => {
          // No side effects inside a state updater: React may run it twice
          // (StrictMode) and it runs during render, which double-advanced
          // sets and stalled the UI. Expiry is handled by the effect below.
          if (prev <= 1) return 0;
          // Crisp tick-tick sound in the last 5 seconds of active exercise (5, 4, 3, 2, 1)
          if (gameStateRef.current === "active" && prev <= 6 && prev > 1) {
            audio.playCountdownTick(prev - 1);
          } else if (prev <= 4) {
            audio.playTick();
          }
          return prev - 1;
        });
      }, 1000);
    } else if (!shouldRun && timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isRunning, isPaused]);

  useEffect(() => {
    if (isMuted) {
      setCaption(null);
      return;
    }
    if (gameState === "active" && currentExercise) {
      const displayReps =
        currentExercise.reps > 0
          ? `${currentExercise.reps} reps`
          : `${currentExercise.durationSeconds} seconds`;
      coachSay(
        currentExercise.sets > 1
          ? `${currentExercise.name}. Set ${currentSet} of ${currentExercise.sets}. ${displayReps}.`
          : `${currentExercise.name}. ${displayReps}.`,
      );
      setCaption(
        `Set ${currentSet} of ${currentExercise.sets} · ${displayReps}`,
      );
    } else if (gameState === "rest" && currentExercise) {
      const nextName =
        currentSet < currentExercise.sets
          ? currentExercise.name
          : currentExerciseIndex + 1 < workout.exercises.length
            ? workout.exercises[currentExerciseIndex + 1].name
            : "Workout complete";
      coachSay(
        nextName === "Workout complete"
          ? `Rest for ${timeLeft} seconds.`
          : `Rest for ${timeLeft} seconds. Next: ${nextName}.`,
      );
      setCaption(`Nice work — rest up. Next: ${nextName}.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState, currentExerciseIndex, currentSet, isMuted]);

  // Voice coaching on the clock: 3-2-1 countdowns and a halfway cue. Does nothing while coaching is off.
  useEffect(() => {
    if (!voiceOn || isPaused || !currentExercise) return;
    if (gameState === "active") {
      const total = currentExercise.durationSeconds > 0 ? currentExercise.durationSeconds : REP_BLOCK_SECONDS;
      if (timeLeft >= 1 && timeLeft <= 3) coachSay(String(timeLeft));
      else if (total >= 20 && timeLeft === Math.floor(total / 2)) coachSay("Halfway there.");
    } else if (gameState === "rest") {
      if (timeLeft >= 1 && timeLeft <= 3) coachSay(timeLeft === 3 ? "Get ready. 3" : String(timeLeft));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft]);

  // Pausing, turning coaching off, or leaving the screen silences the coach at once.
  useEffect(() => { if (isPaused || !voiceOn) stopCoach(); }, [isPaused, voiceOn]);
  useEffect(() => () => stopCoach(), []);

  const blockSeconds = (index: number) => {
    const ex = workout.exercises[index];
    if (!ex) return REP_BLOCK_SECONDS;
    return ex.durationSeconds > 0 ? ex.durationSeconds : REP_BLOCK_SECONDS;
  };

  const startWorkoutSession = () => {
    if (workout.exercises.length === 0) return;
    registerWorkoutExercises(workout.exercises);
    tapFeedback();
    setGameState("active");
    setCurrentExerciseIndex(0);
    setCurrentSet(1);
    setTimeLeft(blockSeconds(0));
    setIsPaused(false);
    if (!isMuted) {
      audio.playExerciseStartBell();
      lofiMusic.play("cinematic");
    }
  };

  const [preferredRest, setPreferredRest] = useState<number | null>(() => {
    try {
      const raw = Number(localStorage.getItem("apex_preferred_rest_seconds"));
      return Number.isFinite(raw) && raw >= 15 && raw <= 180 ? raw : null;
    } catch {
      return null;
    }
  });

  // Warm-up and cool-down moves, and the hand-off into the cool-down, use a short 10 s change-over.
  const restSecondsFor = (scientific: number) => {
    const ex = workout.exercises[currentExerciseIndex];
    if (!ex) return preferredRest ?? scientific;
    const lastSet = currentSet >= ex.sets;
    return ex.phase || (lastSet && workout.exercises[currentExerciseIndex + 1]?.phase === "cooldown")
      ? 10
      : (preferredRest ?? scientific);
  };

  const skipPhase = () => {
    const ex = workout.exercises[currentExerciseIndex];
    if (!ex?.phase) return;
    tapFeedback();
    if (ex.phase === "warmup") {
      const first = workout.exercises.findIndex((e) => !e.phase);
      const idx = first < 0 ? 0 : first;
      setCurrentExerciseIndex(idx);
      setCurrentSet(1);
      setGameState("active");
      setTimeLeft(blockSeconds(idx));
      setIsPaused(false);
      if (!isMuted) audio.playExerciseStartBell();
    } else {
      completeWorkoutSession();
    }
  };

  const finishActiveSetEarly = () => {
    if (gameState !== "active" || !currentExercise) return;
    tapFeedback();
    successFeedback();
    audio.playExerciseEndBell();
    const sci = getScientificRest(
      currentExercise.name,
      currentExercise.targetMuscle,
      currentExercise.restSeconds
    );
    const restSecs = restSecondsFor(sci.durationSeconds);
    setTotalRestDuration(restSecs);
    setGameState("rest");
    setTimeLeft(restSecs);
  };

  const handleTimerExpiry = () => {
    if (gameState === "active") {
      successFeedback();
      audio.playExerciseEndBell();
      const sci = getScientificRest(
        currentExercise.name,
        currentExercise.targetMuscle,
        currentExercise.restSeconds
      );
      const restSecs = restSecondsFor(sci.durationSeconds);
      setTotalRestDuration(restSecs);
      setGameState("rest");
      setTimeLeft(restSecs);
    } else if (gameState === "rest") {
      advanceWorkoutFlow();
    }
  };

  useEffect(() => {
    handleTimerExpiryRef.current = handleTimerExpiry;
  });

  // Fires once when the countdown reaches zero during an active/rest block.
  useEffect(() => {
    if (timeLeft === 0 && isRunning && !isPaused) {
      handleTimerExpiryRef.current();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft]);

  const advanceWorkoutFlow = () => {
    if (currentSet < currentExercise.sets) {
      setCurrentSet((prev) => prev + 1);
      setGameState("active");
      setTimeLeft(blockSeconds(currentExerciseIndex));
      if (!isMuted) audio.playExerciseStartBell();
    } else if (currentExerciseIndex + 1 < workout.exercises.length) {
      setCurrentExerciseIndex((prev) => prev + 1);
      setCurrentSet(1);
      setGameState("active");
      setTimeLeft(blockSeconds(currentExerciseIndex + 1));
      if (!isMuted) audio.playExerciseStartBell();
    } else {
      completeWorkoutSession();
    }
  };

  const skipCurrentExercise = () => {
    // Mandatorily enter scientific recovery window instead of jumping cold to next exercise
    finishActiveSetEarly();
  };

  const completeWorkoutSession = () => {
    clearWorkoutCheckpoint();
    setGameState("completed");
    celebrateFeedback();
    if (!isMuted) {
      audio.playSuccessChime();
      coachSay("Workout complete. Nice work. Log it to keep your streak.");
    }
  };

  const toggleMute = () => {
    tapFeedback();
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    audio.setMute(nextMuted);
    if (nextMuted) {
      audio.stopSpeaking();
      setCaption(null);
      lofiMusic.pause(true);
    } else {
      if (!isPaused && (gameState === "active" || gameState === "rest")) {
        lofiMusic.play(gameState === "active" ? "cinematic" : "soothing");
      }
    }
    localStorage.setItem("kinetic_sound_muted", String(nextMuted));
  };

  const minutesElapsed = Math.max(1, Math.round(totalSecondsActive / 60));
  const estimatedBurn = estimateCaloriesBurned(
    minutesElapsed,
    workout.targetArea,
  );

  const handleLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLogWorkout({
      id: `log_${Date.now()}`,
      workoutId: workout.id,
      workoutTitle: workout.workoutTitle,
      completedAt: new Date().toISOString(),
      durationMinutes: minutesElapsed,
      exercisesCompleted: workout.exercises.filter((e) => !e.phase).length || workout.exercises.length,
      feeling,
      userNotes: userNotes.trim() || undefined,
      estimatedCaloriesBurned: estimatedBurn,
      targetArea: workout.targetArea,
    });
  };

  /* ---------------------------------------------------------------- */
  /*  Derived session geometry                                         */
  /* ---------------------------------------------------------------- */

  /** The full planned timeline, used by the pacing curve. */
  const segments = useMemo<PacingSegment[]>(() => {
    const out: PacingSegment[] = [];
    workout.exercises.forEach((ex, i) => {
      const work = ex.durationSeconds > 0 ? ex.durationSeconds : REP_BLOCK_SECONDS;
      const sets = Math.max(1, ex.sets);
      for (let s = 0; s < sets; s++) {
        out.push({ kind: "work", seconds: work, exercise: i });
        const isFinalBlock = i === workout.exercises.length - 1 && s === sets - 1;
        if (ex.restSeconds > 0 && !isFinalBlock) {
          out.push({ kind: "rest", seconds: ex.restSeconds, exercise: i });
        }
      }
    });
    return out;
  }, [workout]);

  const plannedMinutes = useMemo(() => {
    const secs = segments.reduce((s, seg) => s + seg.seconds, 0);
    return secs > 0 ? Math.max(1, Math.round(secs / 60)) : workout.totalDurationMinutes;
  }, [segments, workout.totalDurationMinutes]);

  /** Planned seconds consumed so far — where the playhead sits. */
  const plannedElapsed = useMemo(() => {
    let total = 0;
    for (let i = 0; i < currentExerciseIndex; i++) {
      const ex = workout.exercises[i];
      const sets = Math.max(1, ex.sets);
      total +=
        sets * (ex.durationSeconds > 0 ? ex.durationSeconds : REP_BLOCK_SECONDS) +
        sets * (ex.restSeconds || 0);
    }
    if (currentExercise) {
      const work = blockSeconds(currentExerciseIndex);
      total += (currentSet - 1) * (work + (currentExercise.restSeconds || 0));
      total +=
        gameState === "rest"
          ? work + Math.max(0, currentExercise.restSeconds - timeLeft)
          : Math.max(0, work - timeLeft);
    }
    return total;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentExerciseIndex, currentSet, gameState, timeLeft, workout]);

  /** Fraction of the *current* block consumed. Guarded against the
   *  zero-duration case that previously produced NaN for rep moves. */
  const blockProgress = (() => {
    if (!currentExercise) return 0;
    const span =
      gameState === "rest"
        ? currentExercise.restSeconds
        : blockSeconds(currentExerciseIndex);
    return ratio(span - timeLeft, span);
  })();

  const isRest = gameState === "rest";
  const tone = isRest ? "emerald" : "cyan";
  const toneTokens = accent(tone);
  const movesLeft = workout.exercises.length - currentExerciseIndex - 1;

  /* ---------------------------------------------------------------- */

  return (
    <div
      id="active-workout-view"
      className="session-surface relative min-h-[100dvh] w-full"
      style={{ ["--glow" as string]: toneTokens.color }}
    >
      {/* Primary ambient field — hardware accelerated via GPU layer and CSS transition */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[65vh] transition-all duration-1000 ease-out will-change-transform"
        style={{
          transform: "translateZ(0)",
          background: `radial-gradient(ellipse 90% 70% at 50% 0%, color-mix(in srgb, ${toneTokens.color} 16%, transparent) 0%, transparent 70%)`,
        }}
      />

      {/* Secondary ambient orb — bottom edge */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 bottom-0 -z-10 h-[40vh] transition-all duration-1000 ease-out will-change-transform"
        style={{
          transform: "translateZ(0)",
          background: `radial-gradient(ellipse 70% 50% at 50% 100%, color-mix(in srgb, ${toneTokens.color} 7%, transparent) 0%, transparent 70%)`,
        }}
      />

      <div className="mx-auto w-full max-w-3xl px-5 pb-8 sm:px-6">
        <OfflinePill />
        <AnimatePresence mode="wait">
          {/* ==================== READY ==================== */}
          {gameState === "ready" && (
            <motion.div
              key="ready"
              variants={staggerParent}
              initial="initial"
              animate="animate"
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4 pb-32"
              style={{ paddingTop: "calc(var(--safe-t) + 16px)" }}
            >
              <motion.div variants={staggerChild} className="flex items-center justify-between gap-2">
                <MagneticButton
                  size="md"
                  variant="ghost"
                  tone="neutral"
                  id="btn-cancel-ready"
                  onClick={onBack}
                  className="border border-line"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Back
                </MagneticButton>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={isMuted ? t("wo.soundOnAria") : t("wo.soundOffAria")}
                    id="btn-toggle-sound-ready"
                    onClick={toggleMute}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-line bg-carbon px-3 text-[11px] font-semibold text-ink-2 transition-colors hover:text-ink"
                  >
                    {isMuted ? (
                      <VolumeX className="h-3.5 w-3.5 text-ink-3" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-cyan" />
                    )}
                    {isMuted ? t("wo.soundMuted") : t("wo.soundOn")}
                  </button>
                </div>
              </motion.div>

              <motion.header
                variants={staggerChild}
                className="relative overflow-hidden rounded-[24px] border border-line bg-carbon p-5 shadow-sm"
              >
                <div className="pointer-events-none absolute inset-0">
                  <img
                    src={gymHeroImg}
                    alt=""
                    className="h-full w-full object-cover object-[75%_25%] opacity-45"
                    draggable={false}
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        "linear-gradient(90deg, var(--carbon) 0%, var(--carbon) 54%, color-mix(in srgb, var(--carbon) 76%, transparent) 82%, transparent 100%)",
                    }}
                  />
                </div>
                <div className="relative z-10 space-y-2.5">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.16em]"
                    style={{
                      background: "var(--cyan-wash)",
                      color: "var(--cyan)",
                    }}
                  >
                    Ready to train
                  </span>
                  <h1 className="font-display text-2xl font-extrabold leading-[1.08] tracking-tight text-ink sm:text-3xl">
                    {workout.workoutTitle}
                  </h1>
                  {workout.workoutDescription && (
                    <p className="line-clamp-2 max-w-xl text-xs leading-relaxed text-ink-3">
                      {workout.workoutDescription}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="font-numeric inline-flex items-center gap-1.5 rounded-full border border-line bg-graphite px-2.5 py-1 text-[11px] font-bold text-ink">
                      <Clock className="h-3 w-3 text-cyan" />
                      {t("wo.minShort", { n: plannedMinutes })}
                      {workoutProp.wrap && wrapOn ? " · incl. warm-up" : ""}
                    </span>
                    <span className="font-numeric inline-flex items-center gap-1.5 rounded-full border border-line bg-graphite px-2.5 py-1 text-[11px] font-bold text-ink">
                      <Flame className="h-3 w-3 text-volt" />
                      {workout.exercises.length} moves
                    </span>
                    <span className="inline-flex items-center rounded-full border border-line bg-graphite px-2.5 py-1 text-[11px] font-semibold text-ink-2">
                      {workout.targetArea}
                    </span>
                  </div>
                </div>
              </motion.header>

              <motion.div
                variants={staggerChild}
                className="surface rounded-xl2 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="eyebrow">{t("wo.sessionShape")}</p>
                  <span className="truncate text-[11px] font-semibold text-ink-3">
                    {workout.equipmentNeeded.filter((e) => e && e.toLowerCase() !== "none").join(", ") || "Bodyweight"}
                  </span>
                </div>
                <div className="mt-2.5">
                  <SessionPacing segments={segments} elapsed={0} height={42} showLabels />
                </div>
              </motion.div>

              <motion.section variants={staggerChild} className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="eyebrow">
                    Sequence · {workout.exercises.length} moves
                  </p>
                  <span className="text-[11px] font-semibold text-ink-4">
                    Tap Start when ready
                  </span>
                </div>
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {workout.exercises.map((ex, i) => (
                    <li
                      key={`${ex.name}-${i}`}
                      className="surface flex items-center gap-3 rounded-xl2 px-3 py-2.5"
                    >
                      <span className="relative shrink-0">
                        <ExerciseThumb
                          name={ex.name}
                          targetMuscle={ex.targetMuscle}
                          gender={figureGender}
                          model={demoModel}
                          size={44}
                          still
                        />
                        <span
                          className="font-numeric absolute -left-1.5 -top-1.5 grid min-h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-extrabold"
                          style={{
                            background: "var(--cyan)",
                            color: "var(--void)",
                            boxShadow: "0 0 0 2px var(--carbon)",
                          }}
                        >
                          {i + 1}
                        </span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="line-clamp-2 text-sm font-bold leading-snug text-ink">
                            {ex.name}
                          </span>
                          {ex.phase && (
                            <span className="shrink-0 rounded bg-volt/15 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-volt">
                              {ex.phase === "warmup" ? t("wo.warmup") : t("wo.cooldown")}
                            </span>
                          )}
                        </div>
                        <span className="mt-0.5 block truncate text-[11px] text-ink-4">
                          {ex.sets === 1 ? "1 set" : t("wo.setsLine", { n: ex.sets })}
                          {ex.restSeconds > 0 ? ` · ${t("wo.restLine", { n: ex.restSeconds })}` : ""}
                        </span>
                      </div>
                      <span className="font-numeric shrink-0 rounded-lg border border-line bg-carbon px-2 py-1 text-xs font-extrabold text-cyan">
                        {ex.durationSeconds > 0
                          ? `${ex.durationSeconds}s`
                          : t("wo.repsLine", { n: ex.reps })}
                      </span>
                    </li>
                  ))}
                </ul>
              </motion.section>

              <motion.aside
                variants={staggerChild}
                className="overflow-hidden rounded-xl2 border"
                style={{
                  background: "color-mix(in srgb, var(--cyan) 6%, transparent)",
                  borderColor: "color-mix(in srgb, var(--cyan) 20%, transparent)",
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowTips((v) => !v)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                >
                  <span className="flex items-center gap-2">
                    <Lightbulb
                      className="h-4 w-4 shrink-0 fill-current"
                      style={{ color: "var(--cyan)" }}
                    />
                    <span
                      className="text-[11px] font-extrabold uppercase tracking-[0.14em]"
                      style={{ color: "var(--cyan)" }}
                    >
                      Coach reminders
                    </span>
                  </span>
                  <ChevronDown
                    className={`h-4 w-4 text-ink-3 transition-transform ${showTips ? "rotate-180" : ""}`}
                  />
                </button>
                {showTips && (
                  <ul className="space-y-1 border-t border-white/5 px-4 pb-3.5 pt-2.5 text-xs leading-relaxed text-ink-2">
                    {workout.coachingTips?.length ? (
                      workout.coachingTips.map((tip, i) => (
                        <li key={i}>· {tip}</li>
                      ))
                    ) : (
                      <>
                        <li>· {t("wo.tip1")}</li>
                        <li>· {t("wo.tip2")}</li>
                      </>
                    )}
                  </ul>
                )}
              </motion.aside>

              {workoutProp.wrap && (
                <motion.div variants={staggerChild} className="w-full max-w-sm">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={wrapOn}
                    id="btn-toggle-warmup"
                    onClick={() => { tapFeedback(); const n = !wrapOn; setWrapOn(n); writeWrapOn(n); }}
                    className="flex min-h-[48px] w-full items-center gap-3 rounded-2xl border border-line bg-carbon px-4 py-2 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-ink">{t("wo.wrapTitle")}</span>
                      <span className="block text-[11px] text-ink-3">{t("wo.wrapSub")}</span>
                    </span>
                    <span aria-hidden className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${wrapOn ? "bg-volt" : "bg-graphite"}`}>
                      <span className={`h-5 w-5 rounded-full bg-white transition-transform ${wrapOn ? "translate-x-5" : ""}`} />
                    </span>
                  </button>
                </motion.div>
              )}

              <motion.div variants={staggerChild} className="w-full max-w-sm">
                <button
                  type="button"
                  role="switch"
                  aria-checked={voiceOn}
                  id="btn-toggle-voice-coach"
                  onClick={() => { tapFeedback(); setVoiceOn(!voiceOn); }}
                  className="flex min-h-[48px] w-full items-center gap-3 rounded-2xl border border-line bg-carbon px-4 py-2 text-left"
                >
                  {voiceOn ? <Mic className="h-4 w-4 text-volt" aria-hidden /> : <MicOff className="h-4 w-4 text-ink-3" aria-hidden />}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-ink">{t("wo.voiceTitle")}</span>
                    <span className="block text-[11px] text-ink-3">{t("wo.voiceSub")}</span>
                  </span>
                  <span aria-hidden className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${voiceOn ? "bg-volt" : "bg-graphite"}`}>
                    <span className={`h-5 w-5 rounded-full bg-white transition-transform ${voiceOn ? "translate-x-5" : ""}`} />
                  </span>
                </button>
                {voiceOn && silentPhone && (
                  <p role="status" className="mt-1.5 px-1 text-[11px] text-amber-300">{t("wo.voiceSilent")}</p>
                )}
              </motion.div>
            </motion.div>
          )}

          {/* ==================== SCIENTIFIC REST WINDOW ==================== */}
          {gameState === "rest" && currentExercise && (
            <>
            {currentExercise?.phase && (
                <div className="mx-auto mt-[calc(var(--safe-t)+8px)] flex items-center justify-between gap-3 rounded-2xl border border-line bg-carbon px-3 py-2" role="status">
                  <span className="text-xs font-bold text-ink-2">
                    {t("wo.phaseOf", { phase: currentExercise.phase === "warmup" ? t("wo.warmup") : t("wo.cooldown"), i: workout.exercises.slice(0, currentExerciseIndex + 1).filter((e) => e.phase === currentExercise.phase).length })}
                  </span>
                  <button type="button" id="btn-skip-phase" onClick={skipPhase} className="min-h-[44px] rounded-xl border border-volt/50 px-4 text-sm font-bold text-volt active:scale-95">
                    {currentExercise.phase === "warmup" ? t("wo.skipWarmup") : t("wo.skipCooldown")}
                  </button>
                </div>
              )}
            <RestWindow
              currentExercise={currentExercise}
              currentSet={currentSet}
              totalSets={currentExercise.sets}
              nextExercise={
                currentSet < currentExercise.sets
                  ? currentExercise
                  : workout.exercises[currentExerciseIndex + 1]
              }
              isNextExerciseDifferent={currentSet >= currentExercise.sets}
              nextSetNumber={currentSet < currentExercise.sets ? currentSet + 1 : 1}
              totalNextSets={
                currentSet < currentExercise.sets
                  ? currentExercise.sets
                  : workout.exercises[currentExerciseIndex + 1]?.sets || 1
              }
              timeLeft={timeLeft}
              totalRestDuration={totalRestDuration}
              isPaused={isPaused}
              onTogglePause={() => {
                tapFeedback();
                setIsPaused((p) => !p);
              }}
              onAdjustTime={(delta: number) => {
                tapFeedback();
                setTimeLeft((prev) => Math.max(5, prev + delta));
              }}
              preferredRest={preferredRest}
              onSelectRestPreset={(secs: number | null) => {
                tapFeedback();
                setPreferredRest(secs);
                try {
                  if (secs === null) localStorage.removeItem("apex_preferred_rest_seconds");
                  else localStorage.setItem("apex_preferred_rest_seconds", String(secs));
                } catch { /* ignore */ }
                if (secs !== null) {
                  setTotalRestDuration(secs);
                  setTimeLeft(secs);
                } else if (currentExercise) {
                  const sci = getScientificRest(
                    currentExercise.name,
                    currentExercise.targetMuscle,
                    currentExercise.restSeconds
                  );
                  setTotalRestDuration(sci.durationSeconds);
                  setTimeLeft(sci.durationSeconds);
                }
              }}
              onSkipRest={() => {
                tapFeedback();
                audio.playStartChime();
                advanceWorkoutFlow();
              }}
              exerciseIndex={currentExerciseIndex}
              totalExercises={workout.exercises.length}
              isMuted={isMuted}
              onToggleMute={toggleMute}
              onEndSession={() => {
                warnFeedback();
                setConfirmQuit(true);
              }}
              figureGender={figureGender}
              demoModel={demoModel}
            />
            </>
          )}

          {/* ==================== ACTIVE SET VIEW ==================== */}
          {gameState === "active" && currentExercise && (
            <motion.div
              key="active-set"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.01 }}
              transition={SPRING_WEIGHTED}
              className="space-y-3 sm:space-y-4"
            >
              <header
                className="sticky top-0 z-30 -mx-5 flex items-center justify-between gap-2 border-b border-line bg-void px-5 pb-2.5 sm:-mx-6 sm:px-6"
                style={{ paddingTop: "max(calc(var(--safe-t) + 10px), 16px)" }}
              >
                <MagneticButton
                  size="sm"
                  variant="soft"
                  tone="crimson"
                  id="btn-quit-session"
                  onClick={() => {
                    warnFeedback();
                    setConfirmQuit(true);
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                  End
                </MagneticButton>

                <div className="font-numeric flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-bold text-ink-3" aria-label={`Exercise ${currentExerciseIndex + 1} of ${workout.exercises.length}`}>
                  <span style={{ color: toneTokens.color }}>
                    {String(currentExerciseIndex + 1).padStart(2, "0")}
                  </span>
                  <span className="text-ink-4">
                    / {String(workout.exercises.length).padStart(2, "0")}
                  </span>
                </div>

                <div className="flex min-w-0 shrink items-center gap-1.5">
                  <LofiMusicButton mode="cinematic" />
                  <MagneticButton
                    size="sm"
                    variant="ghost"
                    tone="neutral"
                    id="btn-active-toggle-sound"
                    aria-label={isMuted ? t("wo.mutedBtn") : t("wo.soundBtn")}
                    onClick={toggleMute}
                    className="border border-line"
                  >
                    {isMuted ? (
                      <VolumeX className="h-3.5 w-3.5" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                    <span className="hidden min-[430px]:inline">{isMuted ? t("wo.mutedBtn") : t("wo.soundBtn")}</span>
                  </MagneticButton>
                  <MagneticButton
                    size="sm"
                    variant="ghost"
                    tone="neutral"
                    id="btn-active-toggle-coach"
                    aria-pressed={voiceOn}
                    aria-label={voiceOn ? t("wo.coachOffAria") : t("wo.coachOnAria")}
                    onClick={() => { tapFeedback(); setVoiceOn(!voiceOn); }}
                    className={`border ${voiceOn ? "border-volt/60 text-volt" : "border-line"}`}
                  >
                    {voiceOn ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                    <span className="hidden min-[430px]:inline">{t("wo.coachBtn")}</span>
                  </MagneticButton>
                </div>
              </header>

              {currentExercise?.phase && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-carbon px-3 py-1.5" role="status">
                  <span className="text-xs font-bold text-ink-2">
                    {t("wo.phaseOf", { phase: currentExercise.phase === "warmup" ? t("wo.warmup") : t("wo.cooldown"), i: workout.exercises.slice(0, currentExerciseIndex + 1).filter((e) => e.phase === currentExercise.phase).length })}
                  </span>
                  <button type="button" id="btn-skip-phase" onClick={skipPhase} className="min-h-[36px] rounded-xl border border-volt/50 px-3.5 text-xs font-bold text-volt active:scale-95">
                    {currentExercise.phase === "warmup" ? t("wo.skipWarmup") : t("wo.skipCooldown")}
                  </button>
                </div>
              )}

              {/* ---------- THE DEMO ---------- */}
              <section
                className="relative overflow-hidden rounded-2xl border border-white/[0.07] bg-[#12141c]"
              >
                <div className="relative h-40 w-full overflow-hidden sm:h-48">
                  <ExerciseThumb
                    name={currentExercise.name}
                    targetMuscle={currentExercise.targetMuscle}
                    gender={figureGender}
                    model={demoModel}
                    emphasized
                    intense={gameState === "active" && !isPaused}
                    paused={isPaused}
                    tone={isRest ? "emerald" : "cyan"}
                    showCue
                    fill
                  />
                </div>
              </section>

              {/* ---------- THE CLOCK ---------- */}
              <section className="relative grid place-items-center py-0.5">
                <ProgressRing
                  value={blockProgress}
                  size={204}
                  thickness={5}
                  tone={tone}
                  gap={0.22}
                  glow
                  animate={false}
                  className="max-w-full"
                  label={t("wo.blockPct", { n: Math.round(blockProgress * 100) })}
                >
                  <div className="flex flex-col items-center">
                    <AnimatePresence mode="wait">
                      <motion.span
                        key={isRest ? "rest" : "work"}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.2 }}
                        className="text-[11px] font-extrabold uppercase tracking-[0.2em]"
                        style={{ color: toneTokens.color }}
                      >
                        {isRest ? t("wo.recover") : t("wo.setOf", { n: currentSet, total: currentExercise.sets })}
                      </motion.span>
                    </AnimatePresence>

                    <span
                      className="font-numeric mt-1 block text-[54px] font-extrabold leading-[0.9] tracking-[-0.055em] text-ink tabular-nums sm:text-[64px]"
                      style={{
                        fontVariantNumeric: "tabular-nums",
                        textShadow: isPaused
                          ? "none"
                          : [
                              `0 0 40px color-mix(in srgb, ${toneTokens.color} 40%, transparent)`,
                              `0 0 80px color-mix(in srgb, ${toneTokens.color} 20%, transparent)`,
                              `0 2px 0 color-mix(in srgb, ${toneTokens.color} 10%, transparent)`,
                            ].join(", "),
                      }}
                      aria-live="off"
                    >
                      {clock(timeLeft)}
                    </span>

                    <motion.span
                      animate={{ opacity: isPaused ? 1 : 0.85 }}
                      className="mt-1 max-w-[180px] truncate text-center text-xs font-bold text-ink-2"
                    >
                      {isPaused
                        ? t("wo.paused")
                        : isRest
                          ? currentExerciseIndex + 1 < workout.exercises.length
                            ? t("wo.nextName", { name: workout.exercises[currentExerciseIndex + 1].name })
                            : t("wo.finalStretch")
                          : currentExercise.name}
                    </motion.span>

                    {!isRest && (
                      <span
                        className="mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold"
                        style={{
                          background: toneTokens.wash,
                          color: toneTokens.color,
                        }}
                      >
                        {currentExercise.durationSeconds > 0
                          ? t("wo.timedSet", { n: currentExercise.durationSeconds })
                          : t("wo.targetReps", { n: currentExercise.reps || 10 })}
                      </span>
                    )}
                  </div>
                </ProgressRing>

                {!isPaused && timeLeft <= 5 && timeLeft > 0 && !reduced && (
                  <>
                    <motion.span
                      key={`pulse1-${timeLeft}`}
                      aria-hidden
                      className="pointer-events-none absolute inset-0 m-auto h-[204px] w-[204px] rounded-full"
                      style={{ border: `2px solid ${toneTokens.color}` }}
                      initial={{ opacity: 0.65, scale: 0.92 }}
                      animate={{ opacity: 0, scale: 1.2 }}
                      transition={{ duration: 1.1, ease: "easeOut" }}
                    />
                    {timeLeft <= 3 && (
                      <motion.span
                        key={`pulse2-${timeLeft}`}
                        aria-hidden
                        className="pointer-events-none absolute inset-0 m-auto h-[204px] w-[204px] rounded-full"
                        style={{ border: `1px solid ${toneTokens.color}` }}
                        initial={{ opacity: 0.4, scale: 0.98 }}
                        animate={{ opacity: 0, scale: 1.35 }}
                        transition={{ duration: 1.2, ease: "easeOut", delay: 0.08 }}
                      />
                    )}
                  </>
                )}
              </section>

              {/* ---------- CONTROLS ---------- */}
              <section className="flex items-center justify-center gap-4">
                <TactileControl
                  label={t("wo.resetTimer")}
                  id="btn-timer-reset"
                  onClick={() => {
                    tapFeedback();
                    setTimeLeft(
                      isRest
                        ? currentExercise.restSeconds
                        : blockSeconds(currentExerciseIndex),
                    );
                  }}
                >
                  <RotateCcw className="h-5 w-5" />
                </TactileControl>

                <motion.button
                  type="button"
                  id="btn-timer-play-pause"
                  aria-label={isPaused ? t("wo.resume") : t("wo.pause")}
                  onClick={() => {
                    tapFeedback();
                    setIsPaused((p) => !p);
                  }}
                  whileHover={{ scale: 1.05 }}
                  transition={SPRING_SNAP}
                  className="grid h-[72px] w-[72px] place-items-center rounded-full"
                  style={{
                    background: isPaused ? "var(--ink)" : toneTokens.color,
                    color: "var(--void)",
                    boxShadow: `0 14px 40px -12px ${
                      isPaused ? "var(--ink-3)" : toneTokens.color
                    }`,
                  }}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={isPaused ? "play" : "pause"}
                      initial={{ scale: 0.5, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.5, opacity: 0 }}
                      transition={SPRING_BOUNCE}
                      className="grid place-items-center"
                    >
                      {isPaused ? (
                        <Play className="h-7 w-7 translate-x-0.5 fill-current" />
                      ) : (
                        <Pause className="h-7 w-7 fill-current" />
                      )}
                    </motion.span>
                  </AnimatePresence>
                </motion.button>

                <TactileControl
                  label={t("wo.skipNext")}
                  id="btn-timer-skip"
                  onClick={skipCurrentExercise}
                >
                  <SkipForward className="h-5 w-5" />
                </TactileControl>

                <TactileControl
                  label={t("wo.hype")}
                  id="btn-coach-hype"
                  onClick={() => {
                    celebrateFeedback();
                    if (!isMuted) {
                      audio.playBeastDrop();
                      const lines = [
                        "Light weight baby! You've got this!",
                        "One more rep for glory! Don't you dare stop!",
                        "Leave nothing in the tank! Finish strong!",
                        "Pain is temporary, pride is forever! Push!",
                        "Champions are forged in the final seconds!",
                        "Dig deep! Own this workout!",
                      ];
                      const pick = lines[Math.floor(Math.random() * lines.length)];
                      coachSayNow(pick);
                    }
                  }}
                >
                  <Flame className="h-5 w-5 text-amber-400 fill-amber-400" />
                </TactileControl>
              </section>

              {/* ---------- COMPLETE EXERCISE & RECOVERY CTA ---------- */}
              <section className="flex w-full flex-col items-center gap-2 pt-1">
                <motion.button
                  type="button"
                  id="btn-finish-set-rest"
                  onClick={finishActiveSetEarly}
                  whileTap={{ scale: 0.98 }}
                  className="flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-2xl bg-emerald py-3.5 text-sm font-bold text-void shadow-sm transition-all active:opacity-90"
                >
                  <CheckCircle2 className="h-5 w-5 text-void" strokeWidth={2} />
                  <span>{t("wo.completeSet")}</span>
                </motion.button>
                <p className="text-[11px] font-semibold tracking-wide text-emerald">
                  {t("wo.recoveryNote")}
                </p>
              </section>

              {/* ---------- PACING ---------- */}
              <section className="surface rounded-xl2 px-4 py-3.5">
                <div className="mb-1.5 flex items-center justify-between">
                  <p className="eyebrow">{t("wo.sessionPace")}</p>
                  <p className="font-numeric text-[11px] font-bold text-ink-3">
                    {movesLeft > 0 ? t("wo.movesLeft", { n: movesLeft }) : t("wo.finalMove")}
                  </p>
                </div>
                <SessionPacing
                  segments={segments}
                  elapsed={plannedElapsed}
                  tone={tone}
                  height={46}
                />
              </section>

              {/* ---------- FORM GUIDE ---------- */}
              <section className="grid grid-cols-[minmax(0,1fr)] gap-4">
                <div className="surface rounded-xl2 p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em]"
                      style={{ color: toneTokens.color }}
                    >
                      <Clipboard className="h-3.5 w-3.5" />
                      Form guide
                    </span>
                    <MagneticButton
                      size="sm"
                      variant="ghost"
                      tone="neutral"
                      className="border border-line"
                      aria-label={t("wo.replayAria")}
                      onClick={() => {
                        if (!isMuted) {
                          coachSayNow(`${currentExercise.name}. ${currentExercise.description}`);
                        }
                      }}
                    >
                      <Volume2 className="h-3 w-3" />
                      {t("wo.replay")}
                    </MagneticButton>
                  </div>

                  <h3 className="font-display mt-3 text-lg font-extrabold tracking-tight text-ink">
                    {currentExercise.name}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-3">
                    {currentExercise.description}
                  </p>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3.5">
                    <span className="rounded-md2 border border-line px-2.5 py-1 text-[11px] font-semibold text-ink-2">
                      {currentExercise.targetMuscle}
                    </span>
                    {!isMuted && caption && (
                      <span
                        className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-semibold"
                        style={{ color: toneTokens.color }}
                      >
                        <VoiceBars color={toneTokens.color} />
                        <span className="truncate">{caption}</span>
                      </span>
                    )}
                  </div>
                </div>
              </section>

              {/* ---------- UP NEXT ---------- */}
              {currentExerciseIndex + 1 < workout.exercises.length && (
                <section className="rail -mx-1 flex gap-2.5 overflow-x-auto px-1 pb-1">
                  {workout.exercises
                    .slice(currentExerciseIndex + 1, currentExerciseIndex + 6)
                    .map((ex, i) => (
                      <span
                        key={`${ex.name}-${i}`}
                        className="surface flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-3.5"
                      >
                        <span className="font-numeric grid min-h-6 min-w-6 px-1 place-items-center rounded-full bg-[var(--graphite)] text-[11px] font-extrabold text-ink-3">
                          {String(currentExerciseIndex + i + 2).padStart(2, "0")}
                        </span>
                        <span className="whitespace-nowrap text-[11px] font-bold text-ink-2">
                          {ex.name}
                        </span>
                      </span>
                    ))}
                </section>
              )}
            </motion.div>
          )}

          {/* ==================== COMPLETED ==================== */}
          {gameState === "completed" && (
            <motion.div
              key="completed"
              variants={staggerParent}
              initial="initial"
              animate="animate"
              className="mx-auto max-w-xl space-y-6 pb-10"
              style={{ paddingTop: "calc(var(--safe-t) + 32px)" }}
              id="completed-survey-view"
            >
              <motion.div
                variants={staggerChild}
                className="relative overflow-hidden rounded-[28px] border border-line bg-carbon p-6 text-center"
              >
                <div className="absolute inset-0 pointer-events-none">
                  <img
                    src={gymWorkoutVictory}
                    alt="Workout Victory"
                    className="h-full w-full object-cover object-[50%_25%] opacity-75"
                    draggable={false}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[var(--carbon)] via-[var(--carbon)]/50 to-transparent" />
                </div>

                <div className="relative z-10">
                  <span className="relative mx-auto block h-24 w-24">
                    {/* Two rings breaking outward from the badge. */}
                    {!reduced &&
                      [0, 0.45].map((delay) => (
                        <motion.span
                          key={delay}
                          aria-hidden
                          className="absolute inset-0 rounded-full"
                          style={{ border: "2px solid var(--emerald)" }}
                          initial={{ opacity: 0.5, scale: 0.75 }}
                          animate={{ opacity: 0, scale: 1.75 }}
                          transition={{ duration: 1.5, delay: 0.25 + delay, ease: "easeOut" }}
                        />
                      ))}
                    <motion.span
                      initial={{ scale: 0.4, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ ...SPRING_BOUNCE, delay: 0.1 }}
                      className="absolute inset-2 grid place-items-center rounded-full"
                      style={{
                        background: "var(--emerald-wash)",
                        color: "var(--emerald)",
                        boxShadow: "0 0 60px -10px var(--emerald)",
                      }}
                    >
                      <Check className="h-9 w-9" strokeWidth={3} />
                    </motion.span>
                  </span>

                  <p
                    className="mt-5 text-[11px] font-extrabold uppercase tracking-[0.2em]"
                    style={{ color: "var(--emerald)" }}
                  >
                    Victory Achieved · Routine finished
                  </p>
                  <h1 className="font-display mt-2 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
                    Session Complete!
                  </h1>
                  <p className="mx-auto mt-2.5 max-w-[42ch] text-xs leading-relaxed text-ink-2 sm:text-sm">
                    Incredible effort on{" "}
                    <strong className="text-ink">{workout.workoutTitle}</strong>.
                    Log your stats to lock in your daily streak and progress.
                  </p>
                </div>
              </motion.div>

              <motion.div
                variants={staggerChild}
                className="grid grid-cols-3 gap-2.5"
              >
                <Summary label={t("wo.active")} value={`${minutesElapsed}`} unit={t("wo.unitMin")} />
                <Summary
                  label={t("wo.movements")}
                  value={`${workout.exercises.length}`}
                  unit={t("wo.unitDone")}
                  tone="gold"
                />
                <Summary
                  label={t("wo.estBurn")}
                  value={`${estimatedBurn}`}
                  unit="kcal"
                  tone="ember"
                  icon={Flame}
                />
              </motion.div>

              {/* Share sits ABOVE the log form, not after it. */}
              <motion.div variants={staggerChild} className="space-y-2">
                <motion.button
                  type="button"
                  onClick={() => {
                    tapFeedback();
                    setShowViralFlex(true);
                  }}
                  className="flex items-center justify-center gap-2.5 w-full py-3.5 px-4 rounded-xl2 font-black text-xs uppercase tracking-wider text-black shadow-lg"
                  style={{
                    background: "linear-gradient(135deg, #f59e0b, #06b6d4)",
                  }}
                >
                  <Sparkles className="h-4 w-4 fill-black" />
                  <span>{t("wo.story")}</span>
                </motion.button>

                <MagneticButton
                  type="button"
                  size="lg"
                  variant="ghost"
                  tone="cyan"
                  block
                  className="border border-line"
                  onClick={() => {
                    tapFeedback();
                    setShowShare(true);
                  }}
                >
                  <Share2 className="h-4 w-4" />
                  Share this session
                </MagneticButton>
              </motion.div>

              <motion.form
                variants={staggerChild}
                onSubmit={handleLogSubmit}
                className="space-y-6 border-t border-line pt-6"
              >
                <fieldset>
                  <legend className="eyebrow mb-3">{t("wo.feel")}</legend>
                  <div className="grid grid-cols-5 gap-1.5">
                    {FEELINGS.map((f) => {
                      const on = feeling === f.value;
                      return (
                        <motion.button
                          key={f.value}
                          type="button"
                          transition={SPRING_SNAP}
                          onClick={() => {
                            tapFeedback();
                            setFeeling(f.value);
                          }}
                          aria-pressed={on}
                          className="rounded-md2 border px-1 py-2.5 text-center text-[11px] font-bold leading-tight transition-colors"
                          style={{
                            borderColor: on
                              ? "color-mix(in srgb, var(--emerald) 50%, transparent)"
                              : "var(--line)",
                            background: on
                              ? "var(--emerald-wash)"
                              : "var(--graphite)",
                            color: on ? "var(--emerald)" : "var(--ink-3)",
                          }}
                        >
                          <span className="flex justify-center text-lg py-0.5" aria-hidden>
                            <f.icon className="h-4 w-4" />
                          </span>
                          {/* Wraps instead of truncating. At five across on
                              a 360px phone "Exhausted" does not fit on one
                              line, and a clipped mood label reads as a
                              rendering fault rather than a tight fit. */}
                          <span className="mt-1 block">{f.value}</span>
                        </motion.button>
                      );
                    })}
                  </div>
                </fieldset>

                <div>
                  <label
                    htmlFor="session-notes"
                    className="eyebrow mb-2 block"
                  >
                    Training notes (optional)
                  </label>
                  <textarea
                    id="session-notes"
                    value={userNotes}
                    onChange={(e) => setUserNotes(e.target.value)}
                    rows={3}
                    placeholder={t("wo.notesPlaceholder")}
                    className="w-full resize-none rounded-lg2 border border-line bg-[var(--graphite)] p-4 text-sm text-ink outline-none transition-colors placeholder:text-ink-4 focus:border-[color-mix(in_srgb,var(--emerald)_48%,transparent)]"
                  />
                </div>

                <div className="flex gap-3">
                  <MagneticButton
                    type="button"
                    size="xl"
                    variant="ghost"
                    tone="neutral"
                    block
                    id="btn-discard-log"
                    onClick={onBack}
                    className="border border-line"
                  >
                    Discard
                  </MagneticButton>
                  <MagneticButton
                    type="submit"
                    size="xl"
                    tone="emerald"
                    block
                    magnet={5}
                    id="btn-save-log"
                  >
                    <Check className="h-4 w-4" strokeWidth={3} />
                    Save log
                  </MagneticButton>
                </div>
              </motion.form>

              {showShare && (
                <FlexCardSheet
                  data={sessionCard({
                    title: workout.workoutTitle,
                    minutes: minutesElapsed,
                    moves: workout.exercises.length,
                    calories: estimatedBurn,
                    focus: workout.targetArea,
                  })}
                  shareText={`${minutesElapsed} min · ${workout.workoutTitle}`}
                  onClose={() => setShowShare(false)}
                />
              )}

              {showViralFlex && (
                <ViralFlexStudio
                  isOpen={showViralFlex}
                  onClose={() => setShowViralFlex(false)}
                  defaultStats={{
                    title: workout.workoutTitle,
                    calories: estimatedBurn,
                    durationMinutes: minutesElapsed,
                    streakDays: profile?.streakDays || 1,
                    exercisesCompleted: workout.exercises.length,
                  }}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Sticky start bar — always one tap away no matter how long the
          routine's sequence list is. */}
      {gameState === "ready" && (
        <motion.div
          initial={{ y: 80 }}
          animate={{ y: 0 }}
          transition={SPRING_WEIGHTED}
          className="border-t border-line bg-void fixed inset-x-0 bottom-0 z-40 px-5 pt-3.5 sm:px-6"
          style={{ paddingBottom: "calc(var(--safe-b) + 14px)" }}
        >
          <div className="mx-auto max-w-3xl">
            <MagneticButton
              size="xl"
              tone="cyan"
              block
              magnet={5}
              id="btn-begin-workout"
              disabled={workout.exercises.length === 0}
              onClick={startWorkoutSession}
            >
              <Play className="h-5 w-5 fill-current" />
              {workout.exercises.length === 0
                ? t("wo.noExercises")
                : t("wo.begin")}
            </MagneticButton>
          </div>
        </motion.div>
      )}

      {/* In-app quit confirmation. Replaces window.confirm(), which froze
          the timer thread and rendered as an unstyled system alert. */}
      <AnimatePresence>
        {confirmQuit && (
          <div className="fixed inset-0 z-[120] grid place-items-center px-5">
            <motion.div
              variants={scrimVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              onClick={() => setConfirmQuit(false)}
              className="absolute inset-0 backdrop-blur-[3px]"
              style={{ background: "var(--scrim)" }}
            />
            <motion.div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="quit-title"
              variants={dialogVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="surface relative z-10 w-full max-w-sm rounded-xl2 p-6 text-center"
              style={{ background: "var(--carbon)" }}
            >
              <span
                className="mx-auto grid h-11 w-11 place-items-center rounded-full"
                style={{
                  background: "var(--crimson-wash)",
                  color: "var(--crimson)",
                }}
              >
                <AlertTriangle className="h-5 w-5" />
              </span>
              <h2
                id="quit-title"
                className="font-display mt-4 text-lg font-extrabold text-ink"
              >
                End this session?
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-ink-3">
                Progress for this session won't be saved and your streak
                won't update.
              </p>
              <div className="mt-5 flex gap-3">
                <MagneticButton
                  size="lg"
                  variant="ghost"
                  tone="neutral"
                  block
                  className="border border-line"
                  onClick={() => setConfirmQuit(false)}
                >
                  Keep going
                </MagneticButton>
                <MagneticButton
                  size="lg"
                  tone="crimson"
                  block
                  onClick={() => {
                    clearWorkoutCheckpoint();
                    setConfirmQuit(false);
                    onBack();
                  }}
                >
                  End session
                </MagneticButton>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Summary({
  label,
  value,
  unit,
  tone = "cyan",
  icon: Icon,
}: {
  label: string;
  value: string;
  unit: string;
  tone?: "cyan" | "ember" | "gold";
  icon?: typeof Flame;
}) {
  const t = accent(tone);
  return (
    <div className="surface relative overflow-hidden rounded-lg2 px-2 py-4 text-center">
      {/* Accent bloom behind the numeral. The three tiles carry the whole
          "you just did something" moment, so each one gets its own light
          rather than being a grey box with a coloured number in it. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-6 mx-auto h-16 w-16 rounded-full opacity-45"
        style={{ background: t.color, filter: "blur(26px)" }}
      />
      <p
        className="font-numeric relative text-[26px] font-extrabold leading-none"
        style={{ color: t.color }}
      >
        {value}
      </p>
      <p className="relative mt-1.5 text-[11px] font-bold text-ink-4">{unit}</p>
      {/* The label sits under the number, and wraps rather than truncates.
          As an `eyebrow` above it, "Movements" and "Est. burn" both
          ellipsised to "MOVEME…" and "EST. B…" at 3-up on a phone. */}
      <p className="relative mt-2 flex items-center justify-center gap-1 text-[11px] font-bold leading-tight text-ink-3">
        {Icon && <Icon className="h-3 w-3 shrink-0" style={{ color: t.color }} />}
        {label}
      </p>
    </div>
  );
}

/**
 * Secondary session control.
 *
 * 56px, well past the 44px minimum — these are pressed with sweaty hands,
 * at arm's length, mid-set. Comfort beats compactness here.
 */
function TactileControl({
  label,
  children,
  onClick,
  id,
}: {
  label: string;
  children: React.ReactNode;
  onClick: () => void;
  id?: string;
}) {
  return (
    <motion.button
      type="button"
      id={id}
      aria-label={label}
      title={label}
      onClick={onClick}
      whileHover={{ scale: 1.06 }}
      transition={SPRING_SNAP}
      className="surface grid h-14 w-14 place-items-center rounded-full text-ink-3 transition-colors hover:text-ink"
    >
      {children}
    </motion.button>
  );
}

function VoiceBars({ color }: { color: string }) {
  return (
    <span className="flex shrink-0 items-end gap-[2px] h-3.5" aria-hidden>
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="w-[2px] h-3.5 rounded-full origin-bottom will-change-transform"
          style={{ background: color }}
          animate={{ scaleY: [0.3, 1, 0.45, 0.85, 0.3] }}
          transition={{
            duration: 1.1,
            repeat: Infinity,
            delay: i * 0.14,
            ease: "easeInOut",
          }}
        />
      ))}
    </span>
  );
}

const ActiveWorkout = React.memo(ActiveWorkoutInner);
export default ActiveWorkout;
