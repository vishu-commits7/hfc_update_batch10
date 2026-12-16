import { shareContent } from "../../core/nativeBridge";
import { useEffect, useRef, useState } from "react";
import { WorkoutLog } from "../../types";
import { computeWeeklyRecap, trendDelta } from "./weeklyRecap";
import {
  getConsecutiveTrainingDays, shouldSuggestRestDay, isRestDayDismissedToday,
  dismissRestDayForToday, RECOVERY_SUGGESTIONS,
} from "../progress/recovery";
import { Moon, TrendingUp, TrendingDown, Minus, Share2, Download, X, CalendarRange } from "lucide-react";

function TrendBadge({ current, previous }: { current: number; previous: number }) {
  const t = trendDelta(current, previous);
  if (t.direction === "flat") {
    return <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-400"><Minus className="h-3 w-3" /> same</span>;
  }
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${t.direction === "up" ? "text-emerald-600" : "text-amber-600"}`}>
      {t.direction === "up" ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />} {t.pct}%
    </span>
  );
}

/** Two small, dismissible/optional cards on the Dashboard: a rest-day
 *  nudge when someone has trained many days in a row, and a rolling
 *  7-day recap of their activity with a shareable summary image. Both
 *  quietly disappear when there's nothing meaningful to show yet. */
export default function DashboardInsights({ logs, onGoToRecovery }: { logs: WorkoutLog[]; onGoToRecovery: () => void }) {
  const [restDismissed, setRestDismissed] = useState(isRestDayDismissedToday());
  const [shareOpen, setShareOpen] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const consecutiveDays = getConsecutiveTrainingDays(logs);
  const showRestBanner = shouldSuggestRestDay(logs) && !restDismissed;
  const recap = computeWeeklyRecap(logs);
  const hasAnyHistory = recap.workouts > 0 || recap.prevWorkouts > 0;

  const drawShareCard = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const W = 1080, H = 1080;
    canvas.width = W; canvas.height = H;

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#0f172a");
    bg.addColorStop(1, "#1e3a8a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "#00E5A0";
    ctx.font = "bold 38px sans-serif";
    ctx.fillText("HOME FITNESS COACH", 70, 120);
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = "28px sans-serif";
    ctx.fillText("Weekly Recap · Last 7 days", 70, 165);

    const stats: [string, string][] = [
      ["Workouts Completed", `${recap.workouts}`],
      ["Minutes Trained", `${recap.minutes}`],
      ["Calories Burned", `${recap.calories} kcal`],
    ];
    let y = 320;
    stats.forEach(([label, value]) => {
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.beginPath();
      ctx.roundRect(70, y - 55, W - 140, 110, 24);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.font = "26px sans-serif";
      ctx.fillText(label, 110, y - 12);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 44px sans-serif";
      ctx.fillText(value, 110, y + 34);
      y += 150;
    });

    ctx.fillStyle = "rgba(255,255,255,0.4)";
    ctx.font = "22px sans-serif";
    ctx.fillText(new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }), 70, H - 70);
  };

  useEffect(() => {
    if (shareOpen) drawShareCard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareOpen]);

  const downloadImage = () => {
    canvasRef.current?.toBlob(blob => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "weekly-recap.png";
      a.click();
      URL.revokeObjectURL(url);
    }, "image/png");
  };

  const shareImage = async () => {
    canvasRef.current?.toBlob(async blob => {
      if (!blob) return;
      const result = await shareContent({
        title: "My Weekly Recap",
        text: "My weekly recap on Apex Pulse",
        blob,
        fileName: "weekly-recap.png",
      });
      if (result === "failed") downloadImage();
    }, "image/png");
  };

  if (!showRestBanner && !hasAnyHistory) return null;

  return (
    <div className="space-y-4">
      {showRestBanner && (
        <div className="rounded-[24px] border border-gold/25 bg-carbon p-5">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gold/20 bg-gold/10 text-gold">
              <Moon className="h-4 w-4" strokeWidth={1.5} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-ink">{consecutiveDays} days straight — consider a rest day</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-2">Recovery is part of training too. A light stretch session today keeps you fresh for tomorrow.</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {RECOVERY_SUGGESTIONS.slice(0, 3).map(s => (
                  <span key={s.name} className="rounded-full border border-line bg-graphite px-2.5 py-1 text-[11px] font-medium text-ink-2">{s.name}</span>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  onClick={onGoToRecovery}
                  className="min-h-[44px] rounded-xl bg-volt px-4 py-2 text-xs font-semibold text-void transition active:scale-[0.98]"
                >
                  See stretches
                </button>
                <button
                  onClick={() => { dismissRestDayForToday(); setRestDismissed(true); }}
                  className="min-h-[44px] rounded-xl border border-line bg-graphite px-4 py-2 text-xs font-medium text-ink-2 transition hover:border-line-strong active:scale-[0.98]"
                >
                  Not today, thanks
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {hasAnyHistory && (
        <div className="rounded-[24px] border border-line bg-carbon p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CalendarRange className="h-4 w-4 text-volt" strokeWidth={1.5} />
              <h3 className="text-sm font-bold tracking-tight text-ink">Weekly Recap</h3>
            </div>
            <button
              onClick={() => setShareOpen(true)}
              className="flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-volt transition hover:bg-volt/10 active:scale-[0.98]"
            >
              <Share2 className="h-3.5 w-3.5" strokeWidth={1.5} /> Share
            </button>
          </div>
          <p className="mt-1 text-[11px] text-ink-3">Last 7 days vs. prior 7 days</p>
          <div className="mt-4 grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-line bg-graphite p-3.5">
              <p className="font-numeric text-xl font-bold text-ink tabular-nums">{recap.workouts}</p>
              <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wider text-ink-3">Workouts</p>
              <TrendBadge current={recap.workouts} previous={recap.prevWorkouts} />
            </div>
            <div className="rounded-2xl border border-line bg-graphite p-3.5">
              <p className="font-numeric text-xl font-bold text-ink tabular-nums">{recap.minutes}</p>
              <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wider text-ink-3">Minutes</p>
              <TrendBadge current={recap.minutes} previous={recap.prevMinutes} />
            </div>
            <div className="rounded-2xl border border-line bg-graphite p-3.5">
              <p className="font-numeric text-xl font-bold text-ink tabular-nums">{recap.calories}</p>
              <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wider text-ink-3">Calories</p>
              <TrendBadge current={recap.calories} previous={recap.prevCalories} />
            </div>
          </div>
        </div>
      )}

      {shareOpen && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-6" onClick={() => setShareOpen(false)}>
          <div className="w-full sm:max-w-sm max-h-[90vh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] border border-line bg-carbon p-6 shadow-2xl animate-fade-in" onClick={e => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold tracking-tight text-ink">Weekly Recap</h2>
              <button
                onClick={() => setShareOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-graphite text-ink-2 transition hover:text-ink active:scale-[0.98]"
                aria-label="Close recap share sheet"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>
            <canvas ref={canvasRef} className="w-full rounded-2xl border border-line" style={{ aspectRatio: "1 / 1" }} />
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button
                onClick={downloadImage}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-line bg-graphite py-3 text-xs font-semibold text-ink transition hover:border-line-strong active:scale-[0.98]"
              >
                <Download className="h-4 w-4" strokeWidth={1.5} /> Download
              </button>
              <button
                onClick={shareImage}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-volt py-3 text-xs font-semibold text-void transition active:scale-[0.98]"
              >
                <Share2 className="h-4 w-4" strokeWidth={1.5} /> Share
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
