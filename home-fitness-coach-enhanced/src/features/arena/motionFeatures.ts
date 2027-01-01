import type { Pt } from "./repEngine";

type Anchor = { x: number; y: number; size: number };
const visible = (p?: Pt) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y) &&
  p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && (p.visibility ?? 0) >= .45;

function anchor(points: Pt[], aspect: number): Anchor | null {
  // A visible shoulder and hip on the same side are required. A side view can hide the other side.
  const sides = [0,1].filter(i=>visible(points[11+i]) && visible(points[23+i]));
  if (!sides.length) return null;
  const mid = (idx:number, axis:"x"|"y") => sides.reduce((s,i)=>s+points[idx+i][axis],0)/sides.length;
  const sx = mid(11,"x")*aspect, sy = mid(11,"y"), hx = mid(23,"x")*aspect, hy = mid(23,"y");
  const size = Math.hypot(hx-sx,hy-sy);
  if (size < .08 || !Number.isFinite(size)) return null;
  return {x:(sx+hx)/2,y:(sy+hy)/2,size};
}

// Short-lived spatial lock, not an identity. No face landmarks, profiles or persistent IDs.
export class BodyLock {
  private last: Anchor | null = null;
  private seen = -Infinity;
  pick(poses: Pt[][], aspect: number, now: number) {
    if (now-this.seen > 500) this.last=null;
    const prev=this.last;
    const candidates=poses.flatMap(points=>{
      const a=anchor(points,aspect);
      if (!a) return [];
      if (!prev) return [{a,points,cost:Math.hypot(a.x-aspect/2,a.y-.5)-.5*a.size}];
      const dist=Math.hypot(a.x-prev.x,a.y-prev.y)/prev.size;
      const scale=Math.abs(Math.log(a.size/prev.size));
      if (scale>.57 || dist>Math.min(1.3,.42+(now-this.seen)/370)) return [];
      return [{a,points,cost:dist+scale}];
    }).sort((a,b)=>a.cost-b.cost);
    const [best,second]=candidates;
    if (!best || (second && second.cost-best.cost < (prev ? .3 : .13))) {
      return { points:undefined, crowded:poses.length>1, reset:!!second };
    }
    this.last=best.a;
    this.seen=now;
    return {points:best.points,crowded:false,reset:!prev};
  }
}

// Normalized distances are mirror invariant. Relative height keeps floor and standing work distinct.
function features(p:Pt[],aspect:number) {
  const a=anchor(p,aspect);
  if (!a) return null;
  const ids=[11,13,15,23,25,27];
  const joint=(id:number)=>{
    const pair=[p[id],p[id+1]].filter(q=>visible(q));
    const x=pair.reduce((sum,q)=>sum+q.x,0)*aspect/pair.length;
    const y=pair.reduce((sum,q)=>sum+q.y,0)/pair.length;
    return {x,y};
  };
  const [s,e,w,h,k,f]=ids.map(joint);
  type Point = typeof s;
  const dist=(u:Point,v:Point)=>Math.hypot(u.x-v.x,u.y-v.y)/a.size;
  const height=(u:Point,v:Point)=>(u.y-v.y)/a.size;
  const width=(id:number)=>visible(p[id]) && visible(p[id+1]) ? Math.abs(p[id].x-p[id+1].x)*aspect/a.size : 0;
  // Project each limb separately. Averaging a bent knee with an extended one
  // first makes running in place look like a shallow squat.
  const flexion=(a:number,b:number,c:number)=>{
    const angles:number[]=[];
    for(let i=0;i<2;i++){
      const x=p[a+i],y=p[b+i],z=p[c+i];
      if(!visible(x)||!visible(y)||!visible(z)) continue;
      const ux=(x.x-y.x)*aspect, uy=x.y-y.y, vx=(z.x-y.x)*aspect, vy=z.y-y.y;
      const length=Math.hypot(ux,uy)*Math.hypot(vx,vy);
      if(length>1e-5)angles.push((ux*vx+uy*vy)/length);
    }
    return angles.length ? [Math.max(...angles),Math.min(...angles)] : [0,0];
  };
  const heightGap=(id:number)=>visible(p[id]) && visible(p[id+1]) ? Math.abs(p[id].y-p[id+1].y)/a.size : 0;
  const values=[height(h,s),height(f,h),height(k,h),height(w,s),height(e,s),
    dist(w,h),dist(w,s),dist(s,f),dist(k,s),dist(h,f),width(11),width(27),width(15),
    heightGap(25),heightGap(27),heightGap(15),height(f,s),height(k,s),
    ...flexion(11,13,15),...flexion(11,23,25),...flexion(23,25,27)];
  return values.every(Number.isFinite) ? values.map(v=>Math.max(-4,Math.min(4,v))) : null;
}

export function hasMotion(row:number[]) {
  const start=row.length/2;
  for(let i=start;i<start+10;i++)if(row[i]>.21)return true;
  return false;
}

export class MotionWindow {
  private rows: { time:number; values:number[] }[]=[];
  reset() { this.rows=[]; }
  feed(points:Pt[], aspect:number, time:number) {
    const values=features(points,aspect);
    const prev=this.rows.at(-1);
    if (prev && (time-prev.time>400 || time<=prev.time)) this.reset();
    if (!values) return null;
    this.rows.push({time,values});
    while (this.rows[0].time<time-1200) this.rows.shift();
    if (this.rows.length<6 || time-this.rows[0].time<850) return null;
    // Use second extrema so one noisy landmark cannot dominate a window.
    // A linear pass avoids sorting and allocating a column for each feature per frame.
    const mean:number[]=[],span:number[]=[];
    for(let i=0;i<values.length;i++){
      let low=Infinity,low2=Infinity,high=-Infinity,high2=-Infinity,sum=0;
      for(const r of this.rows){
        const v=r.values[i];
        sum+=v;
        if(v<low){low2=low;low=v;} else if(v<low2)low2=v;
        if(v>high){high2=high;high=v;} else if(v>high2)high2=v;
      }
      mean.push(sum/this.rows.length);
      span.push(high2-low2);
    }
    return [...mean,...span];
  }
}

export interface Forest { labels: string[]; trees: number[][] }
// Branches are [feature, threshold, right offset]. Negative integers are leaf labels.
export function classify(model:Forest, row:number[]) {
  const votes=model.labels.map(()=>0);
  for (const tree of model.trees) {
    let i=0;
    while (tree[i]>=0) i=row[tree[i]]<=tree[i+1] ? i+3 : tree[i+2];
    votes[-tree[i]-1]++;
  }
  const best=Math.max(...votes);
  return {label:model.labels[votes.indexOf(best)], votes:best/model.trees.length};
}
