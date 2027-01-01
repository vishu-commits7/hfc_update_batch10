import { useEffect, useRef, useState } from "react";
import { REWARD_CONFIRM_MS } from "../core/ads";

// Use an absolute deadline because Android may suspend web timers behind a full-screen ad.
export function RewardCountdown({deadline}:{deadline:number}) {
  const panel=useRef<HTMLDivElement>(null);
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    // Disabling the ad button can move focus to the document and lose Escape.
    if(document.activeElement===document.body && panel.current?.closest('[role="dialog"]'))
      panel.current.focus({preventScroll:true});
    const tick=()=>setNow(Date.now());
    tick();
    const timer=window.setInterval(tick,500);
    document.addEventListener("visibilitychange",tick);
    return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",tick);};
  },[deadline]);
  const remaining=Math.max(0,Math.min(REWARD_CONFIRM_MS,deadline-now));
  return <div ref={panel} tabIndex={-1} className="my-2 rounded-2xl border border-line bg-graphite px-4 py-3 text-left">
    <div className="flex items-center justify-between gap-3 text-sm font-semibold">
      <span role="status">Confirming your reward</span>
      <span role="timer" className="tabular-nums text-volt">{Math.ceil(remaining/1000)}s</span>
    </div>
    <div className="my-2 h-1 overflow-hidden rounded-full bg-ink/10">
      <div className="h-full origin-left rounded-full bg-volt motion-safe:transition-transform motion-safe:duration-500"
        style={{transform:"scaleX("+remaining/REWARD_CONFIRM_MS+")"}}/>
    </div>
    <p className="text-xs leading-relaxed text-ink-2">You can close this panel. We’ll save your reward as soon as the ad confirms.</p>
  </div>;
}
