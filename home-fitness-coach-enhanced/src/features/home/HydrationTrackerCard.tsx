import { useState } from "react";
import { motion } from "motion/react";
import { Droplets, Minus, Plus, CheckCircle2 } from "lucide-react";
import { getTodayWaterGlasses, logWaterGlass } from "../progress/wellness";
import { celebrateFeedback, tapFeedback } from "../../core/haptics";
import { SPRING_SNAP } from "../../design/motion";

const DAILY_GLASS_GOAL = 8;

/**
 * Compact 1-tap hydration tracker for the Dashboard.
 * Reads/writes the same `kinetic_water_intake` key used by PremiumHub
 * so counts stay in sync across the app.
 */
export default function HydrationTrackerCard() {
  const [glasses, setGlasses] = useState<number>(() => getTodayWaterGlasses());

  const pct = Math.min(100, Math.round((glasses / DAILY_GLASS_GOAL) * 100));
  const goalReached = glasses >= DAILY_GLASS_GOAL;

  const adjust = (delta: number) => {
    const next = logWaterGlass(delta);
    setGlasses(next);
    if (delta > 0 && next === DAILY_GLASS_GOAL) {
      celebrateFeedback();
    } else {
      tapFeedback();
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-800/80 bg-[#12141C] p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
              goalReached
                ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-400"
                : "border-cyan-400/25 bg-cyan-500/10 text-cyan-400"
            }`}
          >
            {goalReached ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <Droplets className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-xs font-extrabold uppercase tracking-wider text-white">
                Hydration
              </p>
              {goalReached && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-400">
                  Goal Hit
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              <span className="font-bold text-white">{glasses}</span> / {DAILY_GLASS_GOAL} glasses
              <span className="text-zinc-500"> · {glasses * 250} ml</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            transition={SPRING_SNAP}
            disabled={glasses <= 0}
            onClick={() => adjust(-1)}
            aria-label="Remove one glass of water"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 transition-colors hover:text-white disabled:opacity-35 cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.92 }}
            transition={SPRING_SNAP}
            onClick={() => adjust(1)}
            aria-label="Add one glass of water"
            className={`flex h-9 items-center gap-1 rounded-xl border px-3 text-xs font-extrabold transition-colors cursor-pointer ${
              goalReached
                ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                : "border-cyan-400/40 bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25"
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            1 Glass
          </motion.button>
        </div>
      </div>

      {/* 8-segment droplet bar */}
      <div className="mt-3 grid grid-cols-8 gap-1.5" aria-label={`Hydration progress ${pct}%`}>
        {Array.from({ length: DAILY_GLASS_GOAL }).map((_, i) => {
          const filled = i < glasses;
          return (
            <div
              key={i}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                filled
                  ? goalReached
                    ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.45)]"
                    : "bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.4)]"
                  : "bg-zinc-800"
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}
