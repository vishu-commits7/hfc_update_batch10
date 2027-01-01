import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  type Timestamp,
} from "firebase/firestore";
import {
  ArrowLeft,
  Check,
  Flame,
  Lock,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useBlocked } from "../safety/blocks";
import { DEMO } from "../../core/demo";
import { db } from "../../core/firebase";
import { tapFeedback, successFeedback } from "../../core/haptics";
import Avatar from "../../shared/ui/Avatar";
import { EmptyAction, EmptyState, ErrorState, SkeletonRows } from "../../shared/ui/StateViews";
import {
  subscribeToFeed,
  toggleLike,
  type CommunityPost,
} from "./community";
import { friendlySocialError } from "./social";
import { useFollowEdges, useMyIdentity } from "./useSocial";
import FriendsTab from "./FriendsTab";
import { InstantViewerModal } from "../reels/InstantEntry";
import { useRetainProfileStories, useUserInstants, type UserInstant } from "../reels/instantsStore";

const CrewView = lazy(() => import("../arena/CrewView"));

interface CommunityHubProps {
  onBack?: () => void;
  onOpenArena?: () => void;
  onSignIn?: () => void;
  onOpenMessages?: () => void;
}

type PulseKind = "text" | "rep_drop" | "focus_pact" | "vibe_check";

interface Squad {
  id: string;
  name: string;
  tag: string;
  members: number;
  rules: string[];
  joined: boolean;
  isCustom?: boolean;
}

interface CommunityMsg {
  id: string;
  uid?: string;
  channelId: string; // "lobby" or squad.id (demo mode)
  authorName: string;
  authorHandle: string;
  authorAvatar: string | null;
  kind: PulseKind;
  text: string;
  photoUrl?: string;
  createdAt: string;
  // Viral Rep-Drop fields
  exercise?: string;
  reps?: number;
  combos?: number;
  matchedByMe?: boolean;
  // Focus Pact fields
  minutes?: number;
  lockedIn?: number;
  lockedByMe?: boolean;
  // Vibe Check fields (demo interactive / tagged in cloud)
  vibes?: Record<string, number>;
  myVibe?: string;
}

type CloudPost = CommunityPost & {
  hidden?: boolean;
  authorHandle?: string;
  kind?: PulseKind;
  exercise?: string;
  reps?: number;
  minutes?: number;
};

const SQUADS_KEY = "ap_community_squads_v1";
const MSGS_KEY = "ap_community_msgs_v1";

const DEFAULT_SQUADS: Squad[] = [
  {
    id: "sq_5am",
    name: "5AM Iron Club",
    tag: "Consistency",
    members: 142,
    rules: [
      "Log or drop a Rep-Drop before 8 AM.",
      "Zero excuses, encourage every member.",
      "Keep chat fitness-focused & respectful.",
    ],
    joined: true,
  },
  {
    id: "sq_cali",
    name: "Calisthenics Lab",
    tag: "Bodyweight",
    members: 98,
    rules: [
      "Share clean form tips, no ego lifting.",
      "Match at least 1 Rep-Drop per day.",
      "No spam or external promo links.",
    ],
    joined: false,
  },
  {
    id: "sq_shred",
    name: "Fat Loss Sprint",
    tag: "HIIT & Steps",
    members: 215,
    rules: [
      "Post daily step count or 5-min reset.",
      "Support beginners with zero judgment.",
    ],
    joined: false,
  },
];

const DEFAULT_MSGS: CommunityMsg[] = [
  {
    id: "m1",
    channelId: "lobby",
    authorName: "Marcus Vance",
    authorHandle: "@iron_marcus",
    authorAvatar: null,
    kind: "rep_drop",
    text: "Just knocked out a clean set between meetings — who's matching me?",
    exercise: "Push-ups",
    reps: 25,
    combos: 7,
    createdAt: "2m ago",
  },
  {
    id: "m2",
    channelId: "lobby",
    authorName: "Chloe",
    authorHandle: "@chloe_fit",
    authorAvatar: null,
    kind: "focus_pact",
    text: "Starting a 15-min Core & Mobility Pact right now. Lock in with me!",
    minutes: 15,
    lockedIn: 4,
    createdAt: "6m ago",
  },
  {
    id: "m3",
    channelId: "lobby",
    authorName: "Viktor",
    authorHandle: "@viktor_beast",
    authorAvatar: null,
    kind: "vibe_check",
    text: "Mid-week check-in: where is your energy at today?",
    vibes: { "Beast Mode": 12, Sore: 5, "Need Push": 4, "Rest Day": 3 },
    createdAt: "14m ago",
  },
  {
    id: "m4",
    channelId: "sq_5am",
    authorName: "Elena",
    authorHandle: "@elena_moves",
    authorAvatar: null,
    kind: "rep_drop",
    text: "Morning warm-up done! Drop your first set below.",
    exercise: "Bodyweight Squats",
    reps: 30,
    combos: 5,
    createdAt: "18m ago",
  },
];

function loadState<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function formatTimeAgo(ts: Timestamp | null | undefined): string {
  if (!ts || typeof ts.toMillis !== "function") return "Just now";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts.toMillis()) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export default function CommunityHub(props: CommunityHubProps) {
  const me = useMyIdentity();
  if (!DEMO && !me.uid) return (
    <EmptyState icon={<Users className="h-6 w-6" />} title="Join your Tribe"
      body="Sign in for the feed, friends and private messages."
      action={props.onSignIn && <EmptyAction label="Sign in" onClick={props.onSignIn} />} />
  );
  return <Tribe key={me.uid} {...props} />;
}

function Tribe({ onBack, onOpenArena, onOpenMessages, onSignIn }: CommunityHubProps) {
  const me = useMyIdentity();
  const isCloud = !DEMO && Boolean(me.uid);
  const { uid: instantUid, getStoryRingState, getStoriesForUser, markInstantViewed, removeInstant, retryInstantSync } = useUserInstants();
  const [viewingStories, setViewingStories] = useState<UserInstant[] | null>(null);

  const edges = useFollowEdges();
  const blocked = useBlocked();
  const pendingFriendCount = useMemo(
    () =>
      [...edges.incoming].filter(([id, status]) => status === "pending" && !blocked.has(id)).length,
    [edges, blocked],
  );
  const [tab, setTab] = useState<"lobby" | "friends" | "squads">("lobby");
  const [activeChannel, setActiveChannel] = useState<string>("lobby");

  // Local examples are only available in the explicit demo.
  const [squads, setSquads] = useState<Squad[]>(() => DEMO ? loadState("demo:" + SQUADS_KEY, DEFAULT_SQUADS) : []);
  const [demoMsgs, setDemoMsgs] = useState<CommunityMsg[]>(() => DEMO ? loadState("demo:" + MSGS_KEY, [...DEFAULT_MSGS].reverse()) : []);

  // Real Firestore cloud state (signed-in production users)
  const [cloudPosts, setCloudPosts] = useState<CloudPost[] | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [feedRetry, setFeedRetry] = useState(0);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const feed = useRef<HTMLDivElement>(null);
  const nearEnd = useRef(true);
  const [showLatest, setShowLatest] = useState(false);

  const [draft, setDraft] = useState("");
  const [composerMode, setComposerMode] = useState<PulseKind>("text");
  const [pulseMenuOpen, setPulseMenuOpen] = useState(false);
  const [repExercise, setRepExercise] = useState("Push-ups");
  const [repCount, setRepCount] = useState(20);
  const [pactMinutes, setPactMinutes] = useState(15);

  // Demo Create Squad & Rules Gate modals
  const [createOpen, setCreateOpen] = useState(false);
  const [sqName, setSqName] = useState("");
  const [sqTag, setSqTag] = useState("Consistency");
  const [sqRulesRaw, setSqRulesRaw] = useState("Show up daily\nRespect every athlete\nNo spam");
  const [rulesGateSquad, setRulesGateSquad] = useState<Squad | null>(null);


  const messageInputRef = useRef<HTMLInputElement>(null);

  // Sync real-time Firestore community feed when signed in
  useEffect(() => {
    if (!isCloud) return;
    setCloudError(null);
    const unsub = subscribeToFeed(
      (posts) => {
        setCloudPosts(posts as CloudPost[]);
        setCloudError(null);
      },
      35,
      (err) => setCloudError(friendlySocialError(err))
    );
    return unsub;
  }, [isCloud, feedRetry]);

  useEffect(() => {
    if (!DEMO) return;
    try { localStorage.setItem("demo:" + SQUADS_KEY, JSON.stringify(squads)); } catch { /* ignore */ }
  }, [squads, isCloud]);

  useEffect(() => {
    if (!DEMO) return;
    try { localStorage.setItem("demo:" + MSGS_KEY, JSON.stringify(demoMsgs)); } catch { /* ignore */ }
  }, [demoMsgs, isCloud]);

  const currentSquad = useMemo(
    () => (isCloud ? null : squads.find((s) => s.id === activeChannel) || null),
    [squads, activeChannel, isCloud]
  );

  const channelMsgs: CommunityMsg[] = useMemo(() => {
    if (!isCloud) {
      return demoMsgs.filter((m) => m.channelId === activeChannel);
    }
    if (!cloudPosts) return [];
    const uid = me.uid || "";
    // Chronological order (oldest -> newest) so the bottom composer reads like live chat
    return [...cloudPosts].reverse().filter(p => !blocked.has(p.uid) && !p.hidden).map((p) => {
      const liked = Array.isArray(p.likedBy) && uid ? p.likedBy.includes(uid) : false;
      const likes = typeof p.likeCount === "number" ? p.likeCount : 0;
      const kind: PulseKind =
        p.kind === "rep_drop" || p.kind === "focus_pact" || p.kind === "vibe_check" ? p.kind : "text";
      return {
        id: p.id,
        uid: p.uid,
        channelId: "lobby",
        authorName: p.displayName || "Athlete",
        authorHandle: p.authorHandle || "",
        authorAvatar: p.avatarUrl ?? null,
        kind,
        text: p.caption || "",
        photoUrl: p.photoUrl && p.photoUrl.startsWith("data:image") ? p.photoUrl : undefined,
        createdAt: formatTimeAgo(p.createdAt),
        exercise: p.exercise || "Push-ups",
        reps: p.reps || 20,
        combos: Math.max(1, likes + 1),
        matchedByMe: liked,
        minutes: p.minutes || 15,
        lockedIn: Math.max(1, likes + 1),
        lockedByMe: liked,
      };
    });
  }, [isCloud, demoMsgs, activeChannel, cloudPosts, me.uid, blocked]);
  useRetainProfileStories(tab === "lobby" ? channelMsgs.slice(-10).map(m => m.uid || "") : [], instantUid, 10);
  const lastPost = channelMsgs.at(-1)?.id;
  const scrollToLatest = () => {
    const node = feed.current;
    if (node) node.scrollTop = node.scrollHeight;
    nearEnd.current = true;
    setShowLatest(false);
  };
  React.useLayoutEffect(() => { scrollToLatest(); }, [activeChannel, tab]);
  React.useLayoutEffect(() => {
    if (nearEnd.current) scrollToLatest();
    else if (lastPost) setShowLatest(true);
  }, [lastPost]);

  const sendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanText = draft.trim();
    if (!cleanText && composerMode === "text") return;
    void tapFeedback();

    const finalText =
      cleanText ||
      (composerMode === "rep_drop"
        ? `Just completed ${repCount} ${repExercise} — tap Match to keep the combo alive!`
        : composerMode === "focus_pact"
        ? `Locking in for ${pactMinutes} mins. Join the pact!`
        : "Squad vibe check — drop your energy below!");

    if (isCloud && me.uid) {
      setPending(n => n + 1);
      setDraft("");
      setComposerMode("text");
      setPulseMenuOpen(false);
      nearEnd.current = true;
      setCloudError(null);
      try {
        await addDoc(collection(db, "posts"), {
          uid: me.uid,
          displayName: me.name || "Athlete",
          authorHandle: me.handle ? `@${me.handle}` : "",
          avatarUrl: me.avatar || null,
          photoUrl: "",
          kind: composerMode,
          caption: finalText,
          ...(composerMode === "rep_drop" ? { exercise: repExercise, reps: repCount } : {}),
          ...(composerMode === "focus_pact" ? { minutes: pactMinutes } : {}),
          createdAt: serverTimestamp(),
          likeCount: 0,
          likedBy: [],
        });
      } catch (err) {
        setFailed(prev => [...prev, finalText]);
        setCloudError(friendlySocialError(err));
      } finally {
        setPending(n => Math.max(0, n - 1));
      }
      return;
    }

    if (!DEMO) return;
    nearEnd.current = true;
    setPulseMenuOpen(false);
    const newMsg: CommunityMsg = {
      id: `m_${Date.now()}`,
      channelId: activeChannel,
      authorName: me.name || "Athlete",
      authorHandle: me.handle ? `@${me.handle}` : "@athlete",
      authorAvatar: me.avatar,
      kind: composerMode,
      text: finalText,
      createdAt: "Just now",
      ...(composerMode === "rep_drop" ? { exercise: repExercise, reps: repCount, combos: 1, matchedByMe: true } : {}),
      ...(composerMode === "focus_pact" ? { minutes: pactMinutes, lockedIn: 1, lockedByMe: true } : {}),
      ...(composerMode === "vibe_check"
        ? { vibes: { "Beast Mode": 1, Sore: 0, "Need Push": 0, "Rest Day": 0 }, myVibe: "Beast Mode" }
        : {}),
    };

    setDemoMsgs((prev) => [...prev, newMsg]);
    setDraft("");
    setComposerMode("text");
  };

  const handleDeleteCloudPost = async (postId: string) => {
    if (!isCloud || !me.uid) return;
    void tapFeedback();
    try {
      await deleteDoc(doc(db, "posts", postId));
    } catch (err) {
      setCloudError(friendlySocialError(err));
    }
  };

  const toggleMatchRep = (id: string) => {
    void successFeedback();
    if (isCloud && me.uid) {
      const target = channelMsgs.find((m) => m.id === id);
      void toggleLike(id, me.uid, Boolean(target?.matchedByMe)).catch((err) =>
        setCloudError(friendlySocialError(err))
      );
      return;
    }
    setDemoMsgs((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;
        const next = !m.matchedByMe;
        return {
          ...m,
          matchedByMe: next,
          combos: Math.max(0, (m.combos || 0) + (next ? 1 : -1)),
        };
      })
    );
  };

  const toggleLockIn = (id: string) => {
    void successFeedback();
    if (isCloud && me.uid) {
      const target = channelMsgs.find((m) => m.id === id);
      void toggleLike(id, me.uid, Boolean(target?.lockedByMe)).catch((err) =>
        setCloudError(friendlySocialError(err))
      );
      return;
    }
    setDemoMsgs((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;
        const next = !m.lockedByMe;
        return {
          ...m,
          lockedByMe: next,
          lockedIn: Math.max(0, (m.lockedIn || 0) + (next ? 1 : -1)),
        };
      })
    );
  };

  const pickVibe = (id: string, vibeKey: string) => {
    void tapFeedback();
    setDemoMsgs((prev) =>
      prev.map((m) => {
        if (m.id !== id || !m.vibes) return m;
        const nextVibes = { ...m.vibes };
        if (m.myVibe && nextVibes[m.myVibe] !== undefined) {
          nextVibes[m.myVibe] = Math.max(0, nextVibes[m.myVibe] - 1);
        }
        nextVibes[vibeKey] = (nextVibes[vibeKey] || 0) + 1;
        return { ...m, vibes: nextVibes, myVibe: vibeKey };
      })
    );
  };

  const openSquad = (sq: Squad) => {
    void tapFeedback();
    if (!sq.joined) {
      setRulesGateSquad(sq);
      return;
    }
    setActiveChannel(sq.id);
    setTab("lobby");
  };

  const acceptRulesAndJoin = (sq: Squad) => {
    void successFeedback();
    setSquads((prev) =>
      prev.map((s) => (s.id === sq.id ? { ...s, joined: true, members: s.members + 1 } : s))
    );
    setRulesGateSquad(null);
    setActiveChannel(sq.id);
    setTab("lobby");
  };

  const handleCreateSquad = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sqName.trim();
    if (!cleanName) return;
    void successFeedback();
    const rules = sqRulesRaw
      .split("\n")
      .map((r) => r.trim())
      .filter(Boolean)
      .slice(0, 6);

    const newSquad: Squad = {
      id: `sq_${Date.now()}`,
      name: cleanName,
      tag: sqTag.trim() || "Squad",
      members: 1,
      rules: rules.length ? rules : ["Train consistently and respect everyone."],
      joined: true,
      isCustom: true,
    };

    setSquads((prev) => [newSquad, ...prev]);
    setDemoMsgs((prev) => [
      ...prev,
      {
        id: `m_${Date.now()}`,
        channelId: newSquad.id,
        authorName: me.name || "Host",
        authorHandle: me.handle ? `@${me.handle}` : "@host",
        authorAvatar: me.avatar,
        kind: "rep_drop",
        text: `Welcome to ${newSquad.name}! Drop your first set to kick off the combo.`,
        exercise: "Push-ups",
        reps: 15,
        combos: 1,
        matchedByMe: true,
        createdAt: "Just now",
      },
    ]);
    setSqName("");
    setCreateOpen(false);
    setActiveChannel(newSquad.id);
    setTab("lobby");
  };

  return (
    <div
      className="no-scrollbar mx-auto flex min-h-[320px] w-full max-w-md flex-col overflow-x-hidden text-ink animate-fade-in"
      style={{ height: "calc(100dvh - var(--safe-t, 0px) - max(var(--safe-b, 0px), 16px) - 166px)" }}
    >
      {/* Minimal Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={() => { void tapFeedback(); onBack(); }}
              aria-label="Back"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-carbon text-ink-2 transition active:scale-[0.98]"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="font-display truncate text-2xl font-bold tracking-tight text-ink">
              {currentSquad ? `# ${currentSquad.name}` : "Tribe"}
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
        {onOpenMessages && <button type="button" onClick={onOpenMessages} aria-label="Messages"
          className="flex min-h-11 items-center gap-2 rounded-full border border-line bg-carbon px-3.5 text-xs font-bold text-ink active:scale-95">
          <MessageSquare className="h-4 w-4 text-volt" /> Messages
        </button>}
        {!isCloud && (
          <button
            type="button"
            onClick={() => {
              void tapFeedback();
              setCreateOpen(true);
            }}
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full bg-volt px-3 text-xs font-semibold text-void transition active:scale-[0.98]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="max-[355px]:sr-only">New squad</span>
          </button>
        )}
        </div>
      </div>
      {DEMO && <p className="mb-2 px-1 text-[11px] text-ink-3">Demo · Only on this device</p>}

      {/* Top Mode Switcher: Feed / Friends / Squads */}
      <div className="mb-3 grid shrink-0 grid-cols-3 gap-1 rounded-2xl border border-line bg-carbon p-1">
        <button
          type="button"
          onClick={() => { void tapFeedback(); setTab("lobby"); }}
          className={`flex min-h-[44px] items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold transition-transform active:scale-[0.98] ${
            tab === "lobby" ? "bg-volt text-void" : "text-ink-2 hover:text-ink"
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
          <span className="truncate">{currentSquad ? "Chat" : "Feed"}</span>
        </button>
        <button
          type="button"
          onClick={() => { void tapFeedback(); setTab("friends"); }}
          className={`relative flex min-h-[44px] items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold transition-transform active:scale-[0.98] ${
            tab === "friends" ? "bg-volt text-void" : "text-ink-2 hover:text-ink"
          }`}
        >
          <Users className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
          <span className="truncate">Friends</span>
          {pendingFriendCount > 0 && (
            <span className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
              {pendingFriendCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => { void tapFeedback(); setTab("squads"); }}
          className={`font-numeric flex min-h-[44px] items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold tabular-nums transition-transform active:scale-[0.98] ${
            tab === "squads" ? "bg-volt text-void" : "text-ink-2 hover:text-ink"
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
          <span className="truncate">{isCloud ? "Squads" : `Squads (${squads.length})`}</span>
        </button>
      </div>

      {tab==="friends" && onOpenArena && <button onClick={onOpenArena} className="pulse-duel-action keep-dark mb-3 flex min-h-12 shrink-0 items-center justify-between rounded-2xl px-4 text-sm font-bold">
        <span>Challenge a friend</span><span>1v1 →</span>
      </button>}
      {tab === "friends" ? (
        <FriendsTab onSignIn={onSignIn} onOpenArena={onOpenArena} />
      ) : tab === "squads" ? (
        isCloud && me.uid ? (
          <div className="no-scrollbar flex-1 overflow-x-hidden overflow-y-auto px-0.5 pb-4">
            <Suspense fallback={<SkeletonRows rows={4} />}>
              <CrewView meUid={me.uid} meName={me.name || "Athlete"} />
            </Suspense>
          </div>
        ) : (
          <div className="no-scrollbar flex-1 space-y-2.5 overflow-x-hidden overflow-y-auto px-0.5">
            {/* Quick back to Common Lobby */}
            <button
              type="button"
              onClick={() => { void tapFeedback(); setActiveChannel("lobby"); setTab("lobby"); }}
              className={`flex w-full items-center justify-between rounded-2xl border p-3.5 text-left transition active:scale-[0.99] ${
                activeChannel === "lobby"
                  ? "border-volt/50 bg-volt/10"
                  : "border-line bg-carbon"
              }`}
            >
              <div>
                <p className="text-sm font-bold text-ink"># Common Lobby</p>
                <p className="text-[11px] text-ink-3">Global chat · Rep-Drops & Pacts</p>
              </div>
              <span className="rounded-full bg-volt/15 px-2.5 py-1 text-[11px] font-bold text-volt">Open</span>
            </button>

            {squads.map((sq) => (
              <div
                key={sq.id}
                className="rounded-2xl border border-line bg-carbon p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <p className="min-w-0 break-words text-sm font-extrabold text-ink">{sq.name}</p>
                      <span className="shrink-0 rounded-full bg-graphite px-2 py-0.5 text-[10px] font-bold text-ink-2">
                        {sq.tag}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-ink-3">
                      {sq.members === 1 ? "1 member" : `${sq.members} members`} · {sq.rules.length} rules
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openSquad(sq)}
                    className={`flex min-h-11 shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold active:scale-95 ${
                      sq.joined
                        ? "bg-volt text-void"
                        : "border border-volt/50 bg-volt/10 text-volt"
                    }`}
                  >
                    {sq.joined ? "Open" : "View rules"}
                  </button>
                </div>
                <ul className="space-y-1 border-t border-line-faint pt-2 text-[11px] text-ink-3">
                  {sq.rules.slice(0, 2).map((r, idx) => (
                    <li key={idx} className="flex items-center gap-1.5 truncate">
                      <ShieldCheck className="h-3 w-3 shrink-0 text-volt" />
                      <span className="truncate">{r}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="flex min-h-0 flex-1 flex-col space-y-2">
          {/* Demo Channel Pills Bar */}
          {!isCloud && (
            <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto pr-8 pb-0.5 [mask-image:linear-gradient(to_right,black_0%,black_88%,transparent_100%)]">
              <button
                type="button"
                onClick={() => { void tapFeedback(); setActiveChannel("lobby"); }}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold ${
                  activeChannel === "lobby"
                    ? "bg-volt text-void shadow-sm"
                    : "border border-line-faint bg-carbon text-ink-2"
                }`}
              >
                # Common
              </button>
              {squads.map((sq) => (
                <button
                  key={sq.id}
                  type="button"
                  onClick={() => openSquad(sq)}
                  className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold ${
                    activeChannel === sq.id
                      ? "bg-volt text-void shadow-sm"
                      : "border border-line-faint bg-carbon text-ink-2"
                  }`}
                >
                  {!sq.joined && <Lock className="h-3 w-3 opacity-70" />}
                  <span># {sq.name}</span>
                </button>
              ))}
            </div>
          )}

          {/* Squad Rules Banner in Demo Squad */}
          {currentSquad && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-volt/25 bg-volt/5 px-3 py-2 text-[11px]">
              <span className="flex items-center gap-1.5 truncate text-ink-2">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-volt" />
                <span className="truncate">{currentSquad.rules[0]}</span>
              </span>
              <button
                type="button"
                onClick={() => setRulesGateSquad(currentSquad)}
                className="shrink-0 font-bold text-volt"
              >
                Rules
              </button>
            </div>
          )}

          {cloudError && (
            <ErrorState message={cloudError} onRetry={() => setFeedRetry((n) => n + 1)} />
          )}

          {/* Chat / Live Feed Stream */}
          <div ref={feed} onScroll={e => {
            const el = e.currentTarget;
            nearEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
            if (nearEnd.current) setShowLatest(false);
          }} className={`no-scrollbar min-h-0 flex-1 space-y-2.5 overflow-y-auto px-0.5 ${isCloud && channelMsgs.length === 0 && !cloudError ? "flex flex-col justify-center" : ""}`}>
            {isCloud && cloudPosts === null && !cloudError ? (
              <SkeletonRows rows={4} />
            ) : isCloud && channelMsgs.length === 0 && !cloudError ? (
              <EmptyState
                icon={<Users className="h-6 w-6" />}
                title="No posts yet"
                body="Start the conversation below."
                action={
                  <EmptyAction
                    label="Create First Post"
                    onClick={() => {
                      setComposerMode("text");
                      setPulseMenuOpen(false);
                      messageInputRef.current?.focus();
                    }}
                  />
                }
              />
            ) : (
              channelMsgs.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl border border-line-faint bg-carbon p-3.5 space-y-2 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {(() => {
                        const storyRing = m.uid ? getStoryRingState(m.uid) : "none";
                        const peerStories = m.uid ? getStoriesForUser(m.uid) : [];
                        return peerStories.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => { tapFeedback(); setViewingStories(peerStories); }}
                            aria-label={`View ${m.authorName}'s Story`}
                            className="shrink-0 rounded-full active:scale-95"
                          >
                            <Avatar src={m.authorAvatar} name={m.authorName} size={28} storyRing={storyRing} />
                          </button>
                        ) : (
                          <Avatar src={m.authorAvatar} name={m.authorName} size={26} />
                        );
                      })()}
                      <span className="truncate text-xs font-extrabold text-ink">{m.authorName}</span>
                      {m.authorHandle && (
                        <span className="truncate text-[10px] text-ink-3">{m.authorHandle}</span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-[11px] text-ink-3">{m.createdAt}</span>
                      {isCloud && m.uid && m.uid === me.uid && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteCloudPost(m.id)}
                          aria-label="Delete post"
                          className="text-ink-3 hover:text-crimson"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {m.photoUrl && (
                    <img
                      src={m.photoUrl}
                      alt=""
                      className="max-h-60 w-full rounded-xl object-cover"
                    />
                  )}

                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink [overflow-wrap:anywhere]">{m.text}</p>

                  {/* Rep-Drop Combo Card */}
                  {m.kind === "rep_drop" && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-line-faint bg-obsidian px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-volt flex items-center gap-1">
                          <Zap className="h-3 w-3" strokeWidth={1.9} /> Rep-Drop · {m.reps} {m.exercise}
                        </p>
                        <p className="text-xs font-semibold text-ink">
                          <Flame className="mr-1 inline h-3 w-3 text-volt" strokeWidth={1.9} />
                          {m.combos || 1}x Squad Combo
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleMatchRep(m.id)}
                        className={`shrink-0 rounded-full px-3.5 py-1.5 text-[11px] font-bold active:scale-95 ${
                          m.matchedByMe
                            ? "bg-emerald text-white"
                            : "bg-volt text-void"
                        }`}
                      >
                        {m.matchedByMe ? "Matched ✓" : "Match +1"}
                      </button>
                    </div>
                  )}

                  {/* Live Focus Pact */}
                  {m.kind === "focus_pact" && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-line-faint bg-obsidian px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-volt flex items-center gap-1">
                          <Timer className="h-3 w-3" strokeWidth={1.9} /> {m.minutes}-Min Sweat Pact
                        </p>
                        <p className="text-xs font-semibold text-ink">
                          {m.lockedIn || 1} athletes locked in
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleLockIn(m.id)}
                        className={`shrink-0 rounded-full px-3.5 py-1.5 text-[11px] font-bold active:scale-95 ${
                          m.lockedByMe
                            ? "bg-volt text-void"
                            : "border border-volt/50 text-volt"
                        }`}
                      >
                        {m.lockedByMe ? "Locked In ✓" : "Lock In"}
                      </button>
                    </div>
                  )}

                  {/* Vibe Check (Demo interactive poll) */}
                  {m.kind === "vibe_check" && m.vibes && (
                    <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                      {Object.entries(m.vibes).map(([label, count]) => {
                        const picked = m.myVibe === label;
                        return (
                          <button
                            key={label}
                            type="button"
                            onClick={() => pickVibe(m.id, label)}
                            className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition active:scale-95 ${
                              picked
                                ? "border-volt bg-volt/15 text-volt"
                                : "border-line bg-carbon text-ink-2"
                            }`}
                          >
                            <span className="truncate">{label}</span>
                            <span className="tabular-nums">{count}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
          {showLatest && <button className="min-h-10 self-center rounded-full bg-graphite px-4 text-xs font-bold text-ink" onClick={scrollToLatest}>Latest posts ↓</button>}
          {failed.length > 0 && <button type="button" disabled={!!draft}
            className="min-h-10 rounded-xl bg-rose-500/10 px-2 text-xs font-semibold text-crimson"
            onClick={() => { setDraft(failed[0]); setFailed(old => old.slice(1)); setCloudError(null); }}>
            {draft ? "Post failed. Clear your draft to restore it." : "Post failed · Restore text"}
          </button>}
          {isCloud && <p className="px-1 text-[11px] text-ink-2" role="status">
            {pending ? "Sending…" : "Visible to all signed-in members"}
          </p>}

          {/* Compact + Pulse Drop Drawer */}
          {pulseMenuOpen && (
            <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
              {([
                ["text", "Chat", MessageSquare],
                ["rep_drop", "Log reps", Zap],
                ["focus_pact", "Train together", Timer],
                ...(!isCloud ? ([["vibe_check", "Vibe Check", Sparkles]] as const) : []),
              ] as const).map(([mode, label, Icon]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    void tapFeedback();
                    setComposerMode(mode);
                    setPulseMenuOpen(false);
                  }}
                  className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                    composerMode === mode
                      ? "bg-volt text-void"
                      : "border border-line bg-carbon text-ink-2"
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{label}</span>
                </button>
              ))}
              {onOpenArena && (
                <button
                  type="button"
                  onClick={() => { void tapFeedback(); onOpenArena(); }}
                  className="pulse-duel-action keep-dark ml-auto shrink-0 rounded-full px-2.5 py-1.5 text-[11px] font-bold"
                >
                  1v1 Arena →
                </button>
              )}
            </div>
          )}

          {/* Contextual mini-controls for Rep-Drop or Focus Pact */}
          {composerMode === "rep_drop" && (
            <div className="flex items-center gap-2 rounded-xl border border-volt/30 bg-volt/5 px-3 py-2 text-xs">
              <select
                value={repExercise}
                onChange={(e) => setRepExercise(e.target.value)}
                className="rounded-lg bg-carbon px-2 py-1 text-xs font-bold text-ink outline-none"
              >
                <option>Push-ups</option>
                <option>Squats</option>
                <option>Burpees</option>
                <option>Pull-ups</option>
              </select>
              <input
                type="number"
                min={5}
                max={200}
                value={repCount}
                onChange={(e) => setRepCount(Math.max(5, Math.min(200, Number(e.target.value) || 10)))}
                className="w-16 rounded-lg bg-carbon px-2 py-1 text-center text-xs font-bold text-volt outline-none"
              />
              <span className="text-[11px] text-ink-3">reps</span>
            </div>
          )}

          {composerMode === "focus_pact" && (
            <div className="flex items-center gap-2 rounded-xl border border-volt/25 bg-volt/10 px-3 py-2 text-xs">
              <span className="text-[11px] font-semibold text-volt">Duration:</span>
              {[10, 15, 20, 30].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setPactMinutes(mins)}
                  className={`font-numeric min-h-[32px] rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums ${
                    pactMinutes === mins ? "bg-volt text-void" : "bg-carbon text-ink-2"
                  }`}
                >
                  {mins}m
                </button>
              ))}
            </div>
          )}

          {/* Message Input */}
          <form onSubmit={(e) => void sendMessage(e)} className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { void tapFeedback(); setPulseMenuOpen((o) => !o); }}
              aria-label="Post options" aria-expanded={pulseMenuOpen}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition active:scale-95 ${
                pulseMenuOpen || composerMode !== "text"
                  ? "border-volt bg-volt/15 text-volt"
                  : "border-line bg-carbon text-ink-2"
              }`}
            >
              <Plus className={`h-4 w-4 transition-transform ${pulseMenuOpen ? "rotate-45" : ""}`} />
            </button>
            <input
              ref={messageInputRef}
              maxLength={1000}
              aria-label="Tribe post"
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                composerMode === "rep_drop"
                  ? "Add a note…"
                  : composerMode === "focus_pact"
                  ? "What are you training?"
                  : "Share with Tribe…"
              }
              className="h-11 min-w-0 flex-1 rounded-full border border-line bg-carbon px-4 text-sm text-ink outline-none placeholder:text-ink-4 focus:border-volt/50 shadow-sm"
            />
            <button
              type="submit"
              disabled={!draft.trim() && composerMode === "text"}
              aria-label="Publish post"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-volt text-void shadow-sm active:scale-95 disabled:opacity-50"
            >
              <Send className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </form>
        </div>
      )}

      {/* Demo Squad Rules Gate Modal */}
      {rulesGateSquad && createPortal(
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/75 p-4 pb-6 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-sm rounded-3xl border border-line bg-carbon p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-volt" />
                <h2 className="text-base font-extrabold text-ink">{rulesGateSquad.name} Rules</h2>
              </div>
              <button
                type="button"
                onClick={() => setRulesGateSquad(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-graphite text-ink-3"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="space-y-2 rounded-2xl border border-line-faint bg-graphite/60 p-3.5 text-xs text-ink-2">
              {rulesGateSquad.rules.map((rule, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="font-bold text-volt">{i + 1}.</span>
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
            {!rulesGateSquad.joined ? (
              <button
                type="button"
                onClick={() => acceptRulesAndJoin(rulesGateSquad)}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-volt text-sm font-extrabold text-void active:scale-95"
              >
                <Check className="h-4 w-4" />
                Agree to Rules & Join Squad
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setRulesGateSquad(null)}
                className="flex h-11 w-full items-center justify-center rounded-2xl border border-line bg-graphite text-xs font-bold text-ink"
              >
                Got it
              </button>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* Demo Create Squad & Set Rules Modal */}
      {createOpen && createPortal(
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/75 p-4 pb-6 backdrop-blur-sm sm:items-center">
          <form
            onSubmit={handleCreateSquad}
            className="w-full max-w-sm rounded-3xl border border-line bg-carbon p-5 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-ink">Create Squad & Set Rules</h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-graphite text-ink-3"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-ink-3">Squad Name</label>
              <input
                type="text"
                required
                maxLength={32}
                value={sqName}
                onChange={(e) => setSqName(e.target.value)}
                placeholder="e.g., Night Owls Calisthenics"
                className="h-11 w-full rounded-xl border border-line bg-graphite px-3 text-sm text-ink outline-none focus:border-volt/50"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-ink-3">Focus Tag</label>
              <input
                type="text"
                maxLength={20}
                value={sqTag}
                onChange={(e) => setSqTag(e.target.value)}
                placeholder="Strength / HIIT / Steps"
                className="h-11 w-full rounded-xl border border-line bg-graphite px-3 text-sm text-ink outline-none focus:border-volt/50"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-ink-3">Group Rules (one per line)</label>
              <textarea
                rows={3}
                value={sqRulesRaw}
                onChange={(e) => setSqRulesRaw(e.target.value)}
                className="w-full rounded-xl border border-line bg-graphite p-3 text-xs text-ink outline-none focus:border-volt/50"
              />
            </div>
            <button
              type="submit"
              className="flex h-12 w-full items-center justify-center rounded-2xl bg-volt text-sm font-extrabold text-void active:scale-95"
            >
              Launch Squad
            </button>
          </form>
        </div>,
        document.body
      )}
      <InstantViewerModal
        instant={viewingStories?.[0] ?? null}
        frames={viewingStories ?? undefined}
        currentUid={instantUid}
        onClose={() => setViewingStories(null)}
        onMarkViewed={markInstantViewed}
        onRetrySync={retryInstantSync}
        onDelete={removeInstant}
      />
    </div>
  );
}
