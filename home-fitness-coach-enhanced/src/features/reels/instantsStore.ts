import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../../core/firebase";

export interface UserInstant {
  id: string;
  ownerUid?: string;
  ownerName?: string;
  vibe?: string;
  quote: string;
  photo?: string;
  musicTrack?: string;
  createdAt: string;
}

export const USER_INSTANTS_KEY = "ap_user_instants_v1";
const INSTANTS_EVENT = "ap_instants_updated";

function activeUid(): string | null {
  return auth.currentUser?.uid ?? null;
}

function keyForUid(uid: string | null): string {
  return uid ? `${USER_INSTANTS_KEY}:${uid}` : `${USER_INSTANTS_KEY}:guest`;
}

export function isInstantOwner(instant: UserInstant | null | undefined, uid: string | null = activeUid()): boolean {
  if (!instant) return false;
  if (uid) return instant.ownerUid === uid;
  return !instant.ownerUid || instant.ownerUid === "guest";
}

export function loadUserInstants(uid: string | null = activeUid()): UserInstant[] {
  try {
    const raw = localStorage.getItem(keyForUid(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as UserInstant[]).filter((item) => isInstantOwner(item, uid));
  } catch {
    return [];
  }
}

export function saveUserInstants(list: UserInstant[], uid: string | null = activeUid()): void {
  try {
    const scoped = list.filter((item) => isInstantOwner(item, uid));
    localStorage.setItem(keyForUid(uid), JSON.stringify(scoped));
    window.dispatchEvent(new Event(INSTANTS_EVENT));
  } catch {
    /* quota/storage unavailable */
  }
}

/** Shared hook keeping Home Dashboard and Reels Feed scoped per authenticated account UID. */
export function useUserInstants() {
  const [uid, setUid] = useState<string | null>(activeUid);
  const [instants, setInstants] = useState<UserInstant[]>(() => loadUserInstants(activeUid()));

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      const nextUid = u?.uid ?? null;
      setUid(nextUid);
      setInstants(loadUserInstants(nextUid));
    });
    return unsub;
  }, []);

  useEffect(() => {
    const sync = () => {
      const curUid = activeUid();
      setUid(curUid);
      setInstants(loadUserInstants(curUid));
    };
    window.addEventListener(INSTANTS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(INSTANTS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const addInstant = (item: Omit<UserInstant, "id" | "createdAt">): UserInstant => {
    const curUid = activeUid();
    const created: UserInstant = {
      ...item,
      id: `inst_${Date.now()}`,
      ownerUid: curUid ?? "guest",
      ownerName: auth.currentUser?.displayName || undefined,
      createdAt: "Just now",
    };
    const next = [created, ...loadUserInstants(curUid)].slice(0, 12);
    setInstants(next);
    saveUserInstants(next, curUid);
    return created;
  };

  const updateInstant = (id: string, patch: Partial<Omit<UserInstant, "id">>): UserInstant | null => {
    const curUid = activeUid();
    const cur = loadUserInstants(curUid);
    let updated: UserInstant | null = null;
    const next = cur.map((x) => {
      if (x.id !== id || !isInstantOwner(x, curUid)) return x;
      updated = { ...x, ...patch, ownerUid: x.ownerUid ?? curUid ?? "guest" };
      return updated;
    });
    if (!updated) return null;
    setInstants(next);
    saveUserInstants(next, curUid);
    return updated;
  };

  const removeInstant = (id: string) => {
    const curUid = activeUid();
    const cur = loadUserInstants(curUid);
    const target = cur.find((x) => x.id === id);
    if (!target || !isInstantOwner(target, curUid)) return;
    const next = cur.filter((x) => x.id !== id);
    setInstants(next);
    saveUserInstants(next, curUid);
  };

  return { uid, instants, addInstant, updateInstant, removeInstant };
}
