import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";

function load(name, deps = {}) {
  const url = new URL("../src/features/progress/" + name + ".ts", import.meta.url);
  const { code } = transformSync(readFileSync(url,"utf8"), {loader:"ts",format:"cjs"});
  const module = {exports:{}};
  runInNewContext(code, {module,require:id=>deps[id]});
  return module.exports;
}
const ranks = load("ranks");
const { achievementProgress, computeUnlockedAchievements } = load("achievements");
const empty = {totalWorkouts:0,totalMinutes:0,streakDays:0,totalCaloriesBurned:0};
const rows = achievementProgress(empty,[],[],0);
assert.equal(new Set(rows.map(b=>b.def.id)).size, rows.length);
for(const row of rows) {
  assert(!row.unlocked);
  assert(row.target>0 && Number.isFinite(row.value));
}
const logs = Array.from({length:5}, (_,i)=>({
  completedAt:new Date(2026,0,i===0 ? 3 : 4,i===0 ? 6 : 22).toISOString(),
  workoutTitle:"Upper Body",feeling:"Energetic",
}));
const moves = [{ exercises:["squat","SQUAT","plank","lunge","dip","push-up"].map(exerciseName=>({exerciseName})) }];
const won = computeUnlockedAchievements({...empty, totalWorkouts:5,streakDays:7},logs,moves,5);
for(const id of ["favorites_5","explorer_5","weekend_warrior","feeling_energetic_5","early_bird","night_owl","streak_7","workouts_5"]) assert(won.has(id),id);
assert(!won.has("workouts_10") && !won.has("favorites_10"));
const disciplines = ranks.computeDisciplines(logs);
assert.equal(disciplines[0].tierReached,0);
assert.equal(disciplines[0].nextTarget,10);
const {collection} = load("collection",{
  "./ranks":ranks,
  "./progress":{ TIER_COLOR:{},TROPHY_CATALOG:[{id:"first_workout",tier:"bronze"},{id:"arena_first_win",tier:"bronze"}] }
});
const server = {arenaWins:1, trophies:new Map([["first_workout",1],["arena_first_win",1]])};
const list = collection(rows,logs,server);
assert.equal(new Set(list.map(b=>b.id)).size,list.length);
assert(list.find(b=>b.id==="first_workout").earned);
assert(list.find(b=>b.id==="arena_first_win").earned);
for(let level=1;level<=60;level++){
  const floor=90*(level-1)**2, target=90*level**2;
  const a = ranks.computeRank(floor), b = ranks.computeRank(target-1);
  assert.equal(a.level,level);
  assert.equal(a.levelProgress,0);
  assert.equal(b.xpToNextLevel,1);
  assert.equal(b.level,level);
  assert(b.levelProgress < 1 && b.levelProgress > 0);
}
console.log("Badge counts, eligibility, duplicate prevention, disciplines and 60 level boundaries passed.");
