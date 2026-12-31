import { Medal } from "../../shared/BadgeArt";
import { TIER_COLOR, type TrophyDef } from "./progress";

const athletes = { dumbbell: 0, flame: 1, swords: 2, medal: 3 };

export default function TrophyIcon({ def, locked, size = 56 }: {
  def: Pick<TrophyDef, "icon" | "tier">; locked?: boolean; size?: number;
}) {
  return <Medal size={size} look={{ variant:athletes[def.icon], color:TIER_COLOR[def.tier], stars:["bronze","silver","gold","diamond"].indexOf(def.tier)+1 }} locked={locked}/>;
}
