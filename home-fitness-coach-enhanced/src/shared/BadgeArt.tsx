import { Prize } from "./PulseCharacters";
export { SceneArt, palettes } from "./SceneArt";
export interface BadgeLook { variant: number; color: string; stars: number }
export function Medal({look, size = 72, locked = false, still = false}: {
  look: BadgeLook; size?: number; locked?: boolean; still?: boolean;
}) {
  const stars = Math.max(1, Math.min(4, look.stars));
  return <span aria-hidden className={"badge-medal" + (still ? " still" : "") + (locked ? " sleeping" : "")}
    style={{width:size,height:size,color:look.color}}>
    <svg viewBox="0 0 120 120" className="medal-trim">
      {[-1,1].map(side=><g key={side} transform={side===1 ? "" : "translate(120 0) scale(-1 1)"}>
        <g className="medal-feather" fill="currentColor" stroke="#111e3b" strokeWidth="2" strokeLinejoin="round">
          {stars >= 3 ? <>
            <path d="M27 55 1 28Q-1 50 14 59L4 55Q8 75 26 78L15 77 34 94Z"/>
            <path d="m6 40 19 24-11-5 13 13" stroke="#fff" opacity=".57" strokeWidth="2" fill="none"/>
          </> : <path d="M26 51 6 48 18 65 12 64 29 84Z"/>}
        </g>
      </g>)}
      {stars===4 && <path d="M38 23 32 2 50 11 60 0 70 11 88 2 82 23Z" stroke="#14152d" strokeWidth="2" fill="currentColor"/>}
    </svg>
    <Prize size={Math.round(size*.79)} variant={look.variant} color={look.color} locked={locked}/>
    {!locked && <svg viewBox="0 0 120 120" className="medal-stars">
      <path d="M26 88Q60 102 94 88L87 107Q60 117 33 107Z" fill="#101836" stroke="currentColor" strokeWidth="2"/>
      {Array.from({length:stars},(_,i)=><path key={i} d="m0-6 1.8 3.9 4.2.7-3.1 3 .8 4.4L0 4l-3.7 2 .8-4.4-3.1-3 4.2-.7Z"
        transform={"translate("+(60+(i-(stars-1)/2)*13)+" "+(103-Math.abs(i-(stars-1)/2)*2)+")"} fill="#ffedac"/>)}
    </svg>}
  </span>;
}

export function LevelRing({progress, look}: {progress:number; look:BadgeLook}) {
  return <span className="level-ring">
    <svg viewBox="0 0 100 100" aria-hidden>
      <circle cx="50" cy="50" r="46" fill="#0a122999" stroke="#ffffff2b" strokeWidth="4"/>
      <circle className="xp-orbit" cx="50" cy="50" r="46" fill="none" pathLength="100" transform="rotate(-90 50 50)" stroke="#8df9eb"
        strokeWidth="4" strokeLinecap="round" strokeDasharray="100" strokeDashoffset={100-progress*100}/>
    </svg>
    <Medal look={look} size={82}/>
  </span>;
}
