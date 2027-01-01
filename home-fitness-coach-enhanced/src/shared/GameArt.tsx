import { useState } from "react";
import { Check, Palette, RotateCcw } from "lucide-react";
import { roster, settings } from "../core/styleRewards";
import { useBonus } from "../core/bonusAccess";
import { Drawer } from "./ui/Drawer";
import { Fighter } from "./PulseCharacters";
import { StageArt } from "./StageArt";
import { SceneArt } from "./SceneArt";

export function rivalOf(fighter:number){return fighter===1?0:1;}

function Ring({venue,fighter,searching=false}:{venue:number;fighter:number;searching?:boolean}){
  return <div key={venue+"-"+fighter} className={"duel-scene stage-ring keep-dark"+(searching?" searching":"")} aria-hidden>
    <StageArt venue={venue}/>
    <div className="stage-platform"/>
    <div className="stage-side"><Fighter variant={fighter}/></div>
    <span className="duel-vs">VS</span>
    <div className="stage-side opposite"><Fighter variant={rivalOf(fighter)} rival/></div>
  </div>;
}

export function KitButton({home=false}:{home?:boolean}){
  const {venue,fighter,setKit}=useBonus();
  const [draft,setDraft]=useState<{venue:number;fighter:number}|null>(null);
  const v=draft?.venue??venue, f=draft?.fighter??fighter;
  return <>
    <button type="button" aria-label="Choose fighter and scenery" onClick={()=>setDraft({venue,fighter})}
      className={home?"absolute right-3 top-3 grid size-11 place-items-center rounded-full border border-white/30 bg-black/50 text-white":"inline-flex min-h-11 items-center gap-2 text-xs font-bold"}>
      <Palette size={18}/>{!home&&settings[venue]}
    </button>
    <Drawer open={!!draft} title="Fighter & scenery" subtitle="Home, Arena and workout finishes" onClose={()=>setDraft(null)}>
      <div className="space-y-4 pb-2">
        <div className="overflow-hidden rounded-2xl"><Ring venue={v} fighter={f}/></div>
        <div className="grid grid-cols-3 gap-2">{settings.map((name,i)=>
          <button type="button" className="kit-option" key={name} aria-pressed={i===v} onClick={()=>setDraft({venue:i,fighter:f})}>
            <span className="relative block aspect-[1.7] overflow-hidden rounded-xl"><StageArt venue={i} still/></span>{name}
          </button>)}</div>
        <div className="grid grid-cols-5 gap-1.5">{roster.map((name,i)=>
          <button type="button" key={name} aria-pressed={i===f} className="kit-option" onClick={()=>setDraft({venue:v,fighter:i})}>
            <span className="block aspect-square"><Fighter variant={i}/></span>{name}
          </button>)}</div>
        <button type="button" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink text-sm font-bold text-void"
          onClick={()=>{setKit({venue:v,fighter:f});setDraft(null);}}><Check size={18}/>Use this look</button>
      </div>
    </Drawer>
  </>;
}

export function DuelScene({searching}:{searching:boolean}){
  const {venue,fighter,scene}=useBonus();
  return <div className="relative isolate overflow-hidden">
    <Ring venue={venue} fighter={fighter} searching={searching}/>
    {scene!=="Classic"&&<div className="pointer-events-none absolute inset-0 opacity-60"><SceneArt scene={scene}/></div>}
  </div>;
}

export function WorkoutFinale({title}:{title:string}){
  const {venue,fighter}=useBonus();
  const [replay,restart]=useState(0);
  return <section className="stage-finale keep-dark">
    <StageArt venue={venue}/>
    <div key={replay} className="stage-party" aria-hidden>
      {Array.from({length:24},(_,i)=><i key={i} style={{left:(i*37%100)+"%",animationDelay:(i%7)*.09+"s",background:["#ffdc78","#68f3ec","#ff85a2","#fff"][i%4]}}/>)}
      <div className="stage-champ"><Fighter variant={fighter}/></div>
    </div>
    <button type="button" className="absolute right-2 top-2 grid size-11 place-items-center rounded-full bg-black/55 motion-reduce:hidden" aria-label="Replay celebration" onClick={()=>restart(x=>x+1)}><RotateCcw size={17}/></button>
    <div className="relative px-4 pb-5">
      <h1 className="text-3xl font-black tracking-tight">Workout complete</h1>
      <p className="mt-1 text-sm font-semibold">{title}</p>
      <p className="mt-2 text-xs text-white/80">Save your session to update your streak.</p>
    </div>
  </section>;
}
