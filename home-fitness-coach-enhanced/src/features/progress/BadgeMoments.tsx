import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BadgeFinish } from "../../shared/FinishScene";
import { useBackClose } from "../../core/backStack";
import OverlayPortal from "../../shared/ui/OverlayPortal";
import type { BadgeMoment } from "./earnedBadges";

export function BadgeMoments({badges}: {badges: BadgeMoment[]}) {
  const [page,setPage] = useState(0);
  const active = page % badges.length;
  const item = badges[active];
  if (!item) return null;
  return <section aria-label="New badges" className="keep-dark relative w-full overflow-hidden rounded-3xl bg-[#10132a] text-white">
    <BadgeFinish look={item} key={item.id}/>
    <div className="flex items-center justify-between gap-1 p-3 text-center">
      {badges.length>1 && <button className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10" aria-label="Previous badge" onClick={()=>setPage((active+badges.length-1)%badges.length)}><ChevronLeft size={18}/></button>}
      <div className="flex-1" aria-live="polite">
        <p className="text-[10px] font-bold uppercase tracking-widest" style={{color:item.color}}>{item.tier} badge unlocked{badges.length>1 ? " · "+(active+1)+" / "+badges.length : ""}</p>
        <p className="mt-1 text-xl font-black">{item.title}</p>
      </div>
      {badges.length>1 && <button className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10" aria-label="Next badge" onClick={()=>setPage((active+1)%badges.length)}><ChevronRight size={18}/></button>}
    </div>
  </section>;
}

export default function BadgeDialog({badges,onClose}: {badges: BadgeMoment[];onClose:()=>void}) {
  useBackClose(true,onClose);
  return <OverlayPortal>
    <div role="dialog" aria-modal="true" aria-label="Badge unlocked" className="fixed inset-0 z-[400] grid place-items-center overflow-y-auto bg-black/75 p-5">
      <div className="w-full max-w-sm rounded-[30px] bg-carbon p-2">
        <BadgeMoments badges={badges}/>
        <button className="mt-2 min-h-12 w-full rounded-3xl bg-volt font-bold text-void" onClick={onClose}>Keep going</button>
      </div>
    </div>
  </OverlayPortal>;
}
