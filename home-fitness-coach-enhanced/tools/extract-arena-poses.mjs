// Offline dataset builder. Run in a scratch directory containing playwright-core.
// node path/to/tools/extract-arena-poses.mjs "path/to/chrome"
// Only the named bundled clips and the packaged pose model can be served.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const {chromium} = createRequire(resolve("runner.cjs"))("playwright-core");
const base = fileURLToPath(new URL("../public/", import.meta.url));
const clips = [
  ["Classic pushup","pushup"],["Diamond Push-ups","pushup"],["Incline Push-ups","pushup"],
  ["Bodyweight squats","squat"],["Jumping Jacks","jack"],["Chair Tricep Dips ","dip"],
  ["Sit-ups","situp"],["Reverse Lunges","lunge"],["Pike push-ups","pike"],["Lying leg raises","legRaise"],
  ["Mountain Climbers","climber"],["highknees","highKnee"],["Glute Bridges ","bridge"],
  ["Forearm plank","other"],["armcircles","other"],["Shoulder Taps","other"],["Standard-crunches","other"],
  ["widepushup","pushup",true],["Sumo Squats","squat",true],["Wall sit exercise","other",true],
];
// Additional examples of motions that can look like reps when only one joint is tracked.
clips.push(...[
  "Dumbell Bicep Curls","Calf Raises","Lateral Raises","Bicycle Crunches","Russian Twists",
  "Bent over Rows","Side-Plank","jumprope","Bird Dog Exercise ","Donkey Kicks",
].map(title=>[title,"other"]),["arnoldpress","other",true],["Skater Hops ","other",true]);
const extend = process.argv.includes("--extend");
const previous = extend ? JSON.parse(readFileSync("arena-poses.json","utf8")) : [];
const server = createServer((req,res)=>{
  try {
    const path = decodeURIComponent(req.url);
    if (path==="/") { res.setHeader("Content-Type","text/html"); return res.end("<!doctype html>"); }
    const media = clips.some(([name])=>path==="/videos/"+name+".mp4");
    if (!media && !/^\/mediapipe\/(?:wasm\/)?[\w.]+\.(js|wasm|task)$/.test(path)) {
      res.writeHead(404); return res.end();
    }
    const data=readFileSync(resolve(base,"."+path));
    res.setHeader("Content-Type",media?"video/mp4":path.endsWith(".js")?"text/javascript":path.endsWith(".wasm")?"application/wasm":"application/octet-stream");
    res.end(data);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const url="http://127.0.0.1:"+server.address().port+"/";
let browser;
try {
  browser=await chromium.launch({executablePath:process.argv[2],headless:true,args:["--mute-audio","--disable-background-networking"]});
  const page=await browser.newPage();
  await page.route("**/*",route=>route.request().url().startsWith(url)?route.continue():route.abort());
  await page.goto(url);
  const extract=await page.evaluateHandle(async()=>{
    const {FilesetResolver,PoseLandmarker}=await import("/mediapipe/vision_bundle.js");
    const wasm=await FilesetResolver.forVisionTasks("/mediapipe/wasm");
    const pose=await PoseLandmarker.createFromOptions(wasm,{baseOptions:{modelAssetPath:"/mediapipe/pose_landmarker_lite.task",delegate:"CPU"},runningMode:"VIDEO",numPoses:1});
    let t=0;
    return async title=>{
      const v=document.createElement("video"); v.muted=true; v.playsInline=true;
      const file=await (await fetch("/videos/"+encodeURIComponent(title)+".mp4")).blob();
      v.src=URL.createObjectURL(file);
      await new Promise((r,j)=>{v.onloadeddata=r;v.onerror=()=>j(Error("Invalid exercise clip"));});
      const aspect=v.videoWidth/v.videoHeight, canvas=document.createElement("canvas");
      canvas.width=Math.round(360*aspect);canvas.height=360;
      const c=canvas.getContext("2d",{willReadFrequently:true}),frames=[];
      t+=5000;
      for(let i=0;i<Math.min(120,Math.floor(v.duration*10));i++) {
        await new Promise(r=>{v.onseeked=r;v.currentTime=i/10+.001;});
        c.drawImage(v,0,0,canvas.width,360);
        const points=pose.detectForVideo(canvas,t+=100).landmarks[0];
        // Keep joint coordinates only. Do not save faces or frames.
        frames.push(points?.slice(11,29).map(({x,y,visibility})=>[x,y,visibility].map(n=>Math.round(n*10000)/10000))??null);
      }
      URL.revokeObjectURL(v.src);
      return {aspect,frames};
    };
  });
  const rows=[];
  for(const [title,label,heldOut=false] of clips) {
    const cached=previous.find(row=>row.title===title && row.label===label && row.heldOut===heldOut);
    if (cached) {rows.push(cached);continue;}
    const data=await page.evaluate(([run,name])=>run(name),[extract,title]);
    rows.push({title,label,heldOut,...data});
    console.log(title,data.frames.filter(Boolean).length);
  }
  writeFileSync(extend?"arena-expanded.json":"arena-poses.json", JSON.stringify(rows));
} finally { await browser?.close();server.close(); }
