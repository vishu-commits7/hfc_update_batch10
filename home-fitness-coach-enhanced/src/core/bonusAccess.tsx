import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { adsSupported, getRewardedState, showRewardedAd, subscribeRewardedState } from "./ads";

export const SCENES = ["Classic", "Aurora", "Solar", "Blossom"] as const;
export type Scene = typeof SCENES[number];
const DAY = 86_400_000;
interface Locker {
  scene: Scene;
  pin: string;
  until: Record<string, number>;
}
function load(key: string): Locker {
  const empty: Locker = {scene: "Classic", pin: "", until: {}};
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!data) return empty;
    return {
      scene: SCENES.includes(data.scene) ? data.scene : "Classic",
      pin: typeof data.pin === "string" ? data.pin : "",
      until: data.until ?? {},
    };
  } catch { return empty; }
}

function useLocker(owner: string, adFree: boolean, pending: boolean) {
  const key = "apex_locker_v1:" + owner;
  const [locker, setLocker] = useState(() => load(key));
  const [busy, setBusy] = useState("");
  const [now, setNow] = useState(Date.now);
  const [adState, setAdState] = useState(getRewardedState);
  const active = useRef(true);
  const requesting = useRef(false);
  const free = adFree || !adsSupported();
  const waiting = !free && pending;

  useEffect(() => subscribeRewardedState(setAdState), []);
  useLayoutEffect(() => {
    active.current = true;
    const cancel = () => { active.current = false; };
    const restore = () => { active.current = true; };
    window.addEventListener("apex-account-logout-start", cancel);
    window.addEventListener("apex-account-logout-failed", restore);
    return () => {
      cancel();
      window.removeEventListener("apex-account-logout-start", cancel);
      window.removeEventListener("apex-account-logout-failed", restore);
    };
  }, []);
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(locker)); } catch { /* In-memory access still works. */ }
    const refresh = () => setNow(Date.now());
    const next = Math.min(...Object.values(locker.until).filter(t => t > now));
    const timer = Number.isFinite(next) ? window.setTimeout(refresh, Math.max(0, next - Date.now()) + 5) : undefined;
    document.addEventListener("visibilitychange", refresh);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [key, locker, now]);
  const open = (id: string) => free || id === "Classic" || (locker.until[id] ?? 0) > now;
  const redeem = async (id: string, visible: () => boolean) => {
    if (open(id)) return "";
    if (requesting.current || waiting || !active.current) return "Please wait a moment.";
    requesting.current = true;
    setBusy(id);
    try {
      const result = await showRewardedAd(() => active.current && visible());
      if (!active.current) return "Account changed.";
      if (!result.earned) return result.reason ?? "Video unavailable.";
      const until = Date.now() + DAY;
      setLocker(prev => ({ ...prev, until: {...prev.until, [id]: until} }));
      return "";
    } finally {
      requesting.current = false;
      if (active.current) setBusy("");
    }
  };
  return {
    free, open, redeem, busy, waiting, adState, until: locker.until,
    scene: open(locker.scene) ? locker.scene : "Classic" as Scene,
    equip: (scene: Scene) => setLocker(prev => ({...prev, scene})),
    pin: locker.pin, setPin: (pin: string) => setLocker(prev => ({...prev, pin})),
  };
}

const Access = createContext<ReturnType<typeof useLocker> | null>(null);
export function BonusProvider({ owner, adFree, pending, children }: {
  owner: string; adFree: boolean; pending: boolean; children: ReactNode;
}) {
  const locker = useLocker(owner, adFree, pending);
  return <Access.Provider value={locker}>{children}</Access.Provider>;
}
export function useBonus() {
  const access = useContext(Access);
  if (!access) throw new Error("Missing BonusProvider");
  return access;
}
