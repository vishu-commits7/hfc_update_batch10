import { MusicCard } from "../../shared/LofiMusicButton";
import { useT } from "../../i18n";
import TodayCard from "./TodayCard";
import React, { useEffect, useMemo, useState, useDeferredValue } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ArrowUpRight,
  HeartPulse,
  Flame,
  Compass,
  Dumbbell,
  Footprints,
  LayoutGrid,
  X,
  Music,
  Play,
  Plus,
  Scan,
  Search,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trophy,
  UserPlus,
  Zap,
  CalendarDays,
  BarChart3,
} from "lucide-react";

import type { ProgressLog, UserProfile, Workout, WorkoutLog } from "../../types";
import { CURATED_WORKOUTS } from "../../constants";
import { ACHIEVEMENTS, computeUnlockedAchievements } from "../progress/achievements";
import { detectNewMilestone, type Milestone } from "../progress/milestones";
import DashboardInsights from "./DashboardInsights";
import HydrationTrackerCard from "./HydrationTrackerCard";
import BonusCooldownCard from "../workout/BonusCooldownCard";
import { milestoneCard, streakCard, type FlexCardData } from "../progress/flexCard";
import FlexCardSheet from "../progress/FlexCardSheet";
import { computeAnalytics } from "../progress/analytics";
import { celebrateFeedback, tapFeedback } from "../../core/haptics";
import { goToScreen } from "../../core/navEvents";
import WorkoutCard, { CURATED_COACH_MEDIA } from "../workout/WorkoutCard";
import { Chip, Drawer } from "../../shared/ui";
import { staggerChild, staggerParent, SPRING_SNAP } from "../../design/motion";
import { useUserInstants, type UserInstant, type UserStoryGroup } from "../reels/instantsStore";
import { unlockBeatAudio } from "../reels/musicTracks";
import { InstantComposerModal, InstantViewerModal } from "../reels/InstantEntry";
import PublicProfileSheet from "../social/PublicProfileSheet";
import PeopleSearch from "../social/PeopleSearch";
import { useMyIdentity } from "../social/useSocial";
import BiometricRecoveryHub, { computeBiometrics } from "../progress/BiometricRecoveryHub";
import { clearWorkoutCheckpoint, readWorkoutCheckpoint, type WorkoutCheckpoint } from "../workout/sessionCheckpoint";

/**
 * Coach roster, derived from the same photo/name pairing the routine
 * cards render so tapping a coach always filters consistently.
 */
const CERTIFIED_COACHES: { name: string }[] = (() => {
  const seen = new Set<string>();
  const list: { name: string }[] = [];
  for (const media of Object.values(CURATED_COACH_MEDIA)) {
    if (seen.has(media.coach)) continue;
    seen.add(media.coach);
    list.push({ name: media.coach });
  }
  return list;
})();

type NavTarget =
  | "dashboard"
  | "ai-generator"
  | "history-logs"
  | "exercise-library"
  | "progress-tracker"
  | "premium-hub"
  | "beast-duels"
  | "workout-builder"
  | "programs";

interface DashboardProps {
  profile: UserProfile;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile>>;
  savedWorkouts: Workout[];
  logs: WorkoutLog[];
  onSelectWorkout: (workout: Workout, checkpoint?: WorkoutCheckpoint | null) => void;
  onEditWorkout?: (workout: Workout) => void;
  onDeleteWorkout: (id: string) => void;
  onNavigate: (view: NavTarget) => void;
  onResetAllData: () => void;
  isPremium?: boolean;
  onTogglePremium?: (value: boolean) => void;
  favorites?: string[];
  onEditProfile?: () => void;
  /** Opens the performance drawer. Supplied by the app shell. */
  onOpenAnalytics?: () => void;
  /** Opens the full app settings screen — notifications, haptics, backup. */
  onOpenSettings?: () => void;
  onOpenAuth?: () => void;
  onOpenStoryReel?: (index: number) => void;
  onOpenDuels?: () => void;
  onOpenFlexStudio?: (stats?: any) => void;
  onOpenFormScanner?: () => void;
}

const CATEGORIES = [
  { label: "All", icon: LayoutGrid },
  { label: "Abs", icon: Target },
  { label: "Arms", icon: Dumbbell },
  { label: "Chest", icon: Zap },
  { label: "Legs", icon: Footprints },
] as const;

function matchesCategory(w: Workout, label: string): boolean {
  if (label === "All") return true;
  const hay = `${w.targetArea} ${w.workoutTitle} ${w.workoutDescription}`.toLowerCase();
  const key = label.toLowerCase();
  if (key === "arms") return /\b(arm|arms|bicep|tricep|upper)\b/.test(hay);
  if (key === "abs") return /\b(abs|core|abdomen)\b/.test(hay);
  if (key === "legs") return /\b(leg|legs|lower|glute|squat)\b/.test(hay);
  return hay.includes(key);
}

/**
 * The Dashboard Hub.
 *
 * Restructured from a vertical stack of eight unrelated widgets into a
 * bento grid with one clear focal point. The organising principle: a
 * person opening a fitness app is answering one question — *what am I
 * doing right now* — so the hero occupies the top of the fold and
 * everything else is subordinate to it. Search, filters and libraries
 * are browsing tools and belong below the decision.
 *
 * The grid reflows rather than rearranging: 2 columns on a phone,
 * 4 on a tablet, 6 on desktop, with spans chosen so the hero always
 * holds the top-left mass and the stat tiles always sit in one visual
 * row. Nothing is hidden at any breakpoint.
 */
function DashboardInner({
  profile,
  setProfile: _setProfile,
  savedWorkouts,
  logs,
  onSelectWorkout,
  onEditWorkout,
  onDeleteWorkout,
  onNavigate,
  onResetAllData: _onResetAllData,
  isPremium: _isPremium = true,
  favorites: _favorites = [],
  onEditProfile: _onEditProfile,
  onOpenAnalytics: _onOpenAnalytics,
  onOpenSettings,
  onOpenAuth,
  onOpenStoryReel: _onOpenStoryReel,
  onOpenDuels: _onOpenDuels,
  onOpenFlexStudio: _onOpenFlexStudio,
  onOpenFormScanner,
}: DashboardProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [activeCategory, setActiveCategory] = useState<string>("All");
  const [activeCoach, setActiveCoach] = useState<string | null>(null);
  const [coachFilterOpen, setCoachFilterOpen] = useState(false);
  const [workoutLibTab, setWorkoutLibTab] = useState<"curated" | "custom">(() =>
    savedWorkouts.length > 0 ? "custom" : "curated",
  );
  const [showBiometricsDrawer, setShowBiometricsDrawer] = useState(false);
  const myIdentity = useMyIdentity();
  const t = useT();
  const {
    uid: instantUid,
    instantsByUser,
    storiesByUser,
    friendCount,
    isSeen,
    markInstantViewed,
    lastSyncError,
    clearSyncError,
    addInstant,
    updateInstant,
    removeInstant,
    retryInstantSync,
  } = useUserInstants();
  const [instantComposerOpen, setInstantComposerOpen] = useState(false);
  const [editingInstant, setEditingInstant] = useState<UserInstant | null>(null);
  const [viewingOwnerUid, setViewingOwnerUid] = useState<string | null>(null);
  const [viewingInitialIdx, setViewingInitialIdx] = useState(0);
  const [storyProfileUid, setStoryProfileUid] = useState<string | null>(null);
  const [findFriendsOpen, setFindFriendsOpen] = useState(false);

  const [rail, setRail] = useState<"instant" | "story">("instant");
  const groups = rail === "instant" ? instantsByUser : storiesByUser;
  useEffect(() => {
    setViewingOwnerUid(null);
    setEditingInstant(null);
    setInstantComposerOpen(false);
    setStoryProfileUid(null);
    setFindFriendsOpen(false);
    setRail("instant");
  }, [instantUid]);
  const ownStoryKey = instantUid ?? "guest";
  const myStoryGroup = groups.get(ownStoryKey) ?? null;
  const peerStoryGroups = useMemo(
    () => [...groups.values()].filter((g) => !g.isMine).sort((a, b) => b.latestMs - a.latestMs),
    [groups],
  );
  const unseenPeerGroups = useMemo(() => peerStoryGroups.filter((g) => g.hasUnseen), [peerStoryGroups]);
  const seenPeerGroups = useMemo(() => peerStoryGroups.filter((g) => !g.hasUnseen), [peerStoryGroups]);
  const activeDeck = viewingOwnerUid ? (groups.get(viewingOwnerUid)?.items ?? []) : [];

  const openStoryGroup = (grp: UserStoryGroup) => {
    tapFeedback();
    unlockBeatAudio();
    const firstUnseen = grp.items.findIndex((x) => !isSeen(x.id));
    setViewingInitialIdx(firstUnseen >= 0 ? firstUnseen : 0);
    setViewingOwnerUid(grp.uid);
  };
  const [resumeCp, setResumeCp] = useState<WorkoutCheckpoint | null>(() => readWorkoutCheckpoint());
  const resumeWorkout = useMemo(
    () =>
      resumeCp
        ? ([...savedWorkouts, ...CURATED_WORKOUTS].find((w) => w.id === resumeCp.workout.id) ??
          resumeCp.workout)
        : null,
    [resumeCp, savedWorkouts],
  );

  const analytics = useMemo(
    () => computeAnalytics(logs, profile),
    [logs, profile],
  );

  const lastSession = new Date(logs[0]?.completedAt ?? 0).getTime();
  const justTrained = Date.now() >= lastSession && Date.now() - lastSession < 3600000;
  const biometrics = useMemo(() => computeBiometrics(logs), [logs]);

  /**
   * Real unlocked-badge count, computed from the same function the Hub
   * uses. The progress-tracker logs live in their own storage key rather
   * than in props, so they are read here; a corrupt entry degrades to an
   * empty list instead of taking the dashboard down with it.
   */
  const unlockedCount = useMemo(() => {
    let progressLogs: ProgressLog[] = [];
    try {
      progressLogs = JSON.parse(
        localStorage.getItem("kinetic_progress_tracker_logs") || "[]",
      );
    } catch {
      /* unreadable — treat as no progress logs */
    }
    return computeUnlockedAchievements(
      profile,
      logs,
      progressLogs,
      _favorites.length,
    ).size;
  }, [profile, logs, _favorites.length]);

  /* ---------------- milestones ---------------- */

  const [milestone, setMilestone] = useState<Milestone | null>(null);
  const [shareCard, setShareCard] = useState<FlexCardData | null>(null);

  // Runs when the numbers change, not on every render. `detectNewMilestone`
  // writes what it has shown to storage, so it reports each milestone once
  // and a re-render never re-fires the celebration.
  useEffect(() => {
    const found = detectNewMilestone({
      currentStreak: analytics.currentStreak,
      unlockedBadges: unlockedCount,
    });
    if (found) {
      setMilestone(found);
      celebrateFeedback();
    }
  }, [analytics.currentStreak, unlockedCount]);

  const filteredCurated = useMemo(() => {
    const q = deferredSearchQuery.toLowerCase();
    return CURATED_WORKOUTS.filter((w) => {
      const matchesSearch =
        !q ||
        w.workoutTitle.toLowerCase().includes(q) ||
        w.workoutDescription.toLowerCase().includes(q) ||
        w.targetArea.toLowerCase().includes(q);

      if (!matchesSearch) return false;
      if (!matchesCategory(w, activeCategory)) return false;

      if (activeCoach && CURATED_COACH_MEDIA[w.id]?.coach !== activeCoach) {
        return false;
      }
      return true;
    });
  }, [deferredSearchQuery, activeCategory, activeCoach]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const filteredSaved = useMemo(() => {
    const q = deferredSearchQuery.toLowerCase();
    const seen = new Set<string>();
    const seenContent = new Set<string>();
    const deduplicated = savedWorkouts.filter((w) => {
      if (seen.has(w.id)) return false;
      seen.add(w.id);

      // Deduplicate identical procedural routines with identical title, duration, and exercise length
      const contentKey = `${w.workoutTitle}_${w.totalDurationMinutes}_${w.exercises?.length || 0}`.toLowerCase();
      if (seenContent.has(contentKey)) return false;
      seenContent.add(contentKey);

      return true;
    });

    return deduplicated.filter((w) => {
      const matchesSearch =
        !q ||
        w.workoutTitle.toLowerCase().includes(q) ||
        w.workoutDescription.toLowerCase().includes(q) ||
        w.targetArea.toLowerCase().includes(q);

      if (!matchesSearch) return false;
      return matchesCategory(w, activeCategory);
    });
  }, [deferredSearchQuery, activeCategory, savedWorkouts]);

  /** The session the hero offers. Most recent AI routine, else the first
   *  curated one — never an empty CTA. */
  const featured: Workout | undefined = savedWorkouts[0] ?? CURATED_WORKOUTS[0];

  return (
    <motion.div
      variants={staggerParent}
      initial="initial"
      animate="animate"
      className="space-y-4 pb-10 lg:space-y-5"
      id="dashboard-view"
    >
      {/* ============================= HEADER ========================= */}
      <motion.header
        variants={staggerChild}
        className="flex items-center justify-between gap-4"
      >
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="font-display text-[28px] font-bold leading-tight tracking-tight text-ink">{t("today.title")}</h1>
          <p className="text-sm font-medium text-ink-2">{new Date().toLocaleDateString(document.documentElement.lang, {
            weekday: "short", day: "numeric", month: "short",
          })}</p>
        </div>
        {analytics.currentStreak > 0 && (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-graphite px-3 py-2 text-xs font-semibold tabular-nums text-ink">
            <Flame className="h-4 w-4 text-amber-500" />{analytics.currentStreak}d streak
          </span>
        )}
      </motion.header>

      {resumeCp && resumeWorkout && (
        <motion.div
          variants={staggerChild}
          className="flex items-center justify-between gap-3 rounded-2xl border border-volt/35 bg-volt/10 px-4 py-3"
        >
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-volt">In-progress session</p>
            <p className="text-sm font-bold leading-snug text-ink">{resumeCp.workout.workoutTitle}</p>
            <p className="font-numeric text-xs text-ink-2 tabular-nums">
              Exercise {resumeCp.currentExerciseIndex + 1} · Set {resumeCp.currentSet}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                tapFeedback();
                onSelectWorkout(resumeWorkout, resumeCp);
              }}
              className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-volt px-3.5 text-xs font-bold text-void transition active:scale-[0.98]"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Resume
            </button>
            <button
              type="button"
              aria-label="Discard paused session"
              onClick={() => {
                tapFeedback();
                clearWorkoutCheckpoint();
                setResumeCp(null);
              }}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-carbon text-ink-2 transition hover:text-ink"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </motion.div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.12fr_1fr] lg:gap-5">
        <div className="min-w-0 space-y-3">
          <motion.div variants={staggerChild}>
            <TodayCard
              logs={logs}
              profile={profile}
              onStartPlan={onSelectWorkout}
              onStartWorkout={() => { if (featured) onSelectWorkout(featured); else onNavigate("ai-generator"); }}
              onOpenArena={() => onNavigate("beast-duels")}
              onSignIn={onOpenAuth ?? onOpenSettings}
            />
          </motion.div>
          {justTrained && <BonusCooldownCard recent/>}
          <motion.div variants={staggerChild}><MusicCard /></motion.div>
        </div>
        <div className="grid min-w-0 gap-4 lg:grid-rows-[auto_1fr]">
          <motion.div variants={staggerChild} className="grid grid-cols-4 gap-1.5 rounded-[22px] border border-line bg-carbon p-1.5 lg:py-4">
            {[
              { label: "Build", icon: Dumbbell, onClick: () => onNavigate("workout-builder") },
              { label: "Form", icon: Scan, onClick: () => (onOpenFormScanner ? onOpenFormScanner() : onNavigate("exercise-library")) },
              { label: "Programs", icon: CalendarDays, onClick: () => onNavigate("programs") },
              { label: "Exercises", icon: Compass, onClick: () => onNavigate("exercise-library") },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <motion.button
                  key={item.label}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={SPRING_SNAP}
                  onClick={() => {
                    tapFeedback();
                    item.onClick();
                  }}
                  className="flex min-h-[64px] cursor-pointer flex-col items-center justify-center gap-1.5 min-w-0 rounded-2xl px-0.5 py-2.5 text-center transition-colors hover:bg-graphite active:bg-graphite"
                >
                  <Icon className="h-5 w-5 text-cyan" strokeWidth={1.75} />
                  <span className="text-[11px] font-semibold leading-none text-ink">
                    {item.label}
                  </span>
                </motion.button>
              );
            })}
          </motion.div>

          <motion.div variants={staggerChild} className="grid grid-cols-2 items-stretch gap-3">
            <button
              type="button"
              onClick={() => {
                tapFeedback();
                setShowBiometricsDrawer(true);
              }}
              className="flex h-full w-full flex-col justify-between rounded-[24px] border border-line bg-carbon p-4 text-left transition hover:border-line-strong active:scale-[0.98]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold tracking-tight text-ink">
                  Readiness
                </span>
                <HeartPulse className="h-4 w-4 text-volt" strokeWidth={1.5} />
              </div>
              <div className="my-2.5">
                <p
                  className={`font-numeric text-2xl font-bold leading-none tabular-nums ${
                    biometrics.recoveryScore >= 80
                      ? "text-emerald"
                      : biometrics.recoveryScore >= 60
                      ? "text-gold"
                      : "text-ember"
                  }`}
                >
                  {biometrics.recoveryScore}%
                </p>
                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-void">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      biometrics.recoveryScore >= 80
                        ? "bg-emerald"
                        : biometrics.recoveryScore >= 60
                        ? "bg-gold"
                        : "bg-ember"
                    }`}
                    style={{ width: `${biometrics.recoveryScore}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span
                  className={`font-semibold ${
                    logs.length === 0
                      ? "text-ink-2"
                      : biometrics.recoveryScore >= 80
                      ? "text-emerald"
                      : biometrics.recoveryScore >= 60
                      ? "text-gold"
                      : "text-ember"
                  }`}
                >
                  {logs.length === 0 ? "Baseline" : biometrics.recoveryScore >= 80 ? "Peak" : biometrics.recoveryScore >= 60 ? "Steady" : "Rest"}
                </span>
                <span className="font-semibold text-cyan">Recap →</span>
              </div>
            </button>

            <HydrationTrackerCard />
          </motion.div>
        </div>
      </div>
      {/* Dismissible Streak Milestone Banner */}
      <AnimatePresence>
        {milestone && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className="flex items-center gap-2 rounded-2xl border border-line bg-carbon p-3"
            role="status"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-volt/15 text-volt">
              <Trophy className="h-5 w-5" strokeWidth={1.5} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold leading-snug text-ink">
                {milestone.title}
              </p>
              <p className="text-[11px] leading-snug text-ink-3">{milestone.detail}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                tapFeedback();
                setShareCard(
                  milestone.kind === "streak"
                    ? streakCard({
                        days: analytics.currentStreak,
                        best: analytics.bestStreak,
                        sessions: analytics.totalSessions,
                      })
                    : milestoneCard({
                        name: milestone.title,
                        detail: "Unlocked",
                        unlocked: milestone.value,
                        total: ACHIEVEMENTS.length,
                      }),
                );
                setMilestone(null);
              }}
              className="min-h-11 shrink-0 rounded-full bg-volt px-3.5 py-1.5 text-[11px] font-bold text-void transition active:scale-[0.98]"
            >
              Share
            </button>
            <button
              type="button"
              onClick={() => setMilestone(null)}
              aria-label="Dismiss"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-3 hover:text-ink"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div variants={staggerChild} className="w-full">
        {!justTrained && <BonusCooldownCard/>}
      </motion.div>

      <motion.div variants={staggerChild} className="w-full rounded-[24px] border border-line bg-carbon p-3.5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center rounded-2xl bg-graphite p-1" role="group" aria-label="Updates">
            {(["instant", "story"] as const).map(k => (
              <button key={k} type="button" aria-pressed={rail === k}
                onClick={() => { tapFeedback(); setRail(k); setViewingOwnerUid(null); }}
                className={`min-h-10 rounded-xl px-3 text-xs font-bold transition-colors ${rail === k ? "bg-carbon text-ink shadow-sm" : "text-ink-3 hover:text-ink"}`}>
                {k === "instant" ? "Instants" : "Stories"}
              </button>
            ))}
          </div>
          <span className="text-[11px] font-semibold text-ink-2">
            {rail === "instant" ? "Friends · 6h" : "Profile · 24h"}
          </span>
        </div>
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => {
              tapFeedback();
              setEditingInstant(null);
              setInstantComposerOpen(true);
            }}
            aria-label={rail === "instant" ? "Add Instant" : "Add Story"}
            className="group flex shrink-0 cursor-pointer flex-col items-center gap-1.5 transition-transform active:scale-[0.98]"
          >
            <div className="relative flex h-14 w-14 items-center justify-center rounded-full border-2 border-dashed border-volt/60 bg-volt/10 text-volt transition-colors group-hover:bg-volt/15">
              <Plus className="h-5 w-5" strokeWidth={1.5} />
            </div>
            <span className="max-w-[60px] truncate text-[11px] font-semibold text-volt">
              Add
            </span>
          </button>

          {(myStoryGroup || unseenPeerGroups.length > 0 || seenPeerGroups.length > 0 || (rail === "instant" && myIdentity.signedIn && friendCount === 0)) && (
            <div className="no-scrollbar flex min-w-16 gap-3 overflow-x-auto pb-1 pr-1">
              {[
                ...(myStoryGroup ? [myStoryGroup] : []),
                ...unseenPeerGroups,
                ...seenPeerGroups,
              ].map((grp) => {
                const latest = grp.items[grp.items.length - 1];
                const label = grp.isMine ? "You" : grp.name;
                return (
                  <button
                    key={grp.uid}
                    type="button"
                    aria-label={`View ${grp.isMine ? "your" : grp.name + "’s"} ${rail === "instant" ? "Instants" : "Stories"}`}
                    onClick={() => openStoryGroup(grp)}
                    className={`group flex shrink-0 cursor-pointer flex-col items-center gap-1 transition-transform active:scale-[0.98] ${
                      !grp.isMine && !grp.hasUnseen ? "opacity-75" : ""
                    }`}
                  >
                    <div
                      className={`relative h-14 w-14 rounded-full p-[2.5px] ${
                        grp.hasUnseen
                          ? "bg-gradient-to-tr from-[#2563EB] via-[#06B6D4] to-[#10B981]"
                          : "bg-[var(--story-seen)]"
                      }`}
                    >
                      <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full border-2 border-carbon bg-graphite">
                        <span className="text-xs font-bold tracking-wider text-ink">
                          {(grp.name || "A").trim().slice(0, 1).toUpperCase()}
                        </span>
                        {latest.photo ? (
                          <img src={latest.photo} alt={label} onError={(e) => { e.currentTarget.style.display = "none"; }} className="absolute inset-0 h-full w-full object-cover" />
                        ) : grp.avatar ? (
                          <img src={grp.avatar} alt={label} onError={(e) => { e.currentTarget.style.display = "none"; }} className="absolute inset-0 h-full w-full object-cover" />
                        ) : null}
                      </div>
                      {latest.musicTrack && (
                        <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-carbon bg-volt text-void">
                          <Music className="h-2.5 w-2.5" />
                        </span>
                      )}
                    </div>
                    <span className={`max-w-[78px] truncate text-[11px] font-medium ${grp.hasUnseen ? "text-ink font-semibold" : "text-ink-3"}`}>
                      {grp.isMine && latest.syncError ? "Retry" : grp.isMine && latest.synced !== true ? "Saving…" : label}
                    </span>
                    {latest.musicTrack && (
                      <span className="flex max-w-[78px] items-center gap-0.5 truncate text-[9px] font-medium text-ink-3">
                        <Music className="h-2.5 w-2.5 shrink-0 text-volt" />
                        <span className="truncate">{latest.musicTrack.split(" - ")[0]}</span>
                      </span>
                    )}
                  </button>
                );
              })}

              {rail === "instant" && myIdentity.signedIn && friendCount === 0 && (
                <button
                  type="button"
                  onClick={() => { tapFeedback(); setFindFriendsOpen(true); }}
                  className="group flex shrink-0 cursor-pointer flex-col items-center gap-1.5 transition-transform active:scale-[0.98]"
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-full border border-dashed border-line-strong bg-graphite text-ink-2 group-hover:text-ink">
                    <UserPlus className="h-5 w-5" strokeWidth={1.5} />
                  </div>
                  <span className="max-w-[72px] truncate text-[11px] font-medium text-ink-2">
                    Friends
                  </span>
                </button>
              )}
            </div>
          )}
          {!myStoryGroup && !peerStoryGroups.length && (
            <p className="my-auto min-w-0 flex-1 pb-3 text-xs leading-relaxed text-ink-2">
              {rail === "instant" ? "Share a moment with friends who follow you back." : "Add a photo or a thought to your profile."}
            </p>
          )}
        </div>
        {lastSyncError && (
          <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/12 px-3 py-1.5 text-[11px] text-ink">
            <span role="status" className="min-w-0 flex-1">{lastSyncError}</span>
            <button
              type="button"
              onClick={clearSyncError}
              className="shrink-0 font-bold text-ink-2 hover:text-ink"
            >
              Dismiss
            </button>
          </div>
        )}
      </motion.div>

      {/* ============================ WORKOUTS LIBRARY ========================== */}
      <motion.section variants={staggerChild} className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex rounded-2xl border border-line bg-carbon p-1">
            <button
              type="button"
              onClick={() => { tapFeedback(); setWorkoutLibTab("curated"); }}
              className={`min-h-[44px] rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                workoutLibTab === "curated" ? "bg-volt text-void" : "text-ink-2 hover:text-ink"
              }`}
            >
              For you
            </button>
            <button
              type="button"
              onClick={() => { tapFeedback(); setWorkoutLibTab("custom"); }}
              className={`font-numeric min-h-[44px] rounded-xl px-3 py-1.5 text-xs font-semibold tabular-nums transition ${
                workoutLibTab === "custom" ? "bg-volt text-void" : "text-ink-2 hover:text-ink"
              }`}
            >
              {filteredSaved.length > 0 ? `Saved (${filteredSaved.length})` : "Saved"}
            </button>
          </div>

          <button
            type="button"
            onClick={() => { tapFeedback(); onNavigate("ai-generator"); }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-line bg-carbon px-3 text-xs font-semibold text-volt transition hover:border-volt/40 active:scale-[0.98]"
          >
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Create</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" strokeWidth={1.5} />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search workouts…"
              aria-label="Search workouts"
              className="h-11 w-full rounded-2xl border border-line bg-graphite pl-10 pr-4 text-sm text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-volt"
            />
          </div>
          {workoutLibTab === "curated" && (
            <button
              type="button"
              onClick={() => { tapFeedback(); setCoachFilterOpen((o) => !o); }}
              aria-expanded={coachFilterOpen || Boolean(activeCoach)}
              className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-2xl border px-3.5 text-xs font-semibold transition active:scale-[0.98] ${
                activeCoach || coachFilterOpen
                  ? "border-volt/40 bg-carbon text-volt"
                  : "border-line bg-carbon text-ink-2 hover:text-ink"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{activeCoach ? activeCoach.replace(/^Coach\s+/i, "") : "Coach"}</span>
            </button>
          )}
        </div>

        <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pr-8 [mask-image:linear-gradient(to_right,black_0%,black_88%,transparent_100%)]">
          {CATEGORIES.map(({ label, icon }) => (
            <Chip
              key={label}
              label={label}
              icon={icon}
              active={activeCategory === label}
              layoutGroup="dash-category"
              onClick={() => {
                tapFeedback();
                setActiveCategory(label);
              }}
            />
          ))}
        </div>

        {workoutLibTab === "curated" ? (
          <>
            {(coachFilterOpen || activeCoach) && (
              <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pr-8 [mask-image:linear-gradient(to_right,black_0%,black_88%,transparent_100%)]">
                <button
                  type="button"
                  onClick={() => { tapFeedback(); setActiveCoach(null); }}
                  className={`min-h-[34px] shrink-0 rounded-full px-3 text-[11px] font-semibold transition ${
                    !activeCoach ? "bg-graphite text-ink ring-1 ring-volt/40" : "border border-line bg-carbon text-ink-3 hover:text-ink"
                  }`}
                >
                  All Coaches
                </button>
                {CERTIFIED_COACHES.map((c) => {
                  const isSelected = activeCoach === c.name;
                  return (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => { tapFeedback(); setActiveCoach(isSelected ? null : c.name); }}
                      className={`min-h-[34px] shrink-0 rounded-full px-3 text-[11px] font-semibold transition ${
                        isSelected ? "bg-graphite text-ink ring-1 ring-volt/40" : "border border-line bg-carbon text-ink-3 hover:text-ink"
                      }`}
                    >
                      {c.name.replace(/^Coach\s+/i, "")}
                    </button>
                  );
                })}
              </div>
            )}

            {filteredCurated.length === 0 ? (
              <div className="space-y-2 rounded-2xl border border-dashed border-line bg-carbon p-6 text-center text-xs text-ink-3">
                <p>No routines match that combination.</p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {activeCoach && (
                    <button
                      type="button"
                      onClick={() => setActiveCoach(null)}
                      className="rounded-full border border-line bg-graphite px-3 py-1 font-semibold text-volt"
                    >
                      Clear coach filter
                    </button>
                  )}
                  {(activeCategory !== "All" || searchQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCategory("All");
                        setSearchQuery("");
                      }}
                      className="rounded-full border border-line bg-graphite px-3 py-1 font-semibold text-ink"
                    >
                      Show all muscles
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3">
                {filteredCurated.map((w) => (
                  <WorkoutCard key={w.id} workout={w} onSelect={onSelectWorkout} />
                ))}
              </div>
            )}
          </>
        ) : filteredSaved.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-carbon p-6 text-center">
            <p className="text-xs font-medium text-ink-2">
              {searchQuery ? "No matching custom workouts." : "No saved custom routines yet."}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => { tapFeedback(); onNavigate("ai-generator"); }}
                className="min-h-[40px] rounded-xl bg-volt px-4 text-xs font-semibold text-void active:scale-[0.98]"
              >
                AI Routine
              </button>
              <button
                type="button"
                onClick={() => { tapFeedback(); onNavigate("workout-builder"); }}
                className="min-h-[40px] rounded-xl border border-line bg-graphite px-4 text-xs font-semibold text-ink active:scale-[0.98]"
              >
                Builder
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {filteredSaved.map((w) => (
              <WorkoutCard key={w.id} workout={w} onSelect={onSelectWorkout} onEdit={onEditWorkout} onDelete={onDeleteWorkout} />
            ))}
          </div>
        )}
      </motion.section>

      {/* ===================== QUIET FOOTER UTILITY ROW ===================== */}
      <motion.div variants={staggerChild} className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => { tapFeedback(); onNavigate("premium-hub"); }}
          className="flex min-h-[48px] items-center justify-between rounded-2xl border border-line bg-carbon px-4 py-3 text-left transition hover:border-line-strong active:scale-[0.98]"
        >
          <span className="flex items-center gap-2 text-xs font-semibold text-ink">
            <Trophy className="h-4 w-4 text-volt" strokeWidth={1.5} />
            Hub & Badges
          </span>
          <ArrowUpRight className="h-3.5 w-3.5 text-ink-3" strokeWidth={1.5} />
        </button>

        <button
          type="button"
          onClick={() => { tapFeedback(); onNavigate("progress-tracker"); }}
          className="flex min-h-[48px] items-center justify-between rounded-2xl border border-line bg-carbon px-4 py-3 text-left transition hover:border-line-strong active:scale-[0.98]"
        >
          <span className="flex items-center gap-2 text-xs font-semibold text-ink">
            <BarChart3 className="h-4 w-4 text-volt" strokeWidth={1.5} />
            Progress & PRs
          </span>
          <ArrowUpRight className="h-3.5 w-3.5 text-ink-3" strokeWidth={1.5} />
        </button>
      </motion.div>

      {/* Biometric Readiness & Weekly Recap Drawer */}
      <Drawer
        open={showBiometricsDrawer}
        onClose={() => setShowBiometricsDrawer(false)}
        title="Readiness & Insights"
      >
        <div className="space-y-6">
          <BiometricRecoveryHub
            logs={logs}
            profile={profile}
            onNavigateToWorkout={() => {
              setShowBiometricsDrawer(false);
              if (featured) onSelectWorkout(featured);
              else onNavigate("ai-generator");
            }}
          />
          <DashboardInsights
            logs={logs}
            onGoToRecovery={() => {}}
          />
        </div>
      </Drawer>

      {instantComposerOpen && <InstantComposerModal
        open={instantComposerOpen}
        initial={editingInstant}
        defaultKind={rail}
        accountPublic={myIdentity.profile?.accountPublic === true}
        pulseSuggestion={{
          label: analytics.currentStreak > 0
            ? `${analytics.currentStreak}d streak · ${biometrics.recoveryScore}% ready`
            : `${biometrics.recoveryScore}% ready${featured ? ` · ${featured.workoutTitle}` : ""}`,
          workoutId: featured?.id,
        }}
        onClose={() => { setInstantComposerOpen(false); setEditingInstant(null); }}
        onSave={(data) => {
          setRail(data.kind ?? rail);
          if (editingInstant) {
            updateInstant(editingInstant.id, data);
          } else {
            addInstant(data);
          }
          setInstantComposerOpen(false);
          setEditingInstant(null);
        }}
      />}

      {!!activeDeck.length && <InstantViewerModal
        instant={activeDeck[0] ?? null}
        frames={activeDeck}
        initialIndex={viewingInitialIdx}
        currentUid={instantUid}
        accountPublic={myIdentity.profile?.accountPublic === true}
        onClose={() => setViewingOwnerUid(null)}
        onMarkViewed={markInstantViewed}
        onRetrySync={retryInstantSync}
        onOpenProfile={(u) => setStoryProfileUid(u)}
        onAddFrame={() => {
          setViewingOwnerUid(null);
          setEditingInstant(null);
          setInstantComposerOpen(true);
        }}
        onRunWorkout={(wid) => {
          const w = [...savedWorkouts, ...CURATED_WORKOUTS].find((x) => x.id === wid);
          if (w) onSelectWorkout(w);
        }}
        onEdit={(inst) => {
          setViewingOwnerUid(null);
          setEditingInstant(inst);
          setInstantComposerOpen(true);
        }}
        onDelete={removeInstant}
      />}

      {storyProfileUid && (
        <PublicProfileSheet uid={storyProfileUid} onClose={() => setStoryProfileUid(null)} />
      )}

      {findFriendsOpen && (
        <PeopleSearch
          onClose={() => setFindFriendsOpen(false)}
          onOpenProfile={(u) => { setFindFriendsOpen(false); setStoryProfileUid(u); }}
          onPickReel={() => { setFindFriendsOpen(false); goToScreen("reels"); }}
        />
      )}



      {shareCard && (
        <FlexCardSheet
          data={shareCard}
          shareText={
            shareCard.kind === "streak"
              ? `${analytics.currentStreak}-day streak`
              : "Milestone unlocked"
          }
          onClose={() => setShareCard(null)}
        />
      )}
    </motion.div>
  );
}

const Dashboard = React.memo(DashboardInner);
export default Dashboard;

