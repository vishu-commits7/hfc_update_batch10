import { useEffect, useRef, useState } from "react";
import { Check, Clapperboard, Palette } from "lucide-react";
import { SCENES, useBonus, type Scene } from "../core/bonusAccess";
import { RewardCountdown } from "./RewardCountdown";
import { Drawer } from "./ui/Drawer";
import { Medal, palettes, SceneArt, type BadgeLook } from "./BadgeArt";
import { STYLES, isStyle, styleId } from "../core/styleRewards";
import { BadgeFinish } from "./FinishScene";
import { tapFeedback } from "../core/haptics";

export function StyleStudio({look, compact = false}: {look:BadgeLook; compact?:boolean}) {
  const access = useBonus();
  const [preview, setPreview] = useState<Scene | null>(null);
  const [message, setMessage] = useState("");
  const selected = preview ?? access.scene;
  const prize = isStyle(selected) ? STYLES[selected] : null;
  const collected = isStyle(selected) && access.collected.includes(selected);
  const [revealed,setRevealed] = useState(false);
  const current = selected === access.scene && (!prize || collected);
  const unlocked = access.open(selected);
  const confirming = access.deadline>0 && access.busy===selected && !unlocked;
  const waiting = !unlocked && (access.waiting || access.adState === "loading");
  const visible = useRef(false);
  const visit = useRef(0);
  useEffect(() => () => { visible.current = false; }, []);
  function close() {
    visit.current++;
    visible.current = false;
    setRevealed(false);
    setPreview(null);
    setMessage("");
  }
  async function apply() {
    const token=visit.current;
    setMessage("");
    const error = await access.redeem(selected, () => visible.current && token===visit.current);
    if (!visible.current || token!==visit.current) return;
    if (error) { setMessage(error); return; }
    void tapFeedback();
    access.equip(selected);
    if (prize && !collected) {setRevealed(true); setMessage("");}
    else close();
  }

  return <>
    <button type="button" aria-label="Open effect studio" onClick={() => { visible.current = true; setPreview(SCENES.find(s=>s===access.busy) ?? access.scene); }}
      className={compact ? "flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-graphite px-3 text-xs font-bold text-ink" :
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/25 bg-black/25 px-4 text-xs font-bold text-white"}>
      <Palette size={16}/>Effects
    </button>
    <Drawer title={revealed?"Badge unlocked":"Effect studio"} subtitle={revealed?"Added to your trophy room":"Your profile, level-ups and Arena"} open={preview !== null} onClose={close}>
      {revealed && prize && isStyle(selected) ? <div className="space-y-3 pb-3 text-center">
        <BadgeFinish look={prize}/>
        <h3 className="text-2xl font-black">{prize.title}</h3>
        <p className="text-sm text-ink-2">{access.saveFailed ? "Badge unlocked · Device storage full" : "Badge saved on this device"} · {selected} equipped{access.free?"":" for 24h"}</p>
        <button className="min-h-12 w-full rounded-2xl bg-volt font-bold text-void" onClick={()=>{if(isStyle(selected))access.setPin(styleId(selected));close();}}>Pin to profile</button>
        <button onClick={close} className="min-h-11 w-full font-semibold">Done</button>
      </div> : <div className="space-y-4 pb-3">
        <div className="keep-dark relative isolate grid h-[clamp(153px,27dvh,260px)] place-items-center overflow-hidden rounded-3xl">
          <SceneArt scene={selected}/>
          <span key={selected} className="badge-reveal"><Medal look={prize ?? look} size={138}/></span>
          <span className="absolute left-3 top-3 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-semibold text-white">{current ? "Equipped" : "Preview"}</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {SCENES.map(s=><button type="button" key={s} aria-pressed={s===selected} disabled={!!access.busy}
            onClick={()=>{setPreview(s); setMessage("");}} className={`flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border text-[11px] font-bold ${s===selected ? "border-ink bg-graphite text-ink" : "border-line text-ink-2"}`}>
            <span className="grid h-8 w-8 place-items-center rounded-full text-[#0b1532]" style={{background:"linear-gradient(135deg,"+palettes[s][0]+","+palettes[s][1]+")"}}>
              {s===access.scene && <Check size={15} strokeWidth={3}/>}
            </span>{s}
          </button>)}
        </div>
        {prize && <div className="text-center">
          <p className="font-display text-xl font-bold">{prize.title}</p>
          <p className="mt-1 text-xs text-ink-2">{collected?"Badge collected · Yours to keep":"Collect this style badge on this device"}</p>
        </div>}
        {confirming ?
          <RewardCountdown deadline={access.deadline}/> :
          <p className="text-center text-sm text-ink-2" role="status">{message || (!unlocked ? selected + " effect lasts 24 hours." :
          access.free || selected === "Classic" ? "Included · Use any time" : "Available until " + new Date(access.until[selected]).toLocaleString([], {weekday:"short",hour:"numeric",minute:"2-digit"}))}</p>}
        {!confirming && <button type="button" disabled={!!access.busy || waiting || current} onClick={() => void apply()}
          className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-volt px-2 text-sm font-bold text-void disabled:opacity-65">
          {!unlocked && <Clapperboard size={17}/>}
          {current ? "Equipped" : access.busy ? access.deadline ? "Checking reward…" : "Waiting for ad…" : waiting ? "Loading…" : unlocked ? "Equip " + selected : collected ? "Watch 1 ad · Equip for 24h" : "Watch 1 ad · Badge + 24h effect"}
        </button>}
        <button type="button" onClick={close} className="min-h-11 w-full text-sm font-semibold text-ink-2">{access.busy ? "Close" : current ? "Done" : "Maybe later"}</button>
      </div>}
    </Drawer>
  </>;
}
