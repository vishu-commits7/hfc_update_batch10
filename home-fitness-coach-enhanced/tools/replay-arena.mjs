// node --experimental-transform-types tools/replay-arena.mjs <arena-poses.json> (Node 24)
// The clip label describes the exercise. These clips have no manual per-rep
// annotations, so count mismatched exercise awards separately from sensitivity.
import {readFileSync} from "node:fs";
import {RepEngine} from "../src/features/arena/repEngine.ts";
import {BodyLock,MotionWindow,classify,hasMotion} from "../src/features/arena/motionFeatures.ts";
import {exerciseModel} from "../src/features/arena/exerciseModel.ts";
import {verifyBatch} from "../functions/src/repVerify.ts";

const clips=JSON.parse(readFileSync(process.argv[2],"utf8"));
const kinds=["pushup","squat","jack","dip","situp","lunge","pike","legRaise","climber","highKnee","bridge","hinge"];
function replay(clip,mirror=false,skip=false) {
  const lock=new BodyLock(),window=new MotionWindow();
  const judges=kinds.map(kind=>new RepEngine(kind));
  let label="",streak=0,helped=0, evidence=[];
  const withoutModel=clip.label==="other" ? null : new RepEngine(clip.label);
  for(let i=0;i<clip.frames.length;i++){
    if(skip && i%5===3)continue;
    const frame=clip.frames[i],time=3000+i*100;
    const poses=frame ? [[...Array(11),...frame.map(([x,y,visibility])=>({x:mirror?1-x:x,y,visibility}))]] : [];
    const {points,reset}=lock.pick(poses,clip.aspect,time);
    if(reset){
      for(const judge of judges)judge.interrupt();
      withoutModel?.interrupt();
    }
    if(reset||!points){window.reset();label="";streak=0;}
    const row=points && window.feed(points,clip.aspect,time);
    const guess=row && hasMotion(row) ? classify(exerciseModel,row) : null;
    const current=guess && guess.votes>=.55 ? guess.label : "";
    streak=current===label?streak+1:1;
    label=current;
    withoutModel?.feed(points,time,clip.aspect);
    for(const judge of judges){
      const recognized=streak>=3 && label===judge.family;
      const res=judge.feed(points,time,clip.aspect,recognized);
      if(res.rep?.ok && judge.family===clip.label && res.rep.ev && ["pushup","squat","lunge","dip","situp","jack"].includes(clip.label))
        evidence.push(res.rep.ev);
    }
  }
  const wrong=Object.fromEntries(judges.filter(j=>j.counted && j.family!==clip.label).map(j=>[j.family,j.counted]));
  const reps=judges.find(j=>j.family===clip.label)?.counted??0;
  if(withoutModel)helped=reps-withoutModel.counted;
  const refused=evidence.length?verifyBatch(clip.label,evidence,0,3000+clip.frames.length*100).refused:0;
  return {title:clip.title,label:clip.label,heldOut:clip.heldOut,reps,wrong,helped,refused};
}
const runs={};
for(const mode of ["original","mirrored","dropEveryFifth"]){
  const samples=clips.map(c=>replay(c,mode==="mirrored",mode==="dropEveryFifth"));
  runs[mode]={samples,matched:samples.reduce((s,r)=>s+r.reps,0),
    mismatched:samples.reduce((s,r)=>s+Object.values(r.wrong).reduce((a,b)=>a+b,0),0),
    refused:samples.reduce((s,r)=>s+r.refused,0),
    modelDelta:samples.reduce((s,r)=>s+r.helped,0)};
}
console.log(JSON.stringify(runs,null,2));
