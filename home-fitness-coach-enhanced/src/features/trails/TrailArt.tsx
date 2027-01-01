import { memo, useId, useRef, useEffect } from "react";
import type { Effect, Mode } from "./trails";

// A side-on gait. The far leg and near arm move together. Knees flex on recovery.
function Athlete({run}:{run:boolean}){
  return <g transform="translate(235 149)" className={run?"trail-sprint":"trail-stroll"}>
    <g className="trail-stride">
      {[0,1].map(i=><g key={i} className={i?"trail-limb":"trail-limb trail-far"}>
        <path d="M0 0L3 20" stroke={i?"#261839":"#14152c"} strokeWidth="10" strokeLinecap="round"/>
        <g transform="translate(3 20)"><g className="trail-knee">
          <path d="M0 0L-4 17" stroke={i?"#593146":"#37243d"} strokeWidth="6.4" strokeLinecap="round"/>
          <path d="M-4 13L-5 19" stroke="#c6eaea" strokeWidth="6"/>
          <path d="M-8 18L-1 18L6 21Q7 24 4 24H-8Z" fill={run?"#ff8357":"#fcba50"}/>
          <path d="M-8 24H5" stroke="#fff6c4" strokeWidth="1.6"/>
        </g></g>
      </g>)}
      <g transform={run?"rotate(18)":"rotate(5)"}>
        <g transform="translate(0 -26)"><g className="trail-arm trail-far">
          <path d={run?"M0 0L-4 15L10 18":"M0 0L-3 17L3 30"} stroke="#663046" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6"/>
        </g></g>
        <path d="M1 -38L1 -28" stroke="#9a493c" strokeWidth="8"/>
        <path d="M-6 -42Q-8 -51 3 -49Q11 -48 10 -41L12 -37L9 -36Q9 -29 1 -32L-5 -36Z" fill="#cb7558"/>
        <path d="M-7 -35Q-13 -45 -6 -50Q2 -56 9 -48L9 -44L1 -44L0 -39L-4 -41L-4 -36Z" fill="#231b34"/>
        <path d="M-9 -43Q-9 -54 3 -52Q9 -52 10 -46L17 -45L16 -43Z" fill={run?"#ff653d":"#f2be4f"}/>
        <path d="M-8 -27L0 -32L6 -29L10 -19L6 -8L8 -2L-9 1L-7 -10L-11 -23Z" fill={run?"#ff7241":"#ffdc62"}/>
        <path d="M-9 -27L-1 -31L8 -28L8 -25L-4 -26L-8 -20L-8 -11L-11 -17Z" fill="#fff4c8"/>
        <path d="M-8 -6L6 -10L8 -5L-9 -1Z" fill={run?"#ec3c42":"#e99848"}/>
        <g transform="translate(-4 -24)"><g className="trail-arm">
          <path d={run?"M0 0L-5 16L10 15":"M0 0L-3 16L4 28"} stroke="#b25d49" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6"/>
          <path d="M0 0L-3 10" stroke={run?"#fa5034":"#efa647"} strokeWidth="8" strokeLinecap="round"/>
          <path d={run?"M6 12V18":"M-1 25L5 22"} stroke="#1d233c" strokeWidth="3"/>
        </g></g>
      </g>
    </g>
  </g>;
}

export const TrailArt=memo(function TrailArt({mode,still=false}:{mode:Mode;still?:boolean}){
  const ref=useRef<SVGSVGElement>(null);
  useEffect(()=>{
    if(still||!ref.current||typeof IntersectionObserver==="undefined")return;
    const el=ref.current;
    const observer=new IntersectionObserver(([entry])=>el.classList.toggle("trail-sleep",!entry.isIntersecting));
    observer.observe(el);
    return ()=>observer.disconnect();
  },[still]);
  const id="trail"+useId().replace(/:/g,"");
  const run=mode==="run";
  const sky=run?["#281746","#a04074","#fe8a69"]:["#1e6689","#64d6cd","#ffedaf"];
  return <svg ref={ref} className={"trail-art"+(still?" trail-still":"")} viewBox="0 0 360 210" preserveAspectRatio="xMidYMid slice" aria-hidden>
    <defs>
      <linearGradient id={id} x2="0" y2="1">
        {sky.map((c,i)=><stop key={c} offset={i*.5} stopColor={c}/>)}
      </linearGradient>
      <linearGradient id={id+"b"}><stop stopColor={run?"#160d35":"#082945"} stopOpacity=".94"/><stop offset=".65" stopOpacity="0"/></linearGradient>
      <pattern id={id+"w"} width="7" height="9" patternUnits="userSpaceOnUse"><rect width="3" height="5" fill="#ffcc84" opacity=".75"/></pattern>
    </defs>
    <rect width="360" height="152" fill={"url(#"+id+")"}/>
    <circle cx="252" cy="78" r="57" fill="#fff8be" opacity=".12"/>
    <circle cx="252" cy="78" r="42" fill={run?"#ffce8f":"#fffbc7"}/>
    <path d="M296 57H352L334 54H278ZM180 89H263L196 85Z" fill="#fffcd3" opacity=".54"/>
    {run?<g>
      {Array.from({length:24},(_,i)=><circle key={i} className="trail-star" cx={15+i*17%343} cy={7+(i*i*7)%51} r={i%4?.65:1.35} fill="#ffdfd2" style={{animationDelay:i*.16+"s"}}/>)}
      <path d="M66 144L125 87V69H140V98H172V80H200V118H238V99H267V103H282V74H304V98H318V31H332V62H343V48H360V153Z" fill="#7b396c"/>
      {[42,78,51,92,83,50,39,68,42,66,92,83,112].map((h,i)=><g key={i} transform={"translate("+(i*29)+" "+(160-h)+")"}>
        <rect width="30" height={h} fill="#35234d"/>
        <rect x="4" y="6" width="20" height={h*.6} fill={"url(#"+id+"w)"} opacity={i%3?.46:.22}/>
      </g>)}
      <path d="M0 156H360V179H0Z" fill="#984567"/>
      <path d="M0 148H360M161 80V174M307 89V174" stroke="#241935" strokeWidth="5"/>
      <path d="M54 142Q128 138 161 82Q230 176 307 91Q335 124 360 128" fill="none" stroke="#2b1c40" strokeWidth="2"/>
      {[0,1,2,3,4,5,6,7,8,9].map(i=><path key={i} d={"M"+(175+i*13)+" "+(129-Math.pow(i-4.5,2)*1.32)+"V147"} stroke="#342040" opacity=".84"/>)}
      <path className="trail-train" d="M77 143H131M135 143H157" stroke="#ffbf7c" strokeWidth="3"/>
    </g>:<g>
      <path d="M0 132L171 73L221 113L252 103L286 126L349 95L360 99V135Z" fill="#458c98"/>
      <path d="M0 139L141 91L189 113L205 107L250 133L287 116L314 128L360 110V145Z" fill="#265c71"/>
      <path d="M0 132H360V189H0Z" fill="#34a6a3"/>
      <path d="M235 132H269L304 171H202Z" fill="#ffe3a0" opacity=".47"/>
      {Array.from({length:20},(_,i)=><rect key={i} className="trail-ripple" x={147+i*71%213} y={134+i*13%37} width={i%4*8+7} height="1.5" rx="1" fill="#ffefb5" style={{animationDelay:-i*.27+"s"}}/>)}
      <path d="M283 130L296 118L331 115L360 106V146Z" fill="#163e52"/>
      <path d="M305 119L309 77H318L322 119Z" fill="#fff4c8"/>
      <path d="M308 87H319L320 98H307Z" fill="#e96a43"/>
      <path d="M305 77H322M308 76V67H319V76" stroke="#1d3b54" strokeWidth="3" fill="#fff4aa"/>
      <path d="M303 67L313 58L324 67Z" fill="#b04640"/>
      <path d="M185 48Q193 46 197 52Q199 46 208 47M207 58Q212 56 215 60Q219 55 223 57" stroke="#1b5664" strokeWidth="2.3" fill="none"/>
      <path d="M15 176H360M6 157H360M187 157V180M284 157V180M353 157V180" stroke="#133349" strokeWidth="4"/>
    </g>}
    <path d="M0 179H360V210H0Z" fill={run?"#201234":"#0f3442"}/>
    <path d="M0 180H360M0 201H360" stroke={run?"#ff7366":"#60c7ae"} strokeWidth="2"/>
    <path className="trail-dashes" d="M-46 196H452" stroke="#fff" strokeWidth="1.5" strokeDasharray="22 24" opacity=".48"/>
    <ellipse cx="231" cy="193" rx="32" ry="2.5" fill="#090720"/>
    <rect width="360" height="210" fill={"url(#"+id+"b)"}/>
    <Athlete run={run}/>
  </svg>;
});

export function StoryLayer({effect}:{effect?:Effect}){
  if(!effect)return null;
  const sea=effect==="tide";
  return <div aria-hidden className={"story-layer "+effect}>
    <svg width="100%" height="100%" viewBox="0 0 320 540" preserveAspectRatio="none">
      {sea && [0,1,2].map(i=><path className="trail-wave" key={i} d="M-100 464Q-15 423 80 478T260 475T430 463V560H-100Z" fill="#31f5ea" fillOpacity=".13" stroke="#abfff0" strokeWidth="1.4" style={{animationDelay:-i*2+"s",transformOrigin:"center"}}/>)}
      {Array.from({length:16},(_,i)=><g key={i} transform={"translate("+(i*71%330)+" "+(i*47%520)+")"}>
        <g className="trail-particle" style={{animationDelay:-i*.82+"s",animationDuration:(sea?5+i%4:2+i%3)+"s"}}>
          {sea?<circle r={3+i%7} stroke="#a2fff6" fill="#3bffe5" fillOpacity=".14"/>:<path d="M0 0L52 -52L4 1L0 7L-2 2L-7 1L-2 -1L0 -7L2 -2Z" fill="#ffe2b8"/>}
        </g>
      </g>)}
    </svg>
  </div>;
}
