export const STYLES = {
  Aurora: {title:"Polar Dash",color:"#79f4e1",variant:0,stars:3},
  Solar: {title:"Sunstrike",color:"#ffb14b",variant:1,stars:3},
  Blossom: {title:"Petal Rush",color:"#ffa9dd",variant:4,stars:3},
} as const;
export type StyleName = keyof typeof STYLES;
export const isStyle = (id:string): id is StyleName => Object.hasOwn(STYLES,id);
export const styleId = (id:StyleName) => "style_"+id.toLowerCase();

export const settings = ["Lantern Ridge", "Orbit City", "Polar Lake"] as const;
export const roster = ["Fox", "Tiger", "Hare", "Bear", "Lynx"] as const;
export type Kit = {venue:number; fighter:number | null};
export function normalizeKit(raw?:Partial<Kit>):Kit {
  const v=raw?.venue, f=raw?.fighter;
  return {
    venue:typeof v==="number"&&Number.isInteger(v)&&v>=0&&v<settings.length?v:0,
    fighter:typeof f==="number"&&Number.isInteger(f)&&f>=0&&f<roster.length?f:null,
  };
}

export interface Locker {
  kit:Kit;
  scene:"Classic"|StyleName;
  pin:string;
  until:Record<string,number>;
  collected:StyleName[];
}

export function restoreLocker(raw:string|null):Locker {
  const empty:Locker={kit:normalizeKit(),scene:"Classic",pin:"",until:{},collected:[]};
  try {
    const s=JSON.parse(raw??"null");
    if (!s) return empty;
    const until:Record<string,number>={};
    for(const [key,value] of Object.entries(s.until??{})) {
      if(isBonus(key) && typeof value==="number" && Number.isFinite(value) && value>0) until[key]=value;
    }
    // Prior versions stored an expiry only after an actual confirmed reward.
    const collected=Object.keys(STYLES).filter(isStyle).filter(key=>
      until[key]>0 || (Array.isArray(s.collected) && s.collected.includes(key)));
    return {kit:normalizeKit(s.kit),scene:isStyle(s.scene)?s.scene:"Classic",pin:typeof s.pin==="string"?s.pin:"",until,collected};
  } catch { return empty; }
}

export function isBonus(id:string) {
  return isStyle(id) || id==="cooldown" || id==="morning" || id==="breath";
}

// Replaying a native receipt after a WebView restart must never extend its lifetime
// or change a style the owner has since selected.
export function restoreReceipts(prev:Locker, receipts:Record<string,number>, now:number):Locker {
  let next=prev;
  const ordered=Object.entries(receipts).sort((a,b)=>a[1]-b[1]);
  for (const [id,time] of ordered) {
    if (!isBonus(id) || !Number.isSafeInteger(time) || time<=0 || time>now) continue;
    const expiry=time+86_400_000;
    if ((next.until[id]??0)>=expiry) continue;
    const scene=next.scene;
    next=grantBonus(next,id,time);
    if (expiry<=now) next.scene=scene;
  }
  return next;
}

export function grantBonus(prev:Locker,id:string,time:number,adFree=false):Locker {
  if (id!=="Classic" && !isBonus(id)) return prev;
  const next={...prev};
  if (!adFree) next.until={...prev.until,[id]:time+86400000};
  if (id==="Classic") next.scene="Classic";
  if (isStyle(id)) {
    next.scene=id;
    if(!prev.collected.includes(id)) next.collected=[...prev.collected,id];
  }
  return next;
}
