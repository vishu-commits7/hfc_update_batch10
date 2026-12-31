import type { CSSProperties } from "react";

import type { Scene } from "../core/bonusAccess";
import "./badgeArt.css";

export const palettes = {
  Classic: ["#68e8ff","#435dda","#101c43"],
  Aurora: ["#68ffcd","#a878ff","#092c3b"],
  Solar: ["#ffda65","#ff6b47","#431938"],
  Blossom: ["#ffc2e6","#b890ff","#312059"],
};

export function SceneArt({ scene, quiet = false }: {scene: Scene; quiet?: boolean}) {
  const [a,b,base] = palettes[scene];
  return <span aria-hidden className={"scene-art scene-" + scene + (quiet ? " scene-quiet" : "")}
    style={{"--shine":a,"--glow":b,"--night":base} as CSSProperties}>
    <span className="scene-halo"/>
    <svg viewBox="0 0 360 184" preserveAspectRatio="none" className="scene-land">
      {scene === "Aurora" && <g className="sky-silk" fill="none" strokeLinecap="round">
        {[0,1,2,3].map(i=><path key={i} d="M-15 18Q56 122 141 57T265 39T390 7" stroke={i % 2 ? b : a}
          strokeWidth={17-i*3} opacity=".24" transform={"translate(0 "+i*8+")"}/>)}
      </g>}
      {scene === "Solar" && <g fill={a} opacity=".6">
        {[0,1,2,3,4,5].map(i=><rect key={i} x="0" y={91+i*9} width="360" height={i*.5+.5}/>)}
      </g>}
      {scene === "Blossom" && <g fill="none" stroke="#15142d" strokeWidth="5" strokeLinecap="round">
        <path d="M-8 64Q37 30 97 30L144 6M49 36 71 9M374 11Q322 58 254 57M311 48l-25-21"/>
        {[18,38,61,80,108,130,264,287,305,334].map((x,i)=><g key={x} transform={"translate("+x+" "+(x<150?48-x*.24:56-(x-264)*.31)+")"} stroke="none" fill={i%2?a:b}>
          {[0,72,144,216,288].map(angle=><ellipse key={angle} rx="4" ry="7" cy="-5" transform={"rotate("+angle+")"}/>)}
          <circle r="3" fill="#fff1bb"/></g>)}
      </g>}
      <path d="M0 91 22 87 52 106 75 96 110 124 154 115 204 126 251 101 272 113 317 83 360 98V184H0Z" fill={b} opacity=".35"/>
      <path d="M0 112 55 130 76 124 127 146 185 154 250 137 288 128 344 105 360 107V184H0Z" fill="#08122b" opacity=".69"/>
      <g stroke={a} strokeWidth="1" opacity=".31" fill="none">
        <path d="M0 169Q180 143 360 169M0 174Q180 148 360 174"/>
        <ellipse cx="180" cy="153" rx="82" ry="8"/>
      </g>
    </svg>
    {Array.from({length:13},(_,i)=><i key={i} style={{left:((i*37+6)%97)+"%",top:((i*27+5)%88)+"%",
      animationDelay:(-i*.63)+"s",animationDuration:(3.7+i%4)+"s"}}/>)}
  </span>;
}

