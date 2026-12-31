import { useEffect, useRef, useState } from "react";
import { Film, Image, Loader2, RotateCcw, Share2 } from "lucide-react";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import FlexCardSheet from "../progress/FlexCardSheet";
import { arenaCard } from "../progress/flexCard";
import type { MatchRecord } from "../progress/progress";
import { isNative, shareContent } from "../../core/nativeBridge";
import { FINISHERS, type Win } from "../../shared/finishArt";
import { FinishScene } from "../../shared/FinishScene";

import { victoryGif } from "./victoryGif";

/** Matches come from the signed-in player's existing history subscription. */
export function RecentWins({matches}: {matches: MatchRecord[]}) {
  const [picked,setPicked] = useState("");
  const [poster,setPoster] = useState(false);
  const wins = matches.filter(m=>m.result==="win" && m.myReps>m.oppReps);
  if (!wins.length) return null;
  const match = wins.find(w=>w.code===picked);
  const win = match && { mine:match.myReps, theirs:match.oppReps, exercise:match.exercise, mode:"Arena replay" };
  return <section className="space-y-2.5 rounded-3xl border border-line bg-carbon p-3">
    <button aria-expanded={!!match} onClick={()=>setPicked(match ? "" : wins[0].code)}
      className="flex min-h-12 w-full items-center gap-3 px-1 text-left">
      <span className="grid size-11 place-items-center rounded-2xl bg-indigo-600 text-white"><Film size={20}/></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold">Victory clips</span>
        <span className="block truncate text-xs text-ink-2">{match ? "Choose a win" : wins[0].exercise+" · "+wins[0].myReps+"–"+wins[0].oppReps}</span>
      </span>
      <span className="text-xs font-bold text-volt">{match ? "Close" : "Replay"}</span>
    </button>
    {win && match && <>
      {wins.length>1 && <select value={picked} onChange={e=>setPicked(e.target.value)} aria-label="Recent wins" className="min-h-11 w-full truncate rounded-xl border border-line bg-graphite px-2 text-sm">
        {wins.map(w=><option key={w.code} value={w.code}>{w.exercise} · {w.myReps}–{w.oppReps} · {new Date(w.at).toLocaleDateString()}</option>)}
      </select>}
      <VictoryStudio key={match.code} win={win} onPoster={()=>setPoster(true)}/>
      {poster && <FlexCardSheet data={arenaCard(win)} shareText={"I won "+win.mine+"–"+win.theirs+" at "+win.exercise+" in Apex Pulse Arena."} onClose={()=>setPoster(false)}/>}
    </>}
  </section>;
}

export default function VictoryStudio({win, onPoster}: {win: Win; onPoster: () => void}) {
  const [style,setStyle] = useState(0);
  const [replay,setReplay] = useState(0);
  const [clip,setClip] = useState<Blob>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [percent,setPercent] = useState(0);
  useEffect(() => () => pending.current?.abort(), []);
  const prepare = async () => {
    if (busy) return;
    const controller = new AbortController();
    pending.current = controller;
    setPercent(0); setBusy(true); setError(false); setReplay(n => n+1);
    try {
      const result = await victoryGif(win,style,controller.signal,setPercent);
      if (!controller.signal.aborted) setClip(result);
    } catch { if (!controller.signal.aborted) setError(true); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  };
  const fileName = "apex-arena-" + FINISHERS[style].name.toLowerCase() + ".gif";
  const canShare = clip && (isNative() || navigator.canShare?.({files:[new File([clip],fileName,{type:clip.type})]}));
  const share = async () => {
    if (!clip) return;
    if (canShare) {
      const result = await shareContent({title:"Arena victory", text:win.exercise, blob:clip, fileName});
      if (result === "cancelled" || result === "shared") return;
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(clip); link.download = fileName;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(()=> URL.revokeObjectURL(link.href),10000);
  };
  return <section className="overflow-hidden rounded-[26px] border border-line bg-carbon">
    <h1 className="sr-only">You win · {win.exercise} · {win.mine} to {win.theirs}</h1>
    <FinishScene style={style} win={win} replay={replay}/>
    <div className="space-y-2 p-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold">Victory clip</h2>
        {!reduced && <button className="flex min-h-11 items-center gap-1.5 px-2 text-xs font-bold text-ink-2" onClick={()=>setReplay(i=>i+1)}><RotateCcw size={14}/> Replay</button>}
      </div>
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Victory templates">
        {FINISHERS.map((f,i)=><button key={f.name} disabled={busy} aria-pressed={i===style} onClick={()=>{
          if (style!==i) { setStyle(i); setClip(undefined); setError(false); }
          setReplay(n=>n+1);
        }} className="keep-dark min-h-12 rounded-xl border-2 px-1 py-1 text-xs font-black text-white"
          style={{background:"linear-gradient(125deg,"+f.sky+","+f.night+")",borderColor:i===style?f.light:"transparent"}}>
          {f.name}<span className="block text-[10px] font-medium" style={{color:f.flash}}>{f.animal}</span>
        </button>)}
      </div>
      <div className="flex gap-2">
        <button disabled={busy} onClick={clip ? share : prepare} className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl bg-volt px-1 text-xs font-bold text-void" aria-live="polite">
          {busy ? <><Loader2 className="animate-spin" size={16}/> {percent}%</> : clip ? <><Share2 size={15}/> {canShare ? "Share GIF" : "Save GIF"}</> : <><Film size={16}/> Create GIF</>}
        </button>
        <button onClick={onPoster} className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-graphite text-xs font-bold"><Image size={16}/> Share card</button>
      </div>
      {error && <p className="text-xs text-ink-2" role="status">GIF export unavailable. You can still share a scorecard.</p>}
    </div>
  </section>;
}
