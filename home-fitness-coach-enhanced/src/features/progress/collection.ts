import { STYLES, styleId, type StyleName } from "../../core/styleRewards";
import type { BadgeLook } from "../../shared/BadgeArt";
import type { WorkoutLog } from "../../types";
import type { AchievementProgress } from "./achievements";
import { TIER_COLOR, TROPHY_CATALOG, type ProgressData } from "./progress";
import { computeDisciplines, TIER_NAMES, type RankState } from "./ranks";

export interface Collectible extends BadgeLook {
  id: string; title: string; description: string; tier: string; earned: boolean;
  progress?: number; detail?: string; group: "Training" | "Discipline" | "Competition" | "Style";
}

export function lookFor(tier: string, variant: number): BadgeLook {
  const key = tier.toLowerCase() === "platinum" ? "diamond" : tier.toLowerCase();
  const stars = ["bronze","silver","gold","diamond"].indexOf(key) + 1;
  return {variant, color: TIER_COLOR[key as keyof typeof TIER_COLOR] ?? "#85e7fd", stars: stars || 1};
}
export function levelLook(state: RankState): BadgeLook {
  return {variant:state.level-1, color:state.rank.color, stars:Math.min(4, 1+Math.floor((state.level-1)/3))};
}

export function collection(rows: AchievementProgress[], logs:WorkoutLog[], server:ProgressData, collected:StyleName[]=[]): Collectible[] {
  const badges: Collectible[] = rows.map(({def, value, target, unit, unlocked}, i) => {
    const tier = def.tier ?? "bronze";
    const earned = unlocked || server.trophies.has(def.id);
    return {
      id:def.id, title:def.title, tier, description:def.description, earned, group:"Training",
      ...lookFor(tier, i), progress:earned ? 1 : value/target,
      detail:earned ? "Achieved" : Math.floor(value).toLocaleString()+" / "+target.toLocaleString()+" "+unit,
    };
  });
  computeDisciplines(logs).forEach(({discipline:d,tierReached,sessions,nextTarget}, i) => {
    const tier = TIER_NAMES[Math.max(0, tierReached)];
    badges.push({
      id:"training_"+d.id, tier, title:tierReached < 0 ? d.label : d.tiers[tierReached], earned:tierReached >= 0,
      description:nextTarget ? "Complete "+nextTarget+" "+d.label+" sessions for "+d.tiers[tierReached+1]+"." : "All three "+d.label+" medals earned.",
      detail:nextTarget ? sessions+" / "+nextTarget+" sessions" : "Highest tier",
      progress:nextTarget ? sessions/nextTarget : 1, ...lookFor(tier,i), group:"Discipline",
    });
  });
  TROPHY_CATALOG.forEach((t,i) => {
    if (badges.some(b=>b.id===t.id)) return;
    const earned = server.trophies.has(t.id);
    const count = t.id.startsWith("arena_") ? (t.id.includes("played") ? server.arenaMatches : server.arenaWins) : undefined;
    const target = Number(t.id.split("_").pop()) || 1;
    badges.push({
      id:t.id, tier:t.tier, title:t.title, description:t.desc, earned, group:"Competition",
      ...lookFor(t.tier, i+2),
      progress:earned ? 1 : count === undefined ? undefined : Math.min(count/target, 1),
      detail:earned ? "Achieved" : count === undefined ? undefined : count >= target ? "Awaiting sync" : count+" / "+target+(t.id.includes("played") ? " matches" : " wins"),
    });
  });
  for (const scene of collected) {
    badges.push({...STYLES[scene], id:styleId(scene), group:"Style",tier:"style",earned:true,
      description:scene+" collectible. The effect has its own timer. This badge stays on this device."});
  }
  return badges;
}
