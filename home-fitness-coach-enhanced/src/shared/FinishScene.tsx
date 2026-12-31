import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { drawFinish, DURATION, type Win } from "./finishArt";
import { Medal, type BadgeLook } from "./BadgeArt";

/** The last frame doubles as a still poster for reduced motion. */
export function FinishScene({ style, win, replay = 0 }: { style: number; win?: Win; replay?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const { exercise, mine, theirs, mode } = win ?? {};
  useEffect(() => {
    const c = canvas.current?.getContext("2d");
    if (!c) return;
    let start = performance.now();
    let frame = 0, last = -100;
    const draw = (now: number) => {
      const elapsed = reduced ? DURATION : Math.max(0,Math.min(DURATION, (now-start)/1000));
      if (elapsed === DURATION || now-last >= 31) {
        drawFinish(c,style,elapsed,win); last = now;
      }
      if (elapsed < DURATION) frame = requestAnimationFrame(draw);
    };
    // A result can include a badge below the fold. Start its reveal only when visible.
    if (reduced || replay || typeof IntersectionObserver === "undefined") {
      draw(start);
      return () => cancelAnimationFrame(frame);
    }
    drawFinish(c,style,DURATION,win);
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < .7) return;
      observer.disconnect();
      start = performance.now();
      draw(start);
    }, {threshold: .7});
    observer.observe(c.canvas);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  },[style, exercise, mine, theirs, mode, replay, reduced]);
  return <canvas ref={canvas} width={720} height={win ? 720 : 420} aria-hidden className="block h-auto w-full"/>;
}

export function BadgeFinish({look}: {look: BadgeLook}) {
  const [replay,setReplay] = useState(0);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  return <div className="keep-dark relative w-full overflow-hidden rounded-3xl">
    <FinishScene style={look.variant%3} replay={replay}/>
    <div key={replay} className="absolute left-[71%] top-[49%] -translate-x-1/2 -translate-y-1/2">
      <div className="badge-reveal badge-finish">
        <Medal look={look} size={116}/>
      </div>
    </div>
    {!reduced && <button type="button" className="absolute bottom-1 right-1 grid size-11 place-items-center rounded-full bg-black/55 text-white" aria-label="Replay badge animation" onClick={()=>setReplay(i=>i+1)}><RotateCcw size={18}/></button>}
  </div>;
}
