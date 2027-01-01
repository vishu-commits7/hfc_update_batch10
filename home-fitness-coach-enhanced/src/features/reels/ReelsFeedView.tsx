import { shareContent } from "../../core/nativeBridge";
import { useState, useEffect, useRef, useMemo, memo, useCallback } from "react";
import { createPortal } from "react-dom";
import { useBackClose } from "../../core/backStack";
import {
  Film, Heart, Share2, Camera, MessageCircle, Music, Swords, CheckCircle2, Eye, Search, Loader2, RotateCcw, Flag, Volume2, VolumeX, Play, Pause, X, Check, MoreVertical, Zap, Plus, Bookmark, Link2, EyeOff, VolumeOff, Pencil, Trash2,
} from "lucide-react";
import { APP_MUSIC_TRACKS, startBeatLoop, unlockBeatAudio } from "./musicTracks";
import { useUserInstants, type UserInstant, type UserStoryGroup } from "./instantsStore";
import { InstantComposerModal, InstantViewerModal } from "./InstantEntry";
import ReelCreatorStudio from "./ReelCreatorStudio";
import ReelCommentsDrawer from "./ReelCommentsDrawer";
import CreatorProfileModal from "./CreatorProfileModal";
import FriendsAndChatHub from "../social/FriendsAndChatHub";
import PeopleSearch from "../social/PeopleSearch";
import PublicProfileSheet from "../social/PublicProfileSheet";
import Avatar from "../../shared/ui/Avatar";
import {
  getAllFeedReels, getCreatorById, getFollowingCreatorIds, toggleFollowCreator, isReelLiked, toggleLikeReel,
  type Creator,
} from "./socialFeed";
import { subscribeMyReelLike, setReelLike, recordReelView, requestFollow, cancelFollow } from "../social/social";
import ReportSheet, { type ReportTarget } from "../safety/ReportSheet";
import { useBlocked } from "../safety/blocks";
import { subscribeReelFeed, subscribeTrendingReels, loadReelMedia, releaseReelMedia, deleteReel, updateReelCaption, type SharedReel } from "./reelsStore";
import { Caption, TagFeed } from "./ReelExtras";
import { EmptyState, EmptyAction, SkeletonRows } from "../../shared/ui/StateViews";
import { useProfiles } from "../social/useProfiles";
import { useMyIdentity, useFollowEdges } from "../social/useSocial";
import { challengeUser } from "../arena/challenge";
import { tapFeedback } from "../../core/haptics";

interface ReelsFeedViewProps {
  onOpenStoryReel?: (index: number) => void;
  onOpenArena?: (roomCode?: string | null) => void;
  onSignIn?: () => void;
}

/* 1x1 transparent image: stops Android WebView from drawing its grey "play" glyph over a loading <video>. */
const BLANK_POSTER = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

/** Sound on or off for the whole feed, like Instagram: one tap on any reel switches it for every reel. */
let feedSound = false;
const soundSubs = new Set<(on: boolean) => void>();
function setFeedSound(on: boolean) { feedSound = on; soundSubs.forEach(f => f(on)); }
function useFeedSound(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(feedSound);
  useEffect(() => { soundSubs.add(setOn); return () => { soundSubs.delete(setOn); }; }, []);
  return [on, setFeedSound];
}

function ReelVideo({
  src,
  loader,
  thumb,
  onDoubleTapLike,
}: {
  src?: string;
  loader?: () => Promise<string>;
  thumb?: string;
  onDoubleTapLike?: () => void;
}) {
  const [sound] = useFeedSound();
  const [paused, setPaused] = useState(false);
  const progressRef = useRef<HTMLDivElement>(null);
  const [flash, setFlash] = useState<"play" | "pause" | null>(null);
  const [heartBurst, setHeartBurst] = useState<{ id: number; x: number; y: number } | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastTapRef = useRef<number>(0);
  const tapTimerRef = useRef<number | null>(null);
  const [active, setActive] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [resolved, setResolved] = useState<string | null>(null);
  const [isLandscape, setIsLandscape] = useState(false);

  useEffect(() => {
    if (!loader || !active) return;
    let alive = true, owned: string | undefined;
    loader().then(u => {
      if (!alive) return releaseReelMedia(u);
      owned = u; setResolved(u);
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; releaseReelMedia(owned); };
  }, [active, attempt, loader]);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    // Only the reel you are looking at holds a decoder; others are unmounted.
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.intersectionRatio >= 0.51) {
          setActive(true);
        } else {
          videoRef.current?.pause();
          if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
          setResolved(null);
          setActive(false);
          setReady(false);
          setPaused(false);
          setFlash(null);
        }
      },
      { threshold: [0, 0.51] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const url = useMemo(() => (src ? encodeURI(src) : resolved || ""), [src, resolved]);
  useEffect(() => { if (videoRef.current) videoRef.current.muted = !sound; }, [sound, ready]);
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 550); return () => clearTimeout(t); }, [flash]);
  useEffect(() => { if (!heartBurst) return; const t = setTimeout(() => setHeartBurst(null), 650); return () => clearTimeout(t); }, [heartBurst]);
  useEffect(() => () => { if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current); }, []);

  const playVisible = (v: HTMLVideoElement) => {
    if (document.hidden || !active || v !== videoRef.current) return;
    void v.play().catch(() => {
      if (v === videoRef.current && !document.hidden && v.paused) setPaused(true);
    });
  };
  useEffect(() => {
    if (!active) return;
    const sync = () => {
      const v = videoRef.current;
      if (!v) return;
      if (document.hidden) v.pause();
      else if (!paused) playVisible(v);
    };
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [active, paused]);

  const togglePlay = () => {
    if (failed) return;
    void tapFeedback();
    const v = videoRef.current;
    if (paused) {
      if (v) {
        v.muted = !sound;
        playVisible(v);
      }
      setPaused(false);
      setFlash("play");
    } else {
      v?.pause();
      setPaused(true);
      setFlash("pause");
    }
  };

  const handleSurfaceTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const now = Date.now();
    if (now - lastTapRef.current < 240) {
      lastTapRef.current = 0;
      if (tapTimerRef.current) {
        window.clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      setHeartBurst({
        id: now,
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
      void tapFeedback();
      onDoubleTapLike?.();
      return;
    }
    lastTapRef.current = now;
    if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    tapTimerRef.current = window.setTimeout(() => {
      tapTimerRef.current = null;
      togglePlay();
    }, 240);
  };

  return (
    <div
      ref={hostRef}
      className="absolute inset-0 overflow-hidden bg-[#09090B]"
      onClick={handleSurfaceTap}
      role="button"
      aria-label={paused ? "Play reel" : "Pause reel"}
    >
      {/* the reel's own still, softened, while the video loads: the screen is never an empty box */}
      {thumb && !ready && <img loading="lazy" decoding="async" src={thumb} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover blur-md" />}
      {active && !failed && url && (
        <video
          key={attempt}
          ref={videoRef}
          src={url}
          poster={BLANK_POSTER}
          loop
          muted={!sound}
          playsInline
          preload="auto"
          disablePictureInPicture
          disableRemotePlayback
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.videoWidth > 0 && v.videoHeight > 0) {
              setIsLandscape(v.videoWidth > v.videoHeight);
            }
          }}
          onLoadedData={() => {
            setReady(true);
            const v = videoRef.current;
            if (v) {
              v.muted = !sound;
              if (!paused) playVisible(v);
            }
          }}
          onPlaying={() => setReady(true)}
          onTimeUpdate={() => {
            const v = videoRef.current;
            if (v && v.duration > 0 && progressRef.current)
              progressRef.current.style.transform = "scaleX(" + Math.min(1, v.currentTime / v.duration) + ")";
          }}
          onError={() => setFailed(true)}
          className={`absolute inset-0 h-full w-full transition-opacity duration-300 ${isLandscape ? "object-contain" : "object-cover"} ${ready ? "opacity-100" : "opacity-0"}`}
        />
      )}
      {active && !ready && !failed && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Loader2 className="h-7 w-7 animate-spin text-white/70" />
        </div>
      )}
      {paused && ready && !failed && (
        <span className="pointer-events-none absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
          <Play className="ml-1 h-7 w-7 fill-current" />
        </span>
      )}
      {!paused && flash === "play" && (
        <span className="pointer-events-none absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white animate-fade-in">
          <Pause className="h-7 w-7 fill-current" />
        </span>
      )}
      {heartBurst && (
        <span
          key={heartBurst.id}
          className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 text-rose-500 drop-shadow-[0_4px_18px_rgba(244,63,94,0.75)] animate-ping"
          style={{ left: heartBurst.x, top: heartBurst.y }}
        >
          <Heart className="h-16 w-16 fill-current" />
        </span>
      )}
      {ready && !failed && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 h-[2px] bg-white/15">
          <div ref={progressRef} className="h-full origin-left bg-white/80 transition-transform duration-150" style={{ transform: "scaleX(0)" }} />
        </div>
      )}
      {failed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
          <p className="text-sm font-semibold text-ink-2">Video couldn't load</p>
          <button
            onClick={(e) => { e.stopPropagation(); setFailed(false); setReady(false); setResolved(null); setAttempt(a => a + 1); }}
            className="flex items-center gap-1.5 rounded-full bg-graphite px-4 py-2 text-xs font-bold text-ink active:scale-95"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      )}
    </div>
  );
}

interface CardReel {
  id: string;
  type: "video" | "photo";
  mediaUrl: string;
  thumbnailUrl?: string;
  caption: string;
  badges?: never;
  badge: string;
  musicTrack: string;
  publishedDate?: string;
  views?: string;
  remote?: SharedReel;
}

const SAVED_REELS_KEY = "ap_saved_reels_v1";
const HIDDEN_REELS_KEY = "ap_hidden_reels_v1";
const MUTED_AUTHORS_KEY = "ap_muted_authors_v1";

function readIdSet(key: string): Set<string> {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "[]");
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch {
    return new Set();
  }
}
function writeIdSet(key: string, set: Set<string>) {
  try { localStorage.setItem(key, JSON.stringify([...set].slice(0, 200))); } catch { /* ignore */ }
}

const FEED_CATEGORIES = [
  ["all", "All"],
  ["saved", "Saved"],
  ["workout", "Workouts"],
  ["form", "Form"],
  ["pr", "PRs"],
  ["mobility", "Mobility"],
] as const;
type FeedCategory = (typeof FEED_CATEGORIES)[number][0];

const ReelCard = memo(function ReelCard({
  reel, creator, mine, activeTrack, saved = false, isMutedAuthor = false,
  onToggleSave, onHideReel, onToggleMuteAuthor, onRepostToStory, onCaptionEdited, onCopyLink,
  onOpenMusic, onOpenComments, onOpenCreator, onOpenMyProfile, onChallenge, onOpenUser, onChallengeUser, onDeleted, onTag,
}: {
  onTag?: (tag: string) => void;
  reel: CardReel;
  creator?: Creator;
  mine?: boolean;
  activeTrack?: string | null;
  saved?: boolean;
  isMutedAuthor?: boolean;
  onToggleSave?: (id: string) => void;
  onHideReel?: (id: string) => void;
  onToggleMuteAuthor?: (authorUid: string) => void;
  onRepostToStory?: (caption: string) => void;
  onCaptionEdited?: (id: string, next: string) => void;
  onCopyLink?: (reel: CardReel) => void;
  onOpenMusic?: () => void;
  commentsVersion: number;
  onOpenComments: (id: string) => void;
  onOpenCreator: (c: Creator) => void;
  onOpenMyProfile: () => void;
  onChallenge: () => void;
  onOpenUser?: (uid: string) => void;
  onChallengeUser?: (uid: string) => void;
  onDeleted?: () => void;
}) {
  const me = useMyIdentity();
  const edgesCard = useFollowEdges();
  const ownerUid = reel.remote?.ownerUid;
  const ownerProfiles = useProfiles(ownerUid ? [ownerUid] : []);
  const ownerProfile = ownerUid ? ownerProfiles.get(ownerUid) : null;
  const followState = ownerUid ? edgesCard.outgoing.get(ownerUid) : undefined;
  const isMineRemote = !!ownerUid && ownerUid === me.uid;
  const media = reel.remote;
  const loadMedia = useCallback(() => loadReelMedia(media!), [media?.id, media?.mediaPath, media?.mediaUrl, media?.audience, me.uid]);
  const [sound, setSound] = useFeedSound();
  const [liked, setLiked] = useState(() => isReelLiked(reel.id));
  const [likeCount, setLikeCount] = useState(() => (reel.remote ? reel.remote.likeCount : isReelLiked(reel.id) ? 1 : 0));
  const commentCount = reel.remote ? reel.remote.commentCount : 0;
  const [reportOpen, setReportOpen] = useState<ReportTarget | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [following, setFollowing] = useState(() => (creator ? getFollowingCreatorIds().has(creator.id) : false));

  // shared like total comes from the reel doc (server-maintained); my own like state is a tiny live listener
  useEffect(() => { if (reel.remote) setLikeCount(reel.remote.likeCount); }, [reel.remote?.likeCount]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!me.uid) {
      const l = isReelLiked(reel.id);
      setLiked(l); if (!reel.remote) setLikeCount(l ? 1 : 0);
      return;
    }
    if (!reel.remote) { const l = isReelLiked(reel.id); setLiked(l); setLikeCount(l ? 1 : 0); return; }
    return subscribeMyReelLike(reel.id, me.uid, setLiked, () => setLiked(isReelLiked(reel.id)));
  }, [reel.id, me.uid, !!reel.remote]); // eslint-disable-line react-hooks/exhaustive-deps

  // count a view once the card is mostly on screen for 1.5s (server de-duplicates per user)
  useEffect(() => {
    if (!reel.remote || !me.uid || isMineRemote) return;
    const el = document.getElementById(`reel-${reel.id}`);
    if (!el || typeof IntersectionObserver === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let visible = false, recorded = false;
    const schedule = () => {
      clearTimeout(timer);
      if (!recorded && visible && !document.hidden) timer = setTimeout(() => {
        recorded = true;
        void recordReelView(reel.id).catch(() => {});
        io.disconnect();
      }, 1500);
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting && e.intersectionRatio >= 0.6;
      schedule();
    }, { threshold: 0.6 });
    io.observe(el);
    document.addEventListener("visibilitychange", schedule);
    return () => { clearTimeout(timer); io.disconnect(); document.removeEventListener("visibilitychange", schedule); };
  }, [reel.id, me.uid, isMineRemote]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async () => {
    void tapFeedback();
    const next = !liked;
    setLiked(next);
    setLikeCount(c => Math.max(0, c + (next ? 1 : -1)));
    // Sample reels live only on this phone: keep their like here too. (Signed in, the like used to go to the
    // server for a reel that does not exist there, so it vanished the next time the card was redrawn.)
    if (!me.uid || !reel.remote) { toggleLikeReel(reel.id); return; }
    try {
      await setReelLike(reel.id, me.uid, next);
    }
    catch { setLiked(!next); setLikeCount(c => Math.max(0, c + (next ? -1 : 1))); }
  };

  return (
    <div id={`reel-${reel.id}`} data-overlay="true" className="keep-dark relative h-full w-full shrink-0 snap-start snap-always overflow-hidden bg-black">
      {reel.remote ? (
        reel.type === "video" ? <ReelVideo loader={loadMedia} thumb={reel.remote.thumb} onDoubleTapLike={() => { if (!liked) void toggle(); }} /> : <RemoteImage load={loadMedia} />
      ) : reel.type === "video" ? (
        <ReelVideo src={reel.mediaUrl} thumb={reel.thumbnailUrl} onDoubleTapLike={() => { if (!liked) void toggle(); }} />
      ) : (
        <img src={reel.mediaUrl} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
      )}

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/75" />

      {menuOpen && (
        <button type="button" aria-label="Close reel options" className="absolute inset-0 z-[21] bg-black/40" onClick={() => setMenuOpen(false)} />
      )}
      <div className="absolute bottom-6 right-3 z-[22] flex flex-col items-center gap-4">
        <button onClick={toggle} className="flex flex-col items-center gap-1 text-white active:scale-110" aria-label="Like">
          <span className={`flex h-11 w-11 items-center justify-center rounded-full backdrop-blur-sm ${liked ? "bg-rose-500" : "bg-black/45"}`}>
            <Heart className={`h-5 w-5 ${liked ? "fill-current" : ""}`} />
          </span>
          <span className="text-[11px] font-bold tabular-nums drop-shadow">{likeCount}</span>
        </button>
        <button onClick={() => { void tapFeedback(); onOpenComments(reel.id); }} className="flex flex-col items-center gap-1 text-white active:scale-95" aria-label="Comments">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm"><MessageCircle className="h-5 w-5" /></span>
          <span className="text-[11px] font-bold tabular-nums drop-shadow">{commentCount}</span>
        </button>
        <button
          onClick={() => { void tapFeedback(); onToggleSave?.(reel.id); }}
          className="flex flex-col items-center gap-1 text-white active:scale-110"
          aria-label={saved ? "Remove bookmark" : "Save reel"}
        >
          <span className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-sm ${saved ? "bg-volt text-void" : "bg-black/45 text-white"}`}>
            <Bookmark className={`h-4 w-4 ${saved ? "fill-current" : ""}`} />
          </span>
        </button>
        <button
          onClick={() => { void tapFeedback(); void shareContent({ title: `${creator?.name || me.name} on Apex Pulse`, text: reel.caption }); }}
          className="flex flex-col items-center gap-1 text-white active:scale-95"
          aria-label="Share"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm"><Share2 className="h-4 w-4" /></span>
        </button>
        <button
          onClick={() => { void tapFeedback(); setSound(!sound); }}
          className="flex flex-col items-center gap-1 text-white active:scale-95"
          aria-label={sound ? "Mute sound" : "Unmute sound"}
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 backdrop-blur-sm">
            {sound ? <Volume2 className="h-4 w-4 text-white" /> : <VolumeX className="h-4 w-4 text-white/75" />}
          </span>
        </button>
        <div className="relative">
          <button
            type="button"
            aria-label="More options"
            aria-expanded={menuOpen}
            onClick={() => { void tapFeedback(); setMenuOpen((o) => !o); }}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm active:scale-95"
          >
            <MoreVertical className="h-4 w-4" />
          </button>
          {menuOpen && (
            <div className="absolute bottom-12 right-0 z-40 max-h-[50dvh] w-48 overflow-y-auto overscroll-contain rounded-2xl border border-white/15 bg-zinc-900 p-1.5 text-left text-xs font-semibold text-white shadow-2xl backdrop-blur-md">
              {(creator || (reel.remote && !isMineRemote)) && (
                <button type="button" className="pulse-duel-action keep-dark flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2"
                  onClick={() => {
                    setMenuOpen(false);
                    void tapFeedback();
                    if (reel.remote) onChallengeUser?.(reel.remote.ownerUid);
                    else onChallenge();
                  }}>
                  <Swords className="h-4 w-4" /> 1v1 Challenge
                </button>
              )}
              <button
                type="button"
                onClick={() => { setMenuOpen(false); onCopyLink?.(reel); }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-white/10"
              >
                <Link2 className="h-3.5 w-3.5 text-white/80" /> Copy link
              </button>
              <button
                type="button"
                onClick={() => { setMenuOpen(false); onRepostToStory?.(reel.caption); }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-white/10"
              >
                <Zap className="h-3.5 w-3.5 text-[#7DE0BA]" /> Share to Instant
              </button>
              <button
                type="button"
                onClick={() => { setMenuOpen(false); onHideReel?.(reel.id); }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-white/10"
              >
                <EyeOff className="h-3.5 w-3.5 text-white/80" /> Not interested
              </button>
              {reel.remote && !isMineRemote && (
                <>
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); onToggleMuteAuthor?.(reel.remote!.ownerUid); }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-white/10"
                  >
                    <VolumeOff className="h-3.5 w-3.5 text-white/80" /> {isMutedAuthor ? "Unmute creator" : "Mute creator"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setReportOpen({ type: "reel", targetId: reel.id, ownerUid: reel.remote!.ownerUid, ownerName: ownerProfile?.displayName || reel.remote!.ownerName, audience: reel.remote!.audience });
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-rose-400 hover:bg-rose-500/10"
                  >
                    <Flag className="h-3.5 w-3.5" /> Report / Block
                  </button>
                </>
              )}
              {isMineRemote && reel.remote && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      const next = window.prompt("Edit reel caption (max 300 chars):", reel.caption);
                      if (next !== null && next.trim() !== reel.caption) {
                        void updateReelCaption(reel.remote!, next).then(() => onCaptionEdited?.(reel.id, next.trim())).catch(() => {});
                      }
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-white/10"
                  >
                    <Pencil className="h-3.5 w-3.5 text-white/80" /> Edit caption
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      if (window.confirm("Delete this reel?")) void deleteReel(reel.remote!).then(() => onDeleted?.()).catch(() => {});
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-rose-400 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete reel
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="absolute bottom-5 left-4 right-16 z-20 space-y-1.5 text-white">
        {creator ? (
          <div className="flex items-center gap-2">
            <button onClick={() => { void tapFeedback(); onOpenCreator(creator); }} className="flex items-center gap-2 text-left">
              <Avatar src={creator.avatar} name={creator.name} size={28} />
              <span className="text-xs font-bold drop-shadow">{creator.handle}</span>
              {creator.verified && <CheckCircle2 className="h-3 w-3 shrink-0 fill-sky-400 text-black" />}
            </button>
            <button
              type="button"
              onClick={() => { void tapFeedback(); setFollowing(toggleFollowCreator(creator.id)); }}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold active:scale-95 ${following ? "border-white/25 bg-white/10 text-white/70" : "border-white/45 bg-white/15 text-white"}`}
            >
              {following ? "Following" : "+ Follow"}
            </button>
          </div>
        ) : reel.remote ? (
          <div className="flex items-center gap-2">
            <button onClick={() => { void tapFeedback(); onOpenUser?.(reel.remote!.ownerUid); }} className="flex items-center gap-2 text-left">
              <Avatar src={ownerProfile?.avatarUrl ?? null} name={reel.remote.ownerName} size={28} />
              <span className="text-xs font-bold drop-shadow">@{ownerProfile?.handle || reel.remote.ownerHandle}</span>
            </button>
            {!isMineRemote && me.uid && (
              <button
                type="button"
                onClick={() => {
                  void tapFeedback();
                  if (followState) void cancelFollow(me.uid!, reel.remote!.ownerUid);
                  else void requestFollow(me.uid!, reel.remote!.ownerUid);
                }}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold active:scale-95 ${followState ? "border-white/25 bg-white/10 text-white/70" : "border-white/45 bg-white/15 text-white"}`}
              >
                {followState === "accepted" ? "Following" : followState === "pending" ? "Requested" : "+ Follow"}
              </button>
            )}
          </div>
        ) : mine ? (
          <button onClick={onOpenMyProfile} className="flex items-center gap-2 text-left">
            <Avatar src={me.avatar} name={me.name} size={28} />
            <span className="text-xs font-bold drop-shadow">{me.name}</span>
          </button>
        ) : null}

        <Caption text={reel.caption} onTag={onTag} className="line-clamp-3 break-words pr-2 text-xs font-semibold leading-snug drop-shadow" />

        {reel.remote ? (
          <div className="flex items-center gap-1 text-[11px] font-medium text-white/60"><Eye className="h-2.5 w-2.5" />{reel.remote.views} views</div>
        ) : null}
        <button
          type="button"
          onClick={() => { void tapFeedback(); onOpenMusic?.(); }}
          className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[11px] font-semibold text-white/90 backdrop-blur-sm active:scale-95"
        >
          <Music className="h-3 w-3 shrink-0 text-[#7DE0BA]" />
          <span className="truncate">{activeTrack || reel.musicTrack || "Original audio"}</span>
        </button>
      </div>
      {reportOpen && <ReportSheet target={reportOpen} onClose={() => setReportOpen(null)} />}
    </div>
  );
});

function RemoteImage({ load }: { load: () => Promise<string> }) {
  const [url, setUrl] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    let generation = 0, owned: string | undefined;
    const io = new IntersectionObserver(([entry]) => {
      const ticket = ++generation;
      releaseReelMedia(owned); owned = undefined; setUrl(null);
      if (!entry.isIntersecting) return;
      load().then(u => {
        if (ticket !== generation) return releaseReelMedia(u);
        owned = u; setUrl(u);
      }).catch(() => {});
    }, {rootMargin:"150px"});
    io.observe(host.current);
    return () => { generation++; io.disconnect(); releaseReelMedia(owned); };
  }, [load]);
  return <div ref={host} className="absolute inset-0">{url
    ? <img src={url} decoding="async" alt="" className="absolute inset-0 h-full w-full object-cover" />
    : <div className="absolute inset-0 flex items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-ink-3" /></div>}</div>;
}

function ReelsFeedViewInner({ onOpenArena, onSignIn }: ReelsFeedViewProps) {
  const me = useMyIdentity();
  const edges = useFollowEdges();

  const [reelStudioOpen, setReelStudioOpen] = useState(false);
  const [remoteReels, setRemoteReels] = useState<SharedReel[]>([]);
  const [commentsReelId, setCommentsReelId] = useState<string | null>(null);
  const [commentsVersion, setCommentsVersion] = useState(0);
  const [creatorProfile, setCreatorProfile] = useState<Creator | null>(null);
  const [profileUid, setProfileUid] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatUid, setChatUid] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [feedTry, setFeedTry] = useState(0);
  const [feedMode, setFeedMode] = useState<"latest" | "following" | "trending">("latest");
  const [category, setCategory] = useState<FeedCategory>("all");
  const [savedIds, setSavedIds] = useState<Set<string>>(() => readIdSet(SAVED_REELS_KEY));
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => readIdSet(HIDDEN_REELS_KEY));
  const [mutedAuthors, setMutedAuthors] = useState<Set<string>>(() => readIdSet(MUTED_AUTHORS_KEY));
  const [repostQuote, setRepostQuote] = useState<string>("");
  const [trending, setTrending] = useState<SharedReel[] | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [instantsOpen, setInstantsOpen] = useState(false);
  const [instantComposerOpen, setInstantComposerOpen] = useState(false);
  const [editingInstant, setEditingInstant] = useState<UserInstant | null>(null);
  const [viewingOwnerUid, setViewingOwnerUid] = useState<string | null>(null);
  const [viewingInitialIdx, setViewingInitialIdx] = useState(0);
  const {
    uid: instantUid,
    instantsByUser,
    isSeen,
    markInstantViewed,
    unseenPeerInstants,
    hasUnseenInstantForUser,
    lastSyncError,
    clearSyncError,
    addInstant,
    updateInstant,
    removeInstant,
    retryInstantSync,
  } = useUserInstants();
  const ownStoryKey = instantUid ?? "guest";
  const myStoryGroup = instantsByUser.get(ownStoryKey) ?? null;
  const peerStoryGroups = useMemo(
    () => [...instantsByUser.values()].filter((g) => !g.isMine).sort((a, b) => b.latestMs - a.latestMs),
    [instantsByUser],
  );
  const unseenPeerGroups = useMemo(() => peerStoryGroups.filter((g) => g.hasUnseen), [peerStoryGroups]);
  const seenPeerGroups = useMemo(() => peerStoryGroups.filter((g) => !g.hasUnseen), [peerStoryGroups]);
  const activeDeck = viewingOwnerUid ? (instantsByUser.get(viewingOwnerUid)?.items ?? []) : [];
  const hasUnreadInstants = unseenPeerInstants.length > 0 || hasUnseenInstantForUser(ownStoryKey);

  const openStoryGroup = (grp: UserStoryGroup) => {
    void tapFeedback();
    unlockBeatAudio();
    const firstUnseen = grp.items.findIndex((x) => !isSeen(x.id));
    setInstantsOpen(false);
    setViewingInitialIdx(firstUnseen >= 0 ? firstUnseen : 0);
    setViewingOwnerUid(grp.uid);
  };
  const [musicOpen, setMusicOpen] = useState(false);

  useBackClose(instantsOpen, () => setInstantsOpen(false));
  useBackClose(musicOpen, () => {
    stopBeatPreview();
    setMusicOpen(false);
  });
  const [selectedTrack, setSelectedTrack] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const stopAudioRef = useRef<(() => void) | null>(null);
  const feedScrollRef = useRef<HTMLDivElement>(null);

  const blocked = useBlocked();
  const feedReels = useMemo(() => getAllFeedReels(), []);
  const trendingFeedReels = useMemo(() => {
    const sorted = [...feedReels].sort(
      (a, b) => (b.likes + b.shares * 2) - (a.likes + a.shares * 2) || b.id.localeCompare(a.id),
    );
    // Ensure Trending always opens with a distinctly ordered first reel from For You
    if (sorted.length > 1 && sorted[0].id === feedReels[0]?.id) {
      return [...sorted.slice(1), sorted[0]];
    }
    return sorted;
  }, [feedReels]);

  const toggleSave = useCallback((id: string) => {
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); setNotice("Removed from Saved."); }
      else { next.add(id); setNotice("Saved! Filter by Saved anytime."); }
      writeIdSet(SAVED_REELS_KEY, next);
      return next;
    });
  }, []);

  const hideReel = useCallback((id: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      writeIdSet(HIDDEN_REELS_KEY, next);
      return next;
    });
    setNotice("Hidden from your feed.");
  }, []);

  const toggleMuteAuthor = useCallback((authorUid: string) => {
    setMutedAuthors((prev) => {
      const next = new Set(prev);
      if (next.has(authorUid)) { next.delete(authorUid); setNotice("Creator unmuted."); }
      else { next.add(authorUid); setNotice("Creator muted from your feed."); }
      writeIdSet(MUTED_AUTHORS_KEY, next);
      return next;
    });
  }, []);

  const handleCopyReelLink = useCallback((r: CardReel) => {
    const shareText = `${r.caption}\n(Watch on Apex Pulse — #${r.id})`;
    void navigator.clipboard?.writeText(shareText).then(
      () => setNotice("Link & caption copied!"),
      () => setNotice("Couldn't copy right now."),
    );
  }, []);

  const matchesCategoryFilter = useCallback((id: string, caption: string, badge: string, tags: string[] = []) => {
    if (category === "all") return true;
    if (category === "saved") return savedIds.has(id);
    const hay = `${caption} ${badge} ${tags.join(" ")}`.toLowerCase();
    if (category === "workout") return /\b(workout|set|reps|hiit|push|squat|chest|leg|core|abs|arm|train)\b/.test(hay);
    if (category === "form") return /\b(form|technique|posture|cue|check|scan|tip)\b/.test(hay);
    if (category === "pr") return /\b(pr|record|max|win|streak|beast|challenge|duel)\b/.test(hay);
    if (category === "mobility") return /\b(stretch|mobility|recover|yoga|flex|warm|cool)\b/.test(hay);
    return true;
  }, [category, savedIds]);

  const displayedRemoteReels = useMemo(() => {
    const base = feedMode === "trending" ? (trending ?? remoteReels) : remoteReels;
    const followedSet = new Set(
      [...edges.outgoing].filter(([, s]) => s === "accepted").map(([u]) => u),
    );
    const visible = base.filter((r) => {
      if (blocked.has(r.ownerUid) || hiddenIds.has(r.id) || mutedAuthors.has(r.ownerUid)) return false;
      if (feedMode === "following" && !followedSet.has(r.ownerUid) && r.ownerUid !== me.uid) return false;
      return matchesCategoryFilter(r.id, r.caption, r.badge, r.tags);
    });
    if (feedMode !== "trending") return visible;
    const sorted = [...visible].sort(
      (a, b) => (b.trendScore * 10 + b.likeCount * 3 + b.views) - (a.trendScore * 10 + a.likeCount * 3 + a.views) || b.createdAt - a.createdAt,
    );
    const firstLatestId = remoteReels.find(r => !blocked.has(r.ownerUid))?.id;
    if (sorted.length > 1 && firstLatestId && sorted[0].id === firstLatestId) {
      return [...sorted.slice(1), sorted[0]];
    }
    return sorted;
  }, [feedMode, trending, remoteReels, blocked, hiddenIds, mutedAuthors, edges.outgoing, me.uid, matchesCategoryFilter]);

  const displayedSampleReels = useMemo(() => {
    const followedCreators = getFollowingCreatorIds();
    const list = feedMode === "trending" ? trendingFeedReels : feedReels;
    return list.filter((r) => {
      if (hiddenIds.has(r.id)) return false;
      if (feedMode === "following" && !followedCreators.has(r.creatorId)) return false;
      return matchesCategoryFilter(r.id, r.caption, r.badge);
    });
  }, [feedMode, feedReels, trendingFeedReels, hiddenIds, matchesCategoryFilter]);

  // Snap feed cleanly to top whenever switching For You <-> Trending
  useEffect(() => {
    const el = feedScrollRef.current;
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      el.scrollTo({ top: 0, behavior: "auto" });
    });
    return () => cancelAnimationFrame(raf);
  }, [feedMode]);

  const stopBeatPreview = useCallback(() => {
    stopAudioRef.current?.();
    stopAudioRef.current = null;
    setPreviewingId(null);
  }, []);

  useEffect(() => () => stopBeatPreview(), [stopBeatPreview]);

  const toggleBeatPreview = (trackId: string, bpm: number) => {
    void tapFeedback();
    if (previewingId === trackId) {
      stopBeatPreview();
      return;
    }
    stopBeatPreview();
    if (bpm <= 0) {
      setPreviewingId(trackId);
      return;
    }
    setPreviewingId(trackId);
    stopAudioRef.current = startBeatLoop(trackId, bpm);
  };
  const pendingRequests = useMemo(() => [...edges.incoming.values()].filter(s => s === "pending").length, [edges]);

  const followeeKey = [...edges.outgoing].filter(([, s]) => s === "accepted").map(([u]) => u).sort().join(",");
  useEffect(() => {
    if (!me.uid) { setRemoteReels([]); return; }
    return subscribeReelFeed(
      me.uid,
      followeeKey ? followeeKey.split(",") : [],
      setRemoteReels,
      () => setNotice("Couldn't load the latest reels. Check your connection."),
    );
  }, [me.uid, followeeKey, feedTry]);

  useEffect(() => {
    if (feedMode !== "trending" || !me.uid) return;
    setTrending(null);
    return subscribeTrendingReels(setTrending, () => {
      setTrending([]);
      if (trendingFeedReels.length === 0) setNotice("Couldn't load trending reels. Check your connection.");
    });
  }, [feedMode, me.uid, feedTry, trendingFeedReels.length]);

  const openComments = useCallback((id: string) => setCommentsReelId(id), []);
  const openCreator = useCallback((c: Creator) => setCreatorProfile(c), []);
  const openMine = useCallback(() => { if (me.uid) setProfileUid(me.uid); }, [me.uid]);
  const goArena = useCallback(() => onOpenArena?.(null), [onOpenArena]);

  const openChatWith = (uid: string | null) => { setChatUid(uid); setChatOpen(true); };

  const challenge = async (uid: string) => {
    if (!me.uid) { setNotice("Sign in to challenge athletes."); return; }
    try {
      const code = await challengeUser({ uid: me.uid, name: me.name, avatar: me.avatar }, uid);
      setChatOpen(false); setProfileUid(null);
      onOpenArena?.(code);
    } catch {
      setNotice("Couldn't create the challenge. You can only challenge athletes who accepted your follow request.");
    }
  };

  const scrollToReel = (id: string) => {
    window.setTimeout(() => document.getElementById(`reel-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 120);
  };

  return (
    <div className="keep-dark relative h-[calc(100dvh-64px-max(env(safe-area-inset-bottom,0px),10px))] lg:h-[100dvh] w-full overflow-hidden bg-[#09090B] text-white">
      {/* Minimal trending Shorts/Reels top bar */}
      <div
        data-overlay="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-30 bg-gradient-to-b from-black/85 via-black/45 to-transparent px-2 min-[360px]:px-3 pb-5"
        style={{ paddingTop: "max(var(--safe-t, 0px), env(safe-area-inset-top, 0px), 12px)" }}
      >
        <div className="flex items-center justify-between gap-1 min-[360px]:gap-2">
          <div className="pointer-events-auto no-scrollbar flex min-w-0 flex-1 items-center justify-between gap-1.5 overflow-x-auto">
            {([["latest", "For You"], ["following", "Following"], ["trending", "Trending"]] as const).map(([k, l]) => {
              const active = feedMode === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    void tapFeedback();
                    setNotice(null);
                    setFeedMode(k);
                    if (feedScrollRef.current) feedScrollRef.current.scrollTop = 0;
                  }}
                  className={`relative min-h-11 whitespace-nowrap py-1 text-[clamp(11px,3.45vw,15px)] font-extrabold tracking-tight transition ${
                    active ? "text-white drop-shadow" : "text-white/60 hover:text-white/85"
                  }`}
                >
                  {l}
                  {active && (
                    <span className="absolute inset-x-1 bottom-0.5 h-0.5 rounded-full bg-white" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="pointer-events-auto flex shrink-0 items-center gap-0.5 max-[360px]:[&>button]:w-8">
            <button
              type="button"
              onClick={() => { void tapFeedback(); setInstantsOpen(s => !s); }}
              aria-label="Instants"
              className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full backdrop-blur-md transition-transform active:scale-90 ${
                instantsOpen ? "bg-[#F4F4F5] text-[#09090B] shadow-sm" : "bg-black/35 text-white hover:bg-black/50"
              }`}
            >
              <Zap className="h-4 w-4" strokeWidth={instantsOpen ? 2.2 : 1.75} />
              {hasUnreadInstants && (
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-volt" />
              )}
            </button>
            <button
              type="button"
              onClick={() => { void tapFeedback(); setSearchOpen(true); }}
              aria-label="Search athletes and videos"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md transition hover:bg-black/50 active:scale-90"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => { void tapFeedback(); openChatWith(null); }}
              aria-label="Messages"
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md transition hover:bg-black/50 active:scale-90"
            >
              <MessageCircle className="h-4 w-4" />
              {pendingRequests > 0 && (
                <span className="absolute right-0.5 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">{pendingRequests}</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => { void tapFeedback(); setReelStudioOpen(true); }}
              aria-label="Create reel"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md transition hover:bg-black/50 active:scale-90"
            >
              <Camera className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Compact category & saved filter chips */}
        {!instantsOpen && (
          <div className="pointer-events-auto no-scrollbar mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {FEED_CATEGORIES.map(([key, label]) => {
              const active = category === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    void tapFeedback();
                    setCategory(key);
                    if (feedScrollRef.current) feedScrollRef.current.scrollTop = 0;
                  }}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold backdrop-blur-md transition ${
                    active
                      ? "bg-white text-black shadow-xs"
                      : "border border-white/15 bg-black/35 text-white/80 hover:text-white"
                  }`}
                >
                  {key === "saved" && savedIds.size > 0 ? `Saved (${savedIds.size})` : label}
                </button>
              );
            })}
          </div>
        )}

        {instantsOpen && (
          <div className="pointer-events-auto mt-2.5 rounded-2xl border border-white/15 bg-black/80 p-2.5 backdrop-blur-md">
            <div className="no-scrollbar flex items-center gap-3 overflow-x-auto pr-4">
              <button
                type="button"
                onClick={() => {
                  void tapFeedback();
                  setInstantsOpen(false);
                  setEditingInstant(null);
                  setInstantComposerOpen(true);
                }}
                className="flex shrink-0 flex-col items-center gap-1"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-dashed border-white/35 bg-white/10 text-white">
                  <Plus className="h-4 w-4" />
                </span>
                <span className="text-[10px] font-semibold text-white/90">Add</span>
              </button>

              {(myStoryGroup || unseenPeerGroups.length > 0 || seenPeerGroups.length > 0) &&
                [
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
                    onClick={() => openStoryGroup(grp)}
                    className={`group flex shrink-0 flex-col items-center gap-1 ${
                      !grp.isMine && !grp.hasUnseen ? "opacity-75" : ""
                    }`}
                  >
                    <span
                      className={`relative block h-12 w-12 rounded-full p-[2.5px] ${
                        grp.hasUnseen
                          ? "bg-gradient-to-tr from-[#2563EB] via-[#06B6D4] to-[#10B981]"
                          : "bg-[var(--story-seen)]"
                      }`}
                    >
                      <span className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full border-2 border-black bg-zinc-900 text-center text-[9px] font-bold text-white">
                        <span className="text-[11px] font-bold tracking-wider">
                          {(grp.name || "A").trim().slice(0, 1).toUpperCase()}
                        </span>
                        {latest.photo ? (
                          <img src={latest.photo} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} className="absolute inset-0 h-full w-full object-cover" />
                        ) : grp.avatar ? (
                          <img src={grp.avatar} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} className="absolute inset-0 h-full w-full object-cover" />
                        ) : null}
                      </span>
                    </span>
                    <span className={`max-w-[80px] truncate text-center text-[10px] font-semibold ${grp.hasUnseen ? "text-white" : "text-white/60"}`}>
                      {label}
                    </span>
                    {latest.musicTrack && (
                      <span className="flex max-w-[80px] items-center gap-0.5 truncate text-[9px] text-white/85">
                        <Music className="h-2.5 w-2.5 shrink-0" />
                        <span className="truncate">{latest.musicTrack.split(" - ")[0]}</span>
                      </span>
                    )}
                  </button>
                  );
                })}
            </div>
            {lastSyncError && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3 py-1.5 text-[11px] text-amber-100">
                <span className="min-w-0 flex-1 truncate">{lastSyncError}</span>
                <button
                  type="button"
                  onClick={clearSyncError}
                  className="shrink-0 font-bold text-white"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>
        )}

        {notice && (
          <button
            onClick={() => { setNotice(null); setFeedTry(n => n + 1); }}
            className="pointer-events-auto mt-14 w-full rounded-xl border border-white/15 bg-black/85 px-3 py-2 text-center text-xs text-white/90 shadow-lg backdrop-blur-md"
          >
            {notice} <span className="font-bold text-[#7DE0BA]">Tap to dismiss</span>
          </button>
        )}
      </div>

      {/* Full-screen vertical snap-scroll feed */}
      <div key={feedMode} ref={feedScrollRef} className="no-scrollbar h-full w-full snap-y snap-mandatory overflow-y-scroll overscroll-y-contain">
        {feedMode === "trending" && trending === null && trendingFeedReels.length === 0 && (
          <div className="flex h-full w-full snap-start items-center justify-center px-6">
            <SkeletonRows rows={4} />
          </div>
        )}
        {displayedRemoteReels.map(r => (
          <ReelCard
            key={`${feedMode}-${r.id}`}
            reel={{ id: r.id, type: r.type, mediaUrl: "", caption: r.caption, badge: r.badge, musicTrack: r.musicTrack, remote: r }}
            mine={r.ownerUid === me.uid}
            activeTrack={selectedTrack}
            onOpenMusic={() => setMusicOpen(true)}
            commentsVersion={commentsVersion}
            onOpenComments={openComments}
            onOpenCreator={openCreator}
            onOpenMyProfile={openMine}
            onChallenge={goArena}
            onOpenUser={uid => setProfileUid(uid)}
            saved={savedIds.has(r.id)}
            isMutedAuthor={mutedAuthors.has(r.ownerUid)}
            onToggleSave={toggleSave}
            onHideReel={hideReel}
            onToggleMuteAuthor={toggleMuteAuthor}
            onCopyLink={handleCopyReelLink}
            onRepostToStory={(cap) => {
              setRepostQuote(cap);
              setEditingInstant({
                id: "",
                kind: "instant",
                quote: cap.slice(0, 140),
                createdAt: "Just now",
              });
              setInstantComposerOpen(true);
            }}
            onCaptionEdited={(id, nextCap) => {
              setRemoteReels((prev) => prev.map((x) => (x.id === id ? { ...x, caption: nextCap } : x)));
              setNotice("Caption updated.");
            }}
            onChallengeUser={challenge}
            onTag={setTag}
          />
        ))}
        {displayedSampleReels.map(r => (
          <ReelCard
            key={`${feedMode}-${r.id}`}
            reel={r}
            creator={getCreatorById(r.creatorId)}
            activeTrack={selectedTrack}
            saved={savedIds.has(r.id)}
            onToggleSave={toggleSave}
            onHideReel={hideReel}
            onCopyLink={handleCopyReelLink}
            onRepostToStory={(cap) => {
              setRepostQuote(cap);
              setEditingInstant({
                id: "",
                kind: "instant",
                quote: cap.slice(0, 140),
                createdAt: "Just now",
              });
              setInstantComposerOpen(true);
            }}
            onOpenMusic={() => setMusicOpen(true)}
            commentsVersion={commentsVersion}
            onOpenComments={openComments}
            onOpenCreator={openCreator}
            onOpenMyProfile={openMine}
            onChallenge={goArena}
          />
        ))}
        {displayedRemoteReels.length === 0 && displayedSampleReels.length === 0 && (feedMode === "following" || category !== "all") && (
          <div className="flex h-full w-full snap-start items-center justify-center px-6">
            <EmptyState
              icon={<Film className="h-6 w-6" />}
              title={category === "saved" ? "No saved reels yet" : feedMode === "following" ? "No reels from people you follow" : "No matching reels"}
              body={category === "saved" ? "Tap the bookmark icon on any reel to keep it here." : "Try switching tabs or resetting the category filter."}
              action={
                <EmptyAction
                  label="Show all reels"
                  onClick={() => { setFeedMode("latest"); setCategory("all"); }}
                />
              }
            />
          </div>
        )}
        {feedMode === "trending" && trending !== null && trending.length === 0 && trendingFeedReels.length === 0 && (
          <div className="flex h-full w-full snap-start items-center justify-center px-6">
            <EmptyState
              icon={<Film className="h-6 w-6" />}
              title="Nothing is trending yet"
              body="Like and comment on reels to get it going."
              action={<EmptyAction label="See For You reels" onClick={() => setFeedMode("latest")} />}
            />
          </div>
        )}
      </div>

      {/* In-App Music Picker Sheet */}
      {musicOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-overlay="true"
            className="fixed inset-0 z-[120] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
            onClick={() => { stopBeatPreview(); setMusicOpen(false); }}
          >
            <div
              className="theme-obsidian w-full max-w-md overflow-hidden rounded-t-3xl rounded-b-none border border-b-0 border-line bg-carbon shadow-2xl sm:rounded-3xl sm:border-b"
              style={{ paddingBottom: "max(env(safe-area-inset-bottom, 0px), 20px)" }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-center pt-3 sm:hidden">
                <span className="h-1 w-10 rounded-full bg-[var(--line-strong)]" />
              </div>
              <div className="flex items-center justify-between border-b border-line bg-carbon px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <Music className="h-4 w-4 text-volt" />
                  <h2 className="text-base font-extrabold text-ink">App Music &amp; Beats</h2>
                </div>
                <button
                  type="button"
                  aria-label="Close music picker"
                  onClick={() => { stopBeatPreview(); setMusicOpen(false); }}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-graphite text-ink-2 hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ul className="no-scrollbar max-h-[min(19.5rem,44vh)] space-y-2 overflow-y-auto p-4 pb-8">
                {APP_MUSIC_TRACKS.map((tr) => {
                  const isSelected = selectedTrack === tr.title;
                  const isPlaying = previewingId === tr.id;
                  return (
                    <li
                      key={tr.id}
                      className={`flex items-center justify-between gap-2 rounded-2xl border p-2.5 ${
                        isSelected ? "border-volt bg-volt/10" : "border-line bg-graphite"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleBeatPreview(tr.id, tr.bpm)}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-carbon text-ink active:scale-95"
                        aria-label={isPlaying ? "Stop preview" : "Preview beat"}
                      >
                        {isPlaying ? <Pause className="h-4 w-4 text-volt" /> : <Play className="ml-0.5 h-4 w-4" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-ink">{tr.title}</p>
                        <p className="text-[10px] text-ink-3">
                          {tr.tag}{tr.bpm > 0 ? ` · ${tr.bpm} BPM` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`Use ${tr.title}`}
                        onClick={() => {
                          void tapFeedback();
                          stopBeatPreview();
                          setSelectedTrack(tr.title);
                          setMusicOpen(false);
                        }}
                        className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-extrabold active:scale-95 ${
                          isSelected ? "bg-volt text-void" : "border border-line bg-carbon text-ink"
                        }`}
                      >
                        {isSelected ? <><Check className="h-3 w-3" /> Selected</> : "Use"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>,
          document.body,
        )}

      {tag && <TagFeed tag={tag} onClose={() => setTag(null)} />}

      {commentsReelId && (
        <ReelCommentsDrawer
          isOpen
          reelId={commentsReelId}
          onClose={() => { setCommentsReelId(null); setCommentsVersion(v => v + 1); }}
          onOpenProfile={uid => { setCommentsReelId(null); setCommentsVersion(v => v + 1); setProfileUid(uid); }}
          onRequireAuth={onSignIn}
          ownerUid={remoteReels.find(r => r.id === commentsReelId)?.ownerUid ?? null}
        />
      )}

      {creatorProfile && (
        <CreatorProfileModal
          creator={creatorProfile}
          onClose={() => setCreatorProfile(null)}
          onStartLiveChallenge={() => { setCreatorProfile(null); goArena(); }}
        />
      )}

      {searchOpen && (
        <PeopleSearch
          onClose={() => setSearchOpen(false)}
          onOpenProfile={uid => setProfileUid(uid)}
          onPickReel={scrollToReel}
        />
      )}

      {profileUid && (
        <PublicProfileSheet
          uid={profileUid}
          onClose={() => setProfileUid(null)}
          onMessage={uid => { setProfileUid(null); setSearchOpen(false); openChatWith(uid); }}
          onChallenge={challenge}
        />
      )}

      <FriendsAndChatHub
        isOpen={chatOpen}
        onClose={() => setChatOpen(false)}
        initialChatUid={chatUid}
        onOpenProfile={uid => setProfileUid(uid)}
        onChallenge={challenge}
        onJoinRoom={code => { setChatOpen(false); onOpenArena?.(code); }}
      />

      {reelStudioOpen && (
        <ReelCreatorStudio
          onClose={() => setReelStudioOpen(false)}
        />
      )}

      <InstantComposerModal
        open={instantComposerOpen}
        initial={editingInstant && editingInstant.id ? editingInstant : (repostQuote ? { id: "", kind: "instant", quote: repostQuote.slice(0, 140), createdAt: "Just now" } : null)}
        darkSurface
        defaultKind="instant"
        accountPublic={me.profile?.accountPublic === true}
        onClose={() => { setInstantComposerOpen(false); setEditingInstant(null); setRepostQuote(""); }}
        onSave={(data) => {
          if (editingInstant && editingInstant.id) {
            updateInstant(editingInstant.id, data);
          } else {
            addInstant(data);
          }
          setInstantComposerOpen(false);
          setEditingInstant(null);
          setRepostQuote("");
        }}
      />

      <InstantViewerModal
        instant={activeDeck[0] ?? null}
        frames={activeDeck}
        initialIndex={viewingInitialIdx}
        currentUid={instantUid}
        accountPublic={me.profile?.accountPublic === true}
        darkSurface
        onClose={() => setViewingOwnerUid(null)}
        onMarkViewed={markInstantViewed}
        onRetrySync={retryInstantSync}
        onOpenProfile={(u) => setProfileUid(u)}
        onAddFrame={() => {
          setViewingOwnerUid(null);
          setEditingInstant(null);
          setInstantComposerOpen(true);
        }}
        onEdit={(inst) => {
          setViewingOwnerUid(null);
          setEditingInstant(inst);
          setInstantComposerOpen(true);
        }}
        onDelete={removeInstant}
      />
    </div>
  );
}

const ReelsFeedView = memo(ReelsFeedViewInner);
export default ReelsFeedView;
