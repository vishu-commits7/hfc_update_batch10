import assert from "node:assert/strict";
import fs from "node:fs";
import {transformSync} from "esbuild";
import {runInNewContext} from "node:vm";
const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
function load(file,imports={},globals={}) {
  const module={exports:{}};
  runInNewContext(transformSync(read("src/"+file),{loader:"ts",format:"cjs"}).code,
    {module,require:key=>imports[key],...globals});
  return module.exports;
}
const t=load("features/trails/trails.ts");
let j=t.fresh();
assert.notEqual(t.storeKey("uid-alice"),t.storeKey("uid-bob"));
assert.notEqual(t.storeKey("guest"),t.storeKey("uid-guest"));
assert.equal(t.restore("{").sessions,0);
const draft=t.nextDraft("walk",75,1000,"first",1);
assert.equal(t.finish({...j,draft}).sessions,0);
let s=t.appendSegment(draft,"segment-1");
s=t.sample(s,"segment-1",90000,150);
assert.equal(t.sample(s,"segment-1",91000,150).steps,150);
assert.equal(t.sample(s,"segment-1",80000,140).steps,150);
assert.equal(t.sample(s,"other",110000,195).steps,150);
assert.equal(t.finish({...j,draft:s}).sessions,0);
s=t.appendSegment({...s,segment:undefined},"segment-2");
s=t.sample(s,"segment-2",60000,100);
assert.equal(s.steps,250);
assert.equal(s.ms,150000);
assert.equal(t.cadence(s),100);
assert.equal(t.km(s),"0.19");
assert.equal(t.pace(s),"13:20");
assert.equal(t.pace(draft),"—");
assert.equal(t.goalSteps("run",1,100),1000);
assert.equal(t.goalSteps("run",0,100),0);
j=t.finish({...j,draft:{...s,segment:undefined}});
assert(t.unlocked(j,"tide"));
assert(!t.unlocked(j,"meteor"));
assert.equal(t.finish(j).sessions,1);
assert.equal(t.finish({...j,draft:{...s,segment:undefined}}).walk,250);
assert.equal(t.restore(JSON.stringify({...j,cover:"run"})).cover,"classic");
for(const [mode,steps] of [["walk",1250],["run",3500]]) {
  j=t.finish({...j,draft:{...draft,id:mode,mode,steps,ms:600000}});
}
assert.equal(j.walk,1500);assert.equal(j.run,3500);
assert.equal(j.sessions,3);
const restored=t.restore(JSON.stringify({...j,cover:"run"}));
assert.equal(restored.cover,"run");
assert(t.prizes.every(p=>t.unlocked(restored,p.id)));
assert(!t.prizes.some(p=>t.unlocked(t.fresh(),p.id)));
for(const p of ["tide","meteor",undefined]){
  for(const tag of ["PR","Sweat","Focus","Form",""]){
    const value=t.joinVibe(tag,p);
    assert((value||"").length<=24);
    assert.equal(t.splitVibe(value).tag,tag);
    assert.equal(t.splitVibe(value).effect,p);
  }
}
const steps=new t.MotionSteps();
for(let i=0;i<200;i++)steps.feed(0,0,9.81+Math.sin(i)*.4,i*20);
assert.equal(steps.count,0);
for(let i=0;i<10;i++){
  steps.feed(0,0,8,5000+i*500);
  steps.feed(0,0,12,5200+i*500);
}
assert.equal(steps.count,10);
const soundtrack=load("core/soundtrack.ts");
const played=[];
class Audio {
  constructor(src){this.src=src;played.push(this);}
  play(){this.onplaying?.();return Promise.resolve();}
  pause(){this.paused=true;}
  removeAttribute(){} load(){}
}
const m=load("features/reels/musicTracks.ts",{
  "../../core/soundtrack":soundtrack,"../trails/trails":t,"../../core/lofiMusic":{lofiMusic:{pause(){}}}
},{Audio,document:new EventTarget(),window:{}});
assert.equal(m.STORY_MASTERS.length,3);
for(const song of m.STORY_MASTERS){
  assert.equal(m.findTrackByTitle(song.title).id,song.id);
  assert(fs.existsSync(new URL("../public"+song.src,import.meta.url)));
  const stop=m.startBeatLoop(song.id,song.bpm);
  assert.equal(played.at(-1).src,song.src);
  stop();
  assert(played.at(-1).paused);
}
assert.equal(m.findTrackByTitle("untrusted audio"),undefined);
const manifest=read("android/app/src/main/AndroidManifest.xml");
assert.match(manifest,/\.StrideService" android:exported="false" android:foregroundServiceType="health\|location"/);
assert.match(manifest,/android.permission.ACTIVITY_RECOGNITION/);
assert(manifest.includes("ACCESS_FINE_LOCATION") && manifest.includes("FOREGROUND_SERVICE_LOCATION"));
assert(!manifest.includes("ACCESS_BACKGROUND_LOCATION"));
const gps=load("features/trails/gps.ts");
let route={path:[],distance:0,splits:[],target:1000};
route=gps.trace(route,Array.from({length:102},(_,i)=>[i*.00009,0,5,2000*i]),0,true,true);
assert(gps.validRoute(route) && route.distance>1000 && route.distance<1020);
assert(route.splits.length===1 && Math.abs(route.splits[0]-200000)<500);
assert.equal(gps.trace(route,[[32,9,3,203000],[0,0,70,205000],[0,0,4,10]],0,true,false),route);
const resumed=gps.trace(route,[[1,1,4,500]],203000,true,true);
assert.equal(resumed.distance,route.distance);
assert.equal(resumed.path.at(-1)[3],1);
const map=gps.project([[0,179.999,0,1],[0,-179.999,1000,0]],340,180);
assert(map.z>14 && map.tiles.length>0 && map.points.every(p=>p.x>0&&p.x<340));
console.log("Trail counting, pause, deduplication, estimates, unlocks, tags, music and Android wiring passed.");
