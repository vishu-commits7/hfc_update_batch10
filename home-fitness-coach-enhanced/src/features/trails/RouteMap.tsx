import { memo, useMemo, useState } from "react";
import { LocateFixed, Map, MapPin, Minus, Plus } from "lucide-react";
import { project, type Route } from "./gps";
import { duration } from "./trails";
import "./route.css";

const W=336,H=204;
const Plot=memo(function Plot({route}:{route:Route}){
  const [roads,toggle]=useState(false);
  const [failed,fail]=useState(false);
  const [zoom,change]=useState(0);
  const {tiles,points,z}=useMemo(()=>project(route.path,W,H,zoom),[route.path,zoom]);
  const first=points[0],end=points.at(-1)!;
  const path=points.map(p=>(p.cut?"M":"L")+p.x.toFixed(1)+" "+p.y.toFixed(1)).join("");
  const streets=roads&&!failed;
  return <div className="space-y-2">
    <div className="gps-map keep-dark">
      <svg viewBox={"0 0 "+W+" "+H} aria-label="Your GPS route" role="img" className="block w-full">
        {streets&&tiles.map(t=><image key={t.src} href={t.src} x={t.x} y={t.y} height="256.5" width="256.5"
          preserveAspectRatio="none" onError={()=>fail(true)}/>)}
        <g strokeLinejoin="round" strokeLinecap="round" fill="none">
          <path d={path} stroke={streets?"#fff":"#178789"} strokeWidth={streets?7:10} opacity={streets?1:.38}/>
          <path d={path} stroke={streets?"#2354cb":"#60ffe1"} strokeWidth={4}/>
        </g>
        <circle cx={first.x} cy={first.y} r="6" fill="#0a9b76" stroke="#fff" strokeWidth={2}/>
        <circle cx={end.x} cy={end.y} r="13" fill="#ff7350" opacity=".23"/>
        <circle cx={end.x} cy={end.y} r="6" stroke="#fff" strokeWidth="2.5" fill="#ff6843"/>
      </svg>
      <div className="gps-controls">
        <button aria-label="Zoom out" disabled={z<=2||zoom>=4} onClick={()=>change(zoom+1)}><Minus size={16}/></button>
        <button aria-label="Zoom in" disabled={!zoom} onClick={()=>change(zoom-1)}><Plus size={16}/></button>
        <button aria-label="Fit route" onClick={()=>change(0)}><LocateFixed size={16}/></button>
      </div>
      {streets&&<a className="gps-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>}
    </div>
    <button type="button" className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-line px-3 text-left text-xs font-bold"
      onClick={()=>{toggle(!streets);fail(false);}} aria-pressed={streets}>
      <Map size={18}/>{failed?"Retry street map":streets?"Hide street map":"Show street map"}
    </button>
    <p className="text-[11px] leading-snug text-ink-2">{failed?"Street map unavailable. Your route still works offline.":streets?"Street tiles from OpenStreetMap.":"Street tiles share the visible area with OpenStreetMap. Your route stays on this device."}</p>
  </div>;
});

export function RouteMap({route,ms,active=false,erase}:{route:Route;ms:number;active?:boolean;erase?:()=>void}){
  const last=route.path.at(-1);
  const [confirm,setConfirm]=useState(false);
  const waiting=!last || ms-last[2]>30000;
  return <section className="space-y-2">
    <div className="flex items-center justify-between gap-1">
      <h4 className="flex items-center gap-1.5 text-sm font-bold"><MapPin size={16}/>GPS route</h4>
      <span className="text-xs text-ink-2">{active?(waiting?"Finding signal…":"Recording"):"On this device"}</span>
    </div>
    {last?<Plot route={route}/>:erase?<p className="text-xs text-ink-2" role="status">No route points saved. Your stats are still available.</p>:<div className="gps-map keep-dark px-6 py-5 text-center text-sm">
      <LocateFixed className="mx-auto mb-2 text-[#68ffe0]" size={26}/>
      {active?"Waiting for a clear GPS fix. Try an open area.":"No GPS points recorded."}
    </div>}
    {route.splits.length>0&&<details className="text-sm"><summary className="cursor-pointer py-2 font-bold">Kilometre splits · {route.splits.length}</summary>
      {route.splits.map((t,i)=><div key={i} className="flex justify-between border-t border-line py-2 tabular-nums"><span>{i+1} km</span><b>{duration(t-(route.splits[i-1]??0))} /km</b><span>{duration(t)}</span></div>)}
    </details>}
    {erase&&last&&<div className="flex justify-end gap-4 text-xs font-semibold">
      {confirm&&<button className="min-h-11" onClick={()=>setConfirm(false)}>Cancel</button>}
      <button className="min-h-11 text-ember" onClick={()=>confirm?erase():setConfirm(true)}>{confirm?"Confirm removal":"Remove GPS points"}</button>
    </div>}
  </section>;
}
