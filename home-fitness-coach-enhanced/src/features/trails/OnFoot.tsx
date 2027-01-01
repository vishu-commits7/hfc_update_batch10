import { RouteMap } from "./RouteMap";
import { Navigation } from "lucide-react";
import { useState } from "react";
import { Check, ChevronRight, Footprints, Pause, Play, Timer, Trash2 } from "lucide-react";
import { Drawer } from "../../shared/ui/Drawer";
import LofiMusicButton from "../../shared/LofiMusicButton";
import { TrailArt, StoryLayer } from "./TrailArt";
import { useTrail } from "./TrailProvider";
import { Meter, TrailRewards } from "./TrailRewards";
import { cadence, duration, goalSteps, km, meters, pace, prizes, units, type Mode, type Session } from "./trails";

const title={walk:"Walk",run:"Run"};
const primary="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-ink px-3 text-base font-bold text-void disabled:opacity-45 active:scale-[.98]";
const dateLabel=(n:number)=>new Date(n).toLocaleDateString(undefined,{day:"numeric",month:"short"});

export function Trails(){
  const {journal:j,open,mode,close,summary}=useTrail();
  const today=new Date().toDateString();
  return <section className="mt-2" aria-label="Runs and walks">
    <div className="flex items-center justify-between">
      <h3 className="text-base font-bold tracking-tight">On foot</h3>
      <TrailRewards compact/>
    </div>
    <div className="trail-grid">
      {(["run","walk"] as const).map(m=>{
        const s=j.draft?.mode===m?j.draft:null;
        const steps=j.history.filter(h=>h.mode===m&&new Date(h.date).toDateString()===today).reduce((n,h)=>n+h.steps,0);
        return <button key={m} className={"trail-card keep-dark "+m} type="button" onClick={()=>open(m)}
          disabled={!!j.draft&&!s} aria-label={s?"Return to "+m:title[m]+" · "+steps+" steps today"}>
          <span className="trail-scene"><TrailArt mode={m} still={!!mode||!!j.draft&&!s}/></span>
          <span className="trail-title"><small>{m==="walk"?"Coast":"City"}</small>{title[m]}</span>
          <span className="trail-today"><span><b>{units(s?.steps??steps)}</b>{s?s.segment?"Live · "+duration(s.ms):"Paused":"steps today"}</span>
            <span className="trail-play">{s?<ChevronRight size={18}/>:<Play size={13} fill="currentColor"/>}</span>
          </span>
        </button>;
      })}
    </div>
    {j.draft && <p className="mt-2 text-center text-xs font-semibold text-ink-2">Finish your {j.draft.mode} before switching.</p>}
    <Drawer open={!!mode} onClose={close} title={mode?title[mode]:"On foot"} subtitle={j.draft?.route||summary?.session.route?"GPS · Private on this phone":"Steps from this phone"} action={<LofiMusicButton/>}>
      {mode&&<Track key={mode} mode={mode}/>}
    </Drawer>
  </section>;
}

function Metrics({s}:{s:Session}){
  return <dl className="grid grid-cols-2 gap-2">
    {[[duration(s.ms),"Active time"],meters(s)<100?[String(Math.round(meters(s))),s.route?"GPS distance · m":"Est. distance · m"]:[km(s),s.route?"GPS distance · km":"Est. distance · km"],[pace(s),s.route?"Pace · min/km":"Est. pace · min/km"],[cadence(s),"Avg. steps/min"]].map(([value,label])=><div key={label} className="rounded-[18px] bg-graphite px-4 py-3">
      <dt className="text-xs font-semibold text-ink-2">{label}</dt>
      <dd className="mt-1 text-2xl font-bold tabular-nums tracking-tight">{value}</dd>
    </div>)}
  </dl>;
}

function Track({mode}:{mode:Mode}){
  const {journal:j,summary,close,save,start,pause,discard,eraseRoute,error,busy,source,native,equip,storageIssue}=useTrail();
  const run=mode==="run",d=j.draft;
  const [gps,setGps]=useState(false);
  const [selected,choose]=useState("");
  const [goal,setGoal]=useState(run?1:1000);
  const [cm,setCm]=useState(j.stride[mode]);
  const [confirm,setConfirm]=useState(false);
  const goalLabel=(v:number)=>!v?"Open":run?v+" km":units(v);
  const active=!!d?.segment;
  const history=j.history.filter(h=>h.mode===mode);
  const s=summary?.session??d;
  const distanceGoal=s?.route?.target??0;
  const target=distanceGoal||s?.goal||0;
  const value=s?(distanceGoal?meters(s):s.steps):0;
  const goalHit=target>0&&value>=target;
  const past=history.find(h=>h.id===selected);
  const stepGoal=goalSteps(mode,goal,cm);
  return <div className="space-y-3 pb-4">
    <div className="trail-banner keep-dark">
      <TrailArt mode={mode} still={!!s&&!active}/>
      {summary&&<StoryLayer effect={run?"meteor":"tide"}/>}
      <div className="trail-copy">
        <p className="mb-1 text-[11px] font-bold uppercase tracking-widest">
          {summary?goalHit?"Goal reached":"Saved":d?active?"Tracking":"Paused":run?"City run":"Coastal walk"}
        </p>
        <strong>{s?s.route&&run?km(s):units(s.steps):goal?gps&&run?goal:units(stepGoal):"Open"}</strong>
        <p className="mt-1 text-sm font-semibold">{s?s.route&&run?"km · "+units(s.steps)+" steps":"steps":goal?gps&&run?"km goal":"step goal":"No target"}</p>
      </div>
    </div>
    {storageIssue&&<p className="text-sm font-semibold text-ember" role="alert">Device storage is full. Changes will only last this session.</p>}
    {error&&!summary&&<p className="text-sm font-semibold text-ember" role="alert">{error}</p>}
    {s?<><Metrics s={s}/>
      {!!target&&<div>
        <div className="mb-1.5 flex justify-between gap-2 text-xs font-bold">
          <span>{goalHit?"Goal reached":summary?"Goal":units(Math.ceil(target-value))+(distanceGoal?" m to go":" to go")}</span>
          <span>{distanceGoal?units(target/1000)+" km":units(target)+" steps"}</span>
        </div>
        <Meter mode={mode} value={value} target={target}/>
      </div>}
      {summary&&s.route&&<RouteMap route={s.route} ms={s.ms} erase={()=>eraseRoute(s.id)}/>}
      {summary?<div className="space-y-3">
        {prizes.filter(p=>summary.rewards.includes(p.id)).map(p=><div className="trail-finish keep-dark" key={p.id}>
          <StoryLayer effect={p.scene==="run"?"meteor":"tide"}/>
          <div className="relative"><p className="text-xs font-bold uppercase tracking-widest">Unlocked · {p.type}</p><b>{p.title}</b>
            {p.type==="Profile layout"?<button type="button" onClick={()=>equip(p.scene)} className="mt-3 block min-h-11 rounded-full bg-white px-4 text-sm font-bold text-black">{j.cover===p.id?"Equipped ✓":"Apply to profile"}</button>:
              <p className="mt-1 text-sm">Available in {p.type.endsWith("song")?"Music":"Effects"} when you share.</p>}
          </div>
        </div>)}
        <TrailRewards mode={mode}/>
        <button type="button" className={primary} onClick={close}><Check size={19}/>Done</button>
      </div>:d&&<>
        {active?<><button type="button" className={primary} disabled={busy} onClick={()=>void pause()}><Pause size={18} fill="currentColor"/>Pause</button>
          <p role="status" className="text-center text-xs text-ink-2">{source==="motion"?"Motion estimate · Keep the app visible":source==="gps"?"GPS only · No step sensor":source==="counter"?"Phone step counter · Updates may be delayed":source==="detector"?"Phone step sensor · Works with the screen off":"Connecting to step sensor…"}</p>
          {s.ms>25000&&!s.steps&&source!=="gps"&&<p className="text-xs text-ink-2">No steps yet. Carry your phone in a pocket and check Physical activity access.</p>}
        </>:confirm?<div className="space-y-2">
          <p className="text-center font-bold">Discard this {mode}?</p>
          <div className="flex gap-2"><button type="button" className={primary} onClick={()=>setConfirm(false)}>Keep it</button>
            <button type="button" className="w-full rounded-2xl bg-rose-700 font-bold text-white" onClick={discard}>Discard</button></div>
        </div>:<>
          <div className="flex gap-2">
            <button type="button" disabled={busy} className={primary} onClick={()=>void start(mode,0,d.cm,source==="motion")}><Play size={16}/>Resume</button>
            <button type="button" disabled={busy||(!d.steps&&!d.route?.distance)||!d.ms} className="keep-dark min-h-14 w-full rounded-2xl bg-[#0c675a] font-bold text-[#ffffff] disabled:opacity-40" onClick={save}>Finish & save</button>
          </div>
          {native && error && <button type="button" className="min-h-11 w-full text-sm font-bold" onClick={()=>void start(mode,0,d.cm,true)}>Use screen-on motion tracking</button>}
          <button type="button" disabled={busy} onClick={()=>d.steps||d.route?.distance?setConfirm(true):discard()} className="mx-auto flex min-h-11 items-center gap-2 text-sm font-semibold text-ink-2"><Trash2 size={15}/>Discard {mode}</button>
        </>}
        {d.route&&<RouteMap route={d.route} ms={d.ms} active={active}/>}
      </>}
    </>:<>
      <button type="button" aria-pressed={gps} className="gps-mode" onClick={()=>setGps(!gps)}>
        <Navigation size={20} className="shrink-0"/>
        <span className="flex-1"><b className="block text-sm">GPS route</b>
          <span className="block text-xs text-ink-2">{gps?"Uses precise location until paused. Maps saved locally for 10 sessions.":"Record your route, distance and splits"}</span>
        </span><i aria-hidden/>
      </button>
      <h4 className="text-sm font-bold">{run?"Distance goal":"Step goal"}</h4>
      <div className="trail-goals">
        {(run?[1,3,5,0]:[500,1000,3000,0]).map(v=><button type="button" key={v} aria-pressed={v===goal} onClick={()=>setGoal(v)}>{goalLabel(v)}</button>)}
      </div>
      {!gps&&<details className="rounded-2xl border border-line px-3 text-sm">
        <summary className="cursor-pointer py-3 font-semibold">Step length · {cm} cm</summary>
        <p className="text-xs text-ink-2">Distance and pace use this estimate. Measure ten steps and divide the distance by ten to adjust it.</p>
        <input type="range" aria-label="Step length in centimeters" min={35} max={180} step={1} value={cm} onChange={e=>setCm(+e.target.value)} className="h-11 w-full"/>
      </details>}
      <button type="button" className={primary} disabled={busy} onClick={()=>void start(mode,goal,cm,false,gps)}><Play size={18} fill="currentColor"/>{busy?"Connecting…":"Start "+mode}</button>
      <p className="text-center text-xs text-ink-2">{native?"Uses Physical activity access until paused. Carry your phone.":"Keep the screen on for motion and GPS."}</p>
      <TrailRewards mode={mode}/>
      {history.length>0&&<section><h4 className="mb-1 flex items-center gap-2 font-bold"><Timer size={16}/>Recent {mode}s</h4>
        {history.slice(0,10).map(h=><button type="button" aria-expanded={selected===h.id} onClick={()=>choose(selected===h.id?"":h.id)} key={h.id} className="flex min-h-11 w-full items-center justify-between gap-2 border-b border-line py-3 text-xs tabular-nums">
          <span>{dateLabel(h.date)}</span><b className="flex items-center gap-1"><Footprints size={14}/>{units(h.steps)}</b><span>{h.route?"GPS":"≈"} {meters(h)<100?Math.round(meters(h))+" m":km(h)+" km"}</span><span>{duration(h.ms)} ›</span>
        </button>)}
        {past&&<div className="mt-3 space-y-3"><b className="text-sm">{dateLabel(past.date)} · {title[mode]}</b><Metrics s={past}/>
          {past.route&&<RouteMap key={past.id} ms={past.ms} route={past.route} erase={()=>eraseRoute(past.id)}/>}
        </div>}</section>}
    </>}
  </div>;
}
