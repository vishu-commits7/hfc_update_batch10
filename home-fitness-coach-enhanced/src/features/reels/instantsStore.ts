import { useEffect, useMemo, useSyncExternalStore } from "react";
import {
  collection,
  deleteDoc,
  doc,
  limit as fsLimit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { auth, db } from "../../core/firebase";
import { DEMO } from "../../core/demo";
import { useAuthUser } from "../../core/useAuth";
import { useFollowEdges, useMyIdentity } from "../social/useSocial";
import { useBlocked } from "../safety/blocks";

export type InstantAudience = "public" | "followers";

export interface UserInstant {
  id: string;
  ownerUid?: string;
  ownerName?: string;
  ownerAvatar?: string;
  audience?: InstantAudience;
  vibe?: string;
  quote: string;
  photo?: string;
  musicTrack?: string;
  createdAt: string;
  createdAtMs?: number;
  expiresAt?: number;
  remote?: boolean;
  synced?: boolean;
  syncError?: string;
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

function clampChars(str: string, max: number): string {
  return Array.from(str).slice(0, max).join("");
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

function friendlyInstantError(err: unknown): string {
  const code = (err as { code?: string })?.code || "";
  const msg = (err as { message?: string })?.message || "";
  if (code === "permission-denied") return "Cloud permissions denied sharing this Instant.";
  if (code === "unavailable" || /offline|network/i.test(msg)) return "Offline — saved on this device until connected.";
  return "Could not sync to cloud yet. Tap Retry.";
}

function colFor(aud: InstantAudience): "publicInstants" | "followerInstants" {
  return aud === "followers" ? "followerInstants" : "publicInstants";
}

function fromDoc(
  id: string,
  d: Record<string, any>,
  audience: InstantAudience,
  hasPendingWrites: boolean,
): UserInstant {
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
    synced: !hasPendingWrites,
  };
}

function buildPayload(item: {
  ownerUid: string;
  ownerName: string;
  ownerAvatar: string;
  quote: string;
  vibe?: string;
  photo?: string;
  musicTrack?: string;
  expiresAt: number;
}) {
  return {
    ownerUid: item.ownerUid,
    ownerName: clampChars(item.ownerName || "Athlete", 60),
    ownerAvatar: item.ownerAvatar && item.ownerAvatar.length <= 480 ? item.ownerAvatar : "",
    quote: clampChars(item.quote || "", 160),
    vibe: clampChars(item.vibe ?? "", 24),
    photo: item.photo && item.photo.startsWith("data:image/jpeg;base64,") && item.photo.length <= 240_000
      ? item.photo
      : "",
    musicTrack: clampChars(item.musicTrack ?? "", 80),
    createdAt: serverTimestamp(),
    expiresAt: Math.round(item.expiresAt),
  };
}

/* ---------------- shared ref-counted store ---------------- */

interface StoreState {
  uid: string | null;
  localList: UserInstant[];
  remoteList: UserInstant[];
  lastSyncError: string | null;
}

let store: StoreState = {
  uid: null,
  localList: [],
  remoteList: [],
  lastSyncError: null,
};

const listeners = new Set<() => void>();
const buckets = new Map<string, UserInstant[]>();
const syncedBackfillAttempted = new Set<string>();
const inFlightUploads = new Map<string, Promise<boolean>>();
let subCount = 0;
let activeSubKey = "";
let stopSubs: (() => void) | null = null;

function emitStore() {
  listeners.forEach((l) => l());
}

function setStore(next: Partial<StoreState>) {
  store = { ...store, ...next };
  emitStore();
}

function emitRemoteBuckets() {
  const merged = [...buckets.values()].flat().filter(notExpired);
  const seen = new Set<string>();
  const deduped = merged.filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)));
  setStore({ remoteList: deduped });
}

function syncSub(uid: string | null, followeeKey: string) {
  const key = `${uid ?? ""}|${followeeKey}`;
  if (key === activeSubKey && stopSubs) return;

  stopSubs?.();
  stopSubs = null;
  activeSubKey = key;
  buckets.clear();

  if (!uid || DEMO) {
    setStore({ uid: uid ?? null, localList: loadUserInstants(uid ?? null), remoteList: [], lastSyncError: null });
    return;
  }

  setStore({ uid, localList: loadUserInstants(uid), remoteList: [] });

  const unsubs: Array<() => void> = [];
  unsubs.push(
    onSnapshot(
      query(collection(db, "publicInstants"), orderBy("createdAt", "desc"), fsLimit(30)),
      (snap) => {
        buckets.set(
          "public",
          snap.docs.map((d) =>
            fromDoc(d.id, d.data({ serverTimestamps: "estimate" }) as Record<string, any>, "public", d.metadata.hasPendingWrites),
          ),
        );
        emitRemoteBuckets();
      },
      (err) => {
        console.warn("publicInstants listener notice:", err);
      },
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, "followerInstants"), where("ownerUid", "==", uid), fsLimit(15)),
      (snap) => {
        buckets.set(
          "mine",
          snap.docs.map((d) =>
            fromDoc(d.id, d.data({ serverTimestamps: "estimate" }) as Record<string, any>, "followers", d.metadata.hasPendingWrites),
          ),
        );
        emitRemoteBuckets();
      },
      (err) => {
        console.warn("own followerInstants listener notice:", err);
      },
    ),
  );

  const followees = followeeKey ? followeeKey.split(",").filter(Boolean).slice(0, 15) : [];
  followees.forEach((fid) => {
    unsubs.push(
      onSnapshot(
        query(collection(db, "followerInstants"), where("ownerUid", "==", fid), fsLimit(10)),
        (snap) => {
          buckets.set(
            `f:${fid}`,
            snap.docs.map((d) =>
              fromDoc(d.id, d.data({ serverTimestamps: "estimate" }) as Record<string, any>, "followers", d.metadata.hasPendingWrites),
            ),
          );
          emitRemoteBuckets();
        },
        (err) => {
          if ((err as { code?: string })?.code !== "permission-denied") {
            console.warn("followee followerInstants listener notice:", err);
          }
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

async function uploadInstantToCloud(
  item: UserInstant,
  uid: string,
  ownerName: string,
  ownerAvatar: string,
): Promise<boolean> {
  const existing = inFlightUploads.get(item.id);
  if (existing) return existing;

  const audience: InstantAudience = item.audience === "followers" ? "followers" : "public";
  const col = colFor(audience);
  const expiresAt = item.expiresAt ?? (item.createdAtMs ?? Date.now()) + ONE_DAY_MS;
  const payload = buildPayload({
    ownerUid: uid,
    ownerName,
    ownerAvatar,
    quote: item.quote,
    vibe: item.vibe,
    photo: item.photo,
    musicTrack: item.musicTrack,
    expiresAt,
  });

  const p = (
    item.remote
      ? updateDoc(doc(db, col, item.id), {
          quote: payload.quote,
          vibe: payload.vibe,
          photo: payload.photo,
          musicTrack: payload.musicTrack,
        }).catch((err) => {
          if ((err as { code?: string })?.code === "not-found") {
            return setDoc(doc(db, col, item.id), payload);
          }
          throw err;
        })
      : setDoc(doc(db, col, item.id), payload)
  )
    .then(() => {
      patchLocalInstant(uid, item.id, { remote: true, synced: true, syncError: undefined, audience });
      if (store.uid === uid) setStore({ lastSyncError: null });
      return true;
    })
    .catch((err) => {
      const msg = friendlyInstantError(err);
      console.warn("Instant cloud publish failed:", err);
      patchLocalInstant(uid, item.id, { synced: false, syncError: msg, audience });
      if (store.uid === uid) setStore({ lastSyncError: msg });
      return false;
    })
    .finally(() => {
      inFlightUploads.delete(item.id);
    });

  inFlightUploads.set(item.id, p);
  return p;
}

/** Shared hook syncing local UID cache and multi-user Cloud Instants across Home & Reels. */
export function useUserInstants() {
  const authState = useAuthUser();
  const me = useMyIdentity();
  const edges = useFollowEdges();
  const blocked = useBlocked();

  const uid = me.uid ?? authState.user?.uid ?? null;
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
    syncSub(uid, followeeKey);
  }, [uid, followeeKey]);

  const ownerNameResolved = clampChars(me.name || auth.currentUser?.displayName || "Athlete", 60);
  const ownerAvatarResolved = me.avatar && me.avatar.length <= 480 ? me.avatar : "";

  // Backfill any un-synced local Instants created offline or before Cloud Instants existed.
  useEffect(() => {
    if (!uid || DEMO) return;
    const remoteIds = new Set(state.remoteList.map((r) => r.id));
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
        void uploadInstantToCloud(
          { ...localItem, audience: localItem.audience ?? "public" },
          uid,
          localItem.ownerName || ownerNameResolved,
          localItem.ownerAvatar || ownerAvatarResolved,
        );
      }
    }
  }, [uid, state.localList, state.remoteList, ownerNameResolved, ownerAvatarResolved]);

  const instants = useMemo(() => {
    const map = new Map<string, UserInstant>();
    for (const item of state.remoteList) {
      if (item.ownerUid && blocked.has(item.ownerUid) && item.ownerUid !== uid) continue;
      if (notExpired(item)) map.set(item.id, item);
    }
    for (const item of state.localList) {
      if (!isInstantOwner(item, uid) || !notExpired(item)) continue;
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
  }, [state.remoteList, state.localList, blocked, uid]);

  const addInstant = (item: Omit<UserInstant, "id" | "createdAt">): UserInstant => {
    const curUid = activeUid() ?? uid;
    // Always default to Public ("public") unless explicitly chosen "followers",
    // so new accounts without an explicit `accountPublic` flag still appear across users.
    const audience: InstantAudience = item.audience === "followers" ? "followers" : "public";
    const id = `inst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const nowMs = Date.now();
    const expiresAt = nowMs + ONE_DAY_MS;
    const ownerName = clampChars(me.name || auth.currentUser?.displayName || "Athlete", 60);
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
      remote: false,
      synced: DEMO ? true : (curUid ? undefined : false),
      syncError: DEMO || curUid ? undefined : "Sign in so friends can see this Instant.",
    };

    const nextLocal = [created, ...loadUserInstants(curUid)].slice(0, 12);
    saveUserInstants(nextLocal, curUid);
    setStore({
      localList: nextLocal,
      lastSyncError: DEMO || curUid ? null : "Sign in so friends can see this Instant.",
    });

    if (curUid && !DEMO) {
      syncedBackfillAttempted.add(id);
      void uploadInstantToCloud(created, curUid, ownerName, safeAvatar);
    }
    return created;
  };

  const retryInstantSync = (id: string) => {
    if (DEMO) return;
    const curUid = activeUid() ?? uid;
    if (!curUid) {
      setStore({ lastSyncError: "Sign in so friends can see this Instant." });
      return;
    }
    const target = instants.find((x) => x.id === id);
    if (!target || !isInstantOwner(target, curUid)) return;
    patchLocalInstant(curUid, id, { syncError: undefined, synced: undefined });
    setStore({ lastSyncError: null });
    void uploadInstantToCloud(target, curUid, target.ownerName || ownerNameResolved, target.ownerAvatar || ownerAvatarResolved);
  };

  const updateInstant = (id: string, patch: Partial<Omit<UserInstant, "id">>): UserInstant | null => {
    const curUid = activeUid() ?? uid;
    const target = instants.find((x) => x.id === id);
    if (!target || !isInstantOwner(target, curUid)) return null;

    const prevAudience: InstantAudience = target.audience === "followers" ? "followers" : "public";
    const nextAudience: InstantAudience = patch.audience
      ? (patch.audience === "followers" ? "followers" : "public")
      : prevAudience;
    const cleanPatch = {
      quote: clampChars(patch.quote ?? target.quote, 160),
      vibe: clampChars(patch.vibe ?? "", 24),
      photo:
        patch.photo && patch.photo.startsWith("data:image/jpeg;base64,") && patch.photo.length <= 240_000
          ? patch.photo
          : "",
      musicTrack: clampChars(patch.musicTrack ?? "", 80),
    };
    const mergedItem: UserInstant = { ...target, ...patch, ...cleanPatch, audience: nextAudience };

    const curLocal = loadUserInstants(curUid);
    const hasLocal = curLocal.some((x) => x.id === id);
    const nextLocal = hasLocal
      ? curLocal.map((x) => (x.id === id && isInstantOwner(x, curUid) ? mergedItem : x))
      : [mergedItem, ...curLocal].slice(0, 12);
    saveUserInstants(nextLocal, curUid);
    setStore({
      localList: nextLocal,
      remoteList: state.remoteList.map((x) => (x.id === id && isInstantOwner(x, curUid) ? mergedItem : x)),
    });

    if (curUid && !DEMO) {
      if (prevAudience !== nextAudience) {
        void (async () => {
          const ok = await uploadInstantToCloud(
            { ...mergedItem, remote: false },
            curUid,
            ownerNameResolved,
            ownerAvatarResolved,
          );
          if (ok && target.remote) {
            void deleteDoc(doc(db, colFor(prevAudience), id)).catch(() => {});
          }
        })();
      } else if (target.remote) {
        void updateDoc(doc(db, colFor(nextAudience), id), cleanPatch)
          .then(() => {
            patchLocalInstant(curUid, id, { remote: true, synced: true, syncError: undefined });
            setStore({ lastSyncError: null });
          })
          .catch((err) => {
            if ((err as { code?: string })?.code === "not-found") {
              void uploadInstantToCloud(mergedItem, curUid, ownerNameResolved, ownerAvatarResolved);
              return;
            }
            const msg = friendlyInstantError(err);
            patchLocalInstant(curUid, id, { synced: false, syncError: msg });
            setStore({ lastSyncError: msg });
          });
      } else {
        void uploadInstantToCloud(mergedItem, curUid, ownerNameResolved, ownerAvatarResolved);
      }
    }
    return mergedItem;
  };

  const removeInstant = (id: string) => {
    const curUid = activeUid() ?? uid;
    const target = instants.find((x) => x.id === id);
    if (!target || !isInstantOwner(target, curUid)) return;

    const nextLocal = loadUserInstants(curUid).filter((x) => x.id !== id);
    saveUserInstants(nextLocal, curUid);
    buckets.forEach((list, k) => buckets.set(k, list.filter((x) => x.id !== id)));
    setStore({
      localList: nextLocal,
      remoteList: state.remoteList.filter((x) => x.id !== id),
    });

    if (curUid && !DEMO) {
      const col = colFor(target.audience === "followers" ? "followers" : "public");
      void deleteDoc(doc(db, col, id)).catch((err) => {
        console.warn("Instant delete failed:", err);
      });
    }
  };

  const clearSyncError = () => setStore({ lastSyncError: null });

  return {
    uid,
    instants,
    lastSyncError: state.lastSyncError,
    clearSyncError,
    addInstant,
    updateInstant,
    removeInstant,
    retryInstantSync,
  };
}
