import React, { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Pencil, Play, Trash2 } from "lucide-react";
import type { Workout } from "../../types";
import { SPRING_SNAP, SPRING_WEIGHTED, staggerChild } from "../../design/motion";
import { pluralize } from "../../design/format";

import coverMorning from "../../assets/coaches/coach-beast-male.jpg";
import coverCore from "../../assets/coaches/coach-core-male.jpg";
import coverLower from "../../assets/coaches/coach-lower-male.jpg";
import coverUpper from "../../assets/coaches/coach-upper-male.jpg";
import coverCardio from "../../assets/coaches/coach-cardio-male.jpg";
import coverFlex from "../../assets/coaches/coach-mobility-male.jpg";
import coverAiWorkout from "../../assets/ui/gym-hero-dashboard.jpg";

interface WorkoutCardProps {
  workout: Workout;
  onSelect: (workout: Workout) => void;
  onDelete?: (id: string) => void;
  onEdit?: (workout: Workout) => void;
  /** Compact variant for dense rails and the desktop sidebar. */
  dense?: boolean;
}

/**
 * Each curated routine is fronted by its coach's photo and name — kept as
 * the single source of truth for that pairing, since the Dashboard's
 * coach filter is derived from this map rather than from a second roster
 * that could drift out of sync with it.
 */
export const CURATED_COACH_MEDIA: Record<
  string,
  { photo: string; coach: string }
> = {
  curated_1: { photo: coverMorning, coach: "Coach Sam" },
  curated_2: { photo: coverCore, coach: "Coach Marcus" },
  curated_3: { photo: coverLower, coach: "Coach Ryan" },
  curated_4: { photo: coverUpper, coach: "Coach Theo" },
  curated_5: { photo: coverCardio, coach: "Coach Devon" },
  curated_6: { photo: coverFlex, coach: "Coach David" },
};

function resolveCoverPhoto(workout: Workout) {
  if (CURATED_COACH_MEDIA[workout.id]) {
    return CURATED_COACH_MEDIA[workout.id];
  }
  const area = (workout.targetArea || "").toLowerCase();
  if (area.includes("core") || area.includes("abs")) {
    return { photo: coverCore, coach: "Coach Marcus" };
  }
  if (area.includes("lower")) {
    return { photo: coverLower, coach: "Coach Ryan" };
  }
  if (area.includes("upper")) {
    return { photo: coverUpper, coach: "Coach Theo" };
  }
  if (area.includes("cardio")) {
    return { photo: coverCardio, coach: "Coach Devon" };
  }
  if (area.includes("flex")) {
    return { photo: coverFlex, coach: "Coach David" };
  }
  return { photo: coverAiWorkout, coach: "Apex Coach" };
}

/**
 * Workout card.
 *
 * Built as one large hit target rather than a card containing a small
 * "Start" link. The previous version put the only tap target in the
 * bottom-right corner — the hardest spot to reach one-handed and a
 * ~40×80px target inside a ~340×320px card that otherwise looks
 * pressable. Here the whole card starts the workout and delete is the
 * only secondary control, which is also why it is the only thing that
 * stops event propagation.
 *
 * The photo is over-sized and translated against the pointer, so the art
 * parallaxes inside its frame while the card tilts toward the cursor —
 * depth from two layers moving at different rates, rather than a scale
 * transform pretending to be depth.
 */
function WorkoutCardComponent({
  workout,
  onSelect,
  onDelete,
  onEdit,
  dense = false,
}: WorkoutCardProps) {
  const reduced = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const isCurated = workout.id.startsWith("curated_");
  const media = resolveCoverPhoto(workout);
  const primaryEquip = workout.equipmentNeeded[0] || "Bodyweight";

  return (
    <motion.article
      variants={staggerChild}
      onPointerLeave={() => setHovered(false)}
      onPointerEnter={() => setHovered(true)}
      className="group relative"
    >
      <motion.button
        type="button"
        onClick={() => onSelect(workout)}
        transition={SPRING_WEIGHTED}
        aria-label={`Start ${workout.workoutTitle}`}
        className="block w-full cursor-pointer overflow-hidden rounded-2xl border border-line bg-carbon text-left transition-colors hover:border-line-strong active:scale-[0.98]"
      >
        <div
          className={`relative w-full shrink-0 overflow-hidden bg-graphite ${
            dense ? "h-28" : "aspect-[16/9]"
          }`}
        >
          <motion.img
            src={media.photo}
            alt=""
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover object-[center_20%]"
            initial={false}
            animate={{ scale: !reduced && hovered ? 1.03 : 1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent" />
        </div>

        <div className="flex items-center justify-between gap-3 p-4">
          <div className="min-w-0 flex-1">
            <h3 className="line-clamp-2 text-sm font-bold leading-snug tracking-tight text-ink sm:text-base">
              {workout.workoutTitle}
            </h3>
            <p className="font-numeric mt-1 truncate text-xs font-medium text-ink-2 tabular-nums">
              {workout.totalDurationMinutes} min · {pluralize(workout.exercises.length, "move")} · {primaryEquip}
            </p>
          </div>

          <motion.span
            aria-hidden
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-volt text-void"
            animate={{ scale: hovered ? 1.04 : 1 }}
            transition={SPRING_SNAP}
          >
            <Play className="h-4 w-4 translate-x-px fill-current" strokeWidth={1.5} />
          </motion.span>
        </div>
      </motion.button>
      {!isCurated && (onEdit || onDelete) && (
        <div className="absolute right-2.5 top-2.5 z-20 flex items-center gap-1.5">
          {onEdit && (
            <button
              type="button"
              aria-label={`Edit ${workout.workoutTitle}`}
              onClick={(e) => {
                e.stopPropagation();
                onEdit(workout);
              }}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-line bg-void/85 text-ink-2 shadow-sm transition hover:text-ink active:scale-95"
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              aria-label={`Delete ${workout.workoutTitle}`}
              onClick={(e) => {
                e.stopPropagation();
                onDelete(workout.id);
              }}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-line bg-void/85 text-ink-2 shadow-sm transition hover:text-ember active:scale-95"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          )}
        </div>
      )}
    </motion.article>
  );
}

const WorkoutCard = React.memo(WorkoutCardComponent);
export default WorkoutCard;
