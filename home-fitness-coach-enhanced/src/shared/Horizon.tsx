import { memo, useId } from "react";
import type { Song } from "../core/soundtrack";

// Dawn, alpine daylight and moonlight. SVG keeps album thumbnails and the
// wide workout cover crisp at any pixel density, without remote image loads.
const palettes = {
  warm: ["#837ab6", "#f1a28f", "#ffe4a5", "#fff4ce", "#c57978", "#925474", "#523b67", "#2c284c"],
  move: ["#22639d", "#6cc5c3", "#ffdb99", "#fff6d2", "#5d9eaa", "#377b92", "#165472", "#0b344f"],
  rest: ["#162449", "#5561a1", "#ca9cce", "#fff4ef", "#6c65a7", "#474781", "#343561", "#151d40"],
};

export const Horizon = memo(function Horizon({ phase, wide = false }: { phase: Song["phase"]; wide?: boolean }) {
  const id = useId().replace(/:/g, "");
  const [sky, middle, low, light, far, ridge, near, ink] = palettes[phase];
  const x = wide ? 455 : 325;
  const y = phase === "rest" ? 84 : 112;
  return (
    <svg aria-hidden="true" className="absolute inset-0 h-full w-full" viewBox="0 0 600 320" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={id+"sky"} x2="0" y2="1">
          <stop stopColor={sky}/><stop offset=".44" stopColor={middle}/><stop offset=".63" stopColor={low}/>
          <stop offset="1" stopColor={near}/>
        </linearGradient>
        <radialGradient id={id+"sun"}>
          <stop stopColor={light} stopOpacity=".65"/><stop offset="1" stopColor={light} stopOpacity="0"/>
        </radialGradient>
      </defs>
      <rect width="600" height="320" fill={"url(#"+id+"sky)"}/>
      <circle cx={x} cy={y} r="139" fill={"url(#"+id+"sun)"}/>
      <circle cx={x} cy={y} r={phase === "rest" ? 29 : 44} fill={light}/>
      {phase === "rest" ? Array.from({ length: 42 }, (_, i) =>
        <circle key={i} cx={(i * 83) % 600} cy={(i*i*23) % 140} r={i%3 ? 1 : 1.7} fill={light} opacity=".75"/>
      ) : <g fill={light} opacity=".42">
        <path d="M128 72Q180 66 198 66Q212 54 239 66L339 72Z M399 124L477 118L523 123Z M12 109L137 104L187 109Z"/>
        <path d="M403 68L527 63L602 67Z"/>
      </g>}
      <g transform={phase === "warm" ? "translate(600 0) scale(-1 1)" : undefined}>
        <path fill={far} d="M0 196V130L69 105L132 151L201 122L225 128L270 104L326 148L358 140L392 161L441 147L472 151L540 107L600 148V196Z"/>
        <path fill={light} opacity=".45" d="M232 124L270 104L298 126L270 115L264 123L258 118Z M507 129L540 107L565 124L542 118L536 122L531 118Z"/>
        <path fill={ridge} d="M0 196V70L76 129L135 148L171 163L220 150L254 165L306 177L343 171L370 182L411 175L458 181L551 151L600 125V196Z"/>
        <path fill={near} d="M0 202V124L66 150L125 154L190 178L236 183L289 201Z M600 202V94L547 133L531 149L481 174L412 191L390 202Z"/>
      </g>
      <g fill={light} opacity=".7">
        {Array.from({length: 16}, (_,i) => <rect key={i} x={x-21+Math.sin(i*4)*17} y={203+i*4.8} width={10+(i*23)%51} height="1.5" rx="1"/>)}
      </g>
      <path fill={ink} d="M0 179Q68 194 137 226L236 247L121 252L303 293Q364 275 432 265L396 261L459 245Q547 212 600 194V320H0Z"/>
      <g fill={ink}>
        {[12,28,45,57,71,97,134,155,505,523,541,552,573,588].map(n =>
          <path key={n} transform={"translate("+n+" "+(n<300?196+n*.36:206+(600-n)*.42)+") scale("+(0.42+(n%12)*.065)+")"} d="M-2 4V-6H-18L-9-23H-15L-6-39H-11L0-68L11-39H6L15-23H9L18-6H2V4Z"/>
        )}
      </g>
      <path d="M367 92q7 -3 13 4q4 -8 13 -8 M400 80q5 -1 8 3q4 -6 10 -6 M382 73q4 -1 6 2q2 -4 7 -4" stroke={ink} strokeWidth="2" strokeLinecap="round" fill="none"/>
    </svg>
  );
});
