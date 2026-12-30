import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit as fsLimit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db } from "../../core/firebase";
import { DEMO } from "../../core/demo";
import { useAuthUser } from "../../core/useAuth";
import { listMutualFriends } from "../social/social";
import { useFollowEdges, useMyIdentity } from "../social/useSocial";
import { useBlocked } from "../safety/blocks";

export type EphemeralKind = "instant" | "story";
export type InstantAudience = "friends" | "public" | "followers";

export interface UserInstant {
  id: string;
  kind?: EphemeralKind;
  ownerUid?: string;
  ownerName?: string;
  ownerAvatar?: string;
  audience?: InstantAudience;
  vibe?: string;
  quote: string;
  photo?: string;
  musicTrack?: string;
  pulseLabel?: string;
  workoutId?: string;
  createdAt: string;
  createdAtMs?: number;
  expiresAt?: number;
  remote?: boolean;
  synced?: boolean;
  syncError?: string;
}

export interface UserStoryGroup {
  uid: string;
  name: string;
  avatar?: string;
  items: UserInstant[];
  unseenCount: number;
  hasUnseen: boolean;
  latestMs: number;
  nextExpiresAt?: number;
  isMine: boolean;
}

export const USER_INSTANTS_KEY = "ap_user_instants_v2";
const SEEN_STORIES_KEY = "ap_seen_stories_v1";
const INSTANTS_EVENT = "ap_instants_updated";

export const INSTANT_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours (Friends only, Home + Feed)
export const STORY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours (Profile Public/Private)
const SEEN_RETENTION_MS = 36 * 60 * 60 * 1000;
const EXPIRY_QUERY_GRACE_MS = 30_000;

function activeUid(): string | null {
  return auth.currentUser?.uid ?? null;
}

function keyForUid(uid: string | null): string {
  return uid ? `${USER_INSTANTS_KEY}:${uid}` : `${USER_INSTANTS_KEY}:guest`;
}

function seenKeyForUid(uid: string | null): string {
  return uid ? `${SEEN_STORIES_KEY}:${uid}` : `${SEEN_STORIES_KEY}:guest`;
}

function clampChars(str: string, max: number): string {
  return Array.from(str).slice(0, max).join("");
}

export function ttlForKind(kind: EphemeralKind): number {
  return kind === "story" ? STORY_TTL_MS : INSTANT_TTL_MS;
}

export function itemKind(item: Pick<UserInstant, "kind">): EphemeralKind {
  return item.kind === "story" ? "story" : "instant";
}

function colForKind(kind: EphemeralKind): "friendInstants" | "userStories" {
  return kind === "story" ? "userStories" : "friendInstants";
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

export function formatTimeRemaining(expiresAt?: number, kind?: EphemeralKind): string {
  const maxHrs = kind === "instant" ? 6 : 24;
  if (!expiresAt) return `${maxHrs}h left`;
  const rem = Math.max(0, expiresAt - Date.now());
  if (rem === 0) return "Expired";
  const mins = Math.floor(rem / 60_000);
  if (mins < 1) return "<1m left";
  if (mins < 60) return `${mins}m left`;
  const hrs = Math.ceil(rem / 3_600_000);
  return `${Math.min(maxHrs, hrs)}h left`;
}

export function isInstantOwner(
  instant: UserInstant | null | undefined,
  uid: string | null = activeUid(),
): boolean {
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
    /* ignore quota errors */
  }
}

function pruneSeenMap(raw: Record<string, number>): Record<string, number> {
  const cutoff = Date.now() - SEEN_RETENTION_MS;
  const out: Record<string, number> = {};
  for (const [id, ts] of Object.entries(raw)) {
    if (typeof ts === "number" && ts > cutoff) out[id] = ts;
  }
  return out;
}

function loadSeenMap(uid: string | null): Record<string, number> {
  try {
    const raw = localStorage.getItem(seenKeyForUid(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return pruneSeenMap(parsed as Record<string, number>);
  } catch {
    return {};
  }
}

function saveSeenMap(map: Record<string, number>, uid: string | null) {
  try {
    localStorage.setItem(seenKeyForUid(uid), JSON.stringify(pruneSeenMap(map)));
  } catch {
    /* ignore */
  }
}

function friendlyInstantError(err: unknown, kind: EphemeralKind): string {
  const code = (err as { code?: string })?.code || "";
  const msg = (err as { message?: string })?.message || "";
  const label = kind === "story" ? "Story" : "Instant";
  if (code === "permission-denied") return `Cloud permissions denied sharing this ${label}.`;
  if (code === "unavailable" || /offline|network/i.test(msg)) return "Offline — saved on this device until connected.";
  if (code === "failed-precondition") return `${label} index is warming up. Try again shortly.`;
  return "Could not sync to cloud yet. Tap Retry.";
}

function fromDoc(
  id: string,
  d: Record<string, any>,
  kind: EphemeralKind,
  hasPendingWrites: boolean,
): UserInstant {
  const createdMs = typeof d.createdAt?.toMillis === "function" ? d.createdAt.toMillis() : Date.now();
  return {
    id,
    kind,
    ownerUid: String(d.ownerUid || ""),
    ownerName: d.ownerName ? String(d.ownerName) : undefined,
    ownerAvatar: d.ownerAvatar ? String(d.ownerAvatar) : undefined,
    audience: kind === "instant" ? "friends" : "public",
    vibe: d.vibe ? String(d.vibe) : undefined,
    quote: String(d.quote || ""),
    photo: d.photo ? String(d.photo) : undefined,
    musicTrack: d.musicTrack ? String(d.musicTrack) : undefined,
    pulseLabel: d.pulseLabel ? String(d.pulseLabel) : undefined,
    workoutId: d.workoutId ? String(d.workoutId) : undefined,
    createdAtMs: createdMs,
    createdAt: formatRelativeAge(createdMs),
    expiresAt: typeof d.expiresAt === "number" ? d.expiresAt : createdMs + ttlForKind(kind),
    remote: true,
    synced: !hasPendingWrites,
  };
}

function buildPayload(item: {
  ownerUid: string;
  ownerName: string;
  ownerAvatar: string;
  kind: EphemeralKind;
  quote: string;
  vibe?: string;
  photo?: string;
  musicTrack?: string;
  pulseLabel?: string;
  workoutId?: string;
  expiresAt: number;
}) {
  return {
    ownerUid: item.ownerUid,
    ownerName: clampChars(item.ownerName || "Athlete", 60),
    ownerAvatar: item.ownerAvatar && item.ownerAvatar.length <= 480 ? item.ownerAvatar : "",
    kind: item.kind,
    quote: clampChars(item.quote || "", 160),
    vibe: clampChars(item.vibe ?? "", 24),
    photo: item.photo && item.photo.startsWith("data:image/jpeg;base64,") && item.photo.length <= 240_000
      ? item.photo
      : "",
    musicTrack: clampChars(item.musicTrack ?? "", 80),
    pulseLabel: clampChars(item.pulseLabel ?? "", 48),
    workoutId: clampChars(item.workoutId ?? "", 64),
    createdAt: serverTimestamp(),
    expiresAt: Math.round(item.expiresAt),
  };
}

/* ---------------- shared ref-counted store ---------------- */

interface StoreState {
  uid: string | null;
  localList: UserInstant[];
  remoteInstants: UserInstant[];
  remoteStories: UserInstant[];
  seenMap: Record<string, number>;
  lastSyncError: string | null;
}

let store: StoreState = {
  uid: null,
  localList: [],
  remoteInstants: [],
  remoteStories: [],
  seenMap: {},
  lastSyncError: null,
};

const listeners = new Set<() => void>();
const instantBuckets = new Map<string, UserInstant[]>();
const storyBuckets = new Map<string, UserInstant[]>();
const watchedStoryUnsubs = new Map<string, { refs: number; unsub: () => void }>();
const syncedBackfillAttempted = new Set<string>();
const inFlightUploads = new Map<string, Promise<boolean>>();
let subCount = 0;
let activeSubKey = "";
let stopSubs: (() => void) | null = null;
let seenSyncTimer: ReturnType<typeof setTimeout> | null = null;

function emitStore() {
  listeners.forEach((l) => l());
}

function setStore(next: Partial<StoreState>) {
  store = { ...store, ...next };
  emitStore();
}

function dedupeLive(bucketMap: Map<string, UserInstant[]>): UserInstant[] {
  const merged = [...bucketMap.values()].flat().filter(notExpired);
  const seen = new Set<string>();
  return merged.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
}

function emitInstantBuckets() {
  setStore({ remoteInstants: dedupeLive(instantBuckets) });
}

function emitStoryBuckets() {
  setStore({ remoteStories: dedupeLive(storyBuckets) });
}

function scheduleSeenCloudSync(uid: string | null) {
  if (!uid || DEMO) return;
  if (seenSyncTimer) clearTimeout(seenSyncTimer);
  seenSyncTimer = setTimeout(() => {
    seenSyncTimer = null;
    if (store.uid !== uid) return;
    const pruned = pruneSeenMap(store.seenMap);
    void setDoc(
      doc(db, "users", uid, "storyMeta", "seen"),
      { ids: pruned, updatedAt: serverTimestamp() },
      { merge: true },
    ).catch(() => { /* local seen map persists offline */ });
  }, 600);
}

/**
 * Live-subscribes to one specific user's 24h Profile Stories (`userStories`) and active 6h Instants (`friendInstants`).
 * Fixes auth-state race by falling back to `auth.currentUser?.uid` before `store.uid` finishes syncing.
 */
export function retainProfileStories(targetUid: string | null | undefined): () => void {
  const viewerUid = store.uid ?? activeUid();
  if (!targetUid || DEMO || !viewerUid) return () => {};
  const existing = watchedStoryUnsubs.get(targetUid);
  if (existing) {
    existing.refs += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      existing.refs -= 1;
      if (existing.refs <= 0) {
        existing.unsub();
        watchedStoryUnsubs.delete(targetUid);
        storyBuckets.delete(`w:${targetUid}`);
        emitStoryBuckets();
      }
    };
  }

  const minExpires = Date.now() + EXPIRY_QUERY_GRACE_MS;
  const unsubStories = onSnapshot(
    query(
      collection(db, "userStories"),
      where("ownerUid", "==", targetUid),
      where("expiresAt", ">", minExpires),
      fsLimit(12),
    ),
    (snap) => {
      storyBuckets.set(
        `w:${targetUid}`,
        snap.docs.map((d) =>
          fromDoc(d.id, d.data({ serverTimestamps: "estimate" }) as Record<string, any>, "story", d.metadata.hasPendingWrites),
        ),
      );
      emitStoryBuckets();
    },
    (err) => {
      if ((err as { code?: string })?.code === "permission-denied") {
        // Private profile or switched Public->Private mid-session: immediately purge cached Stories.
        storyBuckets.delete(`w:${targetUid}`);
        emitStoryBuckets();
        return;
      }
      console.warn("userStories watch notice:", err);
    },
  );
  const entry = { refs: 1, unsub: unsubStories };
  watchedStoryUnsubs.set(targetUid, entry);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    entry.refs -= 1;
    if (entry.refs <= 0) {
      entry.unsub();
      watchedStoryUnsubs.delete(targetUid);
      storyBuckets.delete(`w:${targetUid}`);
      emitStoryBuckets();
    }
  };
}

/**
 * Ref-counted batch Story subscription for user lists (Search, Requests, Community, League).
 * Diffs active listeners so typing in Search never re-subscribes already-visible users.
 * Always call after `useUserInstants()` so `store.uid` is initialized in the same commit.
 */
export function useRetainProfileStories(
  uids: readonly string[],
  viewerUid: string | null,
  max = 24,
) {
  const uidKey = [...new Set(uids.filter((u) => Boolean(u) && u !== viewerUid))]
    .sort()
    .slice(0, max)
    .join(",");
  const activeRef = useRef<Map<string, () => void>>(new Map());
  const prevViewerRef = useRef<string | null>(null);

  useEffect(() => {
    const active = activeRef.current;
    if (!viewerUid || prevViewerRef.current !== viewerUid) {
      active.forEach((fn) => fn());
      active.clear();
      prevViewerRef.current = viewerUid;
    }
    if (!viewerUid || !uidKey) {
      active.forEach((fn) => fn());
      active.clear();
      return;
    }
    const next = new Set(uidKey.split(","));
    for (const [id, fn] of [...active.entries()]) {
      if (!next.has(id)) {
        fn();
        active.delete(id);
      }
    }
    for (const id of next) {
      if (!active.has(id)) {
        active.set(id, retainProfileStories(id));
      }
    }
  }, [uidKey, viewerUid]);

  useEffect(() => () => {
    activeRef.current.forEach((fn) => fn());
    activeRef.current.clear();
  }, []);
}

function syncSub(uid: string | null, friendKey: string, followeeKey: string) {
  const key = `${uid ?? ""}|${friendKey}|${followeeKey}`;
  if (key === activeSubKey && stopSubs) return;

  const uidChanged = store.uid !== (uid ?? null);
  stopSubs?.();
  stopSubs = null;
  activeSubKey = key;
  instantBuckets.clear();
  if (uidChanged || !uid) {
    // Purge all retained profile Story listeners & buckets on sign-out or account switch.
    watchedStoryUnsubs.forEach((entry) => entry.unsub());
    watchedStoryUnsubs.clear();
    storyBuckets.clear();
  } else {
    for (const k of [...storyBuckets.keys()]) {
      if (!k.startsWith("w:")) storyBuckets.delete(k);
    }
  }

  const initialSeen = loadSeenMap(uid ?? null);
  if (!uid || DEMO) {
    setStore({
      uid: uid ?? null,
      localList: loadUserInstants(uid ?? null),
      remoteInstants: [],
      remoteStories: [],
      seenMap: initialSeen,
      lastSyncError: null,
    });
    return;
  }

  setStore({
    uid,
    localList: loadUserInstants(uid),
    remoteInstants: [],
    remoteStories: dedupeLive(storyBuckets),
    seenMap: initialSeen,
  });

  // Hydrate persistent server seen state once per account session.
  void getDoc(doc(db, "users", uid, "storyMeta", "seen"))
    .then((snap) => {
      if (store.uid !== uid || !snap.exists()) return;
      const remoteIds = snap.data()?.ids as Record<string, number> | undefined;
      if (!remoteIds || typeof remoteIds !== "object") return;
      const merged = pruneSeenMap({ ...remoteIds, ...store.seenMap });
      saveSeenMap(merged, uid);
      setStore({ seenMap: merged });
    })
    .catch(() => { /* offline keeps local seen map */ });

  const minExpires = Date.now() + EXPIRY_QUERY_GRACE_MS;
  const unsubs: Array<() => void> = [];

  // 1) Own 6h Instants (`friendInstants`)
  unsubs.push(
    onSnapshot(
      query(
        collection(db, "friendInstants"),
        where("ownerUid", "==", uid),
        where("expiresAt", ">", minExpires),
        fsLimit(12),
      ),
      (snap) => {
        instantBuckets.set(
          "mine",
          snap.docs.map((d) =>
            fromDoc(d.id, d.data({ serverTimestamps: "estimate" }) as Record<string, any>, "instant", d.metadata.hasPendingWrites),
          ),
        );
        emitInstantBuckets();
      },
      (err) => console.warn("own friendInstants listener notice:", err),
    ),
  );

  // 2) Mutual Friends' 6h Instants ONLY (`friendInstants`, max 30 live listeners; matches firestore.rules).
  const friends = friendKey ? friendKey.split(",").filter(Boolean) : [];
  const instantPeers = [...new Set(friends)].slice(0, 30);
  instantPeers.forEach((fid) => {
    unsubs.push(
      onSnapshot(
        query(
          collection(db, "friendInstants"),
          where("ownerUid", "==", fid),
          where("expiresAt", ">", minExpires),
          fsLimit(8),
        ),
        (snap) => {
          instantBuckets.set(
            `fr:${fid}`,
            snap.docs.map((d) =>
              fromDoc(d.id, d.data({ serverTimestamps: "estimate" }) as Record<string, any>, "instant", d.metadata.hasPendingWrites),
            ),
          );
          emitInstantBuckets();
        },
        (err) => {
          if ((err as { code?: string })?.code === "permission-denied") {
            instantBuckets.delete(`fr:${fid}`);
            emitInstantBuckets();
            return;
          }
          console.warn("friendInstants listener notice:", err);
        },
      ),
    );
  });

  // 3) Own 24h Profile Stories (`userStories`)
  unsubs.push(
    onSnapshot(
      query(
        collection(db, "userStories"),
        where("ownerUid", "==", uid),
        where("expiresAt", ">", minExpires),
        fsLimit(12),
      ),
      (snap) => {
        storyBuckets.set(
          "mine",
          snap.docs.map((d) =>
            fromDoc(d.id, d.data({ serverTimestamps: "estimate" }) as Record<string, any>, "story", d.metadata.hasPendingWrites),
          ),
        );
        emitStoryBuckets();
      },
      (err) => console.warn("own userStories listener notice:", err),
    ),
  );

  // 4) Followees' & Friends' 24h Profile Stories (`userStories`, max 30 live listeners for avatar rings)
  const storyPeers = [...new Set([...friends, ...(followeeKey ? followeeKey.split(",").filter(Boolean) : [])])].slice(0, 30);
  storyPeers.forEach((pid) => {
    unsubs.push(
      onSnapshot(
        query(
          collection(db, "userStories"),
          where("ownerUid", "==", pid),
          where("expiresAt", ">", minExpires),
          fsLimit(8),
        ),
        (snap) => {
          storyBuckets.set(
            `p:${pid}`,
            snap.docs.map((d) =>
              fromDoc(d.id, d.data({ serverTimestamps: "estimate" }) as Record<string, any>, "story", d.metadata.hasPendingWrites),
            ),
          );
          emitStoryBuckets();
        },
        (err) => {
          if ((err as { code?: string })?.code === "permission-denied") {
            storyBuckets.delete(`p:${pid}`);
            emitStoryBuckets();
            return;
          }
          console.warn("peer userStories listener notice:", err);
        },
      ),
    );
  });

  const handleStorageSync = () => {
    if (store.uid === uid) setStore({ localList: loadUserInstants(uid) });
  };
  window.addEventListener(INSTANTS_EVENT, handleStorageSync);
  window.addEventListener("storage", handleStorageSync);

  stopSubs = () => {
    unsubs.forEach((u) => u());
    window.removeEventListener(INSTANTS_EVENT, handleStorageSync);
    window.removeEventListener("storage", handleStorageSync);
  };
}

function patchLocalInstant(uid: string | null, id: string, patch: Partial<UserInstant>) {
  const cur = loadUserInstants(uid);
  let touched = false;
  const next = cur.map((x) => {
    if (x.id !== id) return x;
    touched = true;
    return { ...x, ...patch };
  });
  if (touched) {
    saveUserInstants(next, uid);
    if (store.uid === uid) setStore({ localList: next });
  }
}

async function uploadToCloud(
  item: UserInstant,
  uid: string,
  ownerName: string,
  ownerAvatar: string,
): Promise<boolean> {
  const existing = inFlightUploads.get(item.id);
  if (existing) return existing;

  const kind = itemKind(item);
  const col = colForKind(kind);
  const maxExpiry = Date.now() + ttlForKind(kind);
  const rawExpiry = item.expiresAt ?? maxExpiry;
  const expiresAt = Math.min(rawExpiry, maxExpiry);

  const payload = buildPayload({
    ownerUid: uid,
    ownerName,
    ownerAvatar,
    kind,
    quote: item.quote,
    vibe: item.vibe,
    photo: item.photo,
    musicTrack: item.musicTrack,
    pulseLabel: item.pulseLabel,
    workoutId: item.workoutId,
    expiresAt,
  });

  const p = (
    item.remote
      ? updateDoc(doc(db, col, item.id), {
          quote: payload.quote,
          vibe: payload.vibe,
          photo: payload.photo,
          musicTrack: payload.musicTrack,
          pulseLabel: payload.pulseLabel,
          workoutId: payload.workoutId,
        }).catch((err) => {
          if ((err as { code?: string })?.code === "not-found") {
            return setDoc(doc(db, col, item.id), payload);
          }
          throw err;
        })
      : setDoc(doc(db, col, item.id), payload)
  )
    .then(() => {
      patchLocalInstant(uid, item.id, { remote: true, synced: true, syncError: undefined, kind, expiresAt });
      if (store.uid === uid) setStore({ lastSyncError: null });
      return true;
    })
    .catch((err) => {
      const msg = friendlyInstantError(err, kind);
      console.warn(`${col} publish failed:`, err);
      patchLocalInstant(uid, item.id, { synced: false, syncError: msg, kind });
      if (store.uid === uid) setStore({ lastSyncError: msg });
      return false;
    })
    .finally(() => {
      inFlightUploads.delete(item.id);
    });

  inFlightUploads.set(item.id, p);
  return p;
}

function buildGroups(
  list: UserInstant[],
  seenMap: Record<string, number>,
  uid: string | null,
  ownerNameResolved: string,
  ownerAvatarResolved: string,
): Map<string, UserStoryGroup> {
  const grouped = new Map<string, UserStoryGroup>();
  for (const item of list) {
    const key = isInstantOwner(item, uid) ? (uid ?? "guest") : (item.ownerUid || "unknown");
    if (!key || key === "unknown") continue;
    let grp = grouped.get(key);
    if (!grp) {
      const isMine = key === (uid ?? "guest");
      grp = {
        uid: key,
        name: isMine ? ownerNameResolved : (item.ownerName || "Athlete"),
        avatar: isMine ? (ownerAvatarResolved || item.ownerAvatar) : item.ownerAvatar,
        items: [],
        unseenCount: 0,
        hasUnseen: false,
        latestMs: 0,
        nextExpiresAt: undefined,
        isMine,
      };
      grouped.set(key, grp);
    }
    grp.items.push(item);
    if (!seenMap[item.id]) {
      grp.unseenCount += 1;
      grp.hasUnseen = true;
    }
    if ((item.createdAtMs ?? 0) > grp.latestMs) grp.latestMs = item.createdAtMs ?? 0;
    if (item.expiresAt && (!grp.nextExpiresAt || item.expiresAt > grp.nextExpiresAt)) {
      grp.nextExpiresAt = item.expiresAt;
    }
  }
  for (const grp of grouped.values()) {
    grp.items.sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0));
  }
  return grouped;
}

function mergeWithLocal(
  remoteItems: UserInstant[],
  localList: UserInstant[],
  kind: EphemeralKind,
  blocked: ReadonlySet<string>,
  uid: string | null,
): UserInstant[] {
  const map = new Map<string, UserInstant>();
  for (const item of remoteItems) {
    if (item.ownerUid && blocked.has(item.ownerUid) && item.ownerUid !== uid) continue;
    if (notExpired(item)) map.set(item.id, item);
  }
  for (const item of localList) {
    if (itemKind(item) !== kind || !isInstantOwner(item, uid) || !notExpired(item)) continue;
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else if (item.synced && !existing.synced) {
      map.set(item.id, { ...existing, synced: true, syncError: undefined });
    } else if (item.synced === false && item.syncError) {
      map.set(item.id, { ...existing, synced: false, syncError: item.syncError });
    }
  }
  return [...map.values()].sort((a, b) => {
    const aOwn = isInstantOwner(a, uid) ? 1 : 0;
    const bOwn = isInstantOwner(b, uid) ? 1 : 0;
    if (aOwn !== bOwn) return bOwn - aOwn;
    return (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0);
  });
}

/** Shared hook syncing 6h Friends-only Instants (`friendInstants`) and 24h Profile Stories (`userStories`). */
export function useUserInstants() {
  const authState = useAuthUser();
  const me = useMyIdentity();
  const edges = useFollowEdges();
  const blocked = useBlocked();

  const uid = me.uid ?? authState.user?.uid ?? null;
  const mutualFriends = useMemo(() => listMutualFriends(edges), [edges]);
  const friendKey = mutualFriends.join(",");
  const followeeKey = [...edges.outgoing].filter(([, s]) => s === "accepted").map(([u]) => u).sort().join(",");

  const state = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      subCount += 1;
      return () => {
        listeners.delete(cb);
        subCount = Math.max(0, subCount - 1);
        if (subCount === 0) {
          stopSubs?.();
          stopSubs = null;
          activeSubKey = "";
        }
      };
    },
    () => store,
    () => store,
  );

  useEffect(() => {
    syncSub(uid, friendKey, followeeKey);
  }, [uid, friendKey, followeeKey]);

  const ownerNameResolved = clampChars(me.name || auth.currentUser?.displayName || "Athlete", 60);
  const ownerAvatarResolved = me.avatar && me.avatar.length <= 480 ? me.avatar : "";

  // Backfill any un-synced local Instants/Stories created offline.
  useEffect(() => {
    if (!uid || DEMO) return;
    const remoteIds = new Set([
      ...state.remoteInstants.map((r) => r.id),
      ...state.remoteStories.map((r) => r.id),
    ]);
    for (const localItem of state.localList) {
      if (!isInstantOwner(localItem, uid) || !notExpired(localItem)) continue;
      if (remoteIds.has(localItem.id)) {
        if (!localItem.remote || localItem.synced === false || localItem.syncError) {
          patchLocalInstant(uid, localItem.id, { remote: true, synced: true, syncError: undefined });
        }
        continue;
      }
      if (!localItem.remote && !syncedBackfillAttempted.has(localItem.id)) {
        syncedBackfillAttempted.add(localItem.id);
        void uploadToCloud(
          localItem,
          uid,
          localItem.ownerName || ownerNameResolved,
          localItem.ownerAvatar || ownerAvatarResolved,
        );
      }
    }
  }, [uid, state.localList, state.remoteInstants, state.remoteStories, ownerNameResolved, ownerAvatarResolved]);

  // 6h Friends-only Instants (Home TRAIN + Feed rail)
  const instants = useMemo(
    () => mergeWithLocal(state.remoteInstants, state.localList, "instant", blocked, uid),
    [state.remoteInstants, state.localList, blocked, uid],
  );

  // 24h Profile Stories (Profile rings + PublicProfileSheet)
  const stories = useMemo(
    () => mergeWithLocal(state.remoteStories, state.localList, "story", blocked, uid),
    [state.remoteStories, state.localList, blocked, uid],
  );

  const isSeen = useCallback(
    (id: string) => Boolean(state.seenMap[id]),
    [state.seenMap],
  );

  const markInstantViewed = useCallback(
    (id: string) => {
      if (!id || state.seenMap[id]) return;
      const nextSeen = { ...state.seenMap, [id]: Date.now() };
      saveSeenMap(nextSeen, uid);
      setStore({ seenMap: nextSeen });
      scheduleSeenCloudSync(uid);
    },
    [state.seenMap, uid],
  );

  const instantsByUser = useMemo(
    () => buildGroups(instants, state.seenMap, uid, ownerNameResolved, ownerAvatarResolved),
    [instants, state.seenMap, uid, ownerNameResolved, ownerAvatarResolved],
  );

  const storiesByUser = useMemo(
    () => buildGroups(stories, state.seenMap, uid, ownerNameResolved, ownerAvatarResolved),
    [stories, state.seenMap, uid, ownerNameResolved, ownerAvatarResolved],
  );

  const hasUnseenStoryForUser = useCallback(
    (targetUid: string | null | undefined) => {
      if (!targetUid) return false;
      return Boolean(storiesByUser.get(targetUid)?.hasUnseen);
    },
    [storiesByUser],
  );

  const getStoryRingState = useCallback(
    (targetUid: string | null | undefined): "unseen" | "seen" | "none" => {
      if (!targetUid) return "none";
      const grp = storiesByUser.get(targetUid);
      if (!grp || grp.items.length === 0) return "none";
      return grp.hasUnseen ? "unseen" : "seen";
    },
    [storiesByUser],
  );

  const hasUnseenInstantForUser = useCallback(
    (targetUid: string | null | undefined) => {
      if (!targetUid) return false;
      return Boolean(instantsByUser.get(targetUid)?.hasUnseen);
    },
    [instantsByUser],
  );

  const getInstantRingState = useCallback(
    (targetUid: string | null | undefined): "unseen" | "seen" | "none" => {
      if (!targetUid) return "none";
      const grp = instantsByUser.get(targetUid);
      if (!grp || grp.items.length === 0) return "none";
      return grp.hasUnseen ? "unseen" : "seen";
    },
    [instantsByUser],
  );

  const getInstantsForUser = useCallback(
    (targetUid: string | null | undefined): UserInstant[] => {
      if (!targetUid) return [];
      return instantsByUser.get(targetUid)?.items ?? [];
    },
    [instantsByUser],
  );

  const getStoriesForUser = useCallback(
    (targetUid: string | null | undefined): UserInstant[] => {
      if (!targetUid) return [];
      return storiesByUser.get(targetUid)?.items ?? [];
    },
    [storiesByUser],
  );

  const myInstants = useMemo(
    () => instants.filter((x) => isInstantOwner(x, uid)),
    [instants, uid],
  );

  const myStories = useMemo(
    () => stories.filter((x) => isInstantOwner(x, uid)),
    [stories, uid],
  );

  const unseenPeerInstants = useMemo(
    () => instants.filter((x) => !isInstantOwner(x, uid) && !state.seenMap[x.id]),
    [instants, uid, state.seenMap],
  );

  const seenPeerInstants = useMemo(
    () => instants.filter((x) => !isInstantOwner(x, uid) && Boolean(state.seenMap[x.id])),
    [instants, uid, state.seenMap],
  );

  const addInstant = (item: Omit<UserInstant, "id" | "createdAt">): UserInstant => {
    const curUid = activeUid() ?? uid;
    const kind: EphemeralKind = item.kind === "story" ? "story" : "instant";
    const id = `${kind === "story" ? "st" : "inst"}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nowMs = Date.now();
    const expiresAt = nowMs + ttlForKind(kind);
    const ownerName = clampChars(me.name || auth.currentUser?.displayName || "Athlete", 60);
    const safeAvatar = me.avatar && me.avatar.length <= 480 ? me.avatar : "";

    const created: UserInstant = {
      ...item,
      id,
      kind,
      ownerUid: curUid ?? "guest",
      ownerName,
      ownerAvatar: safeAvatar || undefined,
      audience: kind === "instant" ? "friends" : (me.profile?.accountPublic ? "public" : "followers"),
      pulseLabel: item.pulseLabel ? clampChars(item.pulseLabel, 48) : undefined,
      workoutId: item.workoutId ? clampChars(item.workoutId, 64) : undefined,
      createdAtMs: nowMs,
      createdAt: "Just now",
      expiresAt,
      remote: false,
      synced: DEMO ? true : (curUid ? undefined : false),
      syncError: DEMO || curUid ? undefined : `Sign in to share this ${kind === "story" ? "Story" : "Instant"}.`,
    };

    const nextLocal = [created, ...loadUserInstants(curUid)].slice(0, 20);
    saveUserInstants(nextLocal, curUid);
    setStore({
      localList: nextLocal,
      lastSyncError: DEMO || curUid ? null : `Sign in to share this ${kind === "story" ? "Story" : "Instant"}.`,
    });

    if (curUid && !DEMO) {
      syncedBackfillAttempted.add(id);
      void uploadToCloud(created, curUid, ownerName, safeAvatar);
    }
    return created;
  };

  const retryInstantSync = (id: string) => {
    if (DEMO) return;
    const curUid = activeUid() ?? uid;
    if (!curUid) {
      setStore({ lastSyncError: "Sign in to share with your friends." });
      return;
    }
    const target = [...instants, ...stories].find((x) => x.id === id);
    if (!target || !isInstantOwner(target, curUid)) return;
    patchLocalInstant(curUid, id, { syncError: undefined, synced: undefined });
    setStore({ lastSyncError: null });
    void uploadToCloud(target, curUid, target.ownerName || ownerNameResolved, target.ownerAvatar || ownerAvatarResolved);
  };

  const updateInstant = (id: string, patch: Partial<Omit<UserInstant, "id">>): UserInstant | null => {
    const curUid = activeUid() ?? uid;
    const target = [...instants, ...stories].find((x) => x.id === id);
    if (!target || !isInstantOwner(target, curUid)) return null;

    const kind = itemKind(target);
    const cleanPatch = {
      quote: clampChars(patch.quote ?? target.quote, 160),
      vibe: clampChars(patch.vibe ?? "", 24),
      photo:
        patch.photo && patch.photo.startsWith("data:image/jpeg;base64,") && patch.photo.length <= 240_000
          ? patch.photo
          : "",
      musicTrack: clampChars(patch.musicTrack ?? "", 80),
      pulseLabel: clampChars(patch.pulseLabel ?? "", 48),
      workoutId: clampChars(patch.workoutId ?? "", 64),
    };
    const mergedItem: UserInstant = { ...target, ...patch, ...cleanPatch, kind };

    const curLocal = loadUserInstants(curUid);
    const hasLocal = curLocal.some((x) => x.id === id);
    const nextLocal = hasLocal
      ? curLocal.map((x) => (x.id === id && isInstantOwner(x, curUid) ? mergedItem : x))
      : [mergedItem, ...curLocal].slice(0, 20);
    saveUserInstants(nextLocal, curUid);
    if (kind === "story") {
      setStore({
        localList: nextLocal,
        remoteStories: state.remoteStories.map((x) => (x.id === id && isInstantOwner(x, curUid) ? mergedItem : x)),
      });
    } else {
      setStore({
        localList: nextLocal,
        remoteInstants: state.remoteInstants.map((x) => (x.id === id && isInstantOwner(x, curUid) ? mergedItem : x)),
      });
    }

    if (curUid && !DEMO) {
      if (target.remote) {
        void updateDoc(doc(db, colForKind(kind), id), cleanPatch)
          .then(() => {
            patchLocalInstant(curUid, id, { remote: true, synced: true, syncError: undefined });
            setStore({ lastSyncError: null });
          })
          .catch((err) => {
            if ((err as { code?: string })?.code === "not-found") {
              void uploadToCloud(mergedItem, curUid, ownerNameResolved, ownerAvatarResolved);
              return;
            }
            const msg = friendlyInstantError(err, kind);
            patchLocalInstant(curUid, id, { synced: false, syncError: msg });
            setStore({ lastSyncError: msg });
          });
      } else {
        void uploadToCloud(mergedItem, curUid, ownerNameResolved, ownerAvatarResolved);
      }
    }
    return mergedItem;
  };

  const removeInstant = (id: string) => {
    const curUid = activeUid() ?? uid;
    const target = [...instants, ...stories].find((x) => x.id === id);
    if (!target || !isInstantOwner(target, curUid)) return;

    const kind = itemKind(target);
    const nextLocal = loadUserInstants(curUid).filter((x) => x.id !== id);
    saveUserInstants(nextLocal, curUid);
    if (kind === "story") {
      storyBuckets.forEach((list, k) => storyBuckets.set(k, list.filter((x) => x.id !== id)));
      setStore({
        localList: nextLocal,
        remoteStories: state.remoteStories.filter((x) => x.id !== id),
      });
    } else {
      instantBuckets.forEach((list, k) => instantBuckets.set(k, list.filter((x) => x.id !== id)));
      setStore({
        localList: nextLocal,
        remoteInstants: state.remoteInstants.filter((x) => x.id !== id),
      });
    }

    if (curUid && !DEMO) {
      void deleteDoc(doc(db, colForKind(kind), id)).catch((err) => {
        console.warn(`${colForKind(kind)} delete failed:`, err);
      });
    }
  };

  const clearSyncError = () => setStore({ lastSyncError: null });

  return {
    uid,
    instants,
    stories,
    myInstants,
    myStories,
    friendCount: mutualFriends.length,
    unseenPeerInstants,
    seenPeerInstants,
    instantsByUser,
    storiesByUser,
    isSeen,
    markInstantViewed,
    hasUnseenStoryForUser,
    getStoryRingState,
    hasUnseenInstantForUser,
    getInstantRingState,
    getStoriesForUser,
    getInstantsForUser,
    lastSyncError: state.lastSyncError,
    clearSyncError,
    addInstant,
    updateInstant,
    removeInstant,
    retryInstantSync,
  };
}
