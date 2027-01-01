import { useState } from "react";
import { Check, ChevronRight, Gift, LockKeyhole, Music2, Pause, Play, Star } from "lucide-react";
import { lofiMusic, useMusic } from "../../core/lofiMusic";
import { songs } from "../../core/soundtrack";
import { Drawer } from "../../shared/ui/Drawer";
import { Horizon } from "../../shared/Horizon";
import { StoryLayer, TrailArt } from "./TrailArt";
import { useTrail } from "./TrailProvider";
import { nextPrize, prizes, progress, quest, units, unlocked, type Mode, type Prize } from "./trails";

export function Meter({value,target,mode}:{value:number;target:number;mode:Mode}){
  return <div aria-hidden className={"trail-meter "+mode}><span style={{width:100*Math.min(1,value/target)+"%"}}/></div>;
}

export function ProfileCover(){
  const {journal:j}=useTrail();
  if(j.cover==="classic")return null;
  const p=prizes.find(p=>p.id===j.cover)!;
  return <div className="trail-cover keep-dark">
    <TrailArt mode={p.scene}/>
    <span className="trail-label"><small>{p.scene==="walk"?"Coast":"City"} · {units(j[p.scene])} steps</small>{p.title}</span>
  </div>;
}

function PrizeScene({prize:p,still=false}:{prize:Prize;still?:boolean}){
  if(p.type==="Story & Instant song"){
    return <>
      <Horizon phase={p.id==="blue"?"rest":p.id==="steady"?"move":"warm"}/>
      <span className="trail-record"><Music2 size="27%"/></span>
      {!still&&<span className="absolute inset-0 bg-linear-to-r from-[#101735]/90 to-transparent"/>}
    </>;
  }
  if(p.id==="tide"||p.id==="meteor"){
    return <span className={"trail-print "+p.id+(still?" trail-still":"")}>
      <svg className="absolute inset-0 size-full" viewBox="0 0 280 150" aria-hidden>
        {p.id==="meteor"?<>
          <circle cx="190" cy="76" r="34" fill="#f89c78"/>
          <path d="M141 104L254 25L170 98Z" fill="#ffdda5"/>
          <path d="M199 95L224 68L207 96Z" fill="#fff1cb"/>
          <circle cx="178" cy="63" r="7" fill="#923565" opacity=".5"/>
          <circle cx="191" cy="57" r="4" fill="#923565" opacity=".45"/>
        </>:<>
          <path d="M125 116Q151 102 165 62C177 36 211 19 237 57Q201 40 201 73Q199 113 277 113V150H100Z" fill="#23cacf"/>
          <path d="M68 116Q144 111 179 59Q190 41 207 44Q179 52 177 78Q176 125 269 133L278 160H45Z" fill="#12699c"/>
          <path d="M143 96Q178 8 229 44Q216 46 212 56Q206 47 201 50Q188 42 143 96Z" fill="#ebfee3"/>
          <path d="M169 96Q147 134 40 137Q165 144 195 124Z" fill="#56e2d8"/>
        </>}
      </svg>
      <StoryLayer effect={p.id}/>
    </span>;
  }
  return <TrailArt mode={p.scene} still={still}/>;
}

export function TrailRewards({compact=false,mode}:{compact?:boolean;mode?:Mode}){
  const {journal:j,equip}=useTrail();
  const [selected,select]=useState<Prize|null>(null);
  const count=prizes.filter(p=>unlocked(j,p.id)).length;
  const next=(mode ? nextPrize(j,mode):undefined) ?? prizes.find(p=>!unlocked(j,p.id)) ?? prizes[0];
  const remaining=next.target-progress(j,next);
  const current=selected??next;
  const earned=unlocked(j,current.id);
  const value=progress(j,current);
  const layout=current.id==="walk"||current.id==="run";
  const music=useMusic();
  const track=songs.findIndex(s=>s.title===current.title);
  const playing=music.index===track&&music.status==="playing";
  return <>
    {compact?<button type="button" onClick={()=>select(next)} className="inline-flex min-h-11 items-center gap-1.5 text-xs font-bold text-ink-2">
      <Gift size={15}/>Rewards {count}/{prizes.length}<ChevronRight size={14}/>
    </button>:<button type="button" className="trail-pass" onClick={()=>select(next)}>
      <span className="trail-pass-art"><PrizeScene prize={next} still/></span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold text-ink-2">{count===prizes.length?"All rewards unlocked":"Next reward · "+next.type}</span>
        <b className="mt-0.5 block text-sm">{count===prizes.length?"Your collection":next.title}</b>
        {count!==prizes.length&&<span className="block text-xs text-ink-2">{units(remaining)} {next.axis==="walk"?"walking ":next.axis==="run"?"running ":""}{remaining===1?"step":"steps"} left</span>}
      </span>
      <ChevronRight size={18}/>
    </button>}
    <Drawer title="Trail rewards" open={!!selected} onClose={()=>select(null)} subtitle={count+" of "+prizes.length+" earned · Saved on this device"}>
      <div className="space-y-3 pb-4">
        <div className="trail-banner keep-dark" key={current.id}>
          <PrizeScene prize={current}/>
          <div className="trail-copy"><p className="mb-1 text-xs font-bold">{earned?"Unlocked":"Preview"}</p>
            <b className="text-2xl font-black">{current.title}</b></div>
        </div>
        <div className="flex items-center justify-between gap-2 text-sm"><b>{quest(current)}</b>
          <span className="text-xs font-bold tabular-nums">{units(Math.min(value,current.target))} / {units(current.target)}</span></div>
        <Meter mode={current.scene} value={value} target={current.target}/>
        {!earned?<p className="text-xs text-ink-2">Save your runs and walks on Home. Steps add up across sessions.</p>
          :layout?<button type="button" className="min-h-12 w-full rounded-2xl bg-ink font-bold text-void" onClick={()=>equip(j.cover===current.scene?"classic":current.scene)}>
            {j.cover===current.scene?"Restore classic profile":"Use this profile layout"}
          </button>:<>
            <p className="text-sm font-semibold">Open an Instant or Story and choose {track>=0?"Music":"Effects"} → {current.title}.</p>
            {track>=0&&<button type="button" onClick={()=>playing?lofiMusic.pause():lofiMusic.play(track)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 text-sm font-bold text-void">
              {playing?<Pause size={16}/>:<Play size={16}/>} {playing?"Pause":"Play"} {current.title}
            </button>}
          </>}
        <div className="trail-rewards-grid">
          {prizes.map(p=>{
            const won=unlocked(j,p.id);
            const Icon=j.cover===p.id?Star:won?Check:LockKeyhole;
            return <button type="button" key={p.id} aria-pressed={p.id===current.id} onClick={e=>{
              select(p);e.currentTarget.closest(".trail-rewards-grid")?.parentElement?.scrollIntoView({block:"start"});
            }}>
              <span className="relative block aspect-[2/1] overflow-hidden"><PrizeScene prize={p} still/>
                <span className="keep-dark absolute right-2 top-2 rounded-full bg-black/75 p-1.5 text-white"><Icon size={14}/></span></span>
              <span className="block p-2.5">
                <b className="block text-sm">{p.title}</b>
                <span className="block text-[11px] text-ink-2">{p.type}</span>
                <span className="mt-1 block text-[11px] font-bold">{won?j.cover===p.id?"Equipped":"Unlocked":quest(p)}</span>
              </span>
            </button>;
          })}
        </div>
      </div>
    </Drawer>
  </>;
}
