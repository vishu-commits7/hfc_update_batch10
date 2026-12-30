/** Client data layer for friends board, friend challenges and crews. Numbers are server-owned; this only reads. */
import { useEffect, useState } from "react";
import {
  addDoc, collection, doc, documentId, getDocs, limit as fsLimit, onSnapshot, orderBy, query, serverTimestamp, where,
} from "firebase/firestore";
import { db } from "../../core/firebase";
import { DEMO } from "../../core/demo";
import { callFn } from "../../core/functions";

const toMs = (v: any) => (v?.toMillis ? v.toMillis() : typeof v === "number" ? v : 0);

/** ISO week id in IST, same as the server (e.g. 2026-W45). */
export function currentWeekId(ms = Date.now()): string {
  const d = new Date(ms + 5.5 * 3600_000);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dow);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/* ---------------- friends leaderboard ---------------- */

export interface FriendRow {
  uid: string; name: string; avatarUrl: string | null; xp: number; level: number; weekXp: number; streakDays: number; rating: number; isMe: boolean;
}

/** Accepted follows in either direction + me. Fetched once per friend-set change (max 60 friends). */
export function useFriendsBoard(meUid: string, friendUids: string[]) {
  const [rows, setRows] = useState<FriendRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tryN, setTryN] = useState(0);
  const key = friendUids.join(",");
  useEffect(() => {
    if (DEMO) { setRows([]); setFailed(false); return; }
    let alive = true;
    setFailed(false);
    const ids = [meUid, ...friendUids.slice(0, 59)];
    const week = currentWeekId();
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 30) chunks.push(ids.slice(i, i + 30));
    Promise.all(chunks.map(c => getDocs(query(collection(db, "users"), where(documentId(), "in", c)))))
      .then(snaps => {
        if (!alive) return;
        setRows(snaps.flatMap(s => s.docs).map(d => {
          const x = d.data() as Record<string, any>;
          return {
            uid: d.id, name: x.displayName || "Athlete", avatarUrl: x.avatarUrl ?? null,
            xp: Number(x.xp || 0), level: Number(x.level || 1),
            weekXp: x.weekId === week ? Number(x.weekXp || 0) : 0,
            streakDays: Number(x.streakDays || 0), rating: Number(x.rating || 1000), isMe: d.id === meUid,
          } as FriendRow;
        }));
      })
      .catch(() => { if (alive) { setFailed(true); setRows([]); } });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meUid, key, tryN]);
  return { rows, failed, retry: () => { setRows(null); setTryN(n => n + 1); } };
}

/* ---------------- challenges ---------------- */

export interface Challenge {
  id: string; creatorUid: string; opponentUid: string; days: number;
  status: "pending" | "active" | "finished" | "declined" | "cancelled";
  names: Record<string, string>; counts: Record<string, number>;
  startAt: number; endAt: number; winnerUid: string | null; createdAt: number;
}

export function useChallenges(meUid: string) {
  const [list, setList] = useState<Challenge[] | null>(null);
  useEffect(() => {
    if (DEMO) { setList([]); return; }
    return onSnapshot(
      query(collection(db, "challenges"), where("members", "array-contains", meUid), fsLimit(30)),
      snap => setList(snap.docs.map(d => {
        const x = d.data() as Record<string, any>;
        return {
          id: d.id, creatorUid: x.creatorUid, opponentUid: x.opponentUid, days: Number(x.days || 7), status: x.status || "pending",
          names: x.names || {}, counts: x.counts || {}, startAt: toMs(x.startAt), endAt: toMs(x.endAt),
          winnerUid: x.winnerUid ?? null, createdAt: toMs(x.createdAt),
        } as Challenge;
      }).filter(c => c.status !== "declined" && c.status !== "cancelled").sort((a, b) => b.createdAt - a.createdAt)),
      () => setList([]),
    );
  }, [meUid]);
  return list;
}
export const createChallenge = (opponentUid: string, days: number) => callFn<{ id: string }>("challengeCreate", { opponentUid, days });
export const respondChallenge = (id: string, accept: boolean) => callFn("challengeRespond", { id, accept });

/* ---------------- crews ---------------- */

export type CrewRole = "owner" | "admin" | "member";
export interface CrewPinnedMessage { id: string; text: string; byName: string; at: number }
export interface Crew {
  id: string;
  name: string;
  description: string;
  rules: string[];
  ownerUid: string;
  memberCount: number;
  maxMembers: number;
  weeklyGoal: number;
  weekId: string;
  weekWorkouts: number;
  inviteCode: string;
  announcementOnly: boolean;
  requireApproval: boolean;
  pinnedMessage: CrewPinnedMessage | null;
}
export interface CrewMember { uid: string; name: string; avatar: string | null; role: CrewRole; weekId: string; weekWorkouts: number }
export interface CrewJoinRequest { uid: string; name: string; avatar: string | null; requestedAt: number }
export interface CrewBan { uid: string; name: string; bannedAt: number }
export interface CrewMsg { id: string; from: string; name: string; text: string; at: number }

/** The user's crew id lives on users/{uid}.crewId (server-owned). */
export function useCrewId(meUid: string) {
  const [id, setId] = useState<string | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [tryN, setTryN] = useState(0);
  useEffect(() => {
    if (DEMO) { setFailed(false); setId(null); return; }
    setFailed(false);
    return onSnapshot(doc(db, "users", meUid), s => { setFailed(false); setId((s.data()?.crewId as string) || null); }, () => setFailed(true));
  }, [meUid, tryN]);
  return { id, failed, retry: () => { setId(undefined); setTryN(n => n + 1); } };
}

export function useCrew(crewId: string | null | undefined, viewerUid?: string | null) {
  const [crew, setCrew] = useState<Crew | null>(null);
  const [members, setMembers] = useState<CrewMember[]>([]);
  const [msgs, setMsgs] = useState<CrewMsg[]>([]);
  const [requests, setRequests] = useState<CrewJoinRequest[]>([]);
  const [bans, setBans] = useState<CrewBan[]>([]);
  const [failed, setFailed] = useState(false);
  const [sideFailed, setSideFailed] = useState(false);
  const [tryN, setTryN] = useState(0);
  useEffect(() => {
    setFailed(false); setSideFailed(false);
    if (DEMO || !crewId) { setCrew(null); setMembers([]); setMsgs([]); setRequests([]); setBans([]); return; }
    const un = [
      onSnapshot(doc(db, "crews", crewId), s => {
        const x = s.data();
        setCrew(x ? {
          id: s.id,
          name: x.name,
          description: String(x.description || ""),
          rules: Array.isArray(x.rules) ? x.rules.map(String) : [],
          ownerUid: x.ownerUid,
          memberCount: Number(x.memberCount || 0),
          maxMembers: Number(x.maxMembers || 20),
          weeklyGoal: Number(x.weeklyGoal || 15),
          weekId: x.weekId || "",
          weekWorkouts: Number(x.weekWorkouts || 0),
          inviteCode: x.inviteCode || "",
          announcementOnly: x.announcementOnly === true,
          requireApproval: x.requireApproval === true,
          pinnedMessage: x.pinnedMessage && x.pinnedMessage.id
            ? { id: String(x.pinnedMessage.id), text: String(x.pinnedMessage.text || ""), byName: String(x.pinnedMessage.byName || "Admin"), at: Number(x.pinnedMessage.at || 0) }
            : null,
        } : null);
      }, () => setFailed(true)),
      onSnapshot(query(collection(db, "crews", crewId, "members"), fsLimit(50)), s => setMembers(s.docs.map(d => {
        const x = d.data();
        const role: CrewRole = x.role === "owner" ? "owner" : x.role === "admin" ? "admin" : "member";
        return { uid: d.id, name: x.name || "Athlete", avatar: x.avatar ?? null, role, weekId: x.weekId || "", weekWorkouts: Number(x.weekWorkouts || 0) } as CrewMember;
      })), () => setSideFailed(true)),
      onSnapshot(query(collection(db, "crews", crewId, "messages"), orderBy("at", "desc"), fsLimit(80)), s =>
        setMsgs(s.docs.map(d => { const x = d.data({ serverTimestamps: "estimate" }); return { id: d.id, from: x.from, name: x.name || "Athlete", text: x.text || "", at: toMs(x.at) } as CrewMsg; }).reverse()), () => setSideFailed(true)),
    ];
    return () => un.forEach(u => u());
  }, [crewId, tryN]);

  // Only subscribe to admin-only moderation queues when the viewer is owner or admin.
  const viewerIsAdmin = Boolean(
    viewerUid &&
      crew &&
      (crew.ownerUid === viewerUid || members.some((m) => m.uid === viewerUid && m.role === "admin")),
  );
  useEffect(() => {
    if (DEMO || !crewId || !viewerIsAdmin) {
      setRequests([]);
      setBans([]);
      return;
    }
    const un = [
      onSnapshot(query(collection(db, "crews", crewId, "requests"), fsLimit(50)), s => setRequests(s.docs.map(d => {
        const x = d.data();
        return { uid: d.id, name: x.name || "Athlete", avatar: x.avatar ?? null, requestedAt: toMs(x.requestedAt) } as CrewJoinRequest;
      })), () => setRequests([])),
      onSnapshot(query(collection(db, "crews", crewId, "bans"), fsLimit(50)), s => setBans(s.docs.map(d => {
        const x = d.data();
        return { uid: d.id, name: x.name || "Athlete", bannedAt: toMs(x.bannedAt) } as CrewBan;
      })), () => setBans([])),
    ];
    return () => un.forEach(u => u());
  }, [crewId, viewerIsAdmin, tryN]);

  return { crew, members, msgs, requests, bans, failed, sideFailed, retry: () => setTryN(n => n + 1) };
}

export const crewCreate = (name: string, description?: string, rules?: string[]) =>
  callFn<{ id: string }>("crewCreate", { name, description, rules });
export const crewJoin = (code: string) => callFn<{ id: string; pending?: boolean }>("crewJoin", { code });
export const crewLeave = () => callFn("crewLeave");
export const crewKick = (uid: string, ban = false) => callFn("crewKick", { uid, ban });
export const crewUnban = (uid: string) => callFn("crewUnban", { uid });
export const crewSetGoal = (goal: number) => callFn("crewSetGoal", { goal });
export const crewUpdateSettings = (patch: {
  name?: string;
  description?: string;
  rules?: string[];
  weeklyGoal?: number;
  maxMembers?: number;
  announcementOnly?: boolean;
  requireApproval?: boolean;
}) => callFn("crewUpdateSettings", patch);
export const crewSetRole = (uid: string, role: "admin" | "member") => callFn("crewSetRole", { uid, role });
export const crewTransferOwner = (uid: string) => callFn("crewTransferOwner", { uid });
export const crewResetInviteCode = () => callFn<{ inviteCode: string }>("crewResetInviteCode");
export const crewRespondRequest = (uid: string, accept: boolean) => callFn("crewRespondRequest", { uid, accept });
export const crewPinMessage = (messageId: string | null) => callFn("crewPinMessage", { messageId });
export const crewDeleteMessage = (messageId: string) => callFn("crewDeleteMessage", { messageId });
export async function crewSend(crewId: string, me: { uid: string; name: string }, text: string) {
  await addDoc(collection(db, "crews", crewId, "messages"), { from: me.uid, name: me.name, text: text.trim().slice(0, 500), at: serverTimestamp() });
}
