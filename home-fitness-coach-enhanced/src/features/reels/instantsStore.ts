import { useEffect, useMemo, useState } from "react";
import {
  collection, deleteDoc, doc, limit as fsLimit, onSnapshot, orderBy, query,
  serverTimestamp, setDoc, updateDoc, where,
} from "firebase/firestore";
import { auth, db } from "../../core/firebase";
import { useMyIdentity, useFollowEdges } from "../social/useSocial";
import { useBlocked } from "../safety/blocks";

export interface UserInstant {
  id: string;
  ownerUid?: string;
  ownerName?: string;
  ownerAvatar?: string;
  audience?: "public" | "followers";
  vibe?: string;
  quote: string;
  photo?: string;
  musicTrack?: string;
  createdAt: string;
  createdAtMs?: number;
  expiresAt?: number;
  remote?: boolean;
}

export const USER_INSTANTS_KEY = "ap_user_instants_v1";
const INSTANTS_EVENT = "ap_instants_updated";
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function activeUid(): string | null {
  return auth.currentUser?.uid ?? null;
}

function keyForUid(uid: string | null): string {
  return uid ? `${USER_INSTANTS_KEY}:${uid}` : `${USER_INSTANTS_KEY}:guest`;
}

export function formatRelativeAge(ms?: number): string {
  if (!ms) return "Just now";
  const diff = Math.max(0, Date.now() - ms);
  if (diff < 60_000) return "Just now";
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

export function isInstantOwner(instant: UserInstant | null | undefined, uid: string | null = activeUid()): boolean {
  if (!instant) return false;
  if (uid) return instant.ownerUid === uid;
  return !instant.ownerUid || instant.ownerUid === "guest";
}

function notExpired(item: UserInstant): boolean {
  return !item.expiresAt || item.expiresAt > Date.now();
}

export function loadUserInstants(uid: string | null = activeUid()): UserInstant[] {
  try {
    const raw = localStorage.getItem(keyForUid(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as UserInstant[]).filter((item) => isInstantOwner(item, uid) && notExpired(item));
  } catch {
    return [];
  }
}

export function saveUserInstants(list: UserInstant[], uid: string | null = activeUid()): void {
  try {
    const scoped = list.filter((item) => isInstantOwner(item, uid) && notExpired(item));
    localStorage.setItem(keyForUid(uid), JSON.stringify(scoped));
    window.dispatchEvent(new Event(INSTANTS_EVENT));
  } catch {
    /* quota/storage unavailable */
  }
}

function fromDoc(id: string, d: Record<string, any>, audience: "public" | "followers"): UserInstant {
  const createdMs = typeof d.createdAt?.toMillis === "function" ? d.createdAt.toMillis() : Date.now();
  return {
    id,
    ownerUid: String(d.ownerUid || ""),
    ownerName: d.ownerName ? String(d.ownerName) : undefined,
    ownerAvatar: d.ownerAvatar ? String(d.ownerAvatar) : undefined,
    audience,
    vibe: d.vibe ? String(d.vibe) : undefined,
    quote: String(d.quote || ""),
    photo: d.photo ? String(d.photo) : undefined,
    musicTrack: d.musicTrack ? String(d.musicTrack) : undefined,
    createdAtMs: createdMs,
    createdAt: formatRelativeAge(createdMs),
    expiresAt: typeof d.expiresAt === "number" ? d.expiresAt : createdMs + ONE_DAY_MS,
    remote: true,
  };
}

/** Shared hook syncing local UID cache and multi-user Cloud Instants across Home & Reels. */
export function useUserInstants() {
  const me = useMyIdentity();
  const edges = useFollowEdges();
  const blocked = useBlocked();
  const uid = me.uid ?? null;

  const [localList, setLocalList] = useState<UserInstant[]>(() => loadUserInstants(uid));
  const [remoteList, setRemoteList] = useState<UserInstant[]>([]);

  useEffect(() => {
    setLocalList(loadUserInstants(uid));
    const sync = () => setLocalList(loadUserInstants(uid));
    window.addEventListener(INSTANTS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(INSTANTS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [uid]);

  const followeeKey = [...edges.outgoing].filter(([, s]) => s === "accepted").map(([u]) => u).sort().join(",");

  useEffect(() => {
    if (!uid) {
      setRemoteList([]);
      return;
    }
    const buckets = new Map<string, UserInstant[]>();
    const emit = () => {
      const merged = [...buckets.values()].flat().filter(notExpired);
      const seen = new Set<string>();
      const deduped = merged.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
      setRemoteList(deduped);
    };
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, "publicInstants"), orderBy("createdAt", "desc"), fsLimit(30)),
        (snap) => {
          buckets.set("public", snap.docs.map((d) => fromDoc(d.id, d.data() as Record<string, any>, "public")));
          emit();
        },
        () => { /* offline / permissions fallback keeps local cache working */ },
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, "followerInstants"), where("ownerUid", "==", uid), fsLimit(15)),
        (snap) => {
          buckets.set("mine", snap.docs.map((d) => fromDoc(d.id, d.data() as Record<string, any>, "followers")));
          emit();
        },
        () => {},
      ),
    );

    const followees = followeeKey ? followeeKey.split(",").slice(0, 15) : [];
    followees.forEach((fid) => {
      unsubs.push(
        onSnapshot(
          query(collection(db, "followerInstants"), where("ownerUid", "==", fid), fsLimit(10)),
          (snap) => {
            buckets.set(`f:${fid}`, snap.docs.map((d) => fromDoc(d.id, d.data() as Record<string, any>, "followers")));
            emit();
          },
          () => {},
        ),
      );
    });

    return () => unsubs.forEach((u) => u());
  }, [uid, followeeKey]);

  const instants = useMemo(() => {
    const map = new Map<string, UserInstant>();
    for (const item of remoteList) {
      if (item.ownerUid && blocked.has(item.ownerUid) && item.ownerUid !== uid) continue;
      if (notExpired(item)) map.set(item.id, item);
    }
    for (const item of localList) {
      if (isInstantOwner(item, uid) && notExpired(item) && !map.has(item.id)) {
        map.set(item.id, item);
      }
    }
    return [...map.values()].sort((a, b) => {
      const aOwn = isInstantOwner(a, uid) ? 1 : 0;
      const bOwn = isInstantOwner(b, uid) ? 1 : 0;
      if (aOwn !== bOwn) return bOwn - aOwn;
      return (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0);
    });
  }, [remoteList, localList, blocked, uid]);

  const addInstant = (item: Omit<UserInstant, "id" | "createdAt">): UserInstant => {
    const curUid = activeUid();
    const audience: "public" | "followers" = me.profile?.accountPublic === false ? "followers" : "public";
    const id = `inst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nowMs = Date.now();
    const expiresAt = nowMs + ONE_DAY_MS;
    const ownerName = (me.name || auth.currentUser?.displayName || "Athlete").slice(0, 60);
    const safeAvatar = me.avatar && me.avatar.length <= 480 ? me.avatar : "";

    const created: UserInstant = {
      ...item,
      id,
      ownerUid: curUid ?? "guest",
      ownerName,
      ownerAvatar: safeAvatar || undefined,
      audience,
      createdAtMs: nowMs,
      createdAt: "Just now",
      expiresAt,
      remote: Boolean(curUid),
    };

    const nextLocal = [created, ...loadUserInstants(curUid)].slice(0, 12);
    setLocalList(nextLocal);
    saveUserInstants(nextLocal, curUid);

    if (curUid) {
      const col = audience === "followers" ? "followerInstants" : "publicInstants";
      void setDoc(doc(db, col, id), {
        ownerUid: curUid,
        ownerName,
        ownerAvatar: safeAvatar,
        quote: item.quote.slice(0, 160),
        vibe: (item.vibe ?? "").slice(0, 24),
        photo: item.photo ?? "",
        musicTrack: (item.musicTrack ?? "").slice(0, 80),
        createdAt: serverTimestamp(),
        expiresAt,
      }).catch(() => { /* local optimistic instant stays usable offline */ });
    }
    return created;
  };

  const updateInstant = (id: string, patch: Partial<Omit<UserInstant, "id">>): UserInstant | null => {
    const curUid = activeUid();
    const target = instants.find((x) => x.id === id);
    if (!target || !isInstantOwner(target, curUid)) return null;

    const cleanPatch = {
      quote: (patch.quote ?? target.quote).slice(0, 160),
      vibe: (patch.vibe ?? "").slice(0, 24),
      photo: patch.photo ?? "",
      musicTrack: (patch.musicTrack ?? "").slice(0, 80),
    };

    const nextLocal = loadUserInstants(curUid).map((x) =>
      x.id === id && isInstantOwner(x, curUid) ? { ...x, ...patch } : x,
    );
    setLocalList(nextLocal);
    saveUserInstants(nextLocal, curUid);

    setRemoteList((prev) =>
      prev.map((x) => (x.id === id && isInstantOwner(x, curUid) ? { ...x, ...patch } : x)),
    );

    if (curUid) {
      const col = target.audience === "followers" ? "followerInstants" : "publicInstants";
      void updateDoc(doc(db, col, id), cleanPatch).catch(() => {});
    }
    return { ...target, ...patch };
  };

  const removeInstant = (id: string) => {
    const curUid = activeUid();
    const target = instants.find((x) => x.id === id);
    if (!target || !isInstantOwner(target, curUid)) return;

    const nextLocal = loadUserInstants(curUid).filter((x) => x.id !== id);
    setLocalList(nextLocal);
    saveUserInstants(nextLocal, curUid);

    setRemoteList((prev) => prev.filter((x) => x.id !== id));

    if (curUid) {
      const col = target.audience === "followers" ? "followerInstants" : "publicInstants";
      void deleteDoc(doc(db, col, id)).catch(() => {});
    }
  };

  return { uid, instants, addInstant, updateInstant, removeInstant };
}
