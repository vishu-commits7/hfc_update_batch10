import { useState, useMemo, useEffect } from "react";
import {
  Activity,
  BatteryCharging,
  Flame,
  Shield,
  Droplets,
  Zap,
  ChevronRight,
  Info,
} from "lucide-react";
import { WorkoutLog, UserProfile } from "../../types";
import { tapFeedback, successFeedback } from "../../core/haptics";
import {
  DAILY_WATER_GLASS_GOAL,
  WATER_CHANGED_EVENT,
  getTodayWaterGlasses,
  logWaterGlass,
} from "./wellness";

export interface BiometricsData {
  strainScore: number;
  recoveryScore: number;
  muscleStatus: Array<{ name: string; pct: number }>;
  advice: string;
}

export function computeBiometrics(logs: WorkoutLog[]): BiometricsData {
  const today = new Date().toDateString();
  const todayLogs = logs.filter((l) => new Date(l.completedAt).toDateString() === today);

  const todayMinutes = todayLogs.reduce((acc, l) => acc + (l.durationMinutes || 0), 0);
  const todayCals = todayLogs.reduce((acc, l) => acc + (l.estimatedCaloriesBurned || 0), 0);

  let strain = 0;
  if (todayMinutes > 0) {
    strain = Math.min(
      21.0,
      Math.round((Math.log10(todayMinutes * 2 + todayCals / 15 + 1) * 6.5) * 10) / 10
    );
  } else if (logs.length > 0) {
    strain = 1.2;
  }

  const lastLog = logs[0];
  const hoursSinceLast = lastLog
    ? (Date.now() - new Date(lastLog.completedAt).getTime()) / (1000 * 60 * 60)
    : 72;

  let rec = 88;
  if (logs.length === 0) {
    rec = 88;
  } else if (hoursSinceLast < 12) {
    rec = Math.max(45, Math.round(55 + (hoursSinceLast / 12) * 20));
  } else if (hoursSinceLast < 24) {
    rec = Math.round(75 + ((hoursSinceLast - 12) / 12) * 18);
  } else if (hoursSinceLast < 48) {
    rec = 94;
  } else {
    rec = Math.max(70, Math.round(94 - ((hoursSinceLast - 48) / 24) * 5));
  }

  const recentLogs = logs.filter(
    (l) => (Date.now() - new Date(l.completedAt).getTime()) / (1000 * 60 * 60) <= 48
  );
  const recentNames = recentLogs.map((l) => l.workoutTitle.toLowerCase()).join(" ");

  const chestRec = recentNames.includes("upper") || recentNames.includes("push") ? 58 : 96;
  const backRec = recentNames.includes("pull") || recentNames.includes("back") ? 62 : 94;
  const legsRec = recentNames.includes("lower") || recentNames.includes("leg") ? 50 : 98;
  const coreRec = recentNames.includes("core") || recentNames.includes("abs") ? 65 : 92;
  const armsRec = recentNames.includes("arm") || recentNames.includes("bicep") ? 55 : 95;

  let coachAdvice = "";
  if (logs.length === 0) {
    coachAdvice = "Log your first workout to calibrate recovery & muscle strain.";
  } else if (rec >= 85) {
    coachAdvice = "Body is primed for maximum intensity today.";
  } else if (rec >= 65) {
    coachAdvice = "Moderate fatigue detected. Steady volume recommended.";
  } else {
    coachAdvice = "Recovery phase active. Focus on rest and hydration.";
  }

  return {
    strainScore: strain,
    recoveryScore: rec,
    muscleStatus: [
      { name: "Legs", pct: legsRec },
      { name: "Chest", pct: chestRec },
      { name: "Back", pct: backRec },
      { name: "Core", pct: coreRec },
      { name: "Arms", pct: armsRec },
    ],
    advice: coachAdvice,
  };
}

export function getRecoveryColor(score: number) {
  if (score >= 80) return "from-emerald-400 to-cyan-400 text-emerald-400";
  if (score >= 60) return "from-amber-400 to-yellow-400 text-amber-400";
  return "from-rose-500 to-orange-500 text-rose-400";
}

/**
 * Clean, compact glanceable card for the Dashboard.
 */
export function BiometricSummaryCard({
  logs,
  onOpenFull,
}: {
  logs: WorkoutLog[];
  onOpenFull: () => void;
}) {
  const { strainScore, recoveryScore, advice } = useMemo(() => computeBiometrics(logs), [logs]);

  return (
    <div
      onClick={() => {
        tapFeedback();
        onOpenFull();
      }}
      className="group relative flex flex-col justify-between overflow-hidden rounded-[24px] border border-line bg-carbon p-5 transition-transform duration-200 hover:border-line-strong active:scale-[0.98] cursor-pointer"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-graphite text-volt">
            <BatteryCharging className="h-4 w-4" strokeWidth={1.5} />
          </span>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">Daily Readiness</h3>
            <p className="text-[11px] text-ink-3">Training Readiness (Estimated)</p>
          </div>
        </div>

        <span
          className={`rounded-full border border-line bg-graphite px-2.5 py-0.5 text-[11px] font-semibold ${
            logs.length === 0 ? "text-ink-2" : recoveryScore >= 80 ? "text-emerald" : recoveryScore >= 60 ? "text-gold" : "text-ember"
          }`}
        >
          {logs.length === 0 ? "Baseline" : recoveryScore >= 80 ? "Peak State" : recoveryScore >= 60 ? "Steady" : "Rest Mode"}
        </span>
      </div>

      <div className="my-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-line bg-graphite p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Readiness</p>
          <p
            className={`font-numeric mt-1 text-2xl font-bold tabular-nums ${
              recoveryScore >= 80 ? "text-emerald" : recoveryScore >= 60 ? "text-gold" : "text-ember"
            }`}
          >
            {recoveryScore}%
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-void">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                recoveryScore >= 80 ? "bg-emerald" : recoveryScore >= 60 ? "bg-gold" : "bg-ember"
              }`}
              style={{ width: `${recoveryScore}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-graphite p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Daily Strain</p>
          <p className="font-numeric mt-1 text-2xl font-bold text-gold tabular-nums">
            {strainScore.toFixed(1)} <span className="text-[11px] font-normal text-ink-3">/ 21</span>
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-void">
            <div
              className="h-full rounded-full bg-gold transition-all duration-300"
              style={{ width: `${Math.min(100, (strainScore / 21) * 100)}%` }}
            />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-ink-3">
        <span className="line-clamp-2 font-medium leading-snug text-ink-2">{advice}</span>
        <span className="flex shrink-0 items-center gap-0.5 font-semibold text-volt transition-transform group-hover:translate-x-0.5">
          Details <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
        </span>
      </div>
    </div>
  );
}

interface BiometricRecoveryHubProps {
  logs: WorkoutLog[];
  profile: UserProfile;
  onNavigateToWorkout?: () => void;
  onClose?: () => void;
}

export default function BiometricRecoveryHub({
  logs,
  profile: _profile,
  onClose,
}: BiometricRecoveryHubProps) {
  const [hydrationCount, setHydrationCount] = useState<number>(() => getTodayWaterGlasses());

  useEffect(() => {
    const onSync = () => setHydrationCount(getTodayWaterGlasses());
    window.addEventListener(WATER_CHANGED_EVENT, onSync);
    return () => window.removeEventListener(WATER_CHANGED_EVENT, onSync);
  }, []);

  const [shieldActive, setShieldActive] = useState<boolean>(() => {
    return localStorage.getItem("apex_streak_shield_equipped") !== "false";
  });

  const [showTooltip, setShowTooltip] = useState(false);

  const { strainScore, recoveryScore, muscleStatus, advice } = useMemo(
    () => computeBiometrics(logs),
    [logs]
  );

  const handleAddWater = () => {
    tapFeedback();
    const next = logWaterGlass(1);
    setHydrationCount(next);
  };

  const handleToggleShield = () => {
    tapFeedback();
    const next = !shieldActive;
    setShieldActive(next);
    localStorage.setItem("apex_streak_shield_equipped", String(next));
    if (next) successFeedback();
  };

  return (
    <div className="space-y-5 text-ink">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-graphite text-volt">
            <BatteryCharging className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight text-ink">Biometric Readiness</h2>
            <p className="text-xs text-ink-3">Daily Recovery & Strain</p>
          </div>
        </div>

        {onClose && (
          <button
            onClick={onClose}
            aria-label="Close readiness modal"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-graphite text-ink-2 transition hover:border-line-strong hover:text-ink active:scale-[0.98]"
          >
            ✕
          </button>
        )}
      </div>

      {/* Primary Battery & Strain Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Recovery Score Card */}
        <div className="rounded-2xl border border-line bg-carbon p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
              <Activity className="h-3.5 w-3.5 text-volt" strokeWidth={1.5} /> Recovery
            </span>
            <span
              className={`rounded-full border border-line bg-graphite px-2.5 py-0.5 text-[11px] font-semibold ${
                logs.length === 0 ? "text-ink-2" : recoveryScore >= 80 ? "text-emerald" : recoveryScore >= 60 ? "text-gold" : "text-ember"
              }`}
            >
              {logs.length === 0 ? "Baseline" : recoveryScore >= 80 ? "Peak State" : recoveryScore >= 60 ? "Steady" : "Tired"}
            </span>
          </div>

          <div className="flex items-baseline gap-2">
            <span
              className={`font-numeric text-4xl font-bold tracking-tight tabular-nums ${
                recoveryScore >= 80 ? "text-emerald" : recoveryScore >= 60 ? "text-gold" : "text-ember"
              }`}
            >
              {recoveryScore}%
            </span>
            <span className="text-xs font-medium text-ink-3">Readiness</span>
          </div>

          <div className="relative mt-3 h-2 w-full overflow-hidden rounded-full bg-void">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                recoveryScore >= 80 ? "bg-emerald" : recoveryScore >= 60 ? "bg-gold" : "bg-ember"
              }`}
              style={{ width: `${recoveryScore}%` }}
            />
          </div>

          <p className="mt-3 text-xs font-medium leading-relaxed text-ink-2">
            {advice}
          </p>
        </div>

        {/* Daily Strain Card */}
        <div className="rounded-2xl border border-line bg-carbon p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
              <Flame className="h-3.5 w-3.5 text-gold" strokeWidth={1.5} /> Daily Strain
            </span>
            <button
              aria-label="What daily strain means"
              onClick={() => setShowTooltip(!showTooltip)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-3 transition hover:text-ink"
            >
              <Info className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="font-numeric text-4xl font-bold tracking-tight text-gold tabular-nums">
              {strainScore.toFixed(1)}
            </span>
            <span className="font-numeric text-xs font-medium text-ink-3 tabular-nums">/ 21.0 Max</span>
          </div>

          <div className="relative mt-3 h-2 w-full overflow-hidden rounded-full bg-void">
            <div
              className="h-full rounded-full bg-gold transition-all duration-300"
              style={{ width: `${Math.min(100, (strainScore / 21) * 100)}%` }}
            />
          </div>

          <p className="mt-3 text-xs font-medium text-ink-2">
            {strainScore > 14 ? "Target strain achieved" : "Ready to train today"}
          </p>
        </div>
      </div>

      {/* Muscle Group Recovery Bars */}
      <div className="rounded-2xl border border-line bg-carbon p-5">
        <h3 className="mb-3.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-2">
          <Zap className="h-3.5 w-3.5 text-volt" strokeWidth={1.5} /> Muscle Group Readiness
        </h3>

        <div className="space-y-3">
          {muscleStatus.map((m) => (
            <div key={m.name} className="space-y-1.5">
              <div className="flex justify-between text-xs font-medium">
                <span className="text-ink-2">{m.name}</span>
                <span
                  className={`font-numeric tabular-nums ${
                    m.pct >= 85
                      ? "text-emerald"
                      : m.pct >= 60
                      ? "text-gold"
                      : "text-ember"
                  }`}
                >
                  {m.pct}% {m.pct >= 85 ? "Recovered" : "Repairing"}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-void">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    m.pct >= 85
                      ? "bg-emerald"
                      : m.pct >= 60
                      ? "bg-gold"
                      : "bg-ember"
                  }`}
                  style={{ width: `${m.pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Habit Rituals */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Streak Shield Protection */}
        <div className="flex items-center justify-between rounded-2xl border border-line bg-carbon p-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                shieldActive
                  ? "border-volt/30 bg-volt/10 text-volt"
                  : "border-line bg-graphite text-ink-3"
              }`}
            >
              <Shield className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <div>
              <p className="text-xs font-semibold text-ink">Streak Shield</p>
              <p className="text-[11px] text-ink-3">
                {shieldActive ? "Streak protected" : "Shield unequipped"}
              </p>
            </div>
          </div>

          <button
            onClick={handleToggleShield}
            className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold transition active:scale-[0.98] ${
              shieldActive
                ? "border border-volt/30 bg-volt/15 text-volt"
                : "border border-line bg-graphite text-ink hover:border-line-strong"
            }`}
          >
            {shieldActive ? "Equipped" : "Equip"}
          </button>
        </div>

        {/* Daily Hydration Logger */}
        <div className="flex items-center justify-between rounded-2xl border border-line bg-carbon p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-volt/30 bg-volt/10 text-volt">
              <Droplets className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <div>
              <p className="font-numeric text-xs font-semibold text-ink tabular-nums">{hydrationCount * 250}ml Hydrated</p>
              <p className="font-numeric text-[11px] text-ink-3 tabular-nums">
                {hydrationCount} / {DAILY_WATER_GLASS_GOAL} Glasses
              </p>
            </div>
          </div>

          <button
            onClick={handleAddWater}
            className="flex min-h-[44px] items-center gap-1 rounded-xl border border-volt/30 bg-volt/15 px-3.5 py-2 text-xs font-semibold text-volt transition hover:bg-volt/25 active:scale-[0.98]"
          >
            <span className="font-numeric tabular-nums">+250ml</span>
          </button>
        </div>
      </div>

    </div>
  );
}
