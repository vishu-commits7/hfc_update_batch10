import { useBackClose } from "../../core/backStack";
import ProgressSummary from "../progress/ProgressSummary";
import { ProfileReelsGrid } from "../reels/ReelExtras";
import { useEffect, useRef, useState } from "react";
import { updateProfile } from "firebase/auth";
import { ArrowLeft, Camera, Check, Loader2, Lock, Globe, LogOut, Flag, Ban, MessageCircle, Swords, UserPlus, UserCheck, Clock, X, Pencil } from "lucide-react";
import OverlayPortal from "../../shared/ui/OverlayPortal";
import Avatar from "../../shared/ui/Avatar";
import { auth } from "../../core/firebase";
import { DEMO, demoProgress } from "../../core/demo";
import { logOut } from "../../core/useAuth";
import {
  getProfile, getFollowCounts, requestFollow, cancelFollow, acceptFollow, declineFollow,
  updateMyProfile, canChatWith, isMutualFriend, friendlySocialError, type SocialProfile,
} from "./social";
import { useMyIdentity, useFollowEdges, setMyAvatarFromFile } from "./useSocial";
import { tapFeedback, successFeedback } from "../../core/haptics";
import ReportSheet from "../safety/ReportSheet";
import { useBlocked, unblockUser } from "../safety/blocks";
import { InstantComposerModal, InstantViewerModal } from "../reels/InstantModals";
import { retainProfileStories, useUserInstants, type UserInstant } from "../reels/instantsStore";

interface Props {
  uid: string;
  onClose: () => void;
  onMessage?: (uid: string) => void;
  onChallenge?: (uid: string) => void;
  readOnly?: boolean;
}

export default function PublicProfileSheet({ uid, onClose, onMessage, onChallenge, readOnly = false }: Props) {
  useBackClose(true, onClose);
  const me = useMyIdentity();
  const edges = useFollowEdges();
  const isMe = me.uid === uid;
  const blockedSet = useBlocked();
  const iBlocked = blockedSet.has(uid);
  const [reporting, setReporting] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const [profile, setProfile] = useState<SocialProfile | null>(null);
  const [counts, setCounts] = useState({ followers: 0, following: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [editing, setEditing] = useState(false);
  const [focusField, setFocusField] = useState<"name" | "bio">("name");
  const [nameDraft, setNameDraft] = useState("");
  const [bioDraft, setBioDraft] = useState("");
  const bioRef = useRef<HTMLTextAreaElement | null>(null);
  const nameRef = useRef<HTMLInputElement | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const {
    uid: instantUid,
    getStoriesForUser,
    getStoryRingState,
    markInstantViewed,
    addInstant,
    updateInstant,
    removeInstant,
    retryInstantSync,
  } = useUserInstants();
  const userStories = getStoriesForUser(uid);
  const storyRing = getStoryRingState(uid);
  const [viewingStories, setViewingStories] = useState<UserInstant[] | null>(null);
  const [storyComposerOpen, setStoryComposerOpen] = useState(false);
  const [editingStory, setEditingStory] = useState<UserInstant | null>(null);
  const [profileTab, setProfileTab] = useState<"reels" | "stats" | "trophies" | "matches">("reels");

  const outgoing = edges.outgoing.get(uid);
  const incoming = edges.incoming.get(uid);
  const isFriend = isMutualFriend(edges, uid);
  const makeFriendCandidate = incoming === "accepted" && !outgoing;
  const chatOk = canChatWith(edges, uid);

  const load = async () => {
    setLoading(true);
    setError(null);
    if (DEMO) {
      const dp = demoProgress();
      setProfile({
        uid,
        displayName: me.name,
        handle: me.handle,
        avatarUrl: me.avatar,
        bio: me.bio,
        public: true,
        accountPublic: true,
        arenaWins: dp.arenaWins,
        totalWorkouts: dp.totalWorkouts,
      });
      setCounts({ followers: 0, following: 0 });
      setLoading(false);
      return;
    }
    try {
      const [p, c] = await Promise.all([getProfile(uid), getFollowCounts(uid)]);
      setProfile(p);
      setCounts(c);
      if (!p && !isMe) setError("This athlete hasn't set up a profile yet.");
    } catch (e) {
      setError(friendlySocialError(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); /* eslint-disable-next-line */ }, [uid]);
  // Live-subscribe to this user's 24h Profile Stories (enforced server-side by ownerIsPublic || accepted follower).
  useEffect(() => retainProfileStories(uid), [uid, instantUid, outgoing, incoming]);
  // refresh counts whenever my follow graph changes
  useEffect(() => {
    if (DEMO) return;
    const run = () => getFollowCounts(uid).then(setCounts).catch(() => {});
    void run();
    const t = setTimeout(run, 2500); // server counters land a moment after the change
    return () => clearTimeout(t);
  }, [edges, uid]);

  // For my own profile always show the freshest identity (local photo included).
  const shown: SocialProfile | null = isMe
    ? {
        uid,
        displayName: me.name,
        handle: me.handle,
        avatarUrl: me.avatar,
        bio: me.bio,
        public: me.profile?.public !== false,
        accountPublic: me.profile?.accountPublic === true,
        arenaWins: me.profile?.arenaWins ?? profile?.arenaWins,
        totalWorkouts: me.profile?.totalWorkouts ?? profile?.totalWorkouts,
      }
    : profile;

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try { await fn(); void tapFeedback(); } catch (e) { setError(friendlySocialError(e)); } finally { setBusy(false); }
  };

  const onPickAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setAvatarBusy(true);
    setError(null);
    try {
      await setMyAvatarFromFile(f, me.uid);
      void successFeedback();
    } catch {
      setError("Couldn't read that photo. Try a different image.");
    } finally {
      setAvatarBusy(false);
    }
  };

  const startEdit = (target: "name" | "bio" = "name") => {
    setNameDraft(me.name || "");
    setBioDraft(me.bio || "");
    setFocusField(target);
    setEditing(true);
    setTimeout(() => {
      if (target === "bio") bioRef.current?.focus();
      else nameRef.current?.focus();
    }, 50);
  };

  const saveEdit = () =>
    run(async () => {
      const name = nameDraft.trim().slice(0, 30) || me.name;
      await updateMyProfile(uid, { displayName: name, bio: bioDraft.trim().slice(0, 140) });
      try { if (auth.currentUser) await updateProfile(auth.currentUser, { displayName: name }); } catch { /* ignore */ }
      try { localStorage.setItem("kinetic_athlete_alias", name); } catch { /* ignore */ }
      setEditing(false);
      void successFeedback();
    });

  const isAcctPublic = shown ? shown.accountPublic === true : (me.profile as any)?.accountPublic === true;


  return (
    <OverlayPortal>
      <div className="fixed inset-0 z-[300] flex flex-col bg-void text-ink animate-fade-in" onClick={e => e.stopPropagation()}>
        <div
          className="flex shrink-0 items-center justify-between border-b border-line bg-carbon px-3 pb-2"
          style={{ paddingTop: "max(env(safe-area-inset-top, 0px), 36px)" }}
        >
          <button onClick={onClose} aria-label="Back" className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-ink-2 active:scale-95">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="break-all text-center text-sm font-bold leading-tight">{shown ? `@${shown.handle}` : ""}</h1>
          <div className="flex min-w-[44px] justify-end">
            {readOnly ? (
              <span className="rounded-full border border-line bg-graphite px-2.5 py-0.5 text-[10px] font-bold text-ink-2">
                Preview
              </span>
            ) : isMe ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-graphite px-2 py-0.5 text-[10px] font-semibold text-ink-3">
                {isAcctPublic ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                <span>{isAcctPublic ? "Public" : "Private"}</span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="no-scrollbar flex-1 overflow-y-auto px-5 pb-16 pt-6">
          {loading && !shown ? (
            <div className="flex flex-col items-center py-10" aria-hidden>
              <span className="h-24 w-24 animate-pulse rounded-2xl bg-graphite" />
              <span className="mt-4 h-4 w-40 animate-pulse rounded bg-graphite" />
              <span className="mt-2 h-3 w-24 animate-pulse rounded bg-graphite" />
              <span className="mt-8 h-20 w-full max-w-sm animate-pulse rounded-2xl bg-graphite" />
            </div>
          ) : !shown ? (
            <div className="py-16 text-center">
              <p className="text-sm text-ink-2">{error || "Profile unavailable."}</p>
              <button onClick={load} className="mt-4 rounded-xl bg-graphite px-4 py-2 text-xs font-bold text-ink">Retry</button>
            </div>
          ) : (
            <>
              <div className="flex flex-col items-center text-center">
                <div className="relative">
                  <button
                    type="button"
                    disabled={userStories.length === 0 && !(isMe && !readOnly)}
                    onClick={() => {
                      tapFeedback();
                      if (userStories.length > 0) {
                        setViewingStories(userStories);
                      } else if (isMe && !readOnly) {
                        setEditingStory(null);
                        setStoryComposerOpen(true);
                      }
                    }}
                    aria-label={userStories.length > 0 ? "View Story" : isMe ? "Add Story" : undefined}
                    className="rounded-full transition active:scale-95 disabled:active:scale-100"
                  >
                    <Avatar
                      src={shown.avatarUrl}
                      name={shown.displayName}
                      size={96}
                      shape="circle"
                      storyRing={storyRing}
                    />
                  </button>
                  {isMe && !readOnly && (
                    <input key="public-avatar-file" ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickAvatar} />
                  )}
                </div>

                {editing ? (
                  <div className="mt-4 w-full max-w-xs space-y-2 text-left">
                    <label className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Name</label>
                    <input
                      ref={nameRef}
                      type="text"
                      value={nameDraft}
                      onChange={e => setNameDraft(e.target.value)}
                      placeholder="Your display name"
                      maxLength={30}
                      autoFocus={focusField === "name"}
                      className="w-full select-text rounded-xl border border-line bg-carbon px-3 py-2.5 text-base text-ink outline-none focus:border-volt"
                    />
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Bio</label>
                      <span className="text-[10px] tabular-nums text-ink-3">{bioDraft.length}/140</span>
                    </div>
                    <textarea
                      ref={bioRef}
                      value={bioDraft}
                      onChange={e => setBioDraft(e.target.value)}
                      placeholder="Write a short bio..."
                      maxLength={140}
                      rows={3}
                      autoFocus={focusField === "bio"}
                      className="w-full select-text resize-none rounded-xl border border-line bg-carbon px-3 py-2.5 text-base text-ink outline-none focus:border-volt"
                    />
                    <div className="flex gap-2 pt-1">
                      <button type="button" onClick={() => setEditing(false)} className="flex-1 rounded-xl border border-line bg-graphite py-2.5 text-sm font-semibold text-ink-2">Cancel</button>
                      <button type="button" onClick={saveEdit} disabled={busy} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-volt py-2.5 text-sm font-bold text-void">
                        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <h2 className="mt-3 text-xl font-bold">{shown.displayName}</h2>
                    {isMe && !readOnly ? (
                      <button
                        type="button"
                        onClick={() => startEdit("bio")}
                        className="mt-1.5 inline-flex max-w-xs items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm text-ink-2 hover:bg-graphite active:scale-95 transition-all cursor-pointer"
                      >
                        <span className={shown.bio ? "text-ink-2" : "text-ink-3"}>
                          {shown.bio || "Bio"}
                        </span>
                        <Pencil className="h-3 w-3 shrink-0 text-ink-3" />
                      </button>
                    ) : shown.bio ? (
                      <p className="mt-1.5 max-w-xs text-sm text-ink-2">{shown.bio}</p>
                    ) : null}
                  </>
                )}
              </div>

              <div className="mx-auto mt-5 grid max-w-sm grid-cols-4 gap-2">
                {[
                  { k: "Followers", v: counts.followers },
                  { k: "Following", v: counts.following },
                  { k: "Wins", v: shown.arenaWins || 0 },
                  { k: "Workouts", v: shown.totalWorkouts || 0 },
                ].map(s => (
                  <div key={s.k} className="rounded-xl border border-line bg-carbon py-2.5 text-center">
                    <p className="text-lg font-bold tabular-nums">{s.v}</p>
                    <p className="text-[10px] font-medium uppercase tracking-wide text-ink-3">{s.k}</p>
                  </div>
                ))}
              </div>

              {!isMe && me.signedIn && (
                <div className="mx-auto mt-3.5 max-w-sm space-y-2">
                  {incoming === "pending" && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-carbon p-2.5">
                      <p className="min-w-0 flex-1 truncate text-xs font-medium text-ink-2">{shown.displayName}</p>
                      <div className="flex shrink-0 gap-1.5">
                        <button
                          onClick={() => run(async () => {
                            await acceptFollow(me.uid!, uid);
                            if (!outgoing) await requestFollow(me.uid!, uid);
                          })}
                          className="rounded-lg bg-volt px-2.5 py-1.5 text-xs font-bold text-void"
                        >
                          Make Friend
                        </button>
                        <button onClick={() => run(() => acceptFollow(me.uid!, uid))} className="rounded-lg border border-line bg-graphite px-2.5 py-1.5 text-xs font-semibold text-ink">Accept</button>
                        <button onClick={() => run(() => declineFollow(me.uid!, uid))} aria-label="Decline" className="rounded-lg bg-graphite px-2 py-1.5 text-ink-2"><X className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                  )}
                  <div className="flex gap-2">
                    {isFriend ? (
                      <button onClick={() => run(() => cancelFollow(me.uid!, uid))} className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-sm font-semibold text-emerald-400">
                        <UserCheck className="h-4 w-4" /> Friends
                      </button>
                    ) : outgoing === "accepted" ? (
                      <button onClick={() => run(() => cancelFollow(me.uid!, uid))} className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-graphite text-sm font-semibold text-ink">
                        <UserCheck className="h-4 w-4" /> Following
                      </button>
                    ) : outgoing === "pending" ? (
                      <button onClick={() => run(() => cancelFollow(me.uid!, uid))} className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-graphite text-sm font-semibold text-ink-2">
                        <Clock className="h-4 w-4" /> Requested
                      </button>
                    ) : makeFriendCandidate ? (
                      <button onClick={() => run(() => requestFollow(me.uid!, uid))} disabled={busy} className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-volt text-sm font-bold text-void active:scale-95">
                        <UserPlus className="h-4 w-4" /> Make Friend
                      </button>
                    ) : (
                      <button onClick={() => run(() => requestFollow(me.uid!, uid))} disabled={busy} className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-volt text-sm font-bold text-void active:scale-95">
                        <UserPlus className="h-4 w-4" /> Follow
                      </button>
                    )}
                    {onMessage && (
                      <button
                        onClick={() => chatOk ? onMessage(uid) : setError("Follow required.")}
                        className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-line text-sm font-semibold ${chatOk ? "bg-graphite text-ink" : "bg-carbon text-ink-3"}`}
                      >
                        <MessageCircle className="h-4 w-4" /> Message
                      </button>
                    )}
                    {onChallenge && (
                      <button
                        onClick={() => onChallenge(uid)}
                        aria-label="Challenge"
                        className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-line bg-graphite text-ink-2 active:scale-95"
                      >
                        <Swords className="h-4 w-4" />
                      </button>
                    )}
                    {iBlocked && (
                      <button
                        onClick={() => { void unblockUser(uid); setFlash("Unblocked."); }}
                        aria-label="Unblock"
                        className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-line bg-graphite text-ink-2 active:scale-95"
                      >
                        <Ban className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      onClick={() => setReporting(true)}
                      aria-label="Report or block"
                      className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-line bg-graphite text-ink-2 active:scale-95"
                    >
                      <Flag className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}

              {isMe && !readOnly && !editing && (
                <div className="mx-auto mt-3.5 flex max-w-sm gap-2">
                  <button type="button" onClick={() => startEdit("name")} className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-line bg-graphite text-sm font-semibold text-ink">
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={avatarBusy}
                    aria-label="Change profile photo"
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-line bg-graphite px-4 text-sm font-semibold text-ink active:scale-95"
                  >
                    {avatarBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                    <span>Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { void logOut(); onClose(); }}
                    aria-label="Log out"
                    className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border border-line bg-graphite text-rose-400 active:scale-95"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              )}

              {!isMe && !me.signedIn && (
                <p className="mx-auto mt-3.5 max-w-sm text-center text-xs text-ink-3">Sign in to follow</p>
              )}

              {flash && <p className="mx-auto mt-3 max-w-sm rounded-xl bg-graphite px-3 py-2 text-center text-xs text-ink-2">{flash}</p>}
              {error && <p className="mx-auto mt-3 max-w-sm rounded-xl bg-rose-500/10 px-3 py-2 text-center text-xs font-medium text-crimson">{error}</p>}

              {reporting && shown && (
                <ReportSheet
                  target={{ type: "user", targetId: uid, ownerUid: uid, ownerName: shown.displayName }}
                  onClose={() => setReporting(false)}
                  onDone={setFlash}
                />
              )}

              {/* Profiles strictly show 24h Stories via the Avatar ring (Instants stay Friends-only in Home & Feed). */}

              {/* Click-to-reveal profile tabs (keeps profile minimal, no wall of text) */}
              <div className="mx-auto mt-5 flex max-w-sm gap-1 rounded-2xl border border-line bg-carbon p-1">
                {(
                  [
                    ["reels", "Reels"],
                    ["stats", "Stats"],
                    ["trophies", "Trophies"],
                    ["matches", "Arena"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => { tapFeedback(); setProfileTab(k); }}
                    className={`min-h-[38px] flex-1 rounded-xl text-xs font-semibold transition ${
                      profileTab === k ? "bg-volt text-void" : "text-ink-2 hover:text-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {profileTab === "reels" ? (
                <ProfileReelsGrid uid={shown.uid} hideTitle />
              ) : (
                <ProgressSummary uid={shown.uid} hideStats section={profileTab} />
              )}
            </>
          )}
        </div>
        <InstantComposerModal
          open={storyComposerOpen}
          initial={editingStory}
          defaultKind="story"
          accountPublic={shown?.accountPublic === true}
          onClose={() => { setStoryComposerOpen(false); setEditingStory(null); }}
          onSave={(data) => {
            if (editingStory) updateInstant(editingStory.id, data);
            else addInstant(data);
            setStoryComposerOpen(false);
            setEditingStory(null);
          }}
        />
        <InstantViewerModal
          instant={viewingStories?.[0] ?? null}
          frames={viewingStories ?? undefined}
          currentUid={instantUid}
          accountPublic={shown?.accountPublic === true}
          onClose={() => setViewingStories(null)}
          onMarkViewed={markInstantViewed}
          onRetrySync={retryInstantSync}
          onAddFrame={isMe && !readOnly ? () => {
            setViewingStories(null);
            setEditingStory(null);
            setStoryComposerOpen(true);
          } : undefined}
          onEdit={(inst) => {
            setViewingStories(null);
            setEditingStory(inst);
            setStoryComposerOpen(true);
          }}
          onDelete={(id) => {
            removeInstant(id);
            setViewingStories((prev) => {
              if (!prev) return null;
              const next = prev.filter((x) => x.id !== id);
              return next.length > 0 ? next : null;
            });
          }}
        />
      </div>
    </OverlayPortal>
  );
}
