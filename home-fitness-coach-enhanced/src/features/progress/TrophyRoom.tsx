import { TrailRewards } from "../trails/TrailRewards";
import { useState } from "react";
import { Check, ChevronRight, LockKeyhole, Pin, Star } from "lucide-react";
import { useBonus } from "../../core/bonusAccess";
import { celebrateFeedback, tapFeedback } from "../../core/haptics";
import { BadgeFinish } from "../../shared/FinishScene";
import { Medal, SceneArt } from "../../shared/BadgeArt";
import { StyleStudio } from "../../shared/StyleStudio";
import { Drawer } from "../../shared/ui/Drawer";
import { levelLook, type Collectible } from "./collection";
import { RANKS, type RankState } from "./ranks";

const filters = ["All", "Earned", "Next up", "Style", "Discipline", "Competition"] as const;
export default function TrophyRoom({state, badges}: {state: RankState; badges: Collectible[]}) {
  const {scene, pin, setPin} = useBonus();
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const [picked, setPicked] = useState<Collectible | null>(null);
  const [path, setPath] = useState(false);
  const featured = badges.find(b=>b.earned && b.id === pin);
  const earned = badges.filter(b=>b.earned).length;
  const closest = badges.filter(b=>!b.earned).sort((a,b)=>(b.progress ?? -1)-(a.progress ?? -1));
  const visible = filter === "Next up" ? closest : badges.filter(b=>filter === "All" || (filter === "Earned" ? b.earned : filter === b.group));
  const preview = (item: Collectible) => { void tapFeedback(); setPicked(item); };

  return <div className="space-y-4 pb-4">
    <section aria-label="Badge showcase" className="keep-dark relative isolate overflow-hidden rounded-[26px] bg-[#101b39] text-white">
      <SceneArt scene={scene}/>
      <div className="relative flex items-center justify-between gap-2 bg-linear-to-b from-[#060e29] via-[#060e29d1] to-[#060e2940] px-4 pt-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-white/80">{scene} · Level {state.level}</p>
          <h3 className="font-display text-xl font-bold">{state.rank.name} rank</h3>
        </div>
        <StyleStudio look={featured ?? levelLook(state)}/>
      </div>
      <div className="relative grid place-items-center bg-linear-to-b from-[#060e2940] via-transparent to-[#08112a9e] pb-2">
        <div className="badge-reveal" key={pin}><Medal size={132} look={featured ?? levelLook(state)}/></div>
        <p className="mt-1 flex items-center gap-1 text-sm font-bold">{featured ? <Pin size={13}/> : <Star size={13}/>} {featured?.title ?? "Level badge"}</p>
      </div>
      <button className="relative flex w-full items-center gap-3 bg-[#08112ae6] px-4 py-3 text-left" onClick={()=>setPath(true)} aria-label="View rank path">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-[11px] font-semibold">
            <span>{state.xp.toLocaleString()} XP</span>
            <span className="text-[#98f4e2]">{state.next ? state.xpToNext.toLocaleString()+" XP to "+state.next.name : "Highest rank"}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/15"><div className="xp-fill h-full rounded-full" style={{background:state.rank.color,width:state.progress*100+"%"}}/></div>
        </div>
        <ChevronRight size={16}/>
      </button>
    </section>
    <TrailRewards/>
    <section aria-label="Badge collection" className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h3 className="font-display text-lg font-bold">My badges</h3>
        <span className="text-xs font-bold text-ink-2">{earned} / {badges.length} earned</span>
      </div>
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
        {filters.map(f=><button key={f} onClick={()=>setFilter(f)} aria-pressed={filter===f}
          className={`min-h-10 shrink-0 rounded-full border px-3 text-xs font-bold ${filter===f?"border-ink bg-ink text-void":"border-line bg-carbon text-ink-2"}`}>{f}</button>)}
      </div>
      {!visible.length && <div className="rounded-2xl bg-carbon p-4 text-sm">{filter==="Style"?"Open Effects to collect your first style badge.":filter==="Earned"?"Finish your first workout to earn First Rep.":"All goals reached."}</div>}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        {visible.map(b=><button key={b.id} onClick={()=>preview(b)} aria-label={b.title + (b.earned?", earned":", locked")}
          className="relative flex min-w-0 flex-col items-center overflow-hidden rounded-[21px] border border-line bg-carbon px-2 py-3 text-center transition-colors active:bg-graphite">
          {b.earned && <span className="absolute inset-0" style={{background:"radial-gradient(circle at 50% 33%,"+b.color+"45, transparent 60%)"}}/>}
          <span className="absolute right-3 top-3 text-ink-2">
            {b.earned && (pin===b.id ? <Pin size={14}/> : <Check size={14}/>)}
          </span>
          <Medal look={b} size={82} locked={!b.earned} still={pin!==b.id}/>
          <span className="relative my-1 text-[13px] font-bold leading-tight">{b.title}</span>
          <span className="mt-auto text-[11px] font-semibold text-ink-2">{b.earned ? b.tier[0].toUpperCase()+b.tier.slice(1) : b.detail ?? "Locked"}</span>
          {b.progress !== undefined && b.progress < 1 && <span className="mt-2 h-1 w-4/5 overflow-hidden rounded-full bg-graphite"><span className="block h-full rounded-full bg-ink-2" style={{width:b.progress*100+"%"}}/></span>}
        </button>)}
      </div>
    </section>
    <Drawer title={picked?.title ?? "Badge"} subtitle={picked?.earned ? "Earned · "+picked.tier : "How to unlock"} open={!!picked} onClose={()=>setPicked(null)}>
      {picked && <div className="space-y-4 text-center">
        <div className="keep-dark relative grid min-h-48 place-items-center overflow-hidden rounded-3xl">
          <SceneArt scene={scene}/>
          {picked.earned ? <BadgeFinish look={picked}/> : <div className="badge-reveal"><Medal look={picked} size={165} locked/></div>}
        </div>
        <p className="text-sm font-semibold">{picked.description}</p>
        {picked.detail && <p className="text-xs font-bold text-ink-2">{picked.detail}</p>}
        <button className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-volt text-sm font-bold text-void" onClick={()=>{
          if (picked.earned) {
            setPin(pin === picked.id ? "" : picked.id);
            void celebrateFeedback();
          }
          setPicked(null);
        }}>
          {picked.earned && <Pin size={16}/>}
          {!picked.earned ? "Got it" : pin === picked.id ? "Use level badge" : "Pin to profile"}
        </button>
      </div>}
    </Drawer>
    <Drawer title="Rank path" subtitle={"Level "+state.level+" · "+state.xpToNextLevel.toLocaleString()+" XP to level "+(state.level+1)} open={path} onClose={()=>setPath(false)}>
      <div className="space-y-2">
        {RANKS.map((r,i)=><div key={r.id} className={"flex items-center gap-3 rounded-2xl border p-2.5 "+(r.id===state.rank.id ? "border-ink bg-graphite" : "border-line")}>
          <Medal look={{color:r.color,variant:i,stars:1+Math.floor(i/2)}} locked={state.xp<r.minXp} size={52} still={r.id!==state.rank.id}/>
          <div className="min-w-0 flex-1"><p className="text-sm font-bold">{r.name}</p><p className="text-xs text-ink-2">{r.minXp.toLocaleString()} XP</p></div>
          {state.rank.id===r.id ? <span className="pr-2 text-xs font-bold">You</span> : state.xp>=r.minXp ? <Check size={16}/> : <LockKeyhole size={16}/>}
        </div>)}
      </div>
    </Drawer>
  </div>;
}
