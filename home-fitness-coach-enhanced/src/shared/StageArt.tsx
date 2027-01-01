import { memo, useEffect, useId, useRef } from "react";
import "./stageArt.css";

const skies = [
  ["#35224c","#b54971","#ff9663","#ffd889"],
  ["#131c47","#372e80","#cd5b96","#ffb278"],
  ["#092341","#125687","#27a8aa","#b4f3d1"],
];

function Lantern({x,y,k=1}:{x:number;y:number;k?:number}){
  return <g transform={"translate("+x+" "+y+") scale("+k+")"}>
    <g className="lantern" style={{animationDelay:-x%7+"s"}}>
      <path d="M0 -75V38" stroke="#2b1631" strokeWidth="2"/>
      <path d="M0 33v14" stroke="#eb6542" strokeWidth="3"/>
      <rect x="-12" y="1" width="24" height="33" rx="11" fill="#fb5835"/>
      <rect x="-9" y="3" width="18" height="29" rx="9" fill="#ffbd57"/>
      <ellipse cy="18" rx="5" ry="13" fill="#ffe596"/>
      <path d="M-8 2H8M-8 33H8" stroke="#391c37" strokeWidth="4"/>
      <path d="M-11 10H11M-12 17H12M-11 24H11" stroke="#d45439" opacity=".5"/>
    </g>
  </g>;
}

function Ridge(){
  return <>
    <circle cx="365" cy="94" r="88" fill="#ffad5e" opacity=".19"/>
    <circle cx="365" cy="94" r="63" fill="#ffe9a2"/>
    <path className="sky-cloud" d="M200 73h138l-19-4h-37l-13-4h-42Zm173 4h108l-17-6h-51ZM315 111h135l-57-5Z" fill="#fff0af" opacity=".66"/>
    <path d="M0 150 81 88 126 105 150 90 204 128 231 120 262 131 298 111 313 119 338 116 377 139 426 99 474 128 540 79V252H0Z" fill="#ad4e62"/>
    <path d="M0 108 92 141 177 112 206 128 238 110 302 142 331 138 355 149 387 148 462 119 540 151V252H0Z" fill="#723455"/>
    <path d="M0 139 113 116 250 161 322 153 381 166 458 144 540 148V252H0Z" fill="#49294a"/>
    <path d="M0 171Q178 133 298 170T540 162V252H0Z" fill="#321f40"/>
    <g fill="#371e35">
      {[0,1,2].map(i=><g key={i} transform={"translate(243 "+(137-i*16)+") scale("+(1-i*.16)+")"}>
        <rect x="-22" width="44" height="21"/>
        <path d="M-37 -4Q-16 -3 0 -18Q16 -3 37 -4L31 1H-31Z"/>
        <path d="M-18 7H18" stroke="#ffa363" strokeWidth="4" strokeDasharray="4 3"/>
      </g>)}
      <path d="M243 101V83" stroke="#371e35" strokeWidth="2"/>
    </g>
    <g transform="translate(394 94) rotate(-3)">
      <path d="M-48 -2L-56 96M48 -2L56 96" stroke="#301936" strokeWidth="15"/>
      <path d="M-44 -2L-51 92M52 -2L59 91" stroke="#c34139" strokeWidth="7"/>
      <path d="M-67 15H67M0 0V14" stroke="#9e3235" strokeWidth="7"/>
      <path d="M-69 -12Q0 5 69 -12L59 0Q0 11 -59 0Z" fill="#b83a35"/>
      <path d="M-80 -19Q0 -1 80 -19L72 -8Q0 6 -72 -8Z" fill="#291932"/>
      <path d="M-76 -17Q0 0 76 -17" fill="none" stroke="#ff9961" strokeWidth="2"/>
      <path d="M-62 17Q0 39 62 17" fill="none" stroke="#351a30" strokeWidth="2"/>
      <Lantern x={-34} y={26} k={.55}/><Lantern x={34} y={26} k={.55}/>
    </g>
    <path d="M0 164 76 149 162 179 267 175 339 186 362 174 412 171 454 181 493 148 540 150V252H0Z" fill="#211631"/>
    <path d="M0 0H267Q217 5 192 24L131 23 113 39 72 38 66 75 0 104ZM540 0H465L509 53 540 115Z" fill="#29182e"/>
    <path d="M0 54Q124 43 201 3M540 110Q543 18 422 -5" stroke="#23162a" strokeWidth="10" fill="none"/>
    <Lantern x={54} y={61} k={1.25}/><Lantern x={111} y={48}/><Lantern x={174} y={30} k={.75}/><Lantern x={484} y={46}/>
    {Array.from({length:16},(_,i)=><path key={i} className="falling-petal" fill={i%2?"#ffc1b1":"#ff776d"} d="M-5 1Q-1 -6 6 -2Q3 4 -5 1Z"
      style={{translate:(i*67%530)+"px "+(i*47%210)+"px",animationDelay:-i*.86+"s",animationDuration:6+i%3+"s"}}/>)}
  </>;
}

function City({id}:{id:string}){
  return <>
    <defs>
      <pattern width="11" height="14" patternUnits="userSpaceOnUse" id={id+"windows"}><rect x="1" width="5" height="8" rx="1" fill="#79caff" opacity=".65"/></pattern>
      <linearGradient id={id+"planet"} x2=".4" y2="1"><stop stopColor="#c2fcff"/><stop offset=".43" stopColor="#59cbc9"/><stop offset="1" stopColor="#6355b6"/></linearGradient>
    </defs>
    <g transform="rotate(-19 369 81)">
      <ellipse cx="369" cy="81" rx="106" ry="18" stroke="#ffa7c6" strokeWidth="8" fill="none"/>
      <circle cx="369" cy="81" r="55" fill={"url(#"+id+"planet)"}/>
      <path d="M325 54Q366 36 413 54M322 64Q368 46 416 64" stroke="#e2ffc9" strokeWidth="3" opacity=".38" fill="none"/>
      <path d="M263 81a106 18 0 0 0 212 0" fill="none" stroke="#ffd3ac" strokeWidth="8"/>
      <path d="M249 81a120 24 0 0 0 240 0" fill="none" stroke="#98f8ff" strokeWidth="2"/>
    </g>
    <path d="M0 110H94V78H132V121H160V72H202V89H225V52H231V82H241V122H308V99H332V131H379V105H410V120H433V73H490V33H540V240H0Z" fill="#643786" opacity=".78"/>
    {Array.from({length:15},(_,i)=>{
      const h=[122,94,150,181,117,69,150,99,147,153,142,113,98,51,88][i];
      return <g key={i} transform={"translate("+i*37+" "+h+")"}>
        <path d="M0 0H28L36 12V162H0Z" fill={i%3===2?"#222052":"#302760"}/>
        <path d="M28 0V110" stroke={i%2?"#F76BC2":"#59e2ff"} strokeWidth="3"/>
        <rect x="3" y="7" width="19" height="97" fill={"url(#"+id+"windows)"}/>
        <path d="M-3 0H28M8 -21V-1" stroke="#191939" strokeWidth="2"/>
        <circle cx="8" cy="-21" r="2.2" fill="#ff8576"/>
      </g>;
    })}
    <path d="M0 208Q180 123 540 177" stroke="#131936" strokeWidth="22" fill="none"/>
    <path d="M0 206Q180 121 540 175" stroke="#895ac0" strokeWidth="3" fill="none"/>
    <path d="M0 210Q180 125 540 179" stroke="#69f4ff" strokeWidth="2" fill="none"/>
    <g className="sky-shuttle">
      <path d="M215 106H290L279 101L245 98 228 91H222L231 102Z" fill="#292457"/>
      <path d="M221 106H289M249 100H274" stroke="#e6fbff" strokeWidth="2"/>
      <path d="M150 107H229" stroke="#80f6ff" strokeWidth="3"/>
      <path d="M127 111H208" stroke="#ff88ca"/>
    </g>
    <path d="M0 179H85L113 143H144V181L344 198L400 173H490V144H540V252H0Z" fill="#151835"/>
    <path d="M0 184H94L122 152H135M430 182H498V154H540" stroke="#ff598a" strokeWidth="4" fill="none"/>
  </>;
}

function Lake({id}:{id:string}){
  return <>
    <defs>
      <linearGradient id={id+"veil"} x2="0" y2="1"><stop stopColor="#45facc" stopOpacity="0"/><stop offset="1" stopColor="#a8ffdf"/></linearGradient>
      <path id={id+"pine"} d="M0 0L-10 27L-6 25L-16 47L-10 44L-21 64L0 60L21 64L10 44L16 47L6 25L10 27Z"/>
    </defs>
    <g className="lake-veil" fill={"url(#"+id+"veil)"}>
      <path d="M-110 -85H620V52Q475 117 321 54T-110 85Z" opacity=".34"/>
      <path d="M-100 -90H620V14Q460 66 305 32T-100 124Z" opacity=".58"/>
    </g>
    <circle cx="373" cy="83" r="57" fill="#bbffff" opacity=".1"/>
    <circle cx="373" cy="83" r="42" fill="#fff9dc"/>
    <path fill="#568ca8" d="M0 87L143 117L184 65L215 111L258 89L289 114L332 69L370 104L388 99L442 133L510 84L540 95V194H0Z"/>
    <path fill="#c3f3ec" d="M140 121L184 65L208 103L185 92L181 109L176 95ZM281 122L332 69L377 110L347 97L353 112L325 92L314 110L310 104Z"/>
    <path fill="#185072" d="M0 133L127 96L207 152L253 110L352 158L392 136L456 149L507 110L540 125V191H0Z"/>
    <rect y="162" width="540" height="90" fill="#398899"/>
    <path d="M349 162H401L425 207H332Z" fill="#87d6ca" opacity=".65"/>
    <path className="lake-glints" d="M342 166H392M364 172H415M329 178H382M357 188H404M308 202H388" stroke="#e8ffd7" strokeWidth="3"/>
    <path fill="#123556" d="M0 137L184 157L310 194L0 242ZM540 129L473 156L395 164L541 183Z"/>
    {[0,23,63,91,123,148,181,448,476,499,519,541].map((x,i)=>
      <use key={i} href={"#"+id+"pine"} transform={"translate("+x+" "+(x<200?40+x*.47:117-(x-448)*1.12)+") scale("+(x<200?2-x*.007:.76+(x-448)*.017)+")"} fill={i%2?"#103653":"#0a2948"}/>)}
    <g transform="translate(420 131)">
      <path d="M0 26V0L18 -14L37 0V26Z" fill="#263154"/>
      <path d="M-8 3L18 -19L44 3" stroke="#dbffff" strokeWidth="6" fill="none"/>
      <path d="M9 12H28" stroke="#ffbb68" strokeWidth="10" strokeDasharray="5 2"/>
    </g>
    <path fill="#0b223b" d="M0 190L287 222L440 202L540 149V252H0Z"/>
  </>;
}

export const StageArt=memo(function StageArt({venue,still=false}:{venue:number;still?:boolean}){
  const id="stage"+useId().replace(/:/g,"");
  const ref=useRef<SVGSVGElement>(null);
  useEffect(()=>{
    const node=ref.current;
    if(!node || still || typeof IntersectionObserver==="undefined")return;
    const observer=new IntersectionObserver(([entry])=>node.classList.toggle("stage-sleep",!entry.isIntersecting));
    observer.observe(node);
    return ()=>observer.disconnect();
  },[still]);
  return <svg ref={ref} className={"stage-art"+(still?" stage-still":"")} aria-hidden viewBox="0 0 540 252" preserveAspectRatio="xMidYMid slice">
    <defs><linearGradient x2="0" y2="1" id={id}>
      {skies[venue].map((c,i)=><stop key={c} offset={i/3} stopColor={c}/>)}
    </linearGradient></defs>
    <rect width="540" height="252" fill={"url(#"+id+")"}/>
    {venue!==0&&<g fill="#fdffff" className="sky-stars">
      {Array.from({length:43},(_,i)=><circle key={i} cx={(i*109)%529+4} cy={(i*i*3)%117+2} r={i%5?.85:1.65}/>)}
    </g>}
    {venue===1?<City id={id}/>:venue===2?<Lake id={id}/>:<Ridge/>}
  </svg>;
});
