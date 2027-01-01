import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { adsSupported, getRewardedState, showRewardedAd, subscribeRewardedState } from "./ads";

import { ApexNative } from "./nativeBridge";
import { isBonus, restoreReceipts, grantBonus, restoreLocker, normalizeKit, type Kit, type Locker } from "./styleRewards";

export const SCENES = ["Classic", "Aurora", "Solar", "Blossom"] as const;
export type Scene = typeof SCENES[number];
function load(key:string):Locker {
  try {return restoreLocker(localStorage.getItem(key));} catch {return restoreLocker(null);}
}

// Only a locally generated scope goes to the Android receipt store.
function rewardScope(owner:string):string {
  if (!adsSupported()) return "";
  const key="apex_reward_scope_v1:"+owner;
  try {
    const existing=localStorage.getItem(key);
    if(existing && /^[0-9a-f-]{36}$/.test(existing)) return existing;
    const scope=crypto.randomUUID();
    localStorage.setItem(key,scope);
    return scope;
  } catch { return ""; }
}

function useLocker(owner: string, adFree: boolean, pending: boolean) {
  const key = "apex_locker_v1:" + owner;
  const [locker, setLocker] = useState(() => load(key));
  const current = useRef(locker);
  const [scope] = useState(()=>rewardScope(owner));
  const [deadline,setDeadline] = useState(0);
  const [saveFailed,setSaveFailed] = useState(false);
  // Commit the account-scoped reward before the drawer can close or the view unmounts.
  const commit = (next:Locker) => {
    if (!active.current) return;
    current.current=next;
    try { localStorage.setItem(key,JSON.stringify(next)); setSaveFailed(false); }
    catch { setSaveFailed(true); }
    setLocker(next);
  };
  const [busy, setBusy] = useState("");
  const [now, setNow] = useState(Date.now);
  const [adState, setAdState] = useState(getRewardedState);
  const active = useRef(true);
  const requesting = useRef(false);
  const free = adFree || !adsSupported();
  const waiting = !free && pending;

  const saveConfirmed = (receipts:Record<string,number>) => {
    if(!active.current) return;
    const time=Date.now();
    const next=restoreReceipts(current.current,receipts,time);
    if(next!==current.current) {commit(next);setNow(time);}
  };
  const recover = async () => {
    if(!scope || !active.current) return;
    try { saveConfirmed(await ApexNative.rewardReceipts({scope})); }
    catch { /* Older builds still receive the SDK show result. */ }
  };
  useEffect(() => {
    const resume=()=>{if(!document.hidden)void recover();};
    void recover();
    document.addEventListener("visibilitychange",resume);
    return ()=>document.removeEventListener("visibilitychange",resume);
  },[scope]);

  useEffect(() => subscribeRewardedState(setAdState), []);
  useLayoutEffect(() => {
    active.current = true;
    const cancel = () => { active.current = false; };
    const restore = () => { active.current = true; void recover(); };
    window.addEventListener("apex-account-logout-start", cancel);
    window.addEventListener("apex-account-logout-failed", restore);
    return () => {
      cancel();
      window.removeEventListener("apex-account-logout-start", cancel);
      window.removeEventListener("apex-account-logout-failed", restore);
    };
  }, []);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const next = Math.min(...Object.values(locker.until).filter(t => t > now));
    const timer = Number.isFinite(next) ? window.setTimeout(refresh, Math.max(0, next - Date.now()) + 5) : undefined;
    document.addEventListener("visibilitychange", refresh);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [key, locker, now]);
  const equipped = free || locker.scene==="Classic" || locker.until[locker.scene]>now ? locker.scene : "Classic";
  useLayoutEffect(()=>{
    document.documentElement.dataset.effect=equipped;
    return ()=>{delete document.documentElement.dataset.effect;};
  },[equipped]);
  const open = (id: string) => free || id === "Classic" || (locker.until[id] ?? 0) > now;
  const redeem = async (id: string, visible: () => boolean) => {
    if(!isBonus(id) && id!=="Classic") return "Unknown reward.";
    if (open(id)) return "";
    if(!scope) return "Device storage unavailable. Free up space before watching an ad.";
    if (requesting.current || waiting || !active.current) return "Please wait a moment.";
    requesting.current = true;
    setBusy(id);
    try {
      const result = await showRewardedAd(() => active.current && visible(), {
        scope, prize:id,
        onWaiting:time=>{if(active.current)setDeadline(time);},
        onEarned:time=>saveConfirmed({[id]:time}),
      });
      if (!active.current) return "Account changed.";
      if (!result.earned) await recover();
      if (!active.current) return "Account changed.";
      if (!(current.current.until[id]>Date.now())) return result.reason ?? "Reward not confirmed.";
      return "";
    } finally {
      requesting.current = false;
      setBusy(""); setDeadline(0);
    }
  };
  return {
    free, open, redeem, busy, waiting, adState, deadline, saveFailed, until: locker.until,
    scene: open(locker.scene) ? locker.scene : "Classic" as Scene,
    collected:locker.collected,
    equip: (scene: Scene) => {
      if (!free && scene!=="Classic" && !(current.current.until[scene]>Date.now())) return;
      commit(grantBonus(current.current,scene,Date.now(),true));
    },
    venue:locker.kit.venue,
    fighter:locker.kit.fighter ?? (equipped==="Blossom"?4:equipped==="Solar"?1:0),
    setKit:(kit:Kit)=>commit({...current.current,kit:normalizeKit(kit)}),
    pin:locker.pin, setPin:(pin:string)=>commit({...current.current,pin}),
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
