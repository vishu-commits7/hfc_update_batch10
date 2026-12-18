import { useEffect, useState } from "react";

export interface UserInstant {
  id: string;
  vibe?: string;
  quote: string;
  photo?: string;
  musicTrack?: string;
  createdAt: string;
}

export const USER_INSTANTS_KEY = "ap_user_instants_v1";
const INSTANTS_EVENT = "ap_instants_updated";

export function loadUserInstants(): UserInstant[] {
  try {
    const raw = localStorage.getItem(USER_INSTANTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as UserInstant[]) : [];
  } catch {
    return [];
  }
}

export function saveUserInstants(list: UserInstant[]): void {
  try {
    localStorage.setItem(USER_INSTANTS_KEY, JSON.stringify(list));
    window.dispatchEvent(new Event(INSTANTS_EVENT));
  } catch {
    /* quota/storage unavailable */
  }
}

/** Shared hook keeping Home Dashboard and Reels Feed synchronized on Instant creates/edits/deletes. */
export function useUserInstants() {
  const [instants, setInstants] = useState<UserInstant[]>(loadUserInstants);

  useEffect(() => {
    const sync = () => setInstants(loadUserInstants());
    window.addEventListener(INSTANTS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(INSTANTS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const addInstant = (item: Omit<UserInstant, "id" | "createdAt">): UserInstant => {
    const created: UserInstant = {
      ...item,
      id: `inst_${Date.now()}`,
      createdAt: "Just now",
    };
    const next = [created, ...loadUserInstants()].slice(0, 12);
    setInstants(next);
    saveUserInstants(next);
    return created;
  };

  const updateInstant = (id: string, patch: Partial<Omit<UserInstant, "id">>): UserInstant | null => {
    const cur = loadUserInstants();
    let updated: UserInstant | null = null;
    const next = cur.map((x) => {
      if (x.id !== id) return x;
      updated = { ...x, ...patch };
      return updated;
    });
    setInstants(next);
    saveUserInstants(next);
    return updated;
  };

  const removeInstant = (id: string) => {
    const next = loadUserInstants().filter((x) => x.id !== id);
    setInstants(next);
    saveUserInstants(next);
  };

  return { instants, addInstant, updateInstant, removeInstant };
}
