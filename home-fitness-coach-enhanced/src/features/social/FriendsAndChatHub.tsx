import { useBackClose } from "../../core/backStack";
import { useBlocked } from "../safety/blocks";
import { DEMO } from "../../core/demo";
import { DEMO_FRIENDS, demoThread, sendDemo } from "./demoChats";
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, X, Send, Swords, UserCheck, MessageCircle, Check, CheckCheck } from "lucide-react";
import OverlayPortal from "../../shared/ui/OverlayPortal";
import Avatar from "../../shared/ui/Avatar";
import {
  subscribeChats, subscribeMessages, sendMessage, chatIdFor, acceptFollow, declineFollow, requestFollow,
  listFollowersToFriend, canChatWith, friendlySocialError, subscribeChatReceipts, markChatRead, type ChatSummary, type ChatMessage, type ChatReceipts,
} from "./social";
import { setActiveChat } from "./inbox";
import { useMyIdentity, useFollowEdges } from "./useSocial";
import { ErrorState, EmptyState, EmptyAction, SkeletonRows, SkeletonLines } from "../../shared/ui/StateViews";
import { goToScreen } from "../../core/navEvents";
import { useProfiles } from "./useProfiles";
import { tapFeedback } from "../../core/haptics";
import { ROOM_MESSAGE_RE } from "../arena/challenge";
import { InstantViewerModal } from "../reels/InstantModals";
import { useRetainProfileStories, useUserInstants, type UserInstant } from "../reels/instantsStore";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** open straight into a conversation with this user */
  initialChatUid?: string | null;
  initialTab?: "chats" | "requests";
  onOpenProfile?: (uid: string) => void;
  onChallenge?: (uid: string) => void;
  /** join an arena room shared in chat */
  onJoinRoom?: (code: string) => void;
}

function clock(ms: number) {
  const d = new Date(ms);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export default function FriendsAndChatHub(props: Props) {
  const me = useMyIdentity();
  if (!props.isOpen) return null;
  return <Inbox key={me.uid ?? "guest"} {...props} />;
}

function Inbox({ isOpen, onClose, initialChatUid, initialTab, onOpenProfile, onChallenge, onJoinRoom }: Props) {
  const [search, setSearch] = useState("");
  const me = useMyIdentity();
  const edges = useFollowEdges();
  const [tab, setTab] = useState<"chats" | "requests">(initialTab ?? "chats");
  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const [chatsFailed, setChatsFailed] = useState(false);
  const [chatsTry, setChatsTry] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [activeUid, setActiveUid] = useState<string | null>(initialChatUid ?? null);

  useBackClose(isOpen, () => activeUid ? setActiveUid(null) : onClose());
  const blockedSet = useBlocked();
  useEffect(() => {
    if (activeUid && blockedSet.has(activeUid)) setActiveUid(null);
  }, [activeUid, blockedSet]);
  const { uid: instantUid, getStoryRingState, getStoriesForUser, markInstantViewed, removeInstant, retryInstantSync } = useUserInstants();
  const [viewingStories, setViewingStories] = useState<UserInstant[] | null>(null);
  useEffect(() => { if (isOpen) { setActiveUid(initialChatUid ?? null); setTab(initialTab ?? "chats"); } }, [isOpen, initialChatUid, initialTab]);

  useEffect(() => {
    if (!isOpen || !me.uid) return;
    if (DEMO) {
      const uid = me.uid;
      setChats(DEMO_FRIENDS.map(f => {
        const last = demoThread(f.uid).at(-1)!;
        return { id: chatIdFor(uid, f.uid), members: [uid, f.uid], lastMessage: last.text, lastSender: last.from, updatedAt: last.createdAt };
      }).sort((a, b) => b.updatedAt - a.updatedAt));
      return;
    }
    setChats(null);
    setChatsFailed(false);
    return subscribeChats(
      me.uid,
      list => { setChatsFailed(false); setChats(list.filter(c => !c.members.some(m => m !== me.uid && blockedSet.has(m)))); },
      () => { setChats([]); setChatsFailed(true); },
    );
  }, [isOpen, me.uid, blockedSet, chatsTry, DEMO ? activeUid : null]);

  const requests = useMemo(
    () => [...edges.incoming.entries()].filter(([u, s]) => s === "pending" && !blockedSet.has(u)).map(([u]) => u),
    [edges, blockedSet],
  );
  const followersToFriend = useMemo(
    () => listFollowersToFriend(edges).filter(u => !blockedSet.has(u)),
    [edges, blockedSet],
  );
  useRetainProfileStories(isOpen ? [...requests, ...followersToFriend] : [], instantUid, 20);
  const friends = useMemo(() => {
    const set = new Set<string>();
    edges.outgoing.forEach((s, u) => { if (s === "accepted") set.add(u); });
    edges.incoming.forEach((s, u) => { if (s === "accepted") set.add(u); });
    return [...set].filter(id => !blockedSet.has(id));
  }, [edges, blockedSet]);

  const chatOthers = (chats || []).map(c => c.members.find(m => m !== me.uid) || "");
  const profiles = useProfiles(DEMO ? [] : [...new Set([...chatOthers, ...requests, ...followersToFriend, ...friends, ...(activeUid ? [activeUid] : [])])].filter(Boolean));

  if (!isOpen) return null;

  const profile = (uid: string) => {
    const f = DEMO && DEMO_FRIENDS.find(user => user.uid === uid);
    return f ? {displayName: f.name, handle: f.handle, avatarUrl: null} : profiles.get(uid);
  };
  const term = search.trim().toLowerCase().replace(/^@/, "");
  const matches = (uid: string) => {
    const p = profile(uid);
    return !term || `${p?.displayName ?? ""} ${p?.handle ?? ""}`.toLowerCase().includes(term);
  };
  const withoutChat = friends.filter(f => !chatOthers.includes(f) && matches(f));
  const visibleChats = (chats ?? []).filter((c, i) => matches(chatOthers[i]) || c.lastMessage.toLowerCase().includes(term));

  return (
    <OverlayPortal>
      <div role="dialog" aria-modal="true" aria-label="Messages" className="fixed inset-0 z-[270] flex flex-col bg-void text-ink">
        {activeUid && me.uid && !blockedSet.has(activeUid) ? (
          <Conversation
            key={activeUid}
            myUid={me.uid}
            otherUid={activeUid}
            other={profile(activeUid) ?? null}
            allowed={DEMO ? DEMO_FRIENDS.some(f => f.uid === activeUid) : canChatWith(edges, activeUid)}
            storyRing={getStoryRingState(activeUid)}
            onOpenStory={() => {
              const s = getStoriesForUser(activeUid);
              if (s.length > 0) setViewingStories(s);
            }}
            onBack={() => setActiveUid(null)}
            onOpenProfile={DEMO ? undefined : onOpenProfile}
            onChallenge={onChallenge}
            onJoinRoom={onJoinRoom}
          />
        ) : (
          <>
            <div
              className="flex shrink-0 items-center justify-between border-b border-line bg-carbon px-3 pb-2"
              style={{ paddingTop: "max(var(--safe-t, 0px), env(safe-area-inset-top, 0px), 12px)" }}
            >
              <button onClick={onClose} aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full text-ink-2 active:scale-95"><ArrowLeft className="h-5 w-5" /></button>
              <h1 className="text-sm font-bold">Messages</h1>
              <span className="w-11" />
            </div>

            <div className="flex shrink-0 gap-1.5 px-4 pt-3">
              {(["chats", "requests"] as const).map(t => (
                <button
                  key={t} aria-pressed={tab === t}
                  onClick={() => { void tapFeedback(); setTab(t); }}
                  className={`relative min-h-11 flex-1 rounded-xl py-2.5 text-xs font-bold capitalize transition ${tab === t ? "bg-volt text-void" : "border border-line bg-carbon text-ink-2"}`}
                >
                  {t}
                  {t === "requests" && requests.length > 0 && (
                    <span className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white">{requests.length}</span>
                  )}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-10 pt-3">
              {!me.signedIn ? (
                <p className="rounded-xl border border-line bg-carbon p-4 text-center text-sm text-ink-2">Sign in to message other athletes.</p>
              ) : tab === "requests" ? (
                requests.length === 0 && followersToFriend.length === 0 ? (
                  <EmptyState icon={<UserCheck className="h-6 w-6" />} title="No requests" body="" action={<EmptyAction label="Find athletes" onClick={() => { onClose(); goToScreen("reels"); }} />} />
                ) : (
                  <div className="space-y-5">
                    {requests.length > 0 && (
                      <ul className="space-y-1">
                        {requests.map(uid => {
                          const p = profiles.get(uid);
                          const storyRing = getStoryRingState(uid);
                          const stories = getStoriesForUser(uid);
                          return (
                            <li key={uid} className="rounded-2xl border border-line bg-carbon p-3 space-y-2.5">
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (stories.length > 0) {
                                      tapFeedback();
                                      setViewingStories(stories);
                                    } else {
                                      onOpenProfile?.(uid);
                                    }
                                  }}
                                  aria-label={stories.length > 0 ? `View ${p?.displayName || "Athlete"}'s Story` : `Open ${p?.displayName || "Athlete"}'s profile`}
                                  className="shrink-0 rounded-full active:scale-95"
                                >
                                  <Avatar src={p?.avatarUrl} name={p?.displayName || "Athlete"} size={44} storyRing={storyRing} />
                                </button>
                                <button onClick={() => onOpenProfile?.(uid)} className="flex min-w-0 flex-1 items-center text-left">
                                  <span className="min-w-0">
                                    <span className="block truncate text-sm font-bold">{p?.displayName || "Athlete"}</span>
                                    <span className="block text-xs text-ink-3">wants to follow you</span>
                                  </span>
                                </button>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => {
                                    if (!me.uid) return;
                                    void acceptFollow(me.uid, uid)
                                      .then(() => { if (!edges.outgoing.has(uid)) return requestFollow(me.uid!, uid); })
                                      .catch(e => setError(friendlySocialError(e)));
                                  }}
                                  className="min-h-11 flex-1 rounded-full bg-volt px-3 py-2 text-xs font-bold text-void active:scale-95"
                                >
                                  Accept &amp; follow
                                </button>
                                <button onClick={() => me.uid && acceptFollow(me.uid, uid).catch(e => setError(friendlySocialError(e)))} className="min-h-11 flex-1 rounded-full border border-line bg-graphite px-3 py-2 text-xs font-semibold text-ink active:scale-95">Accept</button>
                                <button onClick={() => me.uid && declineFollow(me.uid, uid).catch(e => setError(friendlySocialError(e)))} aria-label="Decline" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-graphite text-ink-2 active:scale-95"><X className="h-4 w-4" /></button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {followersToFriend.length > 0 && (
                      <div>
                        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                          Followers
                        </p>
                        <ul className="space-y-1">
                          {followersToFriend.map(uid => {
                            const p = profiles.get(uid);
                            const storyRing = getStoryRingState(uid);
                            const stories = getStoriesForUser(uid);
                            return (
                              <li key={uid} className="flex items-center gap-3 py-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (stories.length > 0) {
                                      tapFeedback();
                                      setViewingStories(stories);
                                    } else {
                                      onOpenProfile?.(uid);
                                    }
                                  }}
                                  className="shrink-0 rounded-full active:scale-95"
                                >
                                  <Avatar src={p?.avatarUrl} name={p?.displayName || "Athlete"} size={44} storyRing={storyRing} />
                                </button>
                                <button onClick={() => onOpenProfile?.(uid)} className="flex min-w-0 flex-1 items-center text-left">
                                  <span className="min-w-0">
                                    <span className="block truncate text-sm font-bold">{p?.displayName || "Athlete"}</span>
                                    <span className="block text-xs text-ink-3">Follows you</span>
                                  </span>
                                </button>
                                <button
                                  onClick={() => me.uid && requestFollow(me.uid, uid).catch(e => setError(friendlySocialError(e)))}
                                  className="shrink-0 rounded-full bg-volt px-3.5 py-2 text-xs font-bold text-void active:scale-95"
                                >
                                  Follow back
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                )
              ) : chatsFailed ? (
                <ErrorState message="Couldn't load your chats." onRetry={() => setChatsTry(n => n + 1)} />
              ) : chats === null ? (
                <SkeletonRows rows={5} />
              ) : (
                <>
                  {(chats.length > 0 || friends.length > 0) && (
                    <input type="search" aria-label="Search messages and people" value={search}
                      onChange={e => setSearch(e.target.value)} placeholder="Search people or recent messages"
                      className="mb-3 h-11 w-full rounded-2xl border border-line bg-carbon px-4 text-sm text-ink outline-none focus:border-volt" />
                  )}
                  {term && !visibleChats.length && !withoutChat.length && (
                    <p role="status" className="py-8 text-center text-sm text-ink-2">No matches. Try a different name.</p>
                  )}
                  {!term && chats.length === 0 && withoutChat.length === 0 && (
                    <EmptyState icon={<MessageCircle className="h-6 w-6" />} title="No conversations yet" body="Follow an athlete. When they accept, you can message each other here." action={<EmptyAction label="Find athletes" onClick={() => { onClose(); goToScreen("reels"); }} />} />
                  )}
                  <ul className="space-y-1">
                    {visibleChats.map(c => {
                      const other = c.members.find(id => id !== me.uid)!;
                      const p = profile(other);
                      const storyRing = getStoryRingState(other);
                      const stories = getStoriesForUser(other);
                      return (
                        <li key={c.id} className="flex items-center gap-3 rounded-2xl border border-line bg-carbon p-3">
                          <button
                            type="button"
                            onClick={() => {
                              if (stories.length > 0) {
                                tapFeedback();
                                setViewingStories(stories);
                              } else {
                                setActiveUid(other);
                              }
                            }}
                            aria-label={stories.length > 0 ? `View ${p?.displayName || "Athlete"}'s Story` : undefined}
                            className="shrink-0 rounded-full active:scale-95"
                          >
                            <Avatar src={p?.avatarUrl} name={p?.displayName || "Athlete"} size={50} storyRing={storyRing} />
                          </button>
                          <button onClick={() => setActiveUid(other)} className="flex min-w-0 flex-1 items-center text-left active:opacity-70">
                            <span className="min-w-0 flex-1">
                              <span className="flex items-baseline justify-between gap-2">
                                <span className="truncate text-sm font-bold">{p?.displayName || "Athlete"}</span>
                                <span className="shrink-0 text-[11px] text-ink-3">{clock(c.updatedAt)}</span>
                              </span>
                              <span className={`block truncate pt-1 text-xs ${c.unread ? "font-bold text-ink" : "text-ink-3"}`}>
                                {c.unread && <span aria-label="Unread" className="mr-1.5 inline-block h-2 w-2 rounded-full bg-volt" />}
                                {c.lastSender === me.uid ? "You: " : ""}{c.lastMessage}</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {withoutChat.length > 0 && (
                    <>
                      <p className="mb-1 mt-5 text-[11px] font-semibold uppercase tracking-wider text-ink-3">Friends</p>
                      <ul className="space-y-1">
                        {withoutChat.map(uid => {
                          const p = profiles.get(uid);
                          const storyRing = getStoryRingState(uid);
                          const stories = getStoriesForUser(uid);
                          return (
                            <li key={uid} className="flex items-center gap-3 rounded-2xl py-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (stories.length > 0) {
                                    tapFeedback();
                                    setViewingStories(stories);
                                  } else {
                                    setActiveUid(uid);
                                  }
                                }}
                                aria-label={stories.length > 0 ? `View ${p?.displayName || "Athlete"}'s Story` : undefined}
                                className="shrink-0 rounded-full active:scale-95"
                              >
                                <Avatar src={p?.avatarUrl} name={p?.displayName || "Athlete"} size={46} storyRing={storyRing} />
                              </button>
                              <button onClick={() => setActiveUid(uid)} className="flex min-w-0 flex-1 items-center gap-3 text-left active:opacity-70">
                                <span className="min-w-0 flex-1 truncate text-sm font-bold">{p?.displayName || "Athlete"}</span>
                                <MessageCircle className="h-4 w-4 shrink-0 text-ink-3" />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  )}
                </>
              )}
              {error && <p className="mt-4 rounded-xl bg-rose-500/10 px-3 py-2 text-center text-xs font-medium text-crimson">{error}</p>}
            </div>
          </>
        )}
      <InstantViewerModal
        instant={viewingStories?.[0] ?? null}
        frames={viewingStories ?? undefined}
        currentUid={instantUid}
        onClose={() => setViewingStories(null)}
        onMarkViewed={markInstantViewed}
        onRetrySync={retryInstantSync}
        onOpenProfile={(u) => { setViewingStories(null); onOpenProfile?.(u); }}
        onDelete={removeInstant}
      />
      </div>
    </OverlayPortal>
  );
}

function Ticks({ status }: { status: "pending" | "sent" | "delivered" | "read" }) {
  if (status === "delivered" || status === "read") {
    return <CheckCheck aria-label={status} className={`h-3.5 w-3.5 ${status === "read" ? "text-sky-300" : "text-white/70"}`} />;
  }
  return <Check aria-label={status} className="h-3.5 w-3.5 text-white/70" />;
}

function Conversation({
  myUid, otherUid, other, allowed, storyRing = "none", onOpenStory, onBack, onOpenProfile, onChallenge, onJoinRoom,
}: {
  myUid: string;
  otherUid: string;
  other: { displayName: string; handle: string; avatarUrl: string | null } | null;
  allowed: boolean;
  storyRing?: "unseen" | "seen" | "none";
  onOpenStory?: () => void;
  onBack: () => void;
  onOpenProfile?: (uid: string) => void;
  onChallenge?: (uid: string) => void;
  onJoinRoom?: (code: string) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [text, setText] = useState("");
  const [failedDrafts, setFailedDrafts] = useState<string[]>([]);
  const draftRef = useRef("");
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [tryN, setTryN] = useState(0);
  const [msgMax, setMsgMax] = useState(50); // newest 50 first; "Earlier messages" loads more
  const scroller = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const [atBottom, setAtBottom] = useState(true);
  const [visible, setVisible] = useState(!document.hidden);
  const [newMessages, setNewMessages] = useState(false);
  const lastId = useRef("");
  const anchor = useRef<{id: string; offset: number} | null>(null);
  const chatId = chatIdFor(myUid, otherUid);
  const [receipts, setReceipts] = useState<ChatReceipts>({ deliveredAt: {}, readAt: {} });
  const [exists, setExists] = useState(false);

  // Subscribe to the summary first. A new conversation has no parent document yet.
  useEffect(() => {
    if (DEMO) { setMessages(demoThread(otherUid)); return; }
    return subscribeChatReceipts(chatId, (r, found) => {
      setReceipts(r);
      setExists(found);
      if (!found) { setMessages([]); setLoadFailed(false); }
    }, () => { setMessages([]); setLoadFailed(true); });
  }, [chatId, otherUid, tryN]);

  useEffect(() => {
    if (DEMO || !exists) return;
    return subscribeMessages(chatId,
      rows => { setLoadFailed(false); setMessages(rows); },
      () => { setMessages([]); setLoadFailed(true); }, msgMax);
  }, [chatId, exists, tryN, msgMax]);

  const jumpToEnd = () => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
    followLatest.current = true;
    setAtBottom(true);
    setNewMessages(false);
  };
  useLayoutEffect(() => {
    const el = scroller.current;
    const last = messages?.at(-1);
    if (!el || !last) return;
    const saved = anchor.current;
    if (saved && messages?.[0].id !== saved.id) {
      const row = [...el.querySelectorAll<HTMLElement>("[data-message]")].find(item => item.dataset.message === saved.id);
      if (row) el.scrollTop += row.getBoundingClientRect().top - saved.offset;
      anchor.current = null;
    } else if (followLatest.current) jumpToEnd();
    else if (lastId.current && lastId.current !== last.id) setNewMessages(true);
    lastId.current = last.id;
  }, [messages]);
  useEffect(() => {
    const changed = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", changed);
    return () => document.removeEventListener("visibilitychange", changed);
  }, []);
  useEffect(() => {
    setActiveChat(visible && atBottom ? chatId : null);
    return () => setActiveChat(null);
  }, [chatId, visible, atBottom]);
  const lastReadAttempt = useRef(0);
  const lastIncoming = messages ? [...messages].reverse().find(m => m.from !== myUid && !m.pending)?.createdAt ?? 0 : 0;
  useEffect(() => {
    if (DEMO || !visible || !atBottom || !lastIncoming || (receipts.readAt[myUid] ?? 0) >= lastIncoming) return;
    // A refused receipt rolls back its local snapshot. Do not retry that same write in a loop.
    if (lastReadAttempt.current === lastIncoming) return;
    lastReadAttempt.current = lastIncoming;
    void markChatRead(chatId, myUid);
  }, [lastIncoming, receipts.readAt, chatId, myUid, visible, atBottom]);
  const statusOf = (m: ChatMessage): "pending" | "sent" | "delivered" | "read" => {
    if (m.pending) return "pending";
    if ((receipts.readAt[otherUid] ?? 0) >= m.createdAt) return "read";
    if ((receipts.deliveredAt[otherUid] ?? 0) >= m.createdAt) return "delivered";
    return "sent";
  };

  // Sending never blocks the box: the message shows at once (with a clock icon until the server has it), and you
  // can keep typing. If the server refuses it, the text comes back into the box with the reason.
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    if (!allowed) { setError("You can message once your follow request is accepted."); return; }
    setError(null);
    void tapFeedback();
    setText("");
    draftRef.current = "";
    followLatest.current = true;
    if (DEMO) { setMessages(sendDemo(otherUid, myUid, v)); return; }
    sendMessage(myUid, otherUid, v)
      .catch(err => {
        const code = (err as { code?: string })?.code;
        setError(code === "permission-denied" ? "Couldn’t send. Check your connection with this person." : friendlySocialError(err));
        if (draftRef.current) setFailedDrafts(prev => [...prev, v]);
        else draftRef.current = v;
        setText(t => (t ? t : v));
      });
  };

  return (
    <>
      <div
        className="flex shrink-0 items-center gap-2 border-b border-line bg-carbon px-2 pb-2"
        style={{ paddingTop: "max(var(--safe-t, 0px), env(safe-area-inset-top, 0px), 12px)" }}
      >
        <button onClick={onBack} aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-full text-ink-2 active:scale-95"><ArrowLeft className="h-5 w-5" /></button>
        <button
          type="button"
          onClick={() => {
            if (storyRing !== "none" && onOpenStory) {
              tapFeedback();
              onOpenStory();
            } else {
              onOpenProfile?.(otherUid);
            }
          }}
          aria-label={storyRing !== "none" ? `View ${other?.displayName || "Athlete"}'s Story` : `Open ${other?.displayName || "Athlete"}'s profile`}
          className="shrink-0 rounded-full active:scale-95"
        >
          <Avatar src={other?.avatarUrl} name={other?.displayName || "Athlete"} size={38} storyRing={storyRing} />
        </button>
        <button disabled={DEMO || !onOpenProfile} onClick={() => onOpenProfile?.(otherUid)} className="flex min-w-0 flex-1 items-center text-left">
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold">{other?.displayName || "Athlete"}</span>
            {other && <span className="block truncate text-[11px] text-ink-3">@{other.handle}</span>}
          </span>
        </button>
        {!DEMO && allowed && onChallenge && (
          <button onClick={() => onChallenge(otherUid)} aria-label="Challenge" className="flex min-h-[44px] items-center gap-1.5 rounded-full bg-graphite px-3.5 text-xs font-bold text-ink active:scale-95">
            <Swords className="h-4 w-4" /> Challenge
          </button>
        )}
      </div>

      <div ref={scroller} aria-label="Conversation"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 [overflow-anchor:none]"
        onScroll={e => {
          const node = e.currentTarget;
          const near = node.scrollHeight - node.scrollTop - node.clientHeight < 48;
          followLatest.current = near;
          setAtBottom(near);
          if (near) setNewMessages(false);
        }}>
        {loadFailed ? (
          <ErrorState message="Couldn't load this conversation." onRetry={() => setTryN(n => n + 1)} />
        ) : messages === null ? (
          <SkeletonLines rows={5} />
        ) : messages.length === 0 ? (
          <p className="py-16 text-center text-sm text-ink-3">{allowed ? "Say hi 👋 Type below to send the first message." : "Messaging unlocks after your follow request is accepted."}</p>
        ) : (
          <ul className="space-y-1.5">
            {messages.length >= msgMax && msgMax < 500 && (
              <li><button onClick={() => {
                const first = scroller.current?.querySelector<HTMLElement>("[data-message]");
                if (first) anchor.current = {id: first.dataset.message!, offset: first.getBoundingClientRect().top};
                setMsgMax(n => Math.min(n + 100, 500));
              }} className="mx-auto mb-2 block min-h-[44px] rounded-full border border-line bg-carbon px-4 text-xs font-bold text-ink-2">Earlier messages</button></li>
            )}
            {messages.map(m => {
              const mine = m.from === myUid;
              return (
                <li key={m.id} data-message={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-[14px] leading-snug ${mine ? "rounded-br-md bg-[#1b385a] keep-white text-white" : "rounded-bl-md border border-line bg-carbon text-ink"}`}>
                    <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{m.text}</p>
                    {!mine && onJoinRoom && ROOM_MESSAGE_RE.test(m.text) && (
                      <button
                        onClick={() => onJoinRoom(m.text.match(ROOM_MESSAGE_RE)![1])}
                        className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-volt py-1.5 text-xs font-bold text-void active:scale-95"
                      >
                        <Swords className="h-3.5 w-3.5" /> Join match
                      </button>
                    )}
                    <p className={`mt-0.5 flex items-center justify-end gap-1 text-[11px] ${mine ? "text-white/75" : "text-ink-3"}`}>
                      {clock(m.createdAt)}
                      {mine && <Ticks status={statusOf(m)} />}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {newMessages && <button className="mx-auto my-1 min-h-11 rounded-full bg-volt px-5 text-xs font-bold text-void" onClick={jumpToEnd}>New messages ↓</button>}
      {!allowed && <p className="py-3 text-center text-xs text-ink-2">An accepted follow is needed to send messages.</p>}

      {failedDrafts.length > 0 && <button type="button" className="min-h-11 bg-carbon px-3 text-xs font-bold text-ink"
        disabled={!!text} onClick={() => {
          setText(failedDrafts[0]);
          draftRef.current = failedDrafts[0];
          setFailedDrafts(prev => prev.slice(1));
        }}>{text ? "Clear the draft to restore an unsent message" : "Restore unsent message"}</button>}
      {error && <p role="alert" className="shrink-0 bg-rose-500/10 px-4 py-1.5 text-center text-[11px] font-medium text-crimson">{error}</p>}
      <form
        onSubmit={send}
        className="flex shrink-0 items-center gap-2.5 border-t border-line bg-carbon px-3 pt-2.5"
        style={{ paddingBottom: "max(10px, env(safe-area-inset-bottom, 10px))" }}
      >
        <input
          aria-label="Message"
          disabled={!allowed}
          value={text}
          onChange={e => { draftRef.current = e.target.value; setText(e.target.value); }}
          placeholder="Message…"
          maxLength={1000}
          enterKeyHint="send"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-full border border-line-strong bg-graphite px-4 py-2.5 text-base text-ink placeholder:text-ink-3 outline-none focus:border-volt"
        />
        <button type="submit" disabled={!allowed || !text.trim()} aria-label="Send" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-volt text-void active:scale-90 disabled:opacity-40">
          <Send className="h-4 w-4" />
        </button>
      </form>
    </>
  );
}
