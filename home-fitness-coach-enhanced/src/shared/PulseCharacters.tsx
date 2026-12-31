import { useBonus } from "../core/bonusAccess";
import { SceneArt } from "./SceneArt";
import { useId } from "react";
import { LockKeyhole } from "lucide-react";
import "./pulseCharacters.css";

const colors = [
  ["#38e1e0", "#1882c5", "#a2ffcf"],
  ["#ffaf51", "#ed513b", "#ffea8e"],
  ["#d5baff", "#8357df", "#9bf2ff"],
  ["#daff81", "#40bb86", "#fff2ad"],
  ["#ff99bb", "#de4463", "#ffe39b"],
];
const ink = "#0f1935";

// Each athlete is drawn facing right. Mirror only the challenger, keeping the scoreboard readable.
export function Fighter({ variant = 0, rival = false }: {variant?: number; rival?: boolean}) {
  const id = useId().replace(/:/g, "");
  const style = variant % colors.length;
  const [light, mid, trim] = colors[style];
  const tiger = style === 1;
  const rabbit = style === 2 || style === 4;
  const bear = style === 3;
  const coat = "url(#coat" + id + ")";
  return <svg viewBox="0 0 160 160" aria-hidden className={rival ? "pulse-fighter rival" : "pulse-fighter"}>
    <defs>
      <linearGradient id={"coat" + id} x1="0" y1="0" x2=".3" y2="1">
        <stop stopColor={light}/><stop offset="1" stopColor={mid}/>
      </linearGradient>
    </defs>
    <ellipse cx="80" cy="145" rx="50" ry="6" fill={ink} opacity=".46"/>
    <g fill={ink} stroke={ink} strokeWidth="3.3" strokeLinejoin="round" strokeLinecap="round">
      <path d="M67 110 44 135 60 138 84 117 103 138 119 135 97 105Z"/>
      <path fill={coat} d="M41 129Q55 128 64 139L61 145H30Q28 133 41 129ZM100 132Q108 125 119 131L132 140Q133 146 128 146H97Z"/>
      <path stroke="white" strokeWidth="2.8" d="M34 141h25m42 0h26"/>
      <g className="fighter-bounce">
        <g className="fighter-tail">
          {rabbit || bear ? (
            <circle cx="44" cy="111" r="14" fill={rabbit ? "#fff5dc" : mid}/>
          ) : tiger ? (
            <>
              <path fill="none" strokeWidth="14" d="M60 116Q17 130 19 93"/>
              <path fill="none" stroke={light} strokeWidth="8" d="M60 116Q17 130 19 93"/>
              <path strokeWidth="5" d="m16 103 7-2m0 14 5-5m7 11 3-7"/>
            </>
          ) : (
            <>
              <path fill={coat} d="M63 107Q38 116 24 85L14 98 11 90Q5 134 61 121Z"/>
              <path fill="#fff5dc" strokeWidth="1.6" d="M24 85 14 98 11 90Q7 109 22 118L24 109 31 111 29 103 37 102Q30 97 24 85Z"/>
            </>
          )}
        </g>
        <path fill={coat} d="M62 83Q79 77 96 85L105 114Q81 128 51 115Z"/>
        <path d="M65 87Q78 98 93 86L99 106 62 107Z" fill={ink}/>
        <path fill={trim} stroke="none" d="M84 89 72 102H79L76 112 90 97H83Z"/>
        <path stroke={trim} strokeWidth="3" d="M56 112q24 7 45-1"/>
        <g className="fighter-glove">
          <path fill={mid} d="m96 92 24-21 10 15-27 22Z"/>
          <path fill={trim} d="m106 81 7-5 17 15-9 8Z"/>
          <path fill={coat} d="M115 80Q109 65 123 60L140 59Q152 60 151 72L148 80Q146 90 128 89L119 84Z"/>
          <path fill="none" stroke="#fff" d="M125 66q7-3 15-2" opacity=".8"/>
          <path d="M128 83q-1-11-12-6" fill={mid}/>
        </g>
        <path className="fighter-band" fill={trim} d="M54 56Q33 43 9 55L20 57 12 65 50 61 17 72 36 77Z"/>
        <g className="fighter-head">
          {rabbit ? (
            <>
              <path fill={coat} d="M51 43C0 1 41-12 67 32L85 31C91-11 125-5 105 39Q135 78 101 89Q43 103 36 70Q34 55 51 43Z"/>
              <path fill="none" stroke={trim} strokeWidth="7" d="M40 15 58 35M101 12 95 31"/>
            </>
          ) : tiger || bear ? (
            <>
              {[48,107].map(cx => (
                <g key={cx}>
                  <circle cx={cx} cy="32" r={bear ? 21 : 17} fill={bear ? ink : mid}/>
                  <circle cx={cx} cy="32" r="10" fill={bear ? trim : ink}/>
                </g>
              ))}
              <path fill={bear ? "#fff7e5" : coat} d="M35 56Q43 20 84 24Q119 23 122 62Q128 92 83 93Q33 96 35 56Z"/>
              {tiger && <path stroke="none" d="m57 29 10-3-1 17Zm16-5h13l-6 21Zm21 2 10 3-12 12ZM35 58l19 5-20 4ZM35 71l16 1-12 7Zm86-19-8 5 9 1Z"/>}
            </>
          ) : (
            <>
              <path fill={coat} d="M41 59 37 19Q38 14 44 17L69 33Q77 29 88 31L111 13Q116 9 117 18L115 52Q127 74 107 86Q90 99 58 88L36 78 42 75 31 68Z"/>
              <path fill={ink} stroke="none" d="M46 28 49 48 61 39ZM109 25 95 37 109 42Z"/>
            </>
          )}
          <path fill="#fff7e5" stroke="none" d="M43 65Q48 86 87 90Q114 89 118 70L105 72 93 65 75 73Z"/>
          {bear && <path d="M55 58Q64 45 80 63Q86 74 62 79Q51 77 55 58ZM98 63Q115 44 117 60Q121 74 108 75Q94 73 98 63Z"/>}
          <path fill={trim} d="M38 47Q72 53 116 42L118 51Q80 62 37 56Z"/>
          <path fill={ink} strokeWidth="1.6" d="m74 51 7-10 8 8-6 10Z"/>
          <path fill={trim} stroke="none" d="m78 51 4-6 3 4-3 6Z"/>
          <g className="fighter-eyes" fill={ink} strokeWidth="2">
            <path d="M60 59Q74 62 83 67Q77 77 67 72Z M99 65 113 57 110 68Q106 74 100 70Z"/>
            <path stroke="#fff" d="m76 67 1 2m30-6 1 2"/>
          </g>
          <path fill={ink} strokeWidth="1.5" d="m87 71 9-1-4 5Z"/>
          <path strokeWidth="2.2" d="M84 78q7 6 15-2" fill="none"/>
          <path strokeWidth="3" stroke={mid} d="m58 71 5 4m-11-7 5 4"/>
        </g>
        <path fill={mid} d="m50 89 14 14-5 10Q35 117 34 101Z"/>
        <path fill={trim} d="m43 98 11 12 11-9-12-13Z"/>
        <path fill={coat} d="M42 78Q45 70 56 72L71 78Q81 85 74 96L63 105Q47 107 37 95Z"/>
        <path stroke="#fff" d="M45 84q2-8 12-6" opacity=".78" fill="none"/>
        <path d="M63 99q-5-12 11-11" fill={mid}/>
      </g>
    </g>
  </svg>;
}

export function Prize({variant = 0, color = "#ffcd64", locked = false, size = 66}: {
  variant?: number; color?: string; locked?: boolean; size?: number;
}) {
  return (
    <span aria-hidden className={"pulse-prize" + (locked ? " locked" : "")} style={{width:size,height:size}}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        <path d="m25 65-9 30 15-5 9 9 10-30 10 30 9-9 15 5-9-30" fill={color} stroke={ink} strokeWidth="2"/>
        <path d="M50 3 85 15 93 48Q90 77 50 93Q10 77 7 48L15 15Z" fill={ink} stroke={color} strokeWidth="5"/>
        <path d="m50 11 29 10 7 27Q83 70 50 85Q17 70 14 48L21 21Z" fill={color} opacity=".3"/>
        <path d="m25 22 25-8 25 8" stroke="white" strokeWidth="2" opacity=".6" fill="none"/>
      </svg>
      <Fighter variant={variant}/>
      {locked ? <span className="absolute right-0 bottom-0 grid size-[36%] place-items-center rounded-full bg-ink text-void"><LockKeyhole size="62%"/></span>
        : <svg className="prize-star" viewBox="0 0 24 24"><path d="M12 0Q13 10 24 12Q13 14 12 24Q11 14 0 12Q11 10 12 0" fill="#fff4af" stroke="#f7b545"/></svg>}
    </span>
  );
}

export function DuelScene({ searching }: {searching: boolean}) {
  const {scene} = useBonus();
  return <div className={"duel-scene" + (searching ? " searching" : "")} aria-hidden>
    <svg viewBox="0 0 360 144" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
      <path fill="#0e3869" d="M0 0h201l-46 144H0Z"/>
      <path fill="#662532" d="M205 0h155v144H159Z"/>
      <g fill="none" strokeWidth="2" opacity=".45">
        <path stroke="#45edff" d="M0 27h78l33 26h33M0 12h72l24 19M0 80h125M0 86h95M0 115h160M24 144l70-39M96 144l44-39"/>
        <path stroke="#ff9976" d="M360 27h-78l-33 26h-33M360 12h-72l-24 19M360 80H235M360 86h-95M360 115H200M336 144l-70-39M264 144l-44-39"/>
      </g>
      <path d="M215-4 166 60l33-6-54 96 29-74-31 5Z" fill="#ffe692"/>
    </svg>
    {scene !== "Classic" && <SceneArt scene={scene}/>}
    <Fighter/><span className="duel-vs">VS</span><Fighter variant={1} rival/>
  </div>;
}
