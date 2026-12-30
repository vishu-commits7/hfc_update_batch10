import { useEffect, useMemo, useState } from "react";
import { MessageCircle, Search, UserCheck, Users, X } from "lucide-react";
import Avatar from "../../shared/ui/Avatar";
import { EmptyAction, EmptyState, SkeletonRows } from "../../shared/ui/StateViews";
import { DEMO } from "../../core/demo";
import { tapFeedback } from "../../core/haptics";
import {
  acceptFollow,
  declineFollow,
  friendlySocialError,
  listFollowersToFriend,
  requestFollow,
  subscribeChats,
  type ChatSummary,
} from "./social";
import { useFollowEdges, useMyIdentity } from "./useSocial";
import { useProfiles } from "./useProfiles";
import { useBlocked } from "../safety/blocks";
import { useRetainProfileStories, useUserInstants, type UserInstant } from "../reels/instantsStore";
import FriendsAndChatHub from "./FriendsAndChatHub";
import PeopleSearch from "./PeopleSearch";
import PublicProfileSheet from "./PublicProfileSheet";
import { InstantViewerModal } from "../reels/InstantModals";

interface FriendsTabProps {
  onSignIn?: () => void;
  onChallenge?: (uid: string) => void;
  onOpenArena?: () => void;
}

function shortClock(ms: number) {
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (diffMin < 1) return "now";
  if (diffMin < 60) return `${diffMin}m`;
  if (diffMin < 1440) return `${Math.floor(diffMin / 60)}h`;
  return new Date(ms).toLocaleDateString([], { month: "short", day: "numeric" });
}

import { DEMO_FRIENDS, demoThread } from "./demoChats";

export default function FriendsTab({ onSignIn, onOpenArena }: FriendsTabProps) {
  const me = useMyIdentity();
  const edges = useFollowEdges();
  const blockedSet = useBlocked();
  const { uid: instantUid, getStoryRingState, getStoriesForUser, markInstantViewed, removeInstant, retryInstantSync } = useUserInstants();

  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [chatOpenUid, setChatOpenUid] = useState<string | null>(null);
  const [chatHubOpen, setChatHubOpen] = useState(false);
  const [profileUid, setProfileUid] = useState<string | null>(null);
  const [viewingStories, setViewingStories] = useState<UserInstant[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (DEMO || !me.uid) {
      setChats([]);
      return;
    }
    return subscribeChats(
      me.uid,
      (list) => setChats(list.filter((c) => !c.members.some((m) => m !== me.uid && blockedSet.has(m)))),
      () => setChats([]),
    );
  }, [me.uid, blockedSet]);

  const requests = useMemo(
    () => [...edges.incoming.entries()].filter(([u, s]) => s === "pending" && !blockedSet.has(u)).map(([u]) => u),
    [edges, blockedSet],
  );
  const followersToFriend = useMemo(
    () => listFollowersToFriend(edges).filter((u) => !blockedSet.has(u)),
    [edges, blockedSet],
  );
  const mutualFriends = useMemo(() => {
    const list: string[] = [];
    edges.outgoing.forEach((s, u) => {
      if (s === "accepted" && edges.incoming.get(u) === "accepted" && !blockedSet.has(u)) list.push(u);
    });
    return list;
  }, [edges, blockedSet]);

  const allUids = useMemo(
    () => [
      ...new Set([
        ...requests,
        ...followersToFriend,
        ...mutualFriends,
        ...(chats ?? []).map((c) => c.members.find((m) => m !== me.uid) || "").filter(Boolean),
      ]),
    ],
    [requests, followersToFriend, mutualFriends, chats, me.uid],
  );

  useRetainProfileStories(!DEMO && me.uid ? allUids : [], instantUid, 24);
  const profiles = useProfiles(DEMO ? [] : allUids);

  const openDirectChat = (uid: string) => {
    tapFeedback();
    setChatOpenUid(uid);
    setChatHubOpen(true);
  };

  if (DEMO) {
    return (
      <div className="no-scrollbar flex-1 space-y-3 overflow-y-auto px-0.5 pb-4">
        <button
          type="button"
          onClick={() => { tapFeedback(); setSearchOpen(true); }}
          className="flex h-11 w-full items-center gap-2.5 rounded-2xl border border-line bg-carbon px-3.5 text-left text-xs text-ink-3"
        >
          <Search className="h-4 w-4 shrink-0" strokeWidth={1.6} />
          <span>Find athletes &amp; friends…</span>
        </button>

        <div className="space-y-1.5">
          <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Friends</p>
          {DEMO_FRIENDS.map((f) => (
            <div key={f.uid} className="flex items-center gap-3 rounded-2xl border border-line bg-carbon p-3">
              <Avatar name={f.name} size={42} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-bold text-ink">{f.name}</p>
                  <span className="shrink-0 text-[10px] text-ink-3">{shortClock(demoThread(f.uid).at(-1)?.createdAt ?? Date.now())}</span>
                </div>
                <p className="truncate text-xs text-ink-3">{demoThread(f.uid).at(-1)?.text}</p>
              </div>
              <button
                type="button"
                onClick={() => openDirectChat(f.uid)}
                aria-label={`Chat with ${f.name}`}
                className="flex h-11 shrink-0 items-center gap-1 rounded-full bg-volt px-3 text-xs font-bold text-void active:scale-95"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>Chat</span>
              </button>
            </div>
          ))}
        </div>
        {chatHubOpen && <FriendsAndChatHub isOpen onClose={() => setChatHubOpen(false)} initialChatUid={chatOpenUid} />}
        {searchOpen && (
          <PeopleSearch
            onClose={() => setSearchOpen(false)}
            onOpenProfile={(u) => { setSearchOpen(false); setProfileUid(u); }}
            onPickReel={() => setSearchOpen(false)}
          />
        )}
      </div>
    );
  }

  if (!me.uid) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4">
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="Connect with friends"
          body="Sign in to view mutual friends, requests, and message directly."
          action={onSignIn ? <EmptyAction label="Sign in" onClick={onSignIn} /> : undefined}
        />
      </div>
    );
  }

  const chatByUid = new Map<string, ChatSummary>();
  (chats ?? []).forEach((c) => {
    const other = c.members.find((m) => m !== me.uid);
    if (other) chatByUid.set(other, c);
  });

  const sortedFriends = [...new Set([...mutualFriends, ...chatByUid.keys()])].sort((a, b) => {
    const ta = chatByUid.get(a)?.updatedAt ?? 0;
    const tb = chatByUid.get(b)?.updatedAt ?? 0;
    return tb - ta;
  });

  return (
    <div className="no-scrollbar flex-1 space-y-4 overflow-y-auto px-0.5 pb-4">
      <button
        type="button"
        onClick={() => { tapFeedback(); setSearchOpen(true); }}
        className="flex h-11 w-full items-center gap-2.5 rounded-2xl border border-line bg-carbon px-3.5 text-left text-xs text-ink-3 transition hover:border-line-strong"
      >
        <Search className="h-4 w-4 shrink-0" strokeWidth={1.6} />
        <span>Search athletes to add friends…</span>
      </button>

      {err && (
        <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-center text-xs font-medium text-crimson">
          {err}
        </p>
      )}

      {/* Pending requests & followers you can add back as friends */}
      {(requests.length > 0 || followersToFriend.length > 0) && (
        <section className="space-y-2">
          <p className="flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
            <UserCheck className="h-3.5 w-3.5 text-volt" />
            <span>{requests.length ? `Requests (${requests.length})` : "Followers"}</span>
          </p>
          <ul className="space-y-2">
            {requests.map((uid) => {
              const p = profiles.get(uid);
              const storyRing = getStoryRingState(uid);
              const stories = getStoriesForUser(uid);
              return (
                <li key={uid} className="rounded-2xl border border-line bg-carbon p-3 space-y-2">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => (stories.length > 0 ? setViewingStories(stories) : setProfileUid(uid))}
                      className="shrink-0 rounded-full active:scale-95"
                    >
                      <Avatar src={p?.avatarUrl} name={p?.displayName || "Athlete"} size={40} storyRing={storyRing} />
                    </button>
                    <button type="button" onClick={() => setProfileUid(uid)} className="min-w-0 flex-1 text-left">
                      <p className="truncate text-sm font-bold text-ink">{p?.displayName || "Athlete"}</p>
                      <p className="truncate text-xs text-ink-3">Follow request</p>
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void tapFeedback();
                        void acceptFollow(me.uid!, uid)
                          .then(() => { if (!edges.outgoing.has(uid)) return requestFollow(me.uid!, uid); })
                          .catch((e) => setErr(friendlySocialError(e)));
                      }}
                      className="min-h-11 flex-1 rounded-full bg-volt py-2 text-xs font-bold text-void active:scale-95"
                    >
                      Accept &amp; follow
                    </button>
                    <button
                      type="button"
                      onClick={() => void acceptFollow(me.uid!, uid).catch((e) => setErr(friendlySocialError(e)))}
                      className="min-h-11 flex-1 rounded-full border border-line bg-graphite py-2 text-xs font-semibold text-ink active:scale-95"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      aria-label="Decline"
                      onClick={() => void declineFollow(me.uid!, uid).catch((e) => setErr(friendlySocialError(e)))}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-graphite text-ink-2 active:scale-95"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}

            {followersToFriend.map((uid) => {
              const p = profiles.get(uid);
              const storyRing = getStoryRingState(uid);
              const stories = getStoriesForUser(uid);
              return (
                <li key={uid} className="flex items-center gap-3 rounded-2xl border border-line bg-carbon p-3">
                  <button
                    type="button"
                    onClick={() => (stories.length > 0 ? setViewingStories(stories) : setProfileUid(uid))}
                    className="shrink-0 rounded-full active:scale-95"
                  >
                    <Avatar src={p?.avatarUrl} name={p?.displayName || "Athlete"} size={40} storyRing={storyRing} />
                  </button>
                  <button type="button" onClick={() => setProfileUid(uid)} className="min-w-0 flex-1 text-left">
                    <p className="truncate text-sm font-bold text-ink">{p?.displayName || "Athlete"}</p>
                    <p className="truncate text-xs text-ink-3">Follows you</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void requestFollow(me.uid!, uid).catch((e) => setErr(friendlySocialError(e)))}
                    className="shrink-0 rounded-full bg-volt px-3.5 py-2 text-xs font-bold text-void active:scale-95"
                  >
                    Add back
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Mutual Friends & Direct Chats */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">
            Friends &amp; Chats ({sortedFriends.length})
          </p>
          {sortedFriends.length > 0 && (
            <button
              type="button"
              onClick={() => { tapFeedback(); setChatOpenUid(null); setChatHubOpen(true); }}
              className="text-[11px] font-semibold text-volt"
            >
              All messages
            </button>
          )}
        </div>

        {chats === null ? (
          <SkeletonRows rows={3} />
        ) : sortedFriends.length === 0 ? (
          <EmptyState
            icon={<MessageCircle className="h-6 w-6" />}
            title="No friends yet"
            body="Chat after a follow is accepted. Follow each other to share Instants."
            action={<EmptyAction label="Find athletes" onClick={() => setSearchOpen(true)} />}
          />
        ) : (
          <ul className="space-y-2">
            {sortedFriends.map((uid) => {
              const p = profiles.get(uid);
              const chat = chatByUid.get(uid);
              const storyRing = getStoryRingState(uid);
              const stories = getStoriesForUser(uid);
              return (
                <li key={uid} className="flex items-center gap-3 rounded-2xl border border-line bg-carbon p-3">
                  <button
                    type="button"
                    onClick={() => {
                      tapFeedback();
                      if (stories.length > 0) setViewingStories(stories);
                      else setProfileUid(uid);
                    }}
                    className="shrink-0 rounded-full active:scale-95"
                  >
                    <Avatar src={p?.avatarUrl} name={p?.displayName || "Athlete"} size={44} storyRing={storyRing} />
                  </button>
                  <button
                    type="button"
                    onClick={() => openDirectChat(uid)}
                    className="min-w-0 flex-1 text-left active:opacity-75"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-ink">{p?.displayName || "Athlete"}</span>
                      {chat && <span className="shrink-0 text-[10px] text-ink-3">{shortClock(chat.updatedAt)}</span>}
                    </div>
                    <p className={`truncate text-xs ${chat?.unread ? "font-bold text-ink" : "text-ink-3"}`}>
                      {chat?.unread && <span aria-label="Unread" className="mr-1 inline-block h-2 w-2 rounded-full bg-volt" />}
                      {chat ? `${chat.lastSender === me.uid ? "You: " : ""}${chat.lastMessage}` : (p?.handle ? `@${p.handle}` : "Tap to message")}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => openDirectChat(uid)}
                    aria-label={`Chat with ${p?.displayName || "Athlete"}`}
                    className="flex h-11 shrink-0 items-center gap-1 rounded-full bg-volt/15 px-3 text-xs font-bold text-volt active:scale-95"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Chat</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {searchOpen && (
        <PeopleSearch
          onClose={() => setSearchOpen(false)}
          onOpenProfile={(u) => { setSearchOpen(false); setProfileUid(u); }}
          onPickReel={() => setSearchOpen(false)}
        />
      )}

      {chatHubOpen && (
        <FriendsAndChatHub
          isOpen={chatHubOpen}
          initialChatUid={chatOpenUid}
          initialTab="chats"
          onClose={() => { setChatHubOpen(false); setChatOpenUid(null); }}
          onOpenProfile={(u) => setProfileUid(u)}
          onJoinRoom={() => { setChatHubOpen(false); onOpenArena?.(); }}
        />
      )}

      {profileUid && (
        <PublicProfileSheet
          uid={profileUid}
          onClose={() => setProfileUid(null)}
          onMessage={(u) => { setProfileUid(null); openDirectChat(u); }}
        />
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
