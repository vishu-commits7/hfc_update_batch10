import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Ban,
  Check,
  Copy,
  Crown,
  Loader2,
  LogOut,
  Megaphone,
  MessageSquare,
  Pin,
  PinOff,
  RefreshCw,
  Send,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  Target,
  Trash2,
  Trophy,
  UserCheck,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import Avatar from "../../shared/ui/Avatar";
import { ErrorState, SkeletonRows } from "../../shared/ui/StateViews";
import { shareContent } from "../../core/nativeBridge";
import { joinLink } from "../../core/shareLink";
import { onJoinLink, takePendingJoin } from "../../core/deepLink";
import {
  crewCreate,
  crewDeleteMessage,
  crewJoin,
  crewKick,
  crewLeave,
  crewPinMessage,
  crewResetInviteCode,
  crewRespondRequest,
  crewSend,
  crewSetRole,
  crewTransferOwner,
  crewUnban,
  crewUpdateSettings,
  currentWeekId,
  useCrew,
  useCrewId,
} from "./phase3";
import { friendlySocialError } from "../social/social";
import { tapFeedback } from "../../core/haptics";

export default function CrewView({ meUid, meName }: { meUid: string; meName: string }) {
  const { id: crewId, failed: idFailed, retry: retryId } = useCrewId(meUid);
  const { crew, members, msgs, requests, bans, failed: crewFailed, sideFailed, retry: retryCrew } = useCrew(crewId, meUid);
  const [tab, setTab] = useState<"chat" | "board" | "manage">("chat");
  const [name, setName] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);

  // Settings drafts
  const [nameDraft, setNameDraft] = useState("");
  const [descDraft, setDescDraft] = useState("");
  const [rulesDraft, setRulesDraft] = useState("");
  const [goalDraft, setGoalDraft] = useState(15);
  const [maxDraft, setMaxDraft] = useState(20);

  const endRef = useRef<HTMLDivElement>(null);
  const [fromLink, setFromLink] = useState(false);
  useEffect(() => {
    const fill = () => {
      const c = takePendingJoin("crew");
      if (c) {
        setCode(c);
        setFromLink(true);
      }
    };
    fill();
    return onJoinLink((t) => {
      if (t.kind === "crew") fill();
    });
  }, []);

  useEffect(() => {
    if (!crew) return;
    setNameDraft(crew.name);
    setDescDraft(crew.description || "");
    setRulesDraft((crew.rules || []).join("\n"));
    setGoalDraft(crew.weeklyGoal);
    setMaxDraft(crew.maxMembers || 20);
  }, [crew?.id, crew?.name, crew?.description, crew?.weeklyGoal, crew?.maxMembers]); // eslint-disable-line react-hooks/exhaustive-deps

  const week = currentWeekId();
  const done = crew && crew.weekId === week ? crew.weekWorkouts : 0;
  const pct = crew ? Math.min(100, Math.round((done / Math.max(1, crew.weeklyGoal)) * 100)) : 0;
  const myMember = members.find((m) => m.uid === meUid);
  const isOwner = !!crew && crew.ownerUid === meUid;
  const isAdmin = isOwner || myMember?.role === "admin";
  const canPost = !crew?.announcementOnly || isAdmin;
  const board = useMemo(
    () =>
      members
        .map((m) => ({ ...m, n: m.weekId === week ? m.weekWorkouts : 0 }))
        .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)),
    [members, week],
  );

  useEffect(() => {
    if (tab === "chat") endRef.current?.scrollIntoView({ block: "nearest" });
  }, [msgs.length, tab]);

  const run = async (fn: () => Promise<unknown>, okMsg?: string) => {
    setBusy(true);
    setErr(null);
    setNotice(null);
    try {
      void tapFeedback();
      await fn();
      if (okMsg) setNotice(okMsg);
    } catch (e) {
      setErr(friendlySocialError(e));
    } finally {
      setBusy(false);
    }
  };

  if (idFailed || crewFailed) {
    return (
      <ErrorState
        message="Couldn't load your crew."
        onRetry={() => {
          retryId();
          retryCrew();
        }}
      />
    );
  }
  if (crewId === undefined) return <SkeletonRows rows={4} />;
  if (crewId && !crew) return <SkeletonRows rows={4} />;

  if (!crewId || !crew) {
    return (
      <div className="space-y-4">
        <section className="rounded-2xl border border-line bg-carbon p-4 space-y-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-ink">
              <Users className="h-4 w-4 text-volt" /> Create a Crew
            </h2>
            <p className="mt-0.5 text-xs text-ink-3">
              Up to 50 athletes · Roles, announcements, rules, join approvals &amp; weekly goals.
            </p>
          </div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, 30))}
            placeholder="Crew name (e.g. 5AM Iron Club)"
            className="w-full rounded-xl border border-line-strong bg-graphite px-3 py-2.5 text-sm text-ink placeholder:text-ink-3 outline-none focus:border-volt"
          />
          <input
            value={createDesc}
            onChange={(e) => setCreateDesc(e.target.value.slice(0, 140))}
            placeholder="Short bio / focus (optional)"
            className="w-full rounded-xl border border-line bg-graphite px-3 py-2.5 text-xs text-ink placeholder:text-ink-3 outline-none focus:border-volt"
          />
          <button
            disabled={busy || name.trim().length < 3}
            onClick={() =>
              void run(async () => {
                await crewCreate(name.trim(), createDesc.trim());
                setName("");
                setCreateDesc("");
              })
            }
            className="w-full rounded-xl bg-volt py-2.5 text-sm font-bold text-void active:scale-[0.99] disabled:opacity-40"
          >
            Create Crew
          </button>
        </section>

        <section className="rounded-2xl border border-line bg-carbon p-4">
          <h2 className="text-sm font-bold text-ink">
            {fromLink && code.length === 6 ? "You're invited to a crew. Tap Join." : "Join with an invite code"}
          </h2>
          <div className="mt-3 flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
              placeholder="INVITE CODE"
              autoCapitalize="characters"
              className="min-w-0 flex-1 rounded-xl border border-line-strong bg-graphite px-3 py-3 text-center text-base font-bold tracking-[0.3em] text-ink placeholder:text-xs placeholder:font-medium placeholder:tracking-normal placeholder:text-ink-3 outline-none focus:border-volt"
            />
            <button
              disabled={busy || code.length !== 6}
              onClick={() =>
                void run(async () => {
                  const res = await crewJoin(code);
                  setCode("");
                  setFromLink(false);
                  if (res?.pending) {
                    setNotice("Join request sent! Waiting for the crew owner or admin to approve.");
                  }
                })
              }
              className={`rounded-xl px-5 text-sm font-bold active:scale-95 disabled:opacity-40 ${
                fromLink && code.length === 6 ? "bg-volt text-void" : "bg-graphite text-ink"
              }`}
            >
              Join
            </button>
          </div>
        </section>
        {notice && <p className="rounded-xl bg-emerald/15 px-3 py-2 text-center text-xs text-emerald font-semibold">{notice}</p>}
        {err && <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-center text-xs text-rose-300">{err}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3 pb-8">
      {/* Compact Crew Hero Header */}
      <section className="rounded-2xl border border-line bg-carbon p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="break-words text-base font-extrabold leading-snug text-ink">{crew.name}</h2>
              {isOwner ? (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-volt/15 px-2 py-0.5 text-[10px] font-bold text-volt">
                  <Crown className="h-2.5 w-2.5" /> Owner
                </span>
              ) : isAdmin ? (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald/15 px-2 py-0.5 text-[10px] font-bold text-emerald">
                  <Shield className="h-2.5 w-2.5" /> Admin
                </span>
              ) : null}
            </div>
            {crew.description && <p className="mt-0.5 line-clamp-2 text-xs text-ink-3">{crew.description}</p>}
          </div>
          <span className="shrink-0 rounded-full border border-line bg-graphite px-2.5 py-1 text-[11px] font-bold text-ink-2 tabular-nums">
            {crew.memberCount}/{crew.maxMembers || 20}
          </span>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1 font-semibold text-ink-2">
              <Target className="h-3.5 w-3.5 text-volt" /> Weekly goal
            </span>
            <span className="font-bold tabular-nums text-ink">
              {done} / {crew.weeklyGoal} ({pct}%)
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full border border-line bg-ink/10">
            <div className="h-full rounded-full bg-volt transition-all duration-700" style={{ width: `${pct}%` }} />
          </div>
        </div>

        {/* Clean 3-tab mobile navigation */}
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-graphite p-1 text-xs font-bold">
          {([
            ["chat", "Chat", MessageSquare],
            ["board", `Board (${members.length})`, Trophy],
            ["manage", isAdmin && requests.length > 0 ? `Manage (${requests.length})` : "Manage", Settings],
          ] as const).map(([id, label, Icon]) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  void tapFeedback();
                  setTab(id);
                }}
                className={`flex min-h-[40px] items-center justify-center gap-1 rounded-lg px-1 transition ${
                  active ? "bg-volt text-void shadow-xs" : "text-ink-2 hover:text-ink"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="whitespace-nowrap">{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {notice && <p className="rounded-xl bg-emerald/15 px-3 py-2 text-center text-xs font-semibold text-emerald">{notice}</p>}
      {err && <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-center text-xs text-rose-300">{err}</p>}

      {/* ---------------- TAB 1: CHAT & ANNOUNCEMENTS ---------------- */}
      {tab === "chat" && (
        <section className="rounded-2xl border border-line bg-carbon p-3 space-y-2.5">
          {crew.pinnedMessage && (
            <div className="flex items-start justify-between gap-2 rounded-xl border border-volt/35 bg-volt/10 px-3 py-2">
              <div className="min-w-0">
                <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-volt">
                  <Pin className="h-3 w-3" /> Pinned · {crew.pinnedMessage.byName}
                </p>
                <p className="mt-0.5 break-words text-xs font-medium text-ink">{crew.pinnedMessage.text}</p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  aria-label="Unpin message"
                  onClick={() => void run(() => crewPinMessage(null), "Pinned message cleared.")}
                  className="shrink-0 rounded-lg p-1 text-ink-3 hover:text-ink"
                >
                  <PinOff className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {crew.announcementOnly && (
            <div className="flex items-center gap-1.5 rounded-xl bg-graphite px-3 py-1.5 text-[11px] font-semibold text-ink-2">
              <Megaphone className="h-3.5 w-3.5 text-volt shrink-0" />
              Announcements only — {isAdmin ? "only Owner & Admins can post." : "admins share updates here."}
            </div>
          )}

          <div className="max-h-80 space-y-2 overflow-y-auto px-0.5">
            {sideFailed && msgs.length === 0 && (
              <button onClick={retryCrew} className="mx-auto flex min-h-[44px] items-center rounded-xl border border-line px-4 text-xs font-bold text-ink-2">
                Couldn't load the chat. Try again
              </button>
            )}
            {!sideFailed && msgs.length === 0 && (
              <p className="py-8 text-center text-xs text-ink-3">No messages yet. Drop a welcome note!</p>
            )}
            {msgs.map((m) => {
              const mine = m.from === meUid;
              const isPinned = crew.pinnedMessage?.id === m.id;
              return (
                <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div className={`group max-w-[84%] rounded-2xl px-3 py-2 text-sm ${mine ? "bg-volt text-void" : "bg-graphite text-ink"}`}>
                    <div className="flex items-center justify-between gap-2">
                      {!mine && <p className="text-[11px] font-bold opacity-75">{m.name}</p>}
                      <div className="ml-auto flex items-center gap-1 opacity-80">
                        {isAdmin && (
                          <button
                            type="button"
                            aria-label={isPinned ? "Unpin" : "Pin message"}
                            onClick={() => void run(() => crewPinMessage(isPinned ? null : m.id))}
                            className="p-0.5"
                          >
                            {isPinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
                          </button>
                        )}
                        {(mine || isAdmin) && (
                          <button
                            type="button"
                            aria-label="Delete message"
                            onClick={() => void run(() => crewDeleteMessage(m.id))}
                            className="p-0.5"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="break-words">{m.text}</p>
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </div>

          {canPost ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const t = text.trim();
                if (!t) return;
                setText("");
                void crewSend(crew.id, { uid: meUid, name: meName }, t).catch((x) =>
                  setErr(friendlySocialError(x)),
                );
              }}
            >
              <input
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, 500))}
                placeholder={crew.announcementOnly ? "Post an announcement..." : "Message your crew"}
                className="min-w-0 flex-1 rounded-full border border-line-strong bg-graphite px-4 py-2.5 text-sm text-ink placeholder:text-ink-3 outline-none focus:border-volt"
              />
              <button
                type="submit"
                aria-label="Send"
                disabled={!text.trim()}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-volt text-void active:scale-90 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <p className="rounded-xl border border-line bg-graphite px-3 py-2 text-center text-xs text-ink-3">
              Only crew admins can send messages right now.
            </p>
          )}
        </section>
      )}

      {/* ---------------- TAB 2: LEADERBOARD & MEMBER ROLES ---------------- */}
      {tab === "board" && (
        <section className="rounded-2xl border border-line bg-carbon p-3 space-y-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-xs font-bold uppercase tracking-wide text-ink-3">This Week</h3>
            <span className="text-[11px] font-medium text-ink-3">Workouts logged</span>
          </div>
          <ul className="divide-y divide-line-faint">
            {board.map((m, i) => (
              <li key={m.uid} className="py-2.5 px-1 space-y-2">
                <div className="flex items-center gap-3">
                  <span className="w-5 text-center text-xs font-bold tabular-nums text-ink-3">#{i + 1}</span>
                  <Avatar src={m.avatar} name={m.name} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">
                      {m.uid === meUid ? `${m.name} (you)` : m.name}
                    </p>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-3 flex items-center gap-1">
                      {m.role === "owner" && <><Crown className="h-2.5 w-2.5 text-volt" /> Owner</>}
                      {m.role === "admin" && <><Shield className="h-2.5 w-2.5 text-emerald" /> Admin</>}
                      {m.role === "member" && "Member"}
                    </p>
                  </div>
                  <span className="text-sm font-extrabold tabular-nums text-volt">{m.n}</span>
                </div>

                {/* Role & Moderation actions */}
                {isAdmin && m.uid !== meUid && m.role !== "owner" && (
                  <div className="flex flex-wrap gap-1.5 pl-8">
                    {isOwner && (
                      <>
                        <button
                          disabled={busy}
                          onClick={() =>
                            void run(
                              () => crewSetRole(m.uid, m.role === "admin" ? "member" : "admin"),
                              m.role === "admin" ? `Demoted ${m.name}.` : `Promoted ${m.name} to Admin.`,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-graphite px-2.5 py-1 text-[10px] font-bold text-ink-2 hover:text-ink"
                        >
                          <Shield className="h-3 w-3" />
                          {m.role === "admin" ? "Remove Admin" : "Make Admin"}
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm(`Transfer crew ownership to ${m.name}?`)) {
                              void run(() => crewTransferOwner(m.uid), `Ownership transferred to ${m.name}.`);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-graphite px-2.5 py-1 text-[10px] font-bold text-ink-2 hover:text-volt"
                        >
                          <ArrowLeftRight className="h-3 w-3" /> Transfer Owner
                        </button>
                      </>
                    )}
                    {(isOwner || m.role === "member") && (
                      <>
                        <button
                          disabled={busy}
                          onClick={() => void run(() => crewKick(m.uid, false), `Removed ${m.name}.`)}
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-graphite px-2.5 py-1 text-[10px] font-bold text-ink-2 hover:text-rose-400"
                        >
                          <UserMinus className="h-3 w-3" /> Kick
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => {
                            if (window.confirm(`Ban ${m.name} from rejoining with the invite code?`)) {
                              void run(() => crewKick(m.uid, true), `Banned ${m.name}.`);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-400"
                        >
                          <Ban className="h-3 w-3" /> Ban
                        </button>
                      </>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ---------------- TAB 3: INVITE, RULES & CREATOR CONTROLS ---------------- */}
      {tab === "manage" && (
        <div className="space-y-3">
          {/* Invite Code Card */}
          <section className="rounded-2xl border border-line bg-carbon p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-ink">Invite Code</span>
              <span className="font-mono text-sm font-extrabold tracking-widest text-volt">{crew.inviteCode}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(crew.inviteCode);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  } catch {
                    /* ignore */
                  }
                }}
                className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-line bg-graphite text-xs font-bold active:scale-95"
              >
                {copied ? <Check className="h-4 w-4 text-volt" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copied" : "Copy Code"}
              </button>
              <button
                onClick={() =>
                  void shareContent({
                    title: "Join my crew on Apex Pulse",
                    text: `Join my crew "${crew.name}" on Apex Pulse. Code: ${crew.inviteCode}`,
                    url: joinLink("crew", crew.inviteCode),
                  })
                }
                className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-line bg-graphite text-xs font-bold active:scale-95"
              >
                <Share2 className="h-4 w-4" /> Share Link
              </button>
            </div>
            {isAdmin && (
              <button
                disabled={busy}
                onClick={() => void run(() => crewResetInviteCode(), "Generated a fresh invite code.")}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-void py-2 text-[11px] font-semibold text-ink-2 hover:text-ink"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Reset Invite Code (invalidates old links)
              </button>
            )}
          </section>

          {/* Pending Join Requests Queue (Owner/Admin) */}
          {isAdmin && requests.length > 0 && (
            <section className="rounded-2xl border border-volt/35 bg-carbon p-4 space-y-2.5">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-volt">
                <UserCheck className="h-3.5 w-3.5" /> Pending Join Requests ({requests.length})
              </h3>
              {requests.map((r) => (
                <div key={r.uid} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-graphite p-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar src={r.avatar} name={r.name} size={30} />
                    <span className="truncate text-xs font-bold text-ink">{r.name}</span>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      disabled={busy}
                      onClick={() => void run(() => crewRespondRequest(r.uid, true), `Approved ${r.name}.`)}
                      className="rounded-lg bg-volt px-2.5 py-1 text-[11px] font-bold text-void"
                    >
                      Approve
                    </button>
                    <button
                      disabled={busy}
                      aria-label={`Decline ${r.name}`}
                      onClick={() => void run(() => crewRespondRequest(r.uid, false))}
                      className="rounded-lg border border-line bg-carbon p-1.5 text-ink-3"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* Rules Display (Members) or Full Controls Editor (Owner/Admin) */}
          {isAdmin ? (
            <section className="rounded-2xl border border-line bg-carbon p-4 space-y-3">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-3">
                <ShieldCheck className="h-3.5 w-3.5 text-volt" /> Creator &amp; Admin Controls
              </h3>

              <div className="space-y-2">
                <label className="block text-[11px] font-semibold text-ink-2">Crew name</label>
                <input
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value.slice(0, 30))}
                  className="w-full rounded-xl border border-line bg-graphite px-3 py-2 text-xs text-ink outline-none focus:border-volt"
                />
                <label className="block text-[11px] font-semibold text-ink-2">Bio / Focus</label>
                <input
                  value={descDraft}
                  onChange={(e) => setDescDraft(e.target.value.slice(0, 160))}
                  placeholder="Short description of your crew..."
                  className="w-full rounded-xl border border-line bg-graphite px-3 py-2 text-xs text-ink outline-none focus:border-volt"
                />
                <label className="block text-[11px] font-semibold text-ink-2">Group rules (one per line, max 6)</label>
                <textarea
                  rows={3}
                  value={rulesDraft}
                  onChange={(e) => setRulesDraft(e.target.value)}
                  className="w-full rounded-xl border border-line bg-graphite px-3 py-2 text-xs text-ink outline-none focus:border-volt"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-ink-2 mb-1">Weekly Goal</label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={goalDraft}
                    onChange={(e) => setGoalDraft(Number(e.target.value))}
                    className="w-full rounded-xl border border-line bg-graphite px-3 py-2 text-xs font-bold text-ink"
                  />
                </div>
                {isOwner && (
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-2 mb-1">Max Members (5–50)</label>
                    <input
                      type="number"
                      min={5}
                      max={50}
                      value={maxDraft}
                      onChange={(e) => setMaxDraft(Number(e.target.value))}
                      className="w-full rounded-xl border border-line bg-graphite px-3 py-2 text-xs font-bold text-ink"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => crewUpdateSettings({ announcementOnly: !crew.announcementOnly }),
                      !crew.announcementOnly ? "Announcements-only mode enabled." : "All members can now chat.",
                    )
                  }
                  className="flex w-full items-center justify-between rounded-xl border border-line bg-graphite px-3 py-2.5 text-xs font-semibold text-ink"
                >
                  <span className="flex items-center gap-2">
                    <Megaphone className="h-3.5 w-3.5 text-volt" /> Announcements Only
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${crew.announcementOnly ? "bg-volt text-void" : "bg-carbon text-ink-3"}`}>
                    {crew.announcementOnly ? "ON" : "OFF"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(
                      () => crewUpdateSettings({ requireApproval: !crew.requireApproval }),
                      !crew.requireApproval ? "Join approval required." : "Anyone with code can join.",
                    )
                  }
                  className="flex w-full items-center justify-between rounded-xl border border-line bg-graphite px-3 py-2.5 text-xs font-semibold text-ink"
                >
                  <span className="flex items-center gap-2">
                    <UserCheck className="h-3.5 w-3.5 text-volt" /> Require Join Approval
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${crew.requireApproval ? "bg-volt text-void" : "bg-carbon text-ink-3"}`}>
                    {crew.requireApproval ? "ON" : "OFF"}
                  </span>
                </button>
              </div>

              <button
                disabled={busy}
                onClick={() =>
                  void run(
                    () =>
                      crewUpdateSettings({
                        name: nameDraft.trim(),
                        description: descDraft.trim(),
                        rules: rulesDraft.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 6),
                        weeklyGoal: goalDraft,
                        ...(isOwner ? { maxMembers: maxDraft } : {}),
                      }),
                    "Crew settings saved!",
                  )
                }
                className="w-full rounded-xl bg-volt py-2.5 text-xs font-bold text-void active:scale-[0.99] disabled:opacity-50"
              >
                Save Settings
              </button>
            </section>
          ) : crew.rules.length > 0 ? (
            <section className="rounded-2xl border border-line bg-carbon p-4 space-y-2">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-3">
                <ShieldCheck className="h-3.5 w-3.5 text-volt" /> Crew Rules
              </h3>
              <ul className="space-y-1.5 text-xs text-ink-2">
                {crew.rules.map((r, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="font-bold text-volt">{idx + 1}.</span>
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* Ban List (Owner/Admin) */}
          {isAdmin && bans.length > 0 && (
            <section className="rounded-2xl border border-line bg-carbon p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-ink-3">Banned Users ({bans.length})</h3>
              {bans.map((b) => (
                <div key={b.uid} className="flex items-center justify-between gap-2 rounded-xl bg-graphite px-3 py-2 text-xs">
                  <span className="truncate font-semibold text-ink">{b.name}</span>
                  <button
                    disabled={busy}
                    onClick={() => void run(() => crewUnban(b.uid), `Unbanned ${b.name}.`)}
                    className="rounded-lg border border-line bg-carbon px-2.5 py-1 text-[10px] font-bold text-ink-2"
                  >
                    Unban
                  </button>
                </div>
              ))}
            </section>
          )}

          {confirmLeave ? (
            <div className="flex gap-2">
              <button onClick={() => setConfirmLeave(false)} className="flex-1 rounded-xl border border-line bg-carbon py-3 text-sm font-semibold text-ink-2">
                Stay
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await crewLeave();
                    setConfirmLeave(false);
                  })
                }
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-500/20 py-3 text-sm font-bold text-rose-300"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Leave Crew
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmLeave(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-carbon py-3 text-sm font-semibold text-ink-2"
            >
              <LogOut className="h-4 w-4" /> Leave Crew
            </button>
          )}
        </div>
      )}
    </div>
  );
}
