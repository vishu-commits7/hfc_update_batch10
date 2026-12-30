import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Droplets, Minus, Plus, CheckCircle2 } from "lucide-react";
import {
  DAILY_WATER_GLASS_GOAL,
  WATER_CHANGED_EVENT,
  getTodayWaterGlasses,
  logWaterGlass,
} from "../progress/wellness";
import { celebrateFeedback, tapFeedback } from "../../core/haptics";
import { SPRING_SNAP } from "../../design/motion";

const DAILY_GLASS_GOAL = DAILY_WATER_GLASS_GOAL;

/**
 * Compact 1-tap hydration tracker for the Dashboard.
 * Reads/writes the shared `kinetic_water_intake` key and listens to updates
 * so counts stay in sync across the app.
 */
export default function HydrationTrackerCard() {
  const [glasses, setGlasses] = useState<number>(() => getTodayWaterGlasses());

  useEffect(() => {
    const onSync = () => setGlasses(getTodayWaterGlasses());
    window.addEventListener(WATER_CHANGED_EVENT, onSync);
    return () => window.removeEventListener(WATER_CHANGED_EVENT, onSync);
  }, []);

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
    <div className="flex h-full flex-col justify-between rounded-[24px] border border-line bg-carbon p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold tracking-tight text-ink">
          Hydration
        </span>
        {goalReached ? (
          <CheckCircle2 className="h-4 w-4 text-emerald" strokeWidth={1.5} />
        ) : (
          <Droplets className="h-4 w-4 text-volt" strokeWidth={1.5} />
        )}
      </div>

      <div className="my-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <p className="font-numeric text-2xl font-bold leading-none text-ink tabular-nums">
            {glasses}
            <span className="text-sm font-medium text-ink-3">/{DAILY_GLASS_GOAL}</span>
          </p>
          <span className="font-numeric shrink-0 whitespace-nowrap text-[11px] font-medium text-ink-3 tabular-nums">
            {glasses * 250} ml
          </span>
        </div>
        <div className="mt-2.5 grid grid-cols-8 gap-1" aria-label={`Hydration progress ${pct}%`}>
          {Array.from({ length: DAILY_GLASS_GOAL }).map((_, i) => (
            <div
              key={i}
              className={`h-1.5 rounded-full transition-colors duration-200 ${
                i < glasses ? (goalReached ? "bg-emerald" : "bg-volt") : "border border-ink/20 bg-ink/10"
              }`}
            />
          ))}
        </div>
      </div>

      <div className="flex items-center gap-1.5 pt-1">
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_SNAP}
          disabled={glasses <= 0}
          onClick={() => adjust(-1)}
          aria-label="Remove one glass of water"
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-line bg-graphite text-ink-2 transition hover:text-ink disabled:opacity-35"
        >
          <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
        </motion.button>
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={SPRING_SNAP}
          onClick={() => adjust(1)}
          aria-label="Add one glass of water"
          className={`flex h-11 min-w-0 flex-1 justify-center whitespace-nowrap cursor-pointer items-center gap-1 rounded-xl px-2 text-xs font-semibold transition ${
            goalReached
              ? "border border-emerald/30 bg-emerald/15 text-emerald"
              : "bg-volt/15 text-volt hover:bg-volt/25"
          }`}
        >
          <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
          <span className="font-numeric tabular-nums max-[360px]:hidden">1 cup</span>
        </motion.button>
      </div>
    </div>
  );
}
