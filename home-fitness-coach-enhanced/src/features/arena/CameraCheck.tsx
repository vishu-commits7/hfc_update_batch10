import { useEffect, useRef, useState } from "react";
import { Camera, Check, RotateCcw, ShieldCheck } from "lucide-react";
import { Drawer } from "../../shared/ui/Drawer";
import { preparePose, usePoseCounter } from "./poseCounter";
import { cueText, rejectText, setupText, type Movement } from "./repEngine";
import { celebrateFeedback, tapFeedback } from "../../core/haptics";
import { FinishScene } from "../../shared/FinishScene";
import { useBonus } from "../../core/bonusAccess";

function Trial({family, close}: {family:Movement; close:()=>void}) {
  const [stream,setStream]=useState<MediaStream|null>(null);
  const [error,setError]=useState("");
  const [reps,setReps]=useState(0);
  const [attempt,setAttempt]=useState(0);
  const {scene}=useBonus();
  const video=useRef<HTMLVideoElement>(null);
  const complete=reps>=3;
  const live=usePoseCounter(stream,!complete,family,()=>performance.now(),()=>{
    setReps(n=>n+1);
    if(reps===2) void celebrateFeedback();
    else void tapFeedback();
  });
  useEffect(()=>{
    if(complete) return;
    let closed=false, camera:MediaStream|undefined;
    const stop=()=>camera?.getTracks().forEach(t=>t.stop());
    const cancel=()=>{closed=true;stop();};
    const hide=()=>{if(document.hidden && camera){cancel();setStream(null);setError("Camera paused. Retry when ready.");}};
    document.addEventListener("visibilitychange",hide);
    void (async()=>{
      try {
        preparePose();
        camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user",width:{ideal:480},height:{ideal:640},frameRate:{ideal:24,max:30}},audio:false});
        if(closed || !video.current){stop();return;}
        video.current.srcObject=camera;
        await video.current.play();
        if(!closed) setStream(camera);
      } catch(e) {
        stop();
        if(!closed) setError((e as Error).name==="NotAllowedError" ? "Allow camera access in Android settings, then retry." : "Camera unavailable. Close other camera apps and retry.");
      }
    })();
    return ()=>{cancel();document.removeEventListener("visibilitychange",hide);};
  },[attempt,complete]);
  const failed=error || (live.status==="error" ? "Tracking stopped. Retry the camera." : live.status==="slow" ? "Tracking is too slow on this device." : "");
  const cue=failed || (live.crowded?"One athlete at a time":live.cue ? cueText(family,live.cue) : "Starting camera…");
  return <div className="space-y-3 pb-3 text-center">
    {complete ? <>
      <div className="keep-dark relative overflow-hidden rounded-3xl"><FinishScene style={scene==="Solar"?0:scene==="Blossom"?2:1}
        /><div className="absolute right-[12%] top-1/2 -translate-y-1/2 rounded-2xl bg-[#080e30dd] p-4 text-3xl font-black text-[#acffec]">3 / 3</div></div>
      <h3 className="text-xl font-black">Camera check complete</h3>
      <p className="text-sm text-ink-2">3 full reps tracked. You’re ready to duel.</p>
      <button className="min-h-12 w-full rounded-2xl bg-volt font-bold text-void" onClick={close}>Back to match setup</button>
    </> : <>
      <div className="keep-dark relative h-[min(42dvh,370px)] w-full overflow-hidden rounded-3xl bg-[#070e23] text-white">
        <video ref={video} playsInline muted autoPlay className="h-full w-full -scale-x-100 object-contain"/>
        <canvas ref={live.skeleton} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full -scale-x-100 object-contain"/>
        <span className="absolute left-2 top-2 flex items-center gap-1.5 rounded-full bg-black/75 px-3 py-2 text-xs font-bold">
          <ShieldCheck size={14} className="text-emerald-300"/>Private
        </span>
        <span className="absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/75 px-3 py-1.5 text-xs">
          {live.detected || (live.status==="tracking"?"Athlete in view":"Fit your body in frame")}
        </span>
      </div>
      <div className="flex items-center gap-2" aria-label={reps+" of 3 test reps"}>
        {[0,1,2].map(i=><div key={i} className="relative h-9 flex-1 overflow-hidden rounded-full bg-graphite">
          <div className="absolute inset-y-0 left-0 bg-teal-400 transition-[width]" style={{width:(i<reps?100:i===reps?live.depth*100:0)+"%"}}/>
          <span className="relative grid h-full place-items-center font-bold">{i<reps?<Check size={17} color="#081735"/>:i+1}</span>
        </div>)}
      </div>
      <p role="status" className="font-bold">{cue}</p>
      <p className="text-xs text-ink-2">{live.lastReject?rejectText(family,live.lastReject):setupText(family)}</p>
      {failed && <button onClick={()=>{setStream(null);setError("");setAttempt(n=>n+1);}} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-volt px-5 font-bold text-void"><RotateCcw size={16}/>Retry camera</button>}
    </>}
  </div>;
}

export function CameraCheck({family,name}:{family:Movement;name:string}) {
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" onClick={()=>setOpen(true)} className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-line text-xs font-bold">
      <Camera size={16}/>Test camera · 3 private reps
    </button>
    <Drawer open={open} onClose={()=>setOpen(false)} title={name} subtitle="Camera check · No opponent or recording">
      {open && <Trial family={family} close={()=>setOpen(false)}/>}
    </Drawer>
  </>;
}
