import { ProfileCover, TrailRewards } from "../trails/TrailRewards";
import { useTrail } from "../trails/TrailProvider";
import { LevelRing, SceneArt } from "../../shared/BadgeArt";
import { collection, levelLook } from "../progress/collection";
import { useBonus } from "../../core/bonusAccess";
import FlexCardSheet from "../progress/FlexCardSheet";
import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Settings as SettingsIcon,
  Camera,
  Plus,
  Heart,
  Share2,
  Play,
  Flame,
  Clock,
  Dumbbell,
  TrendingUp,
  ChevronDown,
} from "lucide-react";
import type { UserProfile, WorkoutLog, ProgressLog } from "../../types";
import { achievementProgress } from "../progress/achievements";
import TrophyRoom from "../progress/TrophyRoom";
import { computeRank, computeXp } from "../progress/ranks";
import { useProgress } from "../progress/progress";
import { tapFeedback } from "../../core/haptics";
import { useMyIdentity, setMyAvatarFromFile } from "../social/useSocial";
import BiometricRecoveryHub from "../progress/BiometricRecoveryHub";
import Avatar from "../../shared/ui/Avatar";
import PublicProfileSheet from "../social/PublicProfileSheet";
import ReelCreatorStudio, { type UserReel } from "../reels/ReelCreatorStudio";
import { InstantComposerModal, InstantViewerModal } from "../reels/InstantEntry";
import { useUserInstants, type UserInstant } from "../reels/instantsStore";

interface AthleteProfileHubProps {
  favoritesCount: number;
  profile: UserProfile;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile>>;
  logs: WorkoutLog[];
  onOpenSettings: () => void;
  onEditProfile: () => void;
  onNavigateToWorkout: () => void;
}

type TabType = "history" | "biometrics" | "achievements" | "reels";

function AthleteProfileHubInner({
  favoritesCount,
  profile,
  logs,
  onOpenSettings,
  onEditProfile,
  onNavigateToWorkout,
}: AthleteProfileHubProps) {
  const [activeTab, setActiveTab] = useState<TabType>("history");
  const [reelStudioOpen, setReelStudioOpen] = useState(false);
  const [userReels, setUserReels] = useState<UserReel[]>([]);
  const identity = useMyIdentity();
  const serverProg = useProgress(identity.uid);
  const [publicOpen, setPublicOpen] = useState(false);
  const [flexShareOpen, setFlexShareOpen] = useState(false);
  const avatarUrl = identity.avatar;
  const [activePlayingReel, setActivePlayingReel] = useState<UserReel | null>(null);
  const [showProfileDetails, setShowProfileDetails] = useState(false);
  const [showRecoveryDetails, setShowRecoveryDetails] = useState(false);
  const {
    uid: instantUid,
    myStories,
    getStoryRingState,
    markInstantViewed,
    addInstant,
    updateInstant,
    removeInstant,
    retryInstantSync,
  } = useUserInstants();
  const [storyViewerOpen, setStoryViewerOpen] = useState(false);
  const [storyComposerOpen, setStoryComposerOpen] = useState(false);
  const [editingStory, setEditingStory] = useState<UserInstant | null>(null);
  const storyOwnerKey = instantUid ?? "guest";
  const myChronoStories = useMemo(
    () => [...myStories].sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0)),
    [myStories],
  );
  const ownStoryRing = getStoryRingState(storyOwnerKey);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const {pin, scene, collected} = useBonus();
  const {journal:{cover}}=useTrail();
  const milestones = useMemo(() => {
    let history: ProgressLog[] = [];
    try {
      const data = JSON.parse(localStorage.getItem("kinetic_progress_tracker_logs") || "[]");
      if (Array.isArray(data)) history = data;
    } catch { /* Leave corrupt local records out of badge calculations. */ }
    return achievementProgress({
      ...profile,
      totalWorkouts: Math.max(profile.totalWorkouts, serverProg.totalWorkouts),
      streakDays: Math.max(profile.streakDays, serverProg.streakDays),
    }, logs, history, favoritesCount);
  }, [profile, logs, favoritesCount, serverProg.totalWorkouts, serverProg.streakDays]);
  const badges = useMemo(() => collection(milestones, logs, serverProg, collected), [milestones, logs, serverProg, collected]);

  // Load user reels from localStorage (authentic only)
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("apex_user_reels") || "[]");
      if (Array.isArray(saved)) {
        const realReels = saved.filter((r: any) => !r.id?.startsWith("starter_"));
        setUserReels(realReels);
      }
    } catch {
      setUserReels([]);
    }
  }, []);

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    tapFeedback();
    try {
      // Saved on this phone AND on the public profile, so comments and other
      // people see the same photo and it survives restarts.
      await setMyAvatarFromFile(file, identity.uid);
    } catch {
      /* unreadable image: keep the previous avatar */
    }
  };

  const handleReelPublished = (newReel: UserReel) => {
    setUserReels((prev) => [newReel, ...prev]);
  };

  const hasServerXp = identity.uid && (serverProg.xp > 0 || serverProg.totalWorkouts > 0);
  const rankState = computeRank(hasServerXp ? serverProg.xp : computeXp(profile, logs.length, milestones.filter(b=>b.unlocked).length));
  const pinned = badges.find(b => b.id === pin && b.earned);
  const tabsRef = useRef<HTMLDivElement>(null);
  const displayWorkouts = identity.uid ? Math.max(serverProg.totalWorkouts, logs.length) : logs.length;
  const displayStreak = identity.uid ? Math.max(serverProg.streakDays, profile.streakDays || 0) : (profile.streakDays || 0);

  const displayName = identity.name || "Apex Athlete";
  const userHandle = identity.handle;

  const totalMinutes = useMemo(() => {
    const logged = logs.reduce((acc, l) => acc + (l.durationMinutes || 0), 0);
    return Math.max(profile.totalMinutes || 0, logged);
  }, [logs, profile.totalMinutes]);

  const totalCalories = useMemo(() => {
    const logged = logs.reduce((acc, l) => acc + (l.estimatedCaloriesBurned || 0), 0);
    return Math.max(profile.totalCaloriesBurned || 0, logged);
  }, [logs, profile.totalCaloriesBurned]);

  // Accurate BMI Calculation
  const bmiData = useMemo(() => {
    if (!profile.heightCm || !profile.weightKg) return null;
    const hM = profile.heightCm / 100;
    const bmi = +(profile.weightKg / (hM * hM)).toFixed(1);
    let category = "Normal";
    let color = "text-emerald-500";
    if (bmi < 18.5) {
      category = "Underweight";
      color = "text-blue-400";
    } else if (bmi >= 25 && bmi < 30) {
      category = "Overweight";
      color = "text-amber-500";
    } else if (bmi >= 30) {
      category = "High";
      color = "text-rose-500";
    }
    return { bmi, category, color };
  }, [profile.heightCm, profile.weightKg]);

  return (
    <div className="w-full space-y-3 pb-32 text-ink animate-fade-in">
      {/* -------------------- 1. ATHLETE PROFILE HEADER -------------------- */}
      <div className="rounded-[26px] border border-line bg-carbon p-4 shadow-sm">
        {cover!=="classic"&&<div className="-mx-4 -mt-4 mb-3"><ProfileCover/></div>}
        <div className="flex items-center justify-between gap-3">
          {/* Avatar -> View or Add 24h Story (camera photo upload moved cleanly away to avoid tap collision) */}
          <button
            type="button"
            onClick={() => {
              tapFeedback();
              if (myChronoStories.length > 0) {
                setStoryViewerOpen(true);
              } else {
                setEditingStory(null);
                setStoryComposerOpen(true);
              }
            }}
            aria-label={myChronoStories.length > 0 ? "View your Story" : "Add Story"}
            className={"relative shrink-0 rounded-full active:scale-95 transition "+(cover!=="classic"?"-mt-9 ring-4 ring-carbon":"")}
          >
            <Avatar
              src={avatarUrl}
              name={displayName}
              size={56}
              shape="circle"
              storyRing={ownStoryRing}
            />
            {myChronoStories.length === 0 && (
              <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-carbon bg-volt text-void shadow-xs">
                <Plus className="h-3 w-3" strokeWidth={2.5} />
              </span>
            )}
          </button>

          {/* Profile Name & Status */}
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h1 className="font-display text-xl font-bold leading-tight tracking-tight text-ink [overflow-wrap:anywhere]">
                {displayName}
              </h1>
            </div>
            <p className="truncate text-xs font-medium text-ink-3">@{userHandle}</p>
          </div>

          {/* Photo & Settings Triggers (separated from Story avatar ring) */}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-graphite text-ink-2 transition hover:border-line-strong hover:text-ink active:scale-[0.98]"
              title="Change Profile Photo"
              aria-label="Upload photo"
            >
              <Camera className="h-4.5 w-4.5" strokeWidth={1.5} />
            </button>
            <input
              key="profile-avatar-file"
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarChange}
              className="hidden"
            />
            <button
              onClick={() => {
                tapFeedback();
                onOpenSettings();
              }}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-graphite text-ink transition hover:border-line-strong active:scale-[0.98]"
              title="App Settings"
              aria-label="Settings"
            >
              <SettingsIcon className="h-4.5 w-4.5" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-1"><span className="text-xs font-semibold text-ink-2">{cover==="classic"?"Profile layouts":cover==="run"?"Night relay":"Harbor light"}</span><TrailRewards compact/></div>
        <button type="button" onClick={() => {
          tapFeedback();
          setActiveTab("achievements");
          tabsRef.current?.scrollIntoView({block:"start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
        }} aria-label="View trophies and rank" className="keep-dark relative mt-4 block w-full overflow-hidden rounded-[22px] p-4 text-left text-white"
          style={{background:"radial-gradient(circle at 86% 15%, #226c83 0%, transparent 47%), linear-gradient(121deg,#101e3b,#142e50)"}}>
          <SceneArt scene={scene} quiet/>
          <div className="relative flex items-center justify-between gap-1">
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-[.14em] text-[#a3f3e8]">{rankState.rank.name} rank</span>
              <p className="font-display mt-1 text-3xl font-bold tracking-tight">Level {rankState.level}</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-white/85">{rankState.xp.toLocaleString()} XP</p>
            </div>
            <LevelRing progress={rankState.levelProgress} look={pinned ?? levelLook(rankState)}/>
          </div>
          <div className="pulse-xp relative mt-3 h-3 overflow-hidden rounded-full bg-white/15">
            <div className="xp-fill h-full rounded-full bg-gradient-to-r from-[#65c8ff] to-[#7effc0]" style={{width:rankState.levelProgress * 100 + "%"}}/>
          </div>
          <div className="relative mt-2 flex items-center justify-between gap-2 text-[11px] font-semibold text-white/85">
            <span>{rankState.xpToNextLevel.toLocaleString()} XP to level {rankState.level + 1}</span>
            <span className="shrink-0 text-[#98f4e2]">Trophies →</span>
          </div>
        </button>
        <div className="flex items-center justify-between gap-1 text-xs">
          <span className="font-semibold text-ink-2">Arena rating {serverProg.rating || 1000} · {serverProg.arenaWins || 0} wins</span>
          <button type="button" onClick={() => { tapFeedback(); setShowProfileDetails(v => !v); }} aria-expanded={showProfileDetails}
            className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-ink">
            Details <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showProfileDetails ? "rotate-180" : ""}`} />
          </button>
        </div>

        {showProfileDetails && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-graphite px-3 py-2 text-xs text-ink-2">
            <span>{profile.fitnessLevel || "Beginner"}</span>
            <span>·</span>
            <span>{profile.goal || "General Health"}</span>
          </div>
        )}

        {/* Action Buttons Strip */}
        <div className="grid auto-cols-fr grid-flow-col gap-2">
          <button
            onClick={() => {
              tapFeedback();
              onEditProfile();
            }}
            className="min-h-11 rounded-xl bg-volt px-1 text-center text-xs font-bold text-void transition hover:border-line-strong active:scale-[0.98]"
          >
            Edit profile
          </button>
          {identity.signedIn && (
            <button
              onClick={() => {
                tapFeedback();
                setPublicOpen(true);
              }}
              className="flex min-h-11 items-center justify-center rounded-xl border border-line bg-graphite px-1 text-xs font-semibold text-ink-2 transition hover:border-line-strong hover:text-ink active:scale-[0.98]"
            >
              Public
            </button>
          )}
          <button
            onClick={() => {
              tapFeedback();
              setFlexShareOpen(true);
            }}
            className="flex min-h-11 items-center justify-center gap-1 rounded-xl border border-line bg-graphite px-1 text-xs font-semibold text-ink-2 transition hover:border-line-strong hover:text-ink active:scale-[0.98]"
            title="Share Profile Card"
          >
            <Share2 className="h-4 w-4" strokeWidth={1.5} />
            <span>Share</span>
          </button>
        </div>
      </div>

      {/* -------------------- 2. ATHLETIC TELEMETRY TILES -------------------- */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl border border-line bg-carbon px-3.5 py-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Workouts</span>
            <Dumbbell className="h-3.5 w-3.5 text-volt" strokeWidth={1.5} />
          </div>
          <p className="font-numeric mt-1 text-xl font-bold tabular-nums text-ink">{displayWorkouts}</p>
        </div>

        <div className="rounded-2xl border border-line bg-carbon px-3.5 py-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Streak</span>
            <Flame className="h-3.5 w-3.5 text-volt" strokeWidth={1.5} />
          </div>
          <p className="font-numeric mt-1 text-xl font-bold tabular-nums text-ink">{displayStreak}d</p>
        </div>

        <div className="rounded-2xl border border-line bg-carbon px-3.5 py-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Time</span>
            <Clock className="h-3.5 w-3.5 text-volt" strokeWidth={1.5} />
          </div>
          <p className="font-numeric mt-1 text-xl font-bold tabular-nums text-ink">
            {totalMinutes === 0 && displayWorkouts > 0 ? "—" : `${totalMinutes}m`}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-carbon px-3.5 py-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Burned</span>
            <TrendingUp className="h-3.5 w-3.5 text-volt" strokeWidth={1.5} />
          </div>
          <p className="font-numeric mt-1 text-xl font-bold tabular-nums text-ink">
            {totalCalories === 0 && displayWorkouts > 0 ? "—" : `${totalCalories} kcal`}
          </p>
        </div>
      </div>

      {/* -------------------- 3. SEGMENTED NAVIGATION PILLS -------------------- */}
      <div
        ref={tabsRef}
        className="sticky z-20 grid grid-cols-4 gap-0.5 rounded-2xl border border-line bg-carbon p-1 shadow-sm"
        style={{top:"calc(var(--safe-t) + 62px)", scrollMarginTop:"calc(var(--safe-t) + 66px)"}}
      >
        <button
          onClick={() => {
            tapFeedback();
            setActiveTab("history");
          }}
          className={`flex min-h-11 min-w-0 items-center justify-center rounded-xl px-0.5 py-1.5 text-[clamp(10px,3vw,12px)] font-semibold transition active:scale-[0.98] ${
            activeTab === "history"
              ? "bg-volt text-void shadow-xs"
              : "text-ink-2 hover:text-ink"
          }`}
        >
          <span>Workouts</span>
        </button>

        <button
          onClick={() => {
            tapFeedback();
            setActiveTab("biometrics");
          }}
          className={`flex min-h-11 min-w-0 items-center justify-center rounded-xl px-0.5 py-1.5 text-[clamp(10px,3vw,12px)] font-semibold transition active:scale-[0.98] ${
            activeTab === "biometrics"
              ? "bg-volt text-void shadow-xs"
              : "text-ink-2 hover:text-ink"
          }`}
        >
          <span>Stats</span>
        </button>

        <button
          onClick={() => {
            tapFeedback();
            setActiveTab("achievements");
          }}
          className={`flex min-h-11 min-w-0 items-center justify-center rounded-xl px-0.5 py-1.5 text-[clamp(10px,3vw,12px)] font-semibold transition active:scale-[0.98] ${
            activeTab === "achievements"
              ? "bg-volt text-void shadow-xs"
              : "text-ink-2 hover:text-ink"
          }`}
        >
          <span>Trophies</span>
        </button>

        <button
          onClick={() => {
            tapFeedback();
            setActiveTab("reels");
          }}
          className={`flex min-h-11 min-w-0 items-center justify-center rounded-xl px-0.5 py-1.5 text-[clamp(10px,3vw,12px)] font-semibold transition active:scale-[0.98] ${
            activeTab === "reels"
              ? "bg-volt text-void shadow-xs"
              : "text-ink-2 hover:text-ink"
          }`}
        >
          <span>Posts</span>
        </button>
      </div>

      {/* -------------------- 4. TAB CONTENTS -------------------- */}

      {/* Tab: Workout History */}
      {activeTab === "history" && (
        <div className="space-y-3">
          {logs.length === 0 ? (
            <div className="rounded-2xl border border-line bg-carbon px-4 py-5 text-center space-y-2.5">
              <h3 className="text-sm font-bold text-ink">
                {displayWorkouts > 0 ? `${displayWorkouts} Cloud Sessions` : "No workouts yet"}
              </h3>
              <button
                onClick={() => {
                  tapFeedback();
                  onNavigateToWorkout();
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-volt px-5 py-2.5 text-xs font-bold text-void active:scale-95 transition min-h-[42px]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Start workout</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-ink-3">
                  Completed Sessions
                </h3>
                <span className="text-xs font-semibold text-ink-3">
                  {logs.length} logged
                </span>
              </div>

              {logs
                .slice()
                .reverse()
                .map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between p-4 rounded-2xl border border-line bg-carbon hover:border-line-strong transition"
                  >
                    <div>
                      <h4 className="text-sm font-bold text-ink">
                        {log.workoutTitle}
                      </h4>
                      <p className="text-xs text-ink-3 mt-1">
                        {new Date(log.completedAt).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}{" "}
                        · {log.durationMinutes} min · {log.exercisesCompleted} exercises
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-bold tabular-nums text-ink block">
                        {log.estimatedCaloriesBurned} kcal
                      </span>
                      <span className="text-xs font-medium text-ink-3">
                        {log.feeling || "Completed"}
                      </span>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Tab: Biometrics & Readiness */}
      {activeTab === "biometrics" && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-line bg-carbon p-3.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Height</span>
              <p className="font-numeric mt-1 text-lg font-bold tabular-nums text-ink">
                {profile.heightCm ? `${profile.heightCm} cm` : "—"}
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-carbon p-3.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Weight</span>
              <p className="font-numeric mt-1 text-lg font-bold tabular-nums text-ink">
                {profile.weightKg ? `${profile.weightKg} kg` : "—"}
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-carbon p-3.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">BMI</span>
              <p className="font-numeric mt-1 text-lg font-bold tabular-nums text-ink">
                {bmiData?.bmi || "—"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => { tapFeedback(); setShowRecoveryDetails((v) => !v); }}
            aria-expanded={showRecoveryDetails}
            className="flex w-full items-center justify-between rounded-2xl border border-line bg-carbon px-4 py-3 text-left text-xs font-bold text-ink"
          >
            <span>Recovery &amp; Strain Details</span>
            <ChevronDown className={`h-4 w-4 text-ink-2 transition-transform ${showRecoveryDetails ? "rotate-180" : ""}`} />
          </button>

          {showRecoveryDetails && <BiometricRecoveryHub logs={logs} profile={profile} />}
        </div>
      )}

      {/* Tab: Trophies, rank & achievements */}
      {activeTab === "achievements" && (
        <TrophyRoom state={rankState} badges={badges} />
      )}

      {/* Tab: Posts & Media */}
      {activeTab === "reels" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-3">
              Athlete Posts
            </h3>
            <button
              onClick={() => {
                tapFeedback();
                setReelStudioOpen(true);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-volt"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Post</span>
            </button>
          </div>

          {userReels.length === 0 ? (
            <div className="rounded-2xl border border-line bg-carbon p-6 text-center space-y-2.5">
              <h3 className="text-sm font-bold text-ink">No posts yet</h3>
              <button
                onClick={() => setReelStudioOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-volt px-4 py-2.5 text-xs font-bold text-void active:scale-95 transition min-h-[42px]"
              >
                <Plus className="h-4 w-4" />
                <span>Create post</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {userReels.map((reel) => (
                <div
                  key={reel.id}
                  onClick={() => {
                    tapFeedback();
                    setActivePlayingReel(reel);
                  }}
                  className="group relative aspect-square overflow-hidden bg-carbon cursor-pointer rounded-xl border border-line"
                >
                  {reel.type === "video" ? (
                    <video
                      src={reel.mediaUrl}
                      preload="metadata"
                      muted
                      playsInline
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <img
                      src={reel.mediaUrl}
                      alt=""
                      className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex flex-col justify-end p-2">
                    <span className="flex items-center gap-1 text-ink text-xs font-bold">
                      <Heart className="h-3 w-3 fill-current text-rose-500" />
                      <span>{reel.likes}</span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Reel Player Modal */}
      {activePlayingReel && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/90 p-4 animate-fade-in">
          <div className="relative w-full max-w-[360px] aspect-[9/16] rounded-2xl overflow-hidden bg-void border border-line shadow-2xl flex flex-col justify-between">
            {activePlayingReel.type === "video" ? (
              <video
                src={activePlayingReel.mediaUrl}
                autoPlay
                loop
                playsInline
                className="h-full w-full object-cover"
              />
            ) : (
              <img
                src={activePlayingReel.mediaUrl}
                alt=""
                className="h-full w-full object-cover"
              />
            )}
            <div className="absolute top-0 inset-x-0 p-4 bg-gradient-to-b from-black/80 to-transparent flex items-center justify-between text-white">
              <span className="text-xs font-bold text-ink">@{userHandle}</span>
              <button
                onClick={() => setActivePlayingReel(null)}
                className="h-8 w-8 rounded-full bg-black/60 flex items-center justify-center text-white"
              >
                ✕
              </button>
            </div>
            <div className="absolute bottom-0 inset-x-0 p-4 bg-gradient-to-t from-black/90 to-transparent text-white space-y-1">
              <p className="text-xs font-medium leading-relaxed">
                {activePlayingReel.caption}
              </p>
              <div className="flex items-center justify-between text-xs text-ink-3">
                <span>{activePlayingReel.musicTrack || "Apex Training"}</span>
                <span className="text-rose-400 font-bold flex items-center gap-1">
                  <Heart className="h-3 w-3 fill-current" /> {activePlayingReel.likes}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reel Creator Studio Modal */}
      {reelStudioOpen && (
        <ReelCreatorStudio
          onClose={() => setReelStudioOpen(false)}
          onReelPublished={handleReelPublished}
        />
      )}
      {publicOpen && identity.uid && <PublicProfileSheet uid={identity.uid} readOnly onClose={() => setPublicOpen(false)} />}
      <InstantComposerModal
        open={storyComposerOpen}
        initial={editingStory}
        defaultKind="story"
        accountPublic={identity.profile?.accountPublic === true}
        pulseSuggestion={{
          label: `${displayStreak}d streak · ${displayWorkouts} workouts`,
          workoutId: logs[0]?.workoutId,
        }}
        onClose={() => { setStoryComposerOpen(false); setEditingStory(null); }}
        onSave={(data) => {
          if (editingStory) updateInstant(editingStory.id, data);
          else addInstant(data);
          setStoryComposerOpen(false);
          setEditingStory(null);
        }}
      />
      <InstantViewerModal
        instant={storyViewerOpen ? (myChronoStories[0] ?? null) : null}
        frames={storyViewerOpen ? myChronoStories : undefined}
        currentUid={instantUid}
        accountPublic={identity.profile?.accountPublic === true}
        onClose={() => setStoryViewerOpen(false)}
        onMarkViewed={markInstantViewed}
        onRetrySync={retryInstantSync}
        onAddFrame={() => {
          setStoryViewerOpen(false);
          setEditingStory(null);
          setStoryComposerOpen(true);
        }}
        onEdit={(inst) => {
          setStoryViewerOpen(false);
          setEditingStory(inst);
          setStoryComposerOpen(true);
        }}
        onDelete={removeInstant}
      />
      {flexShareOpen && (
        <FlexCardSheet
          onClose={() => setFlexShareOpen(false)}
          shareText={`Training with Apex Pulse — ${rankState.rank.name} Level ${rankState.level}, ${displayWorkouts} workouts completed.`}
          data={{
            kind: "milestone",
            source: "level",
            eyebrow: "Athlete profile",
            value: String(rankState.level),
            unit: "level",
            title: `${rankState.rank.name} · ${displayWorkouts} sessions`,
            progress: rankState.progress,
            stats: [
              { label: "Streak", value: `${displayStreak}d` },
              { label: "Arena", value: String(serverProg.rating || 1000) },
              { label: "Minutes", value: String(totalMinutes) },
            ],
          }}
        />
      )}
    </div>
  );
}

const AthleteProfileHub = React.memo(AthleteProfileHubInner);
export default AthleteProfileHub;
