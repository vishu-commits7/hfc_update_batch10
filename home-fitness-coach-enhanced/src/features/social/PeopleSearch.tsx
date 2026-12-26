import { useBackClose } from "../../core/backStack";
import { useBlocked } from "../safety/blocks";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Search, X, UserPlus, UserCheck, Clock, Film } from "lucide-react";
import OverlayPortal from "../../shared/ui/OverlayPortal";
import Avatar from "../../shared/ui/Avatar";
import { searchProfiles, requestFollow, cancelFollow, isMutualFriend, friendlySocialError, type SocialProfile } from "./social";
import { useMyIdentity, useFollowEdges } from "./useSocial";
import { ErrorState, EmptyState, EmptyAction, SkeletonRows } from "../../shared/ui/StateViews";
import { getAllFeedReels, getCreatorById } from "../reels/socialFeed";
import { tapFeedback } from "../../core/haptics";
import { InstantViewerModal } from "../reels/InstantModals";
import { useRetainProfileStories, useUserInstants, type UserInstant } from "../reels/instantsStore";

interface Props {
  onClose: () => void;
  onOpenProfile: (uid: string) => void;
  onPickReel: (reelId: string) => void;
}

export default function PeopleSearch({ onClose, onOpenProfile, onPickReel }: Props) {
  useBackClose(true, onClose);
  const me = useMyIdentity();
  const edges = useFollowEdges();
  const [term, setTerm] = useState("");
  const blocked = useBlocked();
  const [people, setPeople] = useState<SocialProfile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchFailed, setSearchFailed] = useState(false);
  const [searchTry, setSearchTry] = useState(0);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const { uid: instantUid, hasUnseenStoryForUser, getStoryRingState, getStoriesForUser, markInstantViewed, removeInstant, retryInstantSync } = useUserInstants();
  const [viewingStories, setViewingStories] = useState<UserInstant[] | null>(null);
  const visiblePeople = useMemo(
    () => (people ?? []).filter((p) => !blocked.has(p.uid)),
    [people, blocked],
  );
  useRetainProfileStories(visiblePeople.map((p) => p.uid), instantUid, 24);

  useEffect(() => { const t = setTimeout(() => inputRef.current?.focus(), 250); return () => clearTimeout(t); }, []);

  const hasQuery = Boolean(term.trim());

  // debounce Firestore search
  useEffect(() => {
    if (!me.signedIn) { setPeople([]); return; }
    const id = ++seq.current;
    setError(null);
    setSearchFailed(false);
    const t = setTimeout(async () => {
      try {
        const res = await searchProfiles(term, me.uid);
        if (id === seq.current) setPeople(res);
      } catch {
        if (id === seq.current) { setPeople([]); setSearchFailed(true); }
      }
    }, hasQuery ? 280 : 0);
    return () => clearTimeout(t);
  }, [term, hasQuery, me.uid, me.signedIn, searchTry]);

  const videos = useMemo(() => {
    const q = term.trim().toLowerCase();
    if (q.length < 2) return [];
    return getAllFeedReels()
      .filter(r => {
        const c = getCreatorById(r.creatorId);
        return (
          r.caption.toLowerCase().includes(q) ||
          r.exerciseChallenge.exerciseName.toLowerCase().includes(q) ||
          r.badge.toLowerCase().includes(q) ||
          (c?.name.toLowerCase().includes(q) ?? false)
        );
      })
      .slice(0, 6);
  }, [term]);

  const toggleFollow = async (uid: string) => {
    if (!me.uid || busyUid) return;
    setBusyUid(uid);
    setError(null);
    try {
      void tapFeedback();
      const st = edges.outgoing.get(uid);
      if (st) await cancelFollow(me.uid, uid);
      else await requestFollow(me.uid, uid);
    } catch (e) {
      setError(friendlySocialError(e));
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <OverlayPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search athletes and reels"
        className="theme-obsidian fixed inset-0 z-[260] flex flex-col bg-void text-ink animate-fade-in"
      >
        <div
          className="flex shrink-0 items-center gap-2 border-b border-line bg-carbon px-3 pb-2.5"
          style={{ paddingTop: "max(env(safe-area-inset-top, 0px), 36px)" }}
        >
          <button onClick={onClose} aria-label="Back" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-2 active:scale-95">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
            <input
              ref={inputRef}
              value={term}
              onChange={e => setTerm(e.target.value)}
              placeholder="Search athletes or @handles"
              enterKeyHint="search"
              autoComplete="off"
              className="w-full rounded-full border border-line-strong bg-graphite py-2.5 pl-10 pr-10 text-base text-ink placeholder:text-ink-3 outline-none focus:border-volt"
            />
            {term && (
              <button onClick={() => setTerm("")} aria-label="Clear" className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-3">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-24 pt-3">
          {!me.signedIn && (
            <p className="rounded-xl border border-line bg-carbon p-4 text-center text-sm text-ink-2">
              Sign in from the profile menu to find and follow other athletes.
            </p>
          )}
          {error && <p className="mb-3 rounded-xl bg-rose-500/10 px-3 py-2 text-center text-xs font-medium text-crimson">{error}</p>}

          {me.signedIn && (
            <>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-3">{hasQuery ? "People" : "Top creators"}</p>
              {searchFailed ? (
                <ErrorState message="Couldn't search right now." onRetry={() => { setPeople(null); setSearchTry(n => n + 1); }} />
              ) : people === null ? (
                <SkeletonRows rows={5} />
              ) : people.length === 0 ? (
                <EmptyState
                  icon={<Search className="h-6 w-6" />}
                  title={hasQuery ? "No athletes found" : "Search athletes"}
                  body={hasQuery ? "Check the spelling or try another name." : "Type a name or @handle to find someone."}
                  action={hasQuery ? <EmptyAction label="Clear search" onClick={() => setTerm("")} /> : undefined}
                />
              ) : (
                <ul className="space-y-1">
                  {visiblePeople.map(p => {
                    const st = edges.outgoing.get(p.uid);
                    const inc = edges.incoming.get(p.uid);
                    const mutual = isMutualFriend(edges, p.uid);
                    const makeFriendCandidate = inc === "accepted" && !st;
                    const friendRequested = inc === "accepted" && st === "pending";
                    const hasUnseen = hasUnseenStoryForUser(p.uid);
                    const storyRing = getStoryRingState(p.uid);
                    const peerStories = getStoriesForUser(p.uid);
                    return (
                      <li key={p.uid} className="flex items-center gap-3 rounded-2xl px-1 py-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            if (peerStories.length > 0) {
                              e.stopPropagation();
                              tapFeedback();
                              setViewingStories(peerStories);
                            } else {
                              onOpenProfile(p.uid);
                            }
                          }}
                          aria-label={hasUnseen ? `View ${p.displayName}'s Story` : `Open ${p.displayName}'s profile`}
                          className="shrink-0 rounded-full active:scale-95"
                        >
                          <Avatar src={p.avatarUrl} name={p.displayName} size={46} storyRing={storyRing} />
                        </button>
                        <button onClick={() => onOpenProfile(p.uid)} className="flex min-w-0 flex-1 items-center text-left active:opacity-70">
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-bold">{p.displayName}</span>
                            <span className="block truncate text-xs text-ink-3">
                              @{p.handle}
                              {!hasQuery && (p.followerCount ?? 0) > 0
                                ? ` · ${p.followerCount} ${p.followerCount === 1 ? "follower" : "followers"}`
                                : makeFriendCandidate
                                  ? " · follows you"
                                  : ""}
                            </span>
                          </span>
                        </button>
                        <button
                          onClick={() => toggleFollow(p.uid)}
                          disabled={busyUid === p.uid}
                          className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold active:scale-95 ${
                            mutual
                              ? "border border-emerald-500/35 bg-emerald-500/10 text-emerald-400"
                              : st === "accepted"
                                ? "border border-line bg-graphite text-ink-2"
                                : st === "pending"
                                  ? "border border-line bg-graphite text-ink-3"
                                  : "bg-volt text-void"
                          }`}
                        >
                          {mutual ? (
                            <><UserCheck className="h-3.5 w-3.5" /> Friends</>
                          ) : st === "accepted" ? (
                            <><UserCheck className="h-3.5 w-3.5" /> Following</>
                          ) : friendRequested ? (
                            <><Clock className="h-3.5 w-3.5" /> Requested</>
                          ) : st === "pending" ? (
                            <><Clock className="h-3.5 w-3.5" /> Requested</>
                          ) : makeFriendCandidate ? (
                            <><UserPlus className="h-3.5 w-3.5" /> Make Friend</>
                          ) : (
                            <><UserPlus className="h-3.5 w-3.5" /> Follow</>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}

          {videos.length > 0 && (
            <>
              <p className="mb-2 mt-6 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Videos</p>
              <ul className="space-y-1">
                {videos.map(v => (
                  <li key={v.id}>
                    <button onClick={() => { onPickReel(v.id); onClose(); }} className="flex w-full items-center gap-3 rounded-2xl px-1 py-2 text-left active:opacity-70">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-graphite text-ink-2"><Film className="h-5 w-5" /></span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{v.exerciseChallenge.exerciseName}</span>
                        <span className="block truncate text-xs text-ink-3">{v.caption}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
      <InstantViewerModal
        instant={viewingStories?.[0] ?? null}
        frames={viewingStories ?? undefined}
        currentUid={instantUid}
        onClose={() => setViewingStories(null)}
        onMarkViewed={markInstantViewed}
        onRetrySync={retryInstantSync}
        onOpenProfile={(u) => { setViewingStories(null); onOpenProfile(u); }}
        onDelete={removeInstant}
      />
    </OverlayPortal>
  );
}
