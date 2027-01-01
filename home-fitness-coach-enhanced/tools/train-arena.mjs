// Node 24. Run from the repository root with the scratch pose dataset path.
// Keep the last 2.4 seconds and all held-out videos outside every augmentation and fit.
import { readFileSync, writeFileSync } from "node:fs";
import { MotionWindow, classify } from "../src/features/arena/motionFeatures.ts";
const clips=JSON.parse(readFileSync(process.argv[2],"utf8"));
const labels=[...new Set(clips.filter(c=>!c.heldOut).map(c=>c.label))];
const train=[],tails=[],unseen=[];
let seed=1729;
function random(n) {
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  return Math.floor(seed/4294967296*n);
}
if(new Set(clips.map(c=>c.title)).size!==clips.length || labels.length!==12 || !clips.some(c=>c.heldOut))
  throw Error("Missing or duplicate exercise clips");

function collect(clip,frames,rows,variant=0){
  const history=new MotionWindow();
  const angle=variant ? (random(1501)-750)*Math.PI/18000 : 0;
  const cos=Math.cos(angle),sin=Math.sin(angle);
  const scale=variant ? .76+random(20)/100 : 1;
  const width=variant ? .82+random(37)/100 : 1;
  const step=variant ? [100,83,125,150][variant%4] : 100;
  const noise=variant ? .001+random(5)*.001 : 0;
  const jitter=()=>noise ? (random(2001)-1000)*noise/1000 : 0;
  for(let time=0;time<(frames.length-1)*100+1;time+=step){
    const idx=Math.floor(time/100), ratio=time/100-idx;
    const f=frames[idx],other=frames[Math.ceil(time/100)];
    if(!f||!other||(variant && random(100)<6)) continue;
    const points=Array.from({length:33},()=>({x:0,y:0,visibility:0}));
    f.forEach(([x,y,visibility],j)=>{
      const nx=(x+(other[j][0]-x)*ratio-.5)*clip.aspect*width*(variant%2?-1:1);
      const ny=y+(other[j][1]-y)*ratio-.5;
      points[11+j]={
        x:.5+(scale*(nx*cos-ny*sin)+jitter())/clip.aspect,
        y:.5+scale*(ny*cos+nx*sin)+jitter(),
        visibility:Math.min(visibility,other[j][2])
      };
    });
    const x=history.feed(points,clip.aspect,time);
    if(x)rows.push({x,y:labels.indexOf(clip.label),clip:clip.title});
  }
}
for(const clip of clips) {
  if(clip.heldOut){collect(clip,clip.frames,unseen);continue;}
  collect(clip,clip.frames.slice(-24),tails);
  for(let variant=0;variant<=6;variant++)collect(clip,clip.frames.slice(0,-24),train,variant);
}
const fromClips=train.length;
// Additional constrained movement examples. Keep both feet planted in the squat,
// vary stance, camera angle, arm position and tempo independently of knee bend.
// Use a range of holds as negative examples. Never use validation poses as templates.
function squatClip(n){
  const view=(n%5)*.28, stance=.035+random(120)/1000;
  const footWidth=stance*Math.cos(view), depth=Math.sin(view);
  const length=.16+random(35)/1000;
  const period=14+random(30);
  const frames=Array.from({length:55},(_,i)=>{
    const bent=(1-Math.cos(2*Math.PI*i/period))/2;
    const shin=bent*.55,thigh=bent*1.15,lean=bent*(.2+.32*depth);
    const yK=.91-length*Math.cos(shin);
    const yH=yK-length*Math.cos(thigh);
    const xK=length*depth*Math.sin(shin);
    const xH=xK-length*depth*Math.sin(thigh);
    const xS=xH+.25*depth*Math.sin(lean),yS=yH-.25*Math.cos(lean);
    const frame=Array.from({length:18},()=>[0,0,0]);
    for(const side of [0,1]){
      const sign=side?1:-1;
      const put=(id,x,y,spread)=>frame[id-11+side]=[.5+x+sign*spread,y,.95];
      const shoulder=.075*Math.cos(view);
      put(11,xS,yS,shoulder);
      put(23,xH,yH,shoulder*.7);
      put(25,xK,yK,footWidth);
      put(27,0,.91,footWidth);
      const arm=n%3;
      put(13,xS+(arm?.075:0)*depth,yS+.13,shoulder);
      put(15,xS+(arm===2?.22:.05)*depth,yS+(arm===0?.26:arm===1?.045:.12),arm===1?.01:shoulder);
    }
    return frame;
  });
  return frames;
}
for(let i=0;i<24;i++){
  const frames=squatClip(i);
  collect({title:"simulated squat",label:"squat",aspect:1},frames,train,1+i%6);
  const hold=frames[7+i%6];
  collect({title:"static hold",label:"other",aspect:1},Array(38).fill(hold),train,1+i%6);
}
if(train.length<3000) throw Error("Incomplete pose dataset");
const groups=labels.map((_,i)=>train.filter(r=>r.y===i));
function fitTree() {
  const tree=[];
  const build=(rows,depth)=>{
    const counts=labels.map(()=>0);
    for(const row of rows) counts[row.y]++;
    const largest=Math.max(...counts);
    const leaf=()=>tree.push(-1-counts.indexOf(largest));
    if(depth>=8 || largest===rows.length || rows.length<10) return leaf();
    const axes=new Set();
    while(axes.size<9) axes.add(random(rows[0].x.length));
    let best=null;
    for(const axis of axes) {
      const ordered=[...rows].sort((a,b)=>a.x[axis]-b.x[axis]);
      const left=labels.map(()=>0),right=[...counts];
      let l=0,r=counts.reduce((acc,c)=>acc+c*c,0);
      for(let i=1;i<ordered.length;i++) {
        const a=ordered[i-1],b=ordered[i];
        l += 2 * left[a.y] + 1; left[a.y]++;
        r -= 2 * right[a.y] - 1; right[a.y]--;
        if(i<4 || ordered.length-i<4 || a.x[axis]===b.x[axis]) continue;
        const score=l/i+r/(ordered.length-i);
        if (!best || score>best.score) best={axis,score,threshold:(a.x[axis]+b.x[axis])/2};
      }
    }
    if(!best) return leaf();
    const {axis,threshold}=best,idx=tree.length;
    tree.push(axis,+threshold.toFixed(6),0);
    build(rows.filter(r=>r.x[axis]<=threshold),depth+1);
    tree[idx+2]=tree.length;
    build(rows.filter(r=>r.x[axis]>threshold),depth+1);
  };
  build(groups.flatMap((group,i)=>Array.from({length:labels[i]==="other"?240:96},()=>group[random(group.length)])),0);
  return tree;
}
const forest={labels,trees:Array.from({length:40},fitTree)};
function evaluate(rows) {
  const report={};
  for(const {x,y,clip} of rows) {
    const pred=classify(forest,x);
    const r=report[clip]??={label:labels[y],windows:0,top:0,confident:0,wrongConfident:0};
    r.windows++;
    if(pred.label===labels[y]) r.top++;
    if(pred.votes>=.55) {
      r.confident++;
      if(pred.label!==labels[y]) r.wrongConfident++;
    }
  }
  return report;
}
const stats={clips:clips.length,heldOut:clips.filter(c=>c.heldOut).length,variantsPerTrainingClip:7,fromClips,syntheticWindows:train.length-fromClips,labels,trainingWindows:train.length,tailWindows:evaluate(tails),heldOutClips:evaluate(unseen)};
console.log(JSON.stringify(stats,null,2));
writeFileSync(process.argv[3] || "src/features/arena/exerciseModel.ts",
  "// Generated by tools/train-arena.mjs from bundled demos and simulated poses.\n"+
  "export const exerciseModel = { labels: "+JSON.stringify(labels)+", trees: [\n"+
  forest.trees.map(tree=>"  "+JSON.stringify(tree)).join(",\n")+"\n] };\n");
