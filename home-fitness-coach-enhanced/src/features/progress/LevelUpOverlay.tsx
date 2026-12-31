import { useBackClose } from "../../core/backStack";
import { useEffect } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { Sparkles, Share2, Loader2, Snowflake, CheckCircle2, Flame } from "lucide-react";
import OverlayPortal from "../../shared/ui/OverlayPortal";
import { Medal, SceneArt } from "../../shared/BadgeArt";
import { useBonus } from "../../core/bonusAccess";
import { computeRank } from "./ranks";
import { levelLook } from "./collection";
import { BadgeMoments } from "./BadgeMoments";
import { earnedBadges, type BadgeMoment } from "./earnedBadges";
import TrophyIcon from "./TrophyIcon";
import { celebrateFeedback } from "../../core/haptics";
import { cardLink, levelCard, renderFlexCard, shareFlexCard } from "./flexCard";
import { getShowNameOnCards } from "../../core/shareLink";
import { useMyIdentity } from "../social/useSocial";
import type { RewardResult } from "./progress";

/** Full-screen reward moment: level up, new rank and any trophies just earned. */
export default function LevelUpOverlay({ reward, local = [], onClose }: { reward: RewardResult; local?: BadgeMoment[]; onClose: () => void }) {
  useBackClose(true, onClose);
  useEffect(() => { void celebrateFeedback(); }, []);
  const [sharing, setSharing] = useState(false);
  const me = useMyIdentity();
  const {scene} = useBonus();
  const reduced = useReducedMotion();
  const badges = earnedBadges(reward.newTrophies.map(t=>t.id));
  for (const badge of local) if (!badges.some(b=>b.id===badge.id)) badges.push(badge);
  const rank = computeRank(reward.xp);
  const share = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const card = levelCard({
        level: reward.level, rank: reward.rank, xpGained: reward.xpGained, streak: reward.streakDays,
        trophies: reward.newTrophies.length, headline: reward.rankUp ? "Rank up" : reward.levelUp ? "Level up" : "Keep it up",
      });
      if (getShowNameOnCards() && me.name) card.name = me.name; // only if the user turned it on in the share sheet
      const blob = await renderFlexCard(card, "story");
      await shareFlexCard(blob, "apex-pulse-level.png", `I just hit level ${reward.level} (${reward.rank}) on Apex Pulse!`, cardLink(card));
    } catch { /* user cancelled or share unsupported */ } finally { setSharing(false); }
  };
  const headline = reward.rankUp ? `${reward.rank} rank!` : reward.levelUp ? `Level ${reward.level}!` : badges.length ? "Badge earned!" : reward.questsCompleted?.length ? "Quest complete!" : reward.freezeUsed ? "Streak saved!" : reward.weekGoalHit ? "Weekly goal reached!" : "Nice work!";

  return (
    <OverlayPortal>
      <motion.div
        role="dialog" aria-label="Workout rewards" aria-modal="true"
        className="fixed inset-0 z-[400] overflow-y-auto bg-void text-center text-ink"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      >
        <div className="mx-auto flex min-h-full w-full max-w-md flex-col items-center justify-center px-4 py-6">
          <div className="keep-dark relative isolate flex w-full flex-col items-center overflow-hidden rounded-[28px] px-5 py-5 text-white">
            <SceneArt scene={scene}/><div className="absolute inset-0 bg-linear-to-t from-[#09112a] via-[#0c153d47] to-transparent"/>
            <span className="relative rounded-full bg-[#061532c7] px-3 py-1 text-xs font-bold uppercase tracking-[.2em] text-white/90">{reward.rank} · Level {reward.level}</span>
            {badges.length ? <div className="relative mt-3 w-full"><BadgeMoments badges={badges}/></div> :
              <div className="badge-reveal"><Medal size={156} look={{...levelLook(rank),variant:reward.level-1}}/></div>}
            {(!badges.length || reward.rankUp || reward.levelUp) && <h1 className="relative mt-2 text-3xl font-black tracking-tight">{headline}</h1>}
            <p className="relative mt-2 flex items-center gap-1.5 text-sm font-semibold">
              <Sparkles size={16} color="#ffe28f"/> +{reward.xpGained} XP
              {reward.streakDays && reward.streakDays > 1 ? ` · ${reward.streakDays}-day streak` : ""}
            </p>
            <div className="relative mt-4 w-full rounded-2xl bg-[#060f28b3] p-3 text-left">
              <p className="flex flex-wrap justify-between gap-1 text-[11px] font-semibold"><span>{reward.xp.toLocaleString()} XP</span>
                <span>{rank.xpToNextLevel.toLocaleString()} XP to level {rank.level+1}</span></p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/15">
                <div className="xp-fill h-full rounded-full bg-[#7bffe0]" style={{width:rank.levelProgress*100+"%"}}/>
              </div>
            </div>
          </div>

        {reward.inviteReward && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-volt/40 bg-volt/10 px-3 py-2 text-xs font-semibold">
            <Snowflake className="h-4 w-4 text-sky-300" />Invite reward: {reward.inviteReward.freeze ? "a streak freeze and " : ""}the "{reward.inviteReward.badge}" badge. Your friend got theirs too.
          </div>
        )}
        {(reward.questsCompleted?.length || reward.freezeUsed || reward.freezeEarned || reward.weekGoalHit) ? (
          <div className="mt-6 w-full max-w-sm space-y-2 text-left">
            {reward.questsCompleted?.map(q => (
              <div key={q.title} className="flex items-center gap-2 rounded-xl border border-line bg-carbon px-3 py-2 text-xs font-semibold"><CheckCircle2 className="h-4 w-4 text-emerald-400" />Quest complete: {q.title}<span className="ml-auto text-volt">+{q.xp} XP</span></div>
            ))}
            {reward.freezeUsed && <div className="flex items-center gap-2 rounded-xl border border-line bg-carbon px-3 py-2 text-xs font-semibold"><Snowflake className="h-4 w-4 text-sky-300" />A streak freeze saved your streak</div>}
            {reward.weekGoalHit && <div className="flex items-center gap-2 rounded-xl border border-line bg-carbon px-3 py-2 text-xs font-semibold"><Flame className="h-4 w-4 text-orange-400" />You hit your weekly workout goal</div>}
            {reward.freezeEarned && <div className="flex items-center gap-2 rounded-xl border border-line bg-carbon px-3 py-2 text-xs font-semibold"><Snowflake className="h-4 w-4 text-sky-300" />You earned a streak freeze</div>}
          </div>
        ) : null}

        {reward.newTrophies.length > 0 && (
          <div className="mt-8 w-full max-w-sm space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-widest text-ink-3">Unlocked</p>
            {reward.newTrophies.map((t, i) => (
              <motion.div key={t.id}
                className="flex items-center gap-3 rounded-2xl border border-line bg-carbon p-3 text-left"
                initial={reduced ? false : { x: -30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.6 + i * 0.2 }}>
                <TrophyIcon def={t} size={52} />
                <div className="min-w-0">
                  <p className="text-sm font-bold">{t.title}</p>
                  <p className="text-xs text-ink-2">{t.desc}</p>
                </div>
              </motion.div>
            ))}
          </div>
        )}

        <motion.div className="mt-10 flex w-full max-w-sm gap-2" initial={false}>
          <button
            onClick={e => { e.stopPropagation(); void share(); }}
            className="flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-xl border border-line bg-carbon text-sm font-bold active:scale-[0.98]"
          >
            {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />} Share
          </button>
          <button
            onClick={e => { e.stopPropagation(); onClose(); }}
            className="min-h-[50px] flex-[2] rounded-xl bg-volt text-sm font-bold text-void active:scale-[0.98]"
          >
            Keep going
          </button>
        </motion.div>
        </div>
      </motion.div>
    </OverlayPortal>
  );
}
