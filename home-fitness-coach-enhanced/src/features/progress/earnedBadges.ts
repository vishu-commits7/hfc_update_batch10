import { ACHIEVEMENTS, achievementProgress } from "./achievements";
import { computeDisciplines, TIER_NAMES } from "./ranks";
import { TROPHY_CATALOG } from "./progress";
import { lookFor } from "./collection";
import type { BadgeLook } from "../../shared/BadgeArt";

export interface BadgeMoment extends BadgeLook { id:string; title:string; tier:string }

// Use the same tiers and artwork as the collection, including shared workout/server IDs.
export function earnedBadges(ids: string[]): BadgeMoment[] {
  const badges: BadgeMoment[] = [];
  for (const id of new Set(ids)) {
    const i = ACHIEVEMENTS.findIndex(a=>a.id===id);
    const j = TROPHY_CATALOG.findIndex(a=>a.id===id);
    const def = ACHIEVEMENTS[i] ?? TROPHY_CATALOG[j];
    if (!def) continue;
    const tier = def.tier ?? "bronze";
    badges.push({id,title:def.title,tier,...lookFor(tier,i>=0?i:j+2)});
  }
  return badges;
}

export function trainingBadges(...args: Parameters<typeof achievementProgress>) {
  const badges = earnedBadges(achievementProgress(...args).filter(row=>row.unlocked).map(row=>row.def.id));
  computeDisciplines(args[1]).forEach(({discipline,tierReached},i)=>{
    if (tierReached < 0) return;
    const tier = TIER_NAMES[tierReached];
    badges.push({id:"training_"+discipline.id,title:discipline.tiers[tierReached],tier,...lookFor(tier,i)});
  });
  return badges;
}
