import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronRight,
  Flame,
  Gift,
  Moon,
  Pause,
  Play,
  PlayCircle,
  RotateCcw,
  SkipForward,
  Wind,
  X,
} from "lucide-react";
import {
  adsSupported,
  getRewardedState,
  setBannerVisible,
  showRewardedAd,
  subscribeRewardedState,
  type RewardedAdState,
} from "../../core/ads";
import { tapFeedback } from "../../core/haptics";
import { Drawer } from "../../shared/ui";

interface MoveStep {
  title: string;
  durationSec: number;
  focus: string;
  cue: string;
}

interface RewardPack {
  id: "cooldown" | "morning" | "breath";
  title: string;
  shortTitle: string;
  durationLabel: string;
  tag: string;
  summary: string;
  icon: "wind" | "flame" | "moon";
  moves: MoveStep[];
}

const REWARD_PACKS: RewardPack[] = [
  {
    id: "cooldown",
    title: "5-Min Mobility & Cool-Down",
    shortTitle: "5-Min Cool-Down",
    durationLabel: "5 min",
    tag: "Recovery",
    summary: "Release tight hips, spine, and shoulders after training.",
    icon: "wind",
    moves: [
      { title: "Neck & Shoulder Release", durationSec: 60, focus: "Upper Traps", cue: "Drop shoulders away from ears. Tilt ear to shoulder 30s per side with slow exhales." },
      { title: "Chest & Thoracic Opener", durationSec: 60, focus: "Posture Reset", cue: "Clasp hands behind back or rest forearms on a wall. Lift sternum gently without arching low back." },
      { title: "Cat-Cow Spine Flow", durationSec: 60, focus: "Spine Mobility", cue: "On all fours, inhale to drop the belly and lift chest, exhale to round your upper back smoothly." },
      { title: "Half-Kneeling Hip Flexor", durationSec: 60, focus: "Hips", cue: "Tuck tailbone under and lean slightly forward into the hip crease. Switch sides at 30s." },
      { title: "4-4-4-4 Box Breathing", durationSec: 60, focus: "Heart Rate", cue: "Inhale 4s through nose, hold 4s, exhale 4s smoothly, hold 4s. Let your pulse settle." },
    ],
  },
  {
    id: "morning",
    title: "7-Min Morning Ignition",
    shortTitle: "Morning Ignition",
    durationLabel: "7 min",
    tag: "Warm-Up",
    summary: "Wake up joints, raise core temp, and lock in focus.",
    icon: "flame",
    moves: [
      { title: "Shoulder & Arm Circles", durationSec: 60, focus: "Shoulders", cue: "Start small and expand wide. Reverse direction smoothly at the 30s mark." },
      { title: "Torso Rotations", durationSec: 60, focus: "Core & Spine", cue: "Keep hips soft and swing arms gently side to side, pivoting the back heel naturally." },
      { title: "World's Greatest Stretch", durationSec: 60, focus: "Full Body", cue: "Step into a deep lunge, plant inside hand, and reach opposite arm toward the ceiling. Switch at 30s." },
      { title: "Tempo Bodyweight Squats", durationSec: 60, focus: "Lower Body", cue: "Sink down on a controlled 2-count, drive up strong through mid-foot, chest tall." },
      { title: "Inchworm to Plank", durationSec: 60, focus: "Hamstrings & Core", cue: "Walk hands out from standing into a solid plank, pause 2s, then walk hands back in." },
      { title: "Light High Knees", durationSec: 60, focus: "Cardio Pulse", cue: "Stay light on the balls of your feet and pump arms crisply to wake up circulation." },
      { title: "Hollow-Body Hold", durationSec: 60, focus: "Core Brace", cue: "Keep lower back pressed firmly to the floor and breathe calmly behind a tight brace." },
    ],
  },
  {
    id: "breath",
    title: "3-Min Breath & Sleep Reset",
    shortTitle: "Breath Reset",
    durationLabel: "3 min",
    tag: "Calm",
    summary: "Downshift nervous system after late sessions or study.",
    icon: "moon",
    moves: [
      { title: "Physiological Sigh", durationSec: 60, focus: "Fast Calm", cue: "Take one deep nasal inhale, add a second short sip of air at the top, then exhale slowly." },
      { title: "4-6 Extended Exhale", durationSec: 60, focus: "Recovery", cue: "Inhale through your nose for 4s, exhale slowly for 6s. Let jaw and shoulders soften." },
      { title: "Body Scan Stillness", durationSec: 60, focus: "Unwind", cue: "Unclench hands, relax brow, and let breathing stay effortless and quiet until the bell." },
    ],
  },
];

const UNLOCKS_STORAGE_KEY = "kinetic_rewards_unlocks_v1";
const LEGACY_COOLDOWN_KEY = "kinetic_cooldown_unlocked_date";

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function loadTodayUnlocks(): string[] {
  const today = todayKey();
  const out = new Set<string>();
  try {
    const raw = localStorage.getItem(UNLOCKS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { date?: string; ids?: string[] };
      if (parsed.date === today && Array.isArray(parsed.ids)) {
        parsed.ids.forEach((id) => out.add(id));
      }
    }
    if (localStorage.getItem(LEGACY_COOLDOWN_KEY) === today) {
      out.add("cooldown");
    }
  } catch {
    /* ignore */
  }
  return [...out];
}

function saveTodayUnlocks(ids: string[]) {
  try {
    localStorage.setItem(UNLOCKS_STORAGE_KEY, JSON.stringify({ date: todayKey(), ids }));
  } catch {
    /* ignore */
  }
}

function PackIcon({ icon, className }: { icon: RewardPack["icon"]; className?: string }) {
  if (icon === "flame") return <Flame className={className} strokeWidth={1.6} />;
  if (icon === "moon") return <Moon className={className} strokeWidth={1.6} />;
  return <Wind className={className} strokeWidth={1.6} />;
}

export default function BonusCooldownCard({ adFree = false }: { adFree?: boolean }) {
  const [unlockedIds, setUnlockedIds] = useState<string[]>(() => loadTodayUnlocks());
  const [adState, setAdState] = useState<RewardedAdState>(() => getRewardedState());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activePack, setActivePack] = useState<RewardPack | null>(null);

  // Guided timer state
  const [stepIdx, setStepIdx] = useState(0);
  const [remaining, setRemaining] = useState(60);
  const [running, setRunning] = useState(true);
  const [done, setDone] = useState(false);

  useEffect(() => subscribeRewardedState(setAdState), []);

  useEffect(() => {
    const onLogout = () => setUnlockedIds([]);
    window.addEventListener("apex-account-logout", onLogout);
    return () => window.removeEventListener("apex-account-logout", onLogout);
  }, []);

  useEffect(() => {
    if (!statusMsg) return;
    const t = window.setTimeout(() => setStatusMsg(null), 4000);
    return () => window.clearTimeout(t);
  }, [statusMsg]);

  const currentMove = activePack ? activePack.moves[stepIdx] : null;
  const totalSec = useMemo(
    () => (activePack ? activePack.moves.reduce((s, m) => s + m.durationSec, 0) : 1),
    [activePack],
  );
  const elapsedSec = useMemo(() => {
    if (!activePack || !currentMove) return 0;
    const prev = activePack.moves.slice(0, stepIdx).reduce((s, m) => s + m.durationSec, 0);
    return done ? totalSec : prev + (currentMove.durationSec - remaining);
  }, [activePack, currentMove, stepIdx, remaining, done, totalSec]);

  useEffect(() => {
    if (!activePack || adFree) return;
    void setBannerVisible(false);
    return () => {
      void setBannerVisible(true, 76);
    };
  }, [activePack, adFree]);

  useEffect(() => {
    if (!activePack || !running || done) return;
    const t = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev > 1) return prev - 1;
        if (stepIdx < activePack.moves.length - 1) {
          const next = stepIdx + 1;
          setStepIdx(next);
          return activePack.moves[next].durationSec;
        }
        setRunning(false);
        setDone(true);
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [activePack, running, done, stepIdx]);

  const startPack = (pack: RewardPack) => {
    setDrawerOpen(false);
    setActivePack(pack);
    setStepIdx(0);
    setRemaining(pack.moves[0].durationSec);
    setRunning(true);
    setDone(false);
  };

  const handlePackAction = async (pack: RewardPack) => {
    tapFeedback();
    setStatusMsg(null);
    const unlocked = unlockedIds.includes(pack.id) || adFree || !adsSupported();
    if (unlocked) {
      startPack(pack);
      return;
    }

    setBusyId(pack.id);
    try {
      const result = await showRewardedAd(adFree);
      if (result.earned) {
        setUnlockedIds((prev) => {
          const next = prev.includes(pack.id) ? prev : [...prev, pack.id];
          saveTodayUnlocks(next);
          return next;
        });
        startPack(pack);
      } else if (result.reason) {
        setStatusMsg(result.reason);
      }
    } finally {
      setBusyId(null);
    }
  };

  const primary = REWARD_PACKS[0];
  const unlockedCount = adFree || !adsSupported() ? REWARD_PACKS.length : unlockedIds.length;
  const primaryUnlocked = unlockedIds.includes(primary.id) || adFree || !adsSupported();
  const adBadgeText =
    adState === "loading" ? "Loading" : primaryUnlocked ? "Start" : "Watch ad";

  return (
    <>
      {/* Clean zero-truncation Home card */}
      <div className="w-full rounded-[24px] border border-line bg-carbon p-4">
        <div className="flex items-center justify-between gap-2 pb-2.5">
          <div className="flex items-center gap-1.5">
            <Gift className="h-3.5 w-3.5 text-volt" strokeWidth={1.7} />
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">
              Daily Rewards
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              tapFeedback();
              setDrawerOpen(true);
            }}
            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-volt active:opacity-75"
          >
            <span className="font-numeric tabular-nums">{unlockedCount}/{REWARD_PACKS.length}</span>
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-line bg-graphite text-volt">
            <PackIcon icon={primary.icon} className="h-5 w-5" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="text-sm font-bold leading-tight text-ink">{primary.shortTitle}</p>
              {primaryUnlocked && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald" />}
            </div>
            <p className="mt-0.5 text-xs leading-snug text-ink-3">
              {primaryUnlocked ? "Unlocked for today" : "Mobility & breath flow"}
            </p>
          </div>

          <button
            type="button"
            disabled={busyId === primary.id}
            onClick={() => void handlePackAction(primary)}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-volt px-3.5 text-xs font-bold text-void transition active:scale-[0.97] disabled:opacity-60"
          >
            {primaryUnlocked ? (
              <Play className="h-3.5 w-3.5 fill-current" />
            ) : (
              <PlayCircle className="h-3.5 w-3.5" strokeWidth={1.8} />
            )}
            <span>{busyId === primary.id ? "Wait…" : adBadgeText}</span>
          </button>
        </div>

        {statusMsg && (
          <p className="mt-2.5 rounded-xl bg-graphite px-3 py-1.5 text-[11px] font-medium text-ink-2">
            {statusMsg}
          </p>
        )}
      </div>

      {/* Rewards Drawer: 3 genuine opt-in packs */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Daily Rewards"
        subtitle={
          adFree || !adsSupported()
            ? "All bonus sessions unlocked."
            : "Optional bonus packs. Watch 1 short ad to unlock each for today."
        }
      >
        <div className="space-y-2.5">
          {REWARD_PACKS.map((pack) => {
            const isUnlocked = unlockedIds.includes(pack.id) || adFree || !adsSupported();
            const isBusy = busyId === pack.id;
            return (
              <div
                key={pack.id}
                className="flex items-start gap-3 rounded-2xl border border-line bg-graphite p-3.5"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-carbon text-volt">
                  <PackIcon icon={pack.icon} className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-bold leading-snug text-ink">{pack.shortTitle}</p>
                    <span className="rounded-full bg-carbon px-2 py-0.5 text-[10px] font-semibold text-ink-3">
                      {pack.durationLabel}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-snug text-ink-3">{pack.summary}</p>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-ink-2">
                      {isUnlocked ? "Ready to replay today" : pack.tag}
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handlePackAction(pack)}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition active:scale-[0.97] disabled:opacity-60 ${
                        isUnlocked
                          ? "border border-emerald/35 bg-emerald/15 text-emerald"
                          : "bg-volt text-void"
                      }`}
                    >
                      {isUnlocked ? <Play className="h-3 w-3 fill-current" /> : <PlayCircle className="h-3.5 w-3.5" />}
                      <span>{isBusy ? "Loading…" : isUnlocked ? "Start" : "Watch ad"}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          {statusMsg && (
            <p className="rounded-xl bg-carbon px-3 py-2 text-center text-xs font-medium text-ink-2">
              {statusMsg}
            </p>
          )}
        </div>
      </Drawer>

      {/* Guided Timer Modal */}
      {activePack && currentMove && (
        <div className="fixed inset-0 z-[180] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-line bg-void p-6 text-ink shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-volt">
                  {activePack.tag} · {activePack.durationLabel}
                </p>
                <h2 className="mt-0.5 text-lg font-extrabold text-ink">
                  {done ? `${activePack.shortTitle} Complete` : currentMove.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActivePack(null)}
                aria-label="Close session"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-graphite text-ink-2 hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-graphite">
              <div
                className="h-full rounded-full bg-volt transition-all duration-500"
                style={{ width: `${Math.min(100, Math.round((elapsedSec / totalSec) * 100))}%` }}
              />
            </div>

            {done ? (
              <div className="py-8 text-center">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald/15 text-emerald">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <p className="text-sm font-semibold text-ink">Session complete.</p>
                <p className="mt-1 text-xs text-ink-3">Replay anytime today with zero extra ads.</p>
                <div className="mt-6 flex items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => startPack(activePack)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-graphite px-4 py-2.5 text-xs font-semibold text-ink"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Replay
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePack(null)}
                    className="rounded-xl bg-volt px-5 py-2.5 text-xs font-bold text-void"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-5">
                <div className="rounded-2xl border border-line bg-graphite p-5 text-center">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                    {stepIdx + 1} / {activePack.moves.length} · {currentMove.focus}
                  </p>
                  <p className="font-numeric mt-2 text-5xl font-black tracking-tight text-volt tabular-nums">
                    0:{String(remaining).padStart(2, "0")}
                  </p>
                  <p className="mt-3 text-xs leading-relaxed text-ink-2">{currentMove.cue}</p>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => startPack(activePack)}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-graphite text-ink-2"
                    aria-label="Restart session"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRunning((r) => !r)}
                    className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-volt text-xs font-bold text-void"
                  >
                    {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    {running ? "Pause" : "Resume"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (stepIdx < activePack.moves.length - 1) {
                        const next = stepIdx + 1;
                        setStepIdx(next);
                        setRemaining(activePack.moves[next].durationSec);
                      } else {
                        setRunning(false);
                        setDone(true);
                      }
                    }}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-graphite text-ink-2"
                    aria-label="Skip move"
                  >
                    <SkipForward className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
