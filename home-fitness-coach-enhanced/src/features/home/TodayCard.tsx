import { paywallUnlocked } from "../billing/billing";
import { useT, type TKey } from "../../i18n";
import { useEffect, useMemo, useState } from "react";
import {
  Flame,
  Snowflake,
  Play,
  Swords,
  Target,
  CheckCircle2,
  Bell,
  Minus,
  Plus,
  ChevronDown,
  ChevronRight,
  LogIn,
  Trophy,
  Zap,
  Footprints,
  Lock,
} from "lucide-react";
import type { WorkoutLog, UserProfile, Workout } from "../../types";
import { useMyIdentity } from "../social/useSocial";
import { useProgress, useQuests, streakStatus, localWeekId, LEAGUE_NAMES, LEAGUE_COLORS, type Quest } from "../progress/progress";
import { loadNotificationPrefs, saveNotificationPrefs, requestNotificationPermission, applyStreakWarning } from "../../core/notifications";
import { tapFeedback } from "../../core/haptics";
import { callFn } from "../../core/functions";
import { useNextPlan, buildWorkoutFromPlan, buildEasyWorkout } from "./plan";
import { useHealth } from "../progress/health";
import { useCurrentProgram, prefetchProgramClips } from "../workout/programs";
import { Drawer } from "../../shared/ui";

const GOAL_KEY = "ap_daily_goal_min";
const REMINDER_ASKED = "ap_evening_reminder_asked";
const WELCOME_BACK_KEY = "ap_welcome_back_for"; // the last-workout day of the break we already welcomed the user back from
const WELCOME_BACK_DAYS = 3;

const localKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const readWelcomed = () => { try { return localStorage.getItem(WELCOME_BACK_KEY) || ""; } catch { return ""; } };
const writeWelcomed = (v: string) => { try { localStorage.setItem(WELCOME_BACK_KEY, v); } catch { /* ignore */ } };

const sameDay = (iso: string) => {
  const d = new Date(iso), n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
};

function readGoal(): number {
  try { const v = Number(localStorage.getItem(GOAL_KEY)); return v >= 5 && v <= 120 ? v : 20; } catch { return 20; }
}

function QuestRow({ q }: { q: Quest }) {
  const pct = Math.round((q.progress / q.target) * 100);
  return (
    <li className="flex items-center gap-3">
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${q.done ? "bg-emerald-500 text-white" : "border border-line text-ink-4"}`}>
        {q.done ? <CheckCircle2 className="h-4 w-4" /> : <Target className="h-3.5 w-3.5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-xs font-semibold ${q.done ? "text-ink-3 line-through" : "text-ink"}`}>{q.title}</span>
        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-graphite"><span className="block h-full rounded-full bg-volt transition-all duration-500" style={{ width: `${pct}%` }} /></span>
      </span>
      <span className="shrink-0 text-right text-[11px] font-bold text-ink-3">{q.progress}/{q.target}<span className="block text-volt">+{q.xp} XP</span></span>
    </li>
  );
}

export default function TodayCard({
  logs, onStartWorkout, onOpenArena, onSignIn, profile, onStartPlan,
}: {
  profile: UserProfile;
  onStartPlan: (w: Workout) => void;
  logs: WorkoutLog[];
  onStartWorkout: () => void;
  onOpenArena: () => void;
  onSignIn?: () => void;
}) {
  const me = useMyIdentity();
  const t = useT();
  const areaLabel = (a: string | null) => (a && ["Full Body", "Upper Body", "Lower Body", "Core / Abs", "Cardio Blitz"].includes(a) ? t(`area.${a}` as TKey) : a ?? "");
  const prog = useProgress(me.uid);
  const quests = useQuests(me.uid);
  const program = useCurrentProgram(me.uid ?? null);
  const activeId = program.status === "ready" && program.current && !program.current.completedAt ? program.current.programId : null;
  const activeDone = program.status === "ready" && program.current ? program.current.done : 0;
  useEffect(() => { if (activeId) void prefetchProgramClips(activeId, activeDone); }, [activeId, activeDone]);
  const [goal, setGoal] = useState(readGoal);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [weeklyOpen, setWeeklyOpen] = useState(false);
  const [questTry, setQuestTry] = useState(0);
  const [questsSlow, setQuestsSlow] = useState(false);
  const [askReminder, setAskReminder] = useState(() => { try { return !localStorage.getItem(REMINDER_ASKED); } catch { return false; } });

  // if today's quests have not arrived after 8 seconds, show a retry instead of a skeleton that never ends
  useEffect(() => {
    setQuestsSlow(false);
    if (!me.uid || quests) return;
    const t = window.setTimeout(() => setQuestsSlow(true), 8000);
    return () => window.clearTimeout(t);
  }, [me.uid, quests, questTry]);

  const { plan, locked } = useNextPlan(me.uid, profile, logs, goal);
  const health = useHealth();
  const todayMinutes = useMemo(() => logs.filter(l => sameDay(l.completedAt)).reduce((a, l) => a + (l.durationMinutes || 0), 0), [logs]);
  const trainedToday = todayMinutes > 0;
  const streak = me.uid ? streakStatus(prog) : { days: 0, state: "none" as const };
  const goalPct = Math.min(100, Math.round((todayMinutes / goal) * 100));

  // Welcome back: after a break of 3+ days, one friendly card, once per break. A break is identified by the day of the
  // last workout before it, so it can never come back for the same break (a new workout starts a new "last day").
  const lastDay = useMemo(() => {
    let best = 0;
    for (const l of logs) { const t = Date.parse(l.completedAt); if (t > best) best = t; }
    return best ? localKey(new Date(best)) : "";
  }, [logs]);
  const daysAway = lastDay ? daysBetween(lastDay, localKey(new Date())) : 0;
  const [wbShown, setWbShown] = useState("");   // break we are showing the card for right now
  const [wbClosed, setWbClosed] = useState(""); // break the user dismissed
  useEffect(() => {
    if (lastDay && daysAway >= WELCOME_BACK_DAYS && !wbShown && readWelcomed() !== lastDay && wbClosed !== lastDay) {
      writeWelcomed(lastDay); // remembered the moment it is first shown, so it never appears twice
      setWbShown(lastDay);
    }
  }, [lastDay, daysAway, wbShown, wbClosed]);
  const welcomeBack = wbShown !== "" && wbShown === lastDay && wbClosed !== lastDay && !trainedToday;
  // weekly goal (server-owned: the app only shows it and asks the server to change the target)
  const weekDone = prog.weekDoneId === localWeekId() ? prog.weekDone : 0;
  const weekGoal = prog.weeklyGoal;
  const [goalBusy, setGoalBusy] = useState(false);
  const [goalErr, setGoalErr] = useState(false);
  const nextWeekGoal = async () => {
    if (goalBusy) return;
    setGoalBusy(true); setGoalErr(false);
    try { await callFn("setWeeklyGoal", { goal: weekGoal >= 5 ? 3 : weekGoal + 1 }); } catch { setGoalErr(true); }
    setGoalBusy(false);
  };

  // re-arm the 9 PM "don't lose your streak" reminder each day if the user turned it on
  useEffect(() => {
    const prefs = loadNotificationPrefs();
    if (prefs.streakWarningEnabled) void applyStreakWarning(prefs, trainedToday);
  }, [trainedToday]);

  const setGoalSafe = (n: number) => { const v = Math.max(5, Math.min(120, n)); setGoal(v); try { localStorage.setItem(GOAL_KEY, String(v)); } catch { /* ignore */ } };

  const enableReminder = async () => {
    try { localStorage.setItem(REMINDER_ASKED, "1"); } catch { /* ignore */ }
    setAskReminder(false);
    if (!(await requestNotificationPermission())) return;
    const next = { ...loadNotificationPrefs(), streakWarningEnabled: true };
    saveNotificationPrefs(next);
    await applyStreakWarning(next, trainedToday);
  };

  const dailyPending = quests?.daily.filter(q => !q.done) ?? [];
  const arenaQuest = dailyPending.find(q => q.metric === "arena_matches" || q.metric === "arena_wins");

  // one clear next step
  let action: { label: string; sub: string; run: () => void; icon: React.ReactNode };
  if (welcomeBack) {
    action = {
      label: t("today.easy.label"), sub: t("today.easy.sub"),
      run: () => { setWbClosed(lastDay); onStartPlan(buildEasyWorkout(profile)); }, icon: <Play className="h-5 w-5 fill-current" />,
    };
  } else if (!trainedToday) {
    action = {
      label: streak.state === "at-risk" || streak.state === "frozen" ? t("today.keepStreak", { n: streak.days }) : t("today.startToday"),
      sub: streak.state === "frozen" ? t("today.sub.frozen") : t("today.sub.goal", { n: goal }),
      run: onStartWorkout, icon: <Play className="h-5 w-5 fill-current" />,
    };
    if (plan && plan.kind === "workout") {
      action = { ...action, sub: t("today.sub.plan", { area: areaLabel(plan.area), n: plan.minutes }), run: () => onStartPlan(buildWorkoutFromPlan(plan, profile)) };
    }
  } else if (arenaQuest) {
    action = { label: t("today.arena.label"), sub: `${arenaQuest.title} · +${arenaQuest.xp} XP`, run: onOpenArena, icon: <Swords className="h-5 w-5" /> };
  } else if (goalPct < 100) {
    action = { label: t("today.finishGoal"), sub: t("today.moreMinutes", { n: goal - todayMinutes }), run: onStartWorkout, icon: <Play className="h-5 w-5 fill-current" /> };
  } else {
    action = { label: t("today.done"), sub: t("today.doneSub"), run: onOpenArena, icon: <Trophy className="h-5 w-5" /> };
  }

  const lr = prog.lastLeagueResult;
  const completedDailyQuests = quests ? quests.daily.filter(q => q.done).length : 0;

  return (
    <>
      <section className="rounded-[24px] border border-volt/25 bg-carbon bg-linear-to-br from-volt/10 to-transparent p-5 shadow-sm" aria-label={t("today.title")}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-xl font-bold tracking-tight text-ink">{t("today.title")}</h2>
            {me.uid && (
              <span className="font-numeric inline-flex items-center gap-1.5 rounded-full bg-graphite px-2.5 py-0.5 text-[11px] font-semibold text-ink-2 tabular-nums">
                <Flame className="h-3 w-3 text-volt" strokeWidth={1.5} /> {streak.days}
                <span className="text-line-strong">·</span>
                <Snowflake className="h-3 w-3 text-volt" strokeWidth={1.5} /> {prog.freezes}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => { void tapFeedback(); setDetailsOpen(true); }}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-full px-2.5 text-xs font-semibold text-volt transition hover:bg-volt/10 active:scale-[0.98]"
          >
            <span>Details</span>
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>

        {welcomeBack && (
          <div role="note" className="mt-3 rounded-2xl border border-volt/25 bg-volt/10 px-4 py-2.5">
            <p className="text-xs font-semibold text-ink">{t("today.wb.title")}</p>
          </div>
        )}

        <button
          onClick={() => { void tapFeedback(); action.run(); }}
          className="mt-3.5 flex min-h-[58px] w-full items-center gap-3.5 rounded-2xl bg-volt px-4 py-3 text-left text-void transition-transform duration-200 active:scale-[0.98]"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-void/15">{action.icon}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold leading-snug">{action.label}</span>
            <span className="block text-xs font-medium leading-snug opacity-85">
              {plan && plan.kind === "workout" ? `${areaLabel(plan.area)} · ${plan.minutes} min` : action.sub}
            </span>
          </span>
        </button>

        {welcomeBack && (
          <button onClick={() => { void tapFeedback(); setWbClosed(lastDay); }} className="mt-1 flex min-h-[40px] w-full items-center justify-center text-xs font-semibold text-ink-3 active:opacity-70">{t("today.wb.notNow")}</button>
        )}

        {/* Compact 2-col Goal Readout (tap opens Goal/Quests/Sync sheet) */}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => { void tapFeedback(); setDetailsOpen(true); }}
            className="rounded-2xl bg-graphite p-3.5 text-left transition hover:bg-graphite/80 active:scale-[0.98]"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">DAILY</span>
              <span className="font-numeric text-xs font-bold text-ink tabular-nums">{todayMinutes}/{goal}m</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/10">
              <div className={`h-full rounded-full transition-all duration-300 ${goalPct >= 100 ? "bg-emerald" : "bg-volt"}`} style={{ width: `${goalPct}%` }} />
            </div>
          </button>

          {me.uid ? (
            <button
              type="button"
              onClick={() => { void tapFeedback(); setDetailsOpen(true); }}
              className="rounded-2xl bg-graphite p-3.5 text-left transition hover:bg-graphite/80 active:scale-[0.98]"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-2">WEEKLY</span>
                <span className="font-numeric text-xs font-bold text-ink tabular-nums">{weekDone}/{weekGoal}</span>
              </div>
              <div className="mt-2 flex items-center gap-1.5" aria-hidden>
                {Array.from({ length: weekGoal }, (_, i) => (
                  <span
                    key={i}
                    className={`h-2.5 w-2.5 rounded-full ${
                      i < weekDone ? "bg-emerald" : "border border-ink-3/50 bg-ink/10"
                    }`}
                  />
                ))}
              </div>
            </button>
          ) : me.loading ? (
            <div className="rounded-2xl border border-line bg-graphite p-3.5 text-left">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-2">WEEKLY</span>
                <span className="h-3 w-8 animate-pulse rounded bg-ink/15" />
              </div>
              <div className="mt-2.5 flex items-center gap-1.5" aria-hidden>
                {Array.from({ length: 4 }, (_, i) => (
                  <span key={i} className="h-2.5 w-2.5 animate-pulse rounded-full bg-ink/15" />
                ))}
              </div>
            </div>
          ) : (
            <button onClick={onSignIn} className="flex min-h-[58px] items-center justify-center gap-1.5 rounded-2xl border border-dashed border-line p-3.5 text-center transition hover:border-line-strong active:scale-[0.98]">
              <LogIn className="h-4 w-4 text-volt" strokeWidth={1.5} />
              <span className="text-xs font-semibold text-ink">Sync</span>
            </button>
          )}
        </div>
      </section>

      {/* Progressive Disclosure Sheet: Quests, Schedule, Steppers, Health Sync, Reminders */}
      <Drawer
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        title="Today's Plan & Goals"
        subtitle={me.uid && quests ? `${completedDailyQuests}/${quests.daily.length} daily quests · ${todayMinutes}/${goal}m today` : `${todayMinutes}/${goal}m today`}
      >
        <div className="space-y-4">
          {/* Quick 5-min reset */}
          <button
            type="button"
            onClick={() => { void tapFeedback(); setDetailsOpen(false); onStartPlan(buildEasyWorkout(profile)); }}
            className="flex min-h-[48px] w-full items-center justify-between rounded-2xl border border-line bg-graphite px-4 py-3 text-left text-xs transition hover:border-line-strong active:scale-[0.98]"
          >
            <span className="flex items-center gap-2 font-semibold text-ink">
              <Zap className="h-4 w-4 text-volt" strokeWidth={1.5} />
              5-min Quick Reset
            </span>
            <span className="font-semibold text-volt">Start →</span>
          </button>

          {locked && paywallUnlocked(prog.totalWorkouts) && (
            <button onClick={() => { setDetailsOpen(false); window.dispatchEvent(new Event("apex-open-paywall")); }} className="flex min-h-[48px] w-full items-center justify-between gap-2 rounded-2xl border border-line bg-graphite px-4 py-3 text-left text-xs transition active:scale-[0.98]">
              <span className="flex items-center gap-2 font-semibold text-ink"><Lock className="h-4 w-4 text-volt" strokeWidth={1.5} /> Unlock Pro Plan</span>
              <span className="font-semibold text-volt">Upgrade</span>
            </button>
          )}

          {plan?.kind === "rest" && (
            <div className="flex min-h-[48px] items-center justify-between rounded-2xl border border-line bg-graphite px-4 py-3 text-xs">
              <span className="font-semibold text-ink">{t("today.recoveryDay")}</span>
              <button onClick={() => { void tapFeedback(); setDetailsOpen(false); onStartPlan(buildWorkoutFromPlan({ ...plan, area: "Core / Abs" }, profile)); }} className="min-h-[44px] font-semibold text-volt">{t("today.lightAnyway")}</button>
            </div>
          )}

          {/* Goal Steppers */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-2xl border border-line bg-graphite p-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Daily Target</p>
                <p className="font-numeric mt-0.5 text-sm font-bold text-ink tabular-nums">{goal} min</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button aria-label={t("today.lowerGoal")} onClick={() => setGoalSafe(goal - 5)} className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-carbon text-ink-2 transition hover:text-ink active:scale-[0.98]"><Minus className="h-4 w-4" strokeWidth={1.5} /></button>
                <button aria-label={t("today.raiseGoal")} onClick={() => setGoalSafe(goal + 5)} className="flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-carbon text-ink-2 transition hover:text-ink active:scale-[0.98]"><Plus className="h-4 w-4" strokeWidth={1.5} /></button>
              </div>
            </div>

            {me.uid && (
              <button
                onClick={() => { void tapFeedback(); void nextWeekGoal(); }}
                disabled={goalBusy}
                aria-label={t("today.weekAria", { done: weekDone, goal: weekGoal })}
                className="flex min-h-[68px] items-center justify-between rounded-2xl border border-line bg-graphite p-4 text-left transition hover:border-line-strong active:scale-[0.98] disabled:opacity-60"
              >
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Weekly Target</p>
                  <p className="font-numeric mt-0.5 text-sm font-bold text-ink tabular-nums">{weekGoal} sessions</p>
                </div>
                <span className={`text-xs font-semibold ${goalErr ? "text-ember" : "text-volt"}`}>
                  {goalErr ? "Retry" : "Change"}
                </span>
              </button>
            )}
          </div>

          {/* Upcoming Schedule & Health Sync */}
          {(plan?.upcoming?.length || health.state === "ready" || health.state === "off" || health.state === "needs-install") && (
            <div className="space-y-3 rounded-2xl border border-line bg-graphite p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Schedule & Health</p>
              {plan?.upcoming && plan.upcoming.length > 0 && (
                <ul className="grid grid-cols-3 gap-2" aria-label={t("today.next3")}>
                  {plan.upcoming.map(u => {
                    const nextShort = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][(new Date().getDay() + 1) % 7];
                    const dayLabel = u.label === "Tomorrow" ? `Tmrw (${nextShort})` : u.label;
                    return (
                      <li key={u.label} className="rounded-xl border border-line bg-carbon px-2 py-2 text-center">
                        <span className="block truncate text-[10px] font-semibold text-ink-3">{dayLabel}</span>
                        <span className="block truncate text-[11px] font-semibold text-ink">{u.kind === "rest" ? t("today.rest") : areaLabel(u.area)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {health.state === "ready" && health.today && (
                <div className="font-numeric flex items-center justify-between rounded-xl border border-line bg-carbon px-3.5 py-2.5 text-xs tabular-nums">
                  <span className="flex items-center gap-1.5 font-semibold text-ink"><Footprints className="h-4 w-4 text-volt" strokeWidth={1.5} />{health.today.steps.toLocaleString()} steps</span>
                  <span className="text-ink-2">{health.today.kcal} kcal</span>
                </div>
              )}
              {(health.state === "off" || health.state === "needs-install") && (
                <button onClick={() => void health.connect()} disabled={health.busy || health.state === "needs-install"} className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-dashed border-line bg-carbon px-3.5 py-2 text-left text-xs text-ink-2 transition active:scale-[0.98] disabled:opacity-60">
                  <span className="flex items-center gap-2 font-semibold text-ink"><Footprints className="h-4 w-4 shrink-0 text-volt" strokeWidth={1.5} /> {health.state === "needs-install" ? "Install Health Connect" : "Link Health Connect"}</span>
                  <span className="font-semibold text-volt">Sync</span>
                </button>
              )}
              {health.error && <p className="text-center text-[11px] text-ember">{health.error}</p>}
            </div>
          )}

          {/* Quests */}
          {me.uid && quests && (
            <div className="space-y-3 rounded-2xl border border-line bg-graphite p-4">
              <p className="font-numeric text-[11px] font-semibold uppercase tracking-wider text-ink-3 tabular-nums">
                Quests ({completedDailyQuests}/{quests.daily.length})
              </p>
              <ul className="space-y-2.5">{quests.daily.map(q => <QuestRow key={q.id} q={q} />)}</ul>
              <button onClick={() => setWeeklyOpen(o => !o)} className="flex min-h-[44px] w-full items-center justify-between font-display text-xl font-bold tracking-tight text-ink">
                {t("today.thisWeek")} <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${weeklyOpen ? "rotate-180" : ""}`} strokeWidth={1.5} />
              </button>
              {weeklyOpen && <ul className="space-y-2.5">{quests.weekly.map(q => <QuestRow key={q.id} q={q} />)}</ul>}
            </div>
          )}
          {me.uid && !quests && questsSlow && (
            <button onClick={() => { void callFn("getQuests").catch(() => {}); setQuestTry(n => n + 1); }} className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-line px-4 text-xs font-semibold text-ink-2">
              Retry Quests
            </button>
          )}

          {/* League & Reminders */}
          {(lr || askReminder) && me.uid && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-graphite p-4">
              {lr ? (
                <span className="font-numeric inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2 tabular-nums">
                  <Trophy className="h-3.5 w-3.5" strokeWidth={1.5} style={{ color: LEAGUE_COLORS[lr.tier] }} />
                  <b style={{ color: LEAGUE_COLORS[lr.tier] }}>{LEAGUE_NAMES[lr.tier]}</b> · #{lr.rank}
                </span>
              ) : (
                <span className="flex items-center gap-2 text-xs font-semibold text-ink">
                  <Bell className="h-4 w-4 text-volt" strokeWidth={1.5} /> Streak reminder
                </span>
              )}
              {askReminder && (
                <button onClick={enableReminder} className="min-h-[44px] rounded-xl bg-volt/15 px-3 text-xs font-semibold text-volt transition active:scale-[0.98]">
                  {lr ? "Enable Reminder" : t("today.turnOn")}
                </button>
              )}
            </div>
          )}
        </div>
      </Drawer>
    </>
  );
}
