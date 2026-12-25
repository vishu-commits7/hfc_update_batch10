import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, Heart, MessageCircle, Camera, X, Send, Loader2,
  Trash2, ImageOff, Flag,
} from "lucide-react";
import { ErrorState, EmptyState, EmptyAction, SkeletonLines } from "../../shared/ui/StateViews";
import { useAuthUser, getUserProfile, UserProfileDoc } from "../../core/useAuth";
import { compressImageToBlob } from "../../core/imageCompress";
import { tapFeedback, successFeedback } from "../../core/haptics";
import {
  CommunityPost, CommunityComment, createPost, subscribeToFeed, toggleLike,
  subscribeToComments, addComment, deletePost,
} from "./community";
import AuthScreen from "../account/AuthScreen";
import PublicProfileSheet from "./PublicProfileSheet";
import OverlayPortal from "../../shared/ui/OverlayPortal";
import Avatar from "../../shared/ui/Avatar";
import { useMyIdentity } from "./useSocial";
import { useBlocked } from "../safety/blocks";
import ReportSheet, { type ReportTarget } from "../safety/ReportSheet";
import { InstantViewerModal } from "../reels/InstantModals";
import { useRetainProfileStories, useUserInstants, type UserInstant } from "../reels/instantsStore";

interface CommunityGalleryProps {
  onBack: () => void;
}

function timeAgo(ts: { toDate: () => Date } | null | undefined) {
  if (!ts) return "just now";
  const diffMs = Date.now() - ts.toDate().getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function CommunityGallery({ onBack }: CommunityGalleryProps) {
  const { user, loading } = useAuthUser();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-void">
        <Loader2 className="h-6 w-6 animate-spin text-ink-3" />
      </div>
    );
  }

  if (!user) return <AuthScreen onBack={onBack} onAuthed={() => {}} />;

  return <FeedView uid={user.uid} onBack={onBack} />;
}

function FeedView({ uid, onBack }: { uid: string; onBack: () => void }) {
  const [posts, setPosts] = useState<CommunityPost[] | null>(null);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [commentsPost, setCommentsPost] = useState<CommunityPost | null>(null);
  const [profileUid, setProfileUid] = useState<string | null>(null);
  const tab = "feed" as const;
  const [feedError, setFeedError] = useState<string | null>(null);
  const [feedTry, setFeedTry] = useState(0);
  const me = useMyIdentity();
  const blocked = useBlocked();
  const [feedMax, setFeedMax] = useState(30); // newest 30; "Load more" adds 30
  const { uid: instantUid, hasUnseenStoryForUser, getStoriesForUser, markInstantViewed, removeInstant, retryInstantSync } = useUserInstants();
  const [viewingStories, setViewingStories] = useState<UserInstant[] | null>(null);
  useRetainProfileStories((posts ?? []).filter((p) => !blocked.has(p.uid)).map((p) => p.uid), instantUid, 20);

  useEffect(() => {
    setFeedError(null);
    if (feedMax === 30) setPosts(null);
    // hidden = reported by several people and waiting for a moderator; the author still sees their own
    const unsub = subscribeToFeed(all => setPosts(all.filter(p => !(p as CommunityPost & { hidden?: boolean }).hidden || p.uid === uid)), feedMax, () => {
      setPosts([]);
      setFeedError("Couldn't load the community feed. Check your connection and try again.");
    });
    return unsub;
  }, [feedTry, feedMax]);

  useEffect(() => {
    getUserProfile(uid).then(setProfile);
  }, [uid]);

  return (
    <div className="max-w-3xl mx-auto animate-fade-in text-ink pb-12">
      <div className="mb-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button
            onClick={onBack}
            className="group flex h-10 w-10 items-center justify-center rounded-full border border-line bg-carbon text-ink-2 shadow-xs transition-all hover:border-line-strong hover:bg-void"
            title="Back"
          >
            <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
          </button>
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-volt">Kinetic Community</span>
            <h1 className="font-sans text-2xl font-black uppercase tracking-tight text-ink">Progress Feed</h1>
          </div>
        </div>
        <button aria-label="Open your profile" onClick={() => setProfileUid(uid)} className="flex shrink-0 items-center justify-center rounded-full">
          <Avatar src={me.avatar} name={me.name} size={40} storyRing={hasUnseenStoryForUser(uid) ? "unseen" : "none"} />
        </button>
      </div>
      {tab === "feed" && (
      <div>
        {!feedError && (
          <button
            onClick={() => setComposerOpen(true)}
            className="mb-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-volt py-3.5 text-xs font-black uppercase tracking-wider text-void active:scale-95"
          >
            <Camera className="h-4 w-4" /> Share Your Progress
          </button>
        )}

        {feedError ? (
          <ErrorState message={feedError} onRetry={() => setFeedTry(n => n + 1)} />
        ) : posts === null ? (
          <div className="space-y-4">
            {[0, 1, 2].map(i => <PostCardSkeleton key={i} />)}
          </div>
        ) : posts.length === 0 ? (
          <EmptyState icon={<ImageOff className="h-6 w-6" />} title="No posts yet" body="Be the first to share your progress with the community." action={<EmptyAction label="Share a photo" onClick={() => setComposerOpen(true)} />} />
        ) : (
          <div className="space-y-4">
            {posts.filter(p => !blocked.has(p.uid)).map(post => (
              <PostCard
                key={post.id}
                post={post}
                myUid={uid}
                onOpenComments={() => setCommentsPost(post)}
                onOpenProfile={() => setProfileUid(post.uid)}
                onOpenStory={() => {
                  const s = getStoriesForUser(post.uid);
                  if (s.length > 0) setViewingStories(s);
                }}
                hasUnseenStory={hasUnseenStoryForUser(post.uid)}
                onDeleted={() => {}}
              />
            ))}
            {posts.length >= feedMax && feedMax < 150 && (
              <button onClick={() => setFeedMax(n => n + 30)} className="mx-auto block min-h-[44px] rounded-full border border-line bg-carbon px-5 text-xs font-bold text-ink-2">Load more</button>
            )}
          </div>
        )}
      </div>
      )}

      {composerOpen && (
        <OverlayPortal><Composer uid={uid} profile={profile} onClose={() => setComposerOpen(false)} /></OverlayPortal>
      )}
      {commentsPost && (
        <OverlayPortal><CommentsSheet post={commentsPost} myUid={uid} onClose={() => setCommentsPost(null)} /></OverlayPortal>
      )}
      {profileUid && (
        <PublicProfileSheet uid={profileUid} onClose={() => setProfileUid(null)} />
      )}
      <InstantViewerModal
        instant={viewingStories?.[0] ?? null}
        frames={viewingStories ?? undefined}
        currentUid={instantUid}
        onClose={() => setViewingStories(null)}
        onMarkViewed={markInstantViewed}
        onRetrySync={retryInstantSync}
        onOpenProfile={(u) => { setViewingStories(null); setProfileUid(u); }}
        onDelete={removeInstant}
      />
    </div>
  );
}

/** A shimmering placeholder shaped like a post card / leaderboard row —
 *  used while Firestore's first snapshot is still loading, so the feed
 *  feels like it's materializing rather than staring at a blank spinner. */
function Shimmer({ className }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-graphite ${className || ""}`} />;
}

function PostCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-carbon shadow-sm">
      <div className="flex items-center gap-2.5 px-4 py-3">
        <Shimmer className="h-8 w-8 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Shimmer className="h-3 w-24" />
          <Shimmer className="h-2.5 w-16" />
        </div>
      </div>
      <Shimmer className="aspect-square w-full rounded-none" />
      <div className="space-y-2 px-4 py-3">
        <Shimmer className="h-3 w-3/4" />
        <Shimmer className="h-4 w-20" />
      </div>
    </div>
  );
}

function PostCard({ post, myUid, onOpenComments, onOpenProfile, onOpenStory, hasUnseenStory, onDeleted }: {
  key?: string; post: CommunityPost; myUid: string; onOpenComments: () => void; onOpenProfile: () => void; onOpenStory?: () => void; hasUnseenStory?: boolean; onDeleted: () => void;
}) {
  const liked = post.likedBy?.includes(myUid);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [reportMsg, setReportMsg] = useState<string | null>(null);

  const handleLike = async () => {
    if (busy) return;
    setBusy(true);
    if (liked) tapFeedback(); else successFeedback();
    try { await toggleLike(post.id, myUid, !!liked); } finally { setBusy(false); }
  };

  const handleDelete = async () => {
    await deletePost(post as CommunityPost & { storagePath?: string });
    onDeleted();
  };

  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-carbon shadow-sm">
      <div className="flex w-full items-center gap-2.5 px-4 py-3 text-left">
        <button
          type="button"
          onClick={() => {
            if (hasUnseenStory && onOpenStory) {
              tapFeedback();
              onOpenStory();
            } else {
              onOpenProfile();
            }
          }}
          aria-label={hasUnseenStory ? `View ${post.displayName || "Athlete"}'s Story` : `Open ${post.displayName || "Athlete"}'s profile`}
          className="shrink-0 rounded-full active:scale-95"
        >
          <Avatar
            src={post.avatarUrl}
            name={post.displayName || "Athlete"}
            size={34}
            storyRing={hasUnseenStory ? "unseen" : "none"}
          />
        </button>
        <button type="button" onClick={onOpenProfile} className="min-w-0 flex-1 text-left">
          <p className="truncate text-xs font-black text-ink">{post.displayName || "Anonymous"}</p>
          <p className="text-[11px] text-ink-3">{timeAgo(post.createdAt)}</p>
        </button>
        {post.uid === myUid ? (
          <span onClick={() => handleDelete()} className="cursor-pointer rounded-full p-1.5 text-ink-3 hover:bg-red-50 hover:text-red-400">
            <Trash2 className="h-4 w-4" />
          </span>
        ) : (
          <span role="button" aria-label="Report this post" onClick={() => { tapFeedback(); setReport({ type: "post", targetId: post.id, ownerUid: post.uid, ownerName: post.displayName || "this person" }); }} className="flex h-11 w-11 items-center justify-center rounded-full text-ink-3">
            <Flag className="h-4 w-4" />
          </span>
        )}
        {report && <ReportSheet target={report} onClose={() => setReport(null)} onDone={msg => setReportMsg(msg)} />}
        {reportMsg && <span className="sr-only" role="status">{reportMsg}</span>}
      </div>

      <img src={post.photoUrl} alt={post.caption} className="aspect-square w-full object-cover" />

      <div className="px-4 py-3">
        {post.caption && <p className="mb-2 text-sm text-ink-2">{post.caption}</p>}
        <div className="flex items-center gap-4">
          <button aria-label={liked ? "Unlike this post" : "Like this post"} onClick={handleLike} className="flex min-h-[44px] min-w-[44px] items-center gap-1.5 text-xs font-black text-ink-3">
            <Heart className={`h-[18px] w-[18px] ${liked ? "fill-red-500 text-red-500" : "text-ink-3"}`} />
            {post.likeCount || 0}
          </button>
          <button onClick={onOpenComments} className="flex items-center gap-1.5 text-xs font-black text-ink-3">
            <MessageCircle className="h-[18px] w-[18px] text-ink-3" /> Comment
          </button>
        </div>
      </div>
    </div>
  );
}

function Composer({ uid, profile, onClose }: { uid: string; profile: UserProfileDoc | null; onClose: () => void }) {
  const [preview, setPreview] = useState<{ blob: Blob; url: string } | null>(null);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const blob = await compressImageToBlob(file);
      setPreview({ blob, url: URL.createObjectURL(blob) });
    } catch { setError("Could not process that photo."); }
  };

  const post = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      await createPost({
        uid,
        displayName: profile?.displayName || "Anonymous",
        avatarUrl: profile?.avatarUrl ?? null,
        caption: caption.trim(),
        photoBlob: preview.blob,
      });
      onClose();
    } catch {
      setError("Could not post right now — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[240] flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-sm rounded-3xl bg-carbon p-5" onClick={e => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-black">Share Your Progress</h3>
          <button onClick={onClose}><X className="h-5 w-5 text-ink-3" /></button>
        </div>

        {preview ? (
          <img src={preview.url} className="mb-3 max-h-72 w-full rounded-2xl object-cover" alt="Preview" />
        ) : (
          <button onClick={() => fileRef.current?.click()} className="mb-3 flex h-56 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line text-ink-3">
            <Camera className="h-7 w-7" />
            <span className="text-xs font-bold">Tap to choose a photo</span>
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={pick} className="hidden" />

        {preview && (
          <button onClick={() => fileRef.current?.click()} className="mb-3 text-xs font-bold text-volt underline">Choose a different photo</button>
        )}

        <input
          value={caption}
          onChange={e => setCaption(e.target.value)}
          placeholder="Say something about this progress..."
          className="mb-3 w-full rounded-xl border border-line px-3 py-2.5 text-sm outline-none focus:border-blue-500"
        />

        {error && <p className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-xs font-bold text-red-600">{error}</p>}

        <button
          onClick={post}
          disabled={!preview || busy}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-volt py-3 text-xs font-black uppercase tracking-wider text-void disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Post to Community
        </button>
      </div>
    </div>
  );
}

function CommentsSheet({ post, myUid, onClose }: { post: CommunityPost; myUid: string; onClose: () => void }) {
  const [comments, setComments] = useState<CommunityComment[] | null>(null);
  const blocked = useBlocked();
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [reportMsg, setReportMsg] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [myName, setMyName] = useState("Anonymous");
  const [failed, setFailed] = useState(false);
  const [tryN, setTryN] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { getUserProfile(myUid).then(p => p && setMyName(p.displayName)); }, [myUid]);
  useEffect(() => {
    setFailed(false);
    setComments(null);
    return subscribeToComments(post.id, c => { setFailed(false); setComments(c); }, () => { setFailed(true); setComments([]); });
  }, [post.id, tryN]);

  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await addComment(post.id, myUid, myName, text.trim());
      setText("");
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[240] flex flex-col justify-end bg-black/60" onClick={onClose}>
      <div className="flex max-h-[75vh] flex-col rounded-t-3xl bg-carbon" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h3 className="text-sm font-black">Comments</h3>
          <button onClick={onClose}><X className="h-5 w-5 text-ink-3" /></button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {failed ? (
            <ErrorState message="Couldn't load the comments." onRetry={() => setTryN(n => n + 1)} />
          ) : comments === null ? (
            <SkeletonLines rows={3} />
          ) : comments.length === 0 ? (
            <EmptyState icon={<MessageCircle className="h-6 w-6" />} title="No comments yet" body="Say something encouraging." action={<EmptyAction label="Write a comment" onClick={() => inputRef.current?.focus()} />} />
          ) : comments.filter(c => !blocked.has(c.uid)).map(c => (
            <div key={c.id} className="flex items-start gap-2 rounded-2xl bg-void px-3.5 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-black text-ink">{c.displayName}</p>
                <p className="mt-0.5 text-sm text-ink-2">{c.text}</p>
              </div>
              {c.uid !== myUid && (
                <button aria-label="Report this comment" onClick={() => { tapFeedback(); setReport({ type: "postComment", targetId: `${post.id}/${c.id}`, ownerUid: c.uid, ownerName: c.displayName || "this person" }); }} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-3">
                  <Flag className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
          {reportMsg && <p className="text-center text-xs text-ink-3">{reportMsg}</p>}
          {report && <ReportSheet target={report} onClose={() => setReport(null)} onDone={setReportMsg} />}
        </div>
        <div className="flex items-center gap-2 border-t border-line p-4">
          <input
            ref={inputRef}
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => e.key === "Enter" && send()}
            placeholder="Add a comment..."
            className="flex-1 rounded-xl border border-line px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
          />
          <button aria-label="Send comment" onClick={send} disabled={busy || !text.trim()} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-volt text-void disabled:opacity-40">
            <Send className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
