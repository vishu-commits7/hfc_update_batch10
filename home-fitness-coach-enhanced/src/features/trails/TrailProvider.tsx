import { trace,validRoute,type Fix } from "./gps";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { appendSegment, finish, MotionSteps, nextDraft, prizes, restore, sample, storeKey, unlocked,
  type Cover, type Journal, type Mode, type Session } from "./trails";
import { celebrateFeedback } from "../../core/haptics";
import "./trails.css";

interface Reading { fixes?:Fix[];sequence?:number;noSignal?:boolean;status:"active"|"starting"|"paused"|"unsupported"|"missing"|"error"; ms:number; steps:number; source?:string }
interface Sensor {
  begin(o:{token:string;run:boolean;gps:boolean}):Promise<void>;
  read(o:{token:string;after:number}):Promise<Reading>;
  pause(o:{token:string;after:number}):Promise<Reading>;
}
const native=Capacitor.getPlatform()==="android";
const sensor=registerPlugin<Sensor>("ApexStride");
const uid=()=>crypto.randomUUID();
const stopped=(j:Journal):Journal=>({...j,draft:j.draft && {...j.draft,segment:undefined}});
const pauseNative=(token:string,after=0)=>sensor.pause({token,after}).catch(()=>undefined);
const readJournal=(key:string)=>{
  try {
    const j=restore(localStorage.getItem(key));
    for(const s of [...j.history,j.draft])if(s?.route&&!validRoute(s.route))delete s.route;
    return native ? j : stopped(j);
  } catch { return restore(null); }
};

function useJournal(owner:string){
  const key=storeKey(owner);
  const [journal,display]=useState(()=>readJournal(key));
  const current=useRef(journal);
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const alive=useRef(true);
  const [error,setError]=useState("");
  const [storageIssue,setStorageIssue]=useState(false);
  const generation=useRef(0);
  const [source,setSource]=useState("");
  const [summary,setSummary]=useState<{session:Session; rewards:string[]}|null>(null);
  const [mode,setMode]=useState<Mode|null>(null);
  const web=useRef<{token:string;start:number;detector:MotionSteps;fixes:Fix[];noSignal:boolean;dispose:()=>void}|null>(null);
  const commit=(j:Journal,save=true)=>{
    if(!alive.current)return;
    current.current=j;
    display(j);
    if(save)try{localStorage.setItem(key,JSON.stringify(j));setStorageIssue(false);}
    catch{setStorageIssue(true);}
  };
  const readWeb=(token:string):Reading|undefined=>{
    const w=web.current;
    if(!w||w.token!==token)return;
    return {ms:Math.floor(performance.now()-w.start),steps:w.detector.count,fixes:w.fixes.splice(0),noSignal:w.noSignal,status:"active",source:"motion"};
  };
  const update=(token:string,r?:Reading,pause=false,save=true)=>{
    const j=current.current,d=j.draft;
    if(!alive.current||!d || d.segment?.token!==token)return;
    if(r?.status==="starting"&&!pause)return;
    const next=r?{...j,draft:sample(d,token,r.ms,r.steps)}:j;
    if(d.route&&r&&next.draft?.segment){
      const seg=next.draft.segment;
      const route=trace(d.route,r.fixes??[],seg.baseMs,d.mode==="run",!seg.hasFix);
      next.draft={...next.draft,route,segment:{...seg,sequence:r.sequence??seg.sequence,hasFix:seg.hasFix||route!==d.route}};
    }
    if(r?.source)setSource(r.source);
    if(d.route && r?.noSignal) setError("Phone location is off. Turn it on to continue recording your route.");
    else if(d.route && r?.fixes?.length) setError("");
    if(r?.status==="active"&&!pause){commit(next,save);return;}
    commit(stopped(next));
    if(!r || r.status==="error" || r.status==="missing")setError("Tracking stopped. Your last count is saved. Resume when ready.");
    if(r?.status==="unsupported")setError("This phone has no Android step sensor. Try motion tracking with the screen on.");
  };
  const pause=async()=>{
    const token=current.current.draft?.segment?.token;
    if(!token||lock.current)return;
    lock.current=true;setBusy(true);
    const reading=readWeb(token)??await pauseNative(token,current.current.draft?.segment?.sequence);
    web.current?.dispose();web.current=null;
    update(token,reading,true);
    lock.current=false;if(alive.current)setBusy(false);
  };

  useEffect(()=>{
    alive.current=true;
    let disposed=false, reading=false, ticks=0;
    const tick=async()=>{
      const token=current.current.draft?.segment?.token;
      if(disposed||reading||lock.current||!token||!alive.current)return;
      reading=true;
      try{
        const r=readWeb(token)??await sensor.read({token,after:current.current.draft?.segment?.sequence??0});
        if(!disposed)update(token,r,false,++ticks%5===0);
      } catch {
        if(!disposed){await pauseNative(token);update(token);}
      } finally {reading=false;}
    };
    const hide=()=>{
      if(document.hidden && web.current)void pause();
      else if(!document.hidden)void tick();
    };
    const end=()=>{
      generation.current++;
      const token=current.current.draft?.segment?.token;
      if(token){
        if(web.current){web.current.dispose();web.current=null;}
        else void pauseNative(token);
        commit(stopped(current.current));
      }
      alive.current=false;
    };
    const restoreOwner=()=>{alive.current=true;};
    const reset=()=>{
      generation.current++;
      const token=current.current.draft?.segment?.token;
      if(web.current){web.current.dispose();web.current=null;}
      else if(token)void pauseNative(token);
      current.current=restore(null);
      display(current.current);
      setSummary(null);setMode(null);setError("");setStorageIssue(false);
      try{localStorage.removeItem(key);}catch{setStorageIssue(true);}
    };
    window.addEventListener("apex-trails-reset",reset);
    const timer=window.setInterval(()=>{if(!document.hidden)void tick();},1000);
    void tick();
    document.addEventListener("visibilitychange",hide);
    window.addEventListener("apex-account-logout-start",end);
    window.addEventListener("apex-account-logout-failed",restoreOwner);
    return ()=>{
      disposed=true;
      window.removeEventListener("apex-trails-reset",reset);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange",hide);
      window.removeEventListener("apex-account-logout-start",end);
      window.removeEventListener("apex-account-logout-failed",restoreOwner);
      // Allow StrictMode's immediate effect reattachment without stopping a recovered session.
      alive.current=false;
      queueMicrotask(()=>{if(!alive.current)end();});
    };
  },[key]);

  const start=async(kind:Mode,goal:number,cm:number,motionOnly=false,gps=false)=>{
    const j=current.current;
    if(lock.current || !alive.current || j.draft?.segment || (j.draft && j.draft.mode!==kind))return;
    lock.current=true;setBusy(true);setError("");setSource("");
    const request=generation.current;
    const token=uid();
    const d=appendSegment(j.draft??nextDraft(kind,cm,goal,uid(),Date.now()),token);
    if(!j.draft&&gps)d.route={distance:0,path:[],splits:[],target:kind==="run"?goal*1000:0};
    try{
      if(native && !motionOnly){
        await sensor.begin({token,run:kind==="run",gps:!!d.route});
        if(!alive.current||request!==generation.current){await pauseNative(token);return;}
      } else {
        const api=window.DeviceMotionEvent as typeof DeviceMotionEvent & {requestPermission?:()=>Promise<string>};
        if(!api&&!d.route)throw Error("Motion sensors aren’t available. Use a phone with a step sensor.");
        if(api?.requestPermission && await api.requestPermission()!=="granted"&&!d.route)throw Error("Allow motion access to count steps.");
        if(!alive.current||request!==generation.current)return;
        if(d.route&&!navigator.geolocation)throw Error("GPS is unavailable. Switch off GPS route and retry.");
        const detector=new MotionSteps();
        let received=false;
        const onMotion=(event:DeviceMotionEvent)=>{
          const a=event.accelerationIncludingGravity;
          if(a?.x==null||a.y==null||a.z==null)return;
          received=true;
          detector.feed(a.x,a.y,a.z,performance.now());
        };
        window.addEventListener("devicemotion",onMotion);
        const timer=window.setTimeout(()=>{
          if(!received && web.current?.token===token && !d.route){
            void pause();setError("No motion data. Check sensor access or use another device.");
          }
        },6000);
        let watch:number|undefined;
        web.current={token,start:performance.now(),detector,fixes:[],noSignal:false,dispose:()=>{
          if(watch!==undefined)navigator.geolocation.clearWatch(watch);
          window.clearTimeout(timer);window.removeEventListener("devicemotion",onMotion);
        }};
        if(d.route) watch=navigator.geolocation.watchPosition(position=>{
          const w=web.current;
          if(w?.token!==token)return;
          const {latitude,longitude,accuracy}=position.coords;
          w.fixes.push([latitude,longitude,accuracy,Math.floor(performance.now()-w.start)]);
          setError("");
        },e=>{
          if(web.current?.token!==token)return;
          if(e.code===1){void pause();setError("Location denied. Allow access or discard and choose steps only.");}
          else setError("GPS signal weak. Move outdoors for a clearer signal.");
        },{enableHighAccuracy:true,maximumAge:0,timeout:15000});
        setSource("motion");
      }
      commit({...current.current,stride:{...j.stride,[kind]:d.cm},draft:d});
    }catch(e){
      if(web.current?.token===token){web.current.dispose();web.current=null;}
      if(alive.current&&request===generation.current)setError((e as Error).message || "Couldn’t start tracking. Try again.");
    }finally{lock.current=false;if(alive.current)setBusy(false);}
  };
  const save=()=>{
    if(lock.current)return;
    const j=current.current,next=finish(j);
    if(j===next)return;
    commit(next);
    const rewards=prizes.filter(p=>unlocked(next,p.id)&&!unlocked(j,p.id)).map(p=>p.id);
    setSummary({session:next.history[0],rewards});
    void celebrateFeedback();
  };
  const equip=(cover:Cover)=>{
    if(cover==="classic"||unlocked(current.current,cover))commit({...current.current,cover});
  };
  const eraseRoute=(id:string)=>{
    const j=current.current;
    const history=j.history.map(h=>h.id===id&&h.route?{...h,route:{...h.route,path:[]}}:h);
    commit({...j,history});
    if(summary?.session.id===id)setSummary({...summary,session:history.find(h=>h.id===id)!});
  };
  return {journal,mode,summary,eraseRoute,source,native,busy,storageIssue,error,equip,start,pause,save,
    open:(m:Mode)=>{setMode(current.current.draft?.mode??m);setSummary(null);if(!current.current.draft)setError("");},
    close:()=>{if(!lock.current){setMode(null);setSummary(null);}},
    discard:()=>{if(!lock.current&&!current.current.draft?.segment){commit({...current.current,draft:undefined});setError("");setMode(null);}}
  };
}
const TrailContext=createContext<ReturnType<typeof useJournal>|null>(null);
export function TrailProvider({owner,children}:{owner:string;children:ReactNode}){
  const value=useJournal(owner);
  return <TrailContext.Provider value={value}>{children}</TrailContext.Provider>;
}
export function useTrail(){
  const v=useContext(TrailContext);
  if(!v)throw Error("Missing TrailProvider");
  return v;
}
