import type { Route } from "./gps";
export type Mode = "walk" | "run";
export type Cover = "classic" | Mode;
export type Effect = "tide" | "meteor";
export type Session = {
  id:string; mode:Mode; steps:number; ms:number; cm:number; goal:number; date:number; route?:Route;
};
export type Segment = {token:string; baseSteps:number; baseMs:number;sequence?:number;hasFix?:boolean};
export type Draft = Session & {segment?:Segment};
export type Journal = {
  walk:number; run:number; sessions:number; history:Session[]; cover:Cover;
  stride:Record<Mode,number>; draft?:Draft;
};
export const units = (n:number)=>n.toLocaleString();
export const fresh=():Journal=>({walk:0,run:0,sessions:0,history:[],cover:"classic",stride:{walk:72,run:105}});
export const meters = (s:Session)=>s.route?.distance??s.steps*s.cm/100;
export const km = (s:Session)=>(meters(s)/1000).toFixed(2);
export const duration = (ms:number)=>{
  const sec=Math.floor(ms/1000);
  return Math.floor(sec/60)+":"+String(sec%60).padStart(2,"0");
};
export const pace = (s:Session)=>meters(s)>=40 && s.ms>0 ? duration(s.ms*1000/meters(s)) : "—";
export const cadence = (s:Session)=>s.ms>=10000 ? Math.round(s.steps*60000/s.ms) : "—";
export const goalSteps=(mode:Mode,goal:number,cm:number)=>mode==="walk"?goal:Math.ceil(goal*100000/cm);
export const nextDraft=(mode:Mode,cm:number,goal:number,id:string,date:number):Draft=>({
  id,date,mode,steps:0,ms:0,cm,goal:goalSteps(mode,goal,cm)
});
export const appendSegment=(s:Draft,token:string):Draft=>({...s,segment:{token,baseMs:s.ms,baseSteps:s.steps}});
// Sensor values are cumulative within a segment. Polls may repeat or arrive out of order.
export function sample(s:Draft,token:string,ms:number,steps:number):Draft {
  if(!s.segment || token!==s.segment.token || !Number.isFinite(ms) || ms<0 ||
    !Number.isSafeInteger(steps) || steps<0) return s;
  return {...s,ms:Math.max(s.ms,s.segment.baseMs+ms),steps:Math.max(s.steps,s.segment.baseSteps+steps)};
}
export function finish(j:Journal):Journal {
  const d=j.draft;
  if(!d || d.segment || (!d.steps && !d.route?.distance) || d.ms<=0 || j.history.some(x=>x.id===d.id)) return j;
  const {segment,...session}=d;
  return {...j,[d.mode]:j[d.mode]+d.steps,sessions:j.sessions+1,
    history:[session,...j.history].slice(0,60).map((h,i)=>i>=10&&h.route?.path.length?{...h,route:{...h.route,path:[]}}:h),draft:undefined};
}
export const prizes = [
  {id:"tide",title:"Sea glass",type:"Story & Instant effect",axis:"walk",target:250,scene:"walk"},
  {id:"meteor",title:"Meteor rain",type:"Story & Instant effect",axis:"run",target:300,scene:"run"},
  {id:"walk",title:"Harbor light",type:"Profile layout",axis:"walk",target:750,scene:"walk"},
  {id:"run",title:"Night relay",type:"Profile layout",axis:"run",target:1000,scene:"run"},
  {id:"blue",title:"Blue Hour",type:"Story & Instant song",axis:"walk",target:1500,scene:"walk"},
  {id:"steady",title:"Steady State",type:"Story & Instant song",axis:"run",target:2000,scene:"run"},
  {id:"window",title:"Window Seat",type:"Story & Instant song",axis:"total",target:5000,scene:"walk"},
] as const;
export type Prize=typeof prizes[number];
export const progress=(j:Journal,p:Prize)=>p.axis==="total"?j.walk+j.run:j[p.axis];
export const unlocked=(j:Journal,id:string)=>{
  const p=prizes.find(p=>p.id===id);
  return !!p && progress(j,p)>=p.target;
};
export const quest=(p:Prize)=>(p.axis==="total"?"Move":p.axis==="walk"?"Walk":"Run")+" "+units(p.target)+" steps";
export const nextPrize=(j:Journal,mode:Mode)=>prizes.find(p=>(p.axis===mode||p.axis==="total")&&!unlocked(j,p.id));
export const storySongs=prizes.filter(p=>p.type==="Story & Instant song");
export const storeKey=(owner:string)=>"apex_trails_v1:"+owner;
const validCount=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const validStride=(n:number)=>validCount(n)&&n>=35&&n<=180;
function validSession(d:Draft) {
  return d && typeof d.id==="string" && (d.mode==="walk" || d.mode==="run") && validCount(d.steps)
    && validCount(d.ms) && validStride(d.cm) && validCount(d.goal) && validCount(d.date);
}
export function restore(raw:string|null):Journal{
  try{
    const j:Journal=JSON.parse(raw||"null");
    if(!j||!validCount(j.walk)||!validCount(j.run)||!validCount(j.sessions)||
      !validStride(j.stride.walk)||!validStride(j.stride.run)||!Array.isArray(j.history))return fresh();
    j.history=j.history.filter(validSession).slice(0,60);
    if(!j.draft || !validSession(j.draft)) delete j.draft;
    const seg=j.draft?.segment;
    if(j.draft && seg && (!validCount(seg.baseMs)||!validCount(seg.baseSteps)||typeof seg.token!=="string")) delete j.draft.segment;
    if((j.cover!=="walk"&&j.cover!=="run")||!unlocked(j,j.cover)) j.cover="classic";
    return j;
  }catch{return fresh();}
}

// Effects travel as readable, bounded tags on the existing Story schema. Original tags survive edits.
export const themes={tide:"Sea glass",meteor:"Meteor rain"};
export function splitVibe(vibe=""){
  for(const effect of ["tide","meteor"] as const){
    const label=themes[effect];
    if(vibe===label||vibe.startsWith(label+" · "))return {effect,tag:vibe.slice(label.length+3)};
  }
  return {effect:undefined,tag:vibe};
}
export const joinVibe=(tag:string,effect?:Effect)=>[effect && themes[effect],tag.trim()].filter(Boolean).join(" · ")||undefined;

// Browser-only fallback. Remove slow gravity drift, require alternating peaks and valleys,
// and wait for a plausible gait before counting. Android uses the hardware sensor instead.
export class MotionSteps {
  count=0;
  private gravity=9.81;
  private ready=false;
  private peak=-Infinity;
  private series=0;
  feed(x:number,y:number,z:number,now:number){
    const mag=Math.hypot(x,y,z);
    if(!Number.isFinite(mag)||mag<2||mag>28) return;
    this.gravity+=.08*(mag-this.gravity);
    const d=mag-this.gravity;
    if(d<-.55) this.ready=true;
    if(!this.ready || d<1.15 || now-this.peak<255)return;
    this.ready=false;
    this.series=now-this.peak>1200 ? 1 : this.series+1;
    this.peak=now;
    if(this.series===3)this.count+=3;
    else if(this.series>3)this.count++;
  }
}
