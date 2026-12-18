import { useMemo, useState } from "react";
import { ArrowLeft, ChevronDown, ChevronUp, Clock3, Dumbbell, Hash, Minus, Plus, Save, Search, Sparkles, Trash2 } from "lucide-react";
import { Workout, Exercise } from "../../types";
import { DEMO_EXERCISES, ExerciseDemo } from "../exercises/ExerciseLibrary";

/**
 * Lets a user assemble their own workout from the existing exercise
 * library instead of only relying on AI generation or curated routines.
 * Saved as a normal `Workout` object (isAiGenerated: false) so it slots
 * straight into the same "Your AI Workouts" list / WorkoutCard / Active
 * Workout flow everything else already uses — no separate storage or UI
 * path needed downstream.
 */

interface BuiltExercise {
  demoId: string;
  name: string;
  description: string;
  targetMuscle: string;
  timed: boolean;
  sets: number;
  reps: number;
  durationSeconds: number;
  restSeconds: number;
}

function demoToBuilt(demo: ExerciseDemo): BuiltExercise {
  // Cardio/Core "hold" style movements read more naturally as timed;
  // everything else defaults to reps, matching how the Academy already
  // categorizes movements.
  const timed = /plank|hold|wall-sit|bridge|superman|stretch|fold/i.test(demo.id) || demo.tempo?.toLowerCase().includes("hold");
  return {
    demoId: demo.id,
    name: demo.name,
    description: demo.description,
    targetMuscle: demo.focus,
    timed,
    sets: 3,
    reps: 12,
    durationSeconds: 30,
    restSeconds: 30,
  };
}

function estimateMinutes(exercises: BuiltExercise[]): number {
  const totalSeconds = exercises.reduce((sum, ex) => {
    const perRepSeconds = ex.timed ? ex.durationSeconds : ex.reps * 3;
    const work = ex.sets * perRepSeconds;
    const rest = Math.max(0, ex.sets - 1) * ex.restSeconds;
    return sum + work + rest;
  }, 0);
  return Math.max(1, Math.round(totalSeconds / 60));
}

export default function WorkoutBuilder({
  onBack,
  onSave,
  initialWorkout,
}: {
  onBack: () => void;
  onSave: (workout: Workout) => void;
  initialWorkout?: Workout | null;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [title, setTitle] = useState(() => initialWorkout?.workoutTitle ?? "");
  const [built, setBuilt] = useState<BuiltExercise[]>(() => {
    if (!initialWorkout?.exercises?.length) return [];
    return initialWorkout.exercises.map((ex, idx) => {
      const demo = DEMO_EXERCISES.find(
        (d) => d.name.toLowerCase() === ex.name.toLowerCase(),
      );
      return {
        demoId: demo?.id ?? `custom_${idx}_${ex.name.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
        name: ex.name,
        description: ex.description,
        targetMuscle: ex.targetMuscle,
        timed: ex.durationSeconds > 0,
        sets: Math.max(1, ex.sets || 3),
        reps: Math.max(1, ex.reps || 12),
        durationSeconds: Math.max(10, ex.durationSeconds || 30),
        restSeconds: Math.max(0, ex.restSeconds ?? 30),
      };
    });
  });

  const categories = useMemo(() => {
    const set = new Set<string>();
    DEMO_EXERCISES.forEach(d => set.add(d.category));
    return ["All", ...Array.from(set)];
  }, []);

  const filteredLibrary = useMemo(() => {
    return DEMO_EXERCISES.filter(d => {
      const matchesCategory = category === "All" || d.category === category;
      const matchesSearch = !search.trim() || d.name.toLowerCase().includes(search.toLowerCase()) || d.focus.toLowerCase().includes(search.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [search, category]);

  const addExercise = (demo: ExerciseDemo) => {
    if (built.some(b => b.demoId === demo.id)) return;
    setBuilt(prev => [...prev, demoToBuilt(demo)]);
  };

  const removeExercise = (demoId: string) => {
    setBuilt(prev => prev.filter(b => b.demoId !== demoId));
  };

  const updateExercise = (demoId: string, patch: Partial<BuiltExercise>) => {
    setBuilt(prev => prev.map(b => (b.demoId === demoId ? { ...b, ...patch } : b)));
  };

  const moveExercise = (index: number, dir: -1 | 1) => {
    setBuilt(prev => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const estimatedMinutes = estimateMinutes(built);
  const canSave = title.trim().length > 0 && built.length > 0;

  const handleSave = () => {
    if (!canSave) return;
    const exercises: Exercise[] = built.map(b => ({
      name: b.name,
      description: b.description,
      durationSeconds: b.timed ? b.durationSeconds : 0,
      reps: b.timed ? 0 : b.reps,
      sets: b.sets,
      restSeconds: b.restSeconds,
      targetMuscle: b.targetMuscle,
    }));

    // Pull the target areas actually used into the workout's summary label.
    const uniqueTargets = Array.from(new Set(built.map(b => b.targetMuscle.split(",")[0].trim())));
    const equipmentSet = new Set<string>();
    built.forEach(b => {
      const demo = DEMO_EXERCISES.find(d => d.id === b.demoId);
      equipmentSet.add(demo?.equipment || "Bodyweight");
    });

    const workout: Workout = {
      id: initialWorkout?.id ?? `custom_build_${Date.now()}`,
      workoutTitle: title.trim(),
      workoutDescription: `A custom workout you built — ${built.length} ${built.length === 1 ? "exercise" : "exercises"} across ${uniqueTargets.slice(0, 3).join(", ")}.`,
      totalDurationMinutes: estimatedMinutes,
      targetArea: (uniqueTargets[0] as string | undefined) || "Full Body",
      equipmentNeeded: Array.from(equipmentSet),
      exercises,
      coachingTips: [
        "This session was built by you — adjust sets, reps or rest anytime by editing it from Saved Workouts.",
        "Warm up for a couple of minutes before diving into the first exercise.",
      ],
      isAiGenerated: initialWorkout?.isAiGenerated ?? false,
      createdAt: initialWorkout?.createdAt ?? new Date().toISOString(),
    };

    onSave(workout);
  };

  return (
    <div className="mx-auto max-w-3xl pb-28 text-ink animate-fade-in">
      <header className="relative z-10 -mx-4 mb-5 flex items-center gap-3 border-b border-line bg-void px-4 py-2.5 sm:mx-0 sm:rounded-2xl sm:border">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="group flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-carbon text-ink-2 transition hover:border-line-strong hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" strokeWidth={1.5} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-widest text-volt">{initialWorkout ? "Editing saved workout" : "Build your own"}</p>
          <h1 className="truncate text-lg font-bold tracking-tight text-ink">{initialWorkout ? "Edit Workout" : "Workout Builder"}</h1>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave}
          className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition ${
            canSave ? "bg-volt text-void active:scale-95" : "border border-line bg-carbon text-ink-3 opacity-60"
          }`}
        >
          <Save className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>Save</span>
          {built.length > 0 && <span className="font-numeric tabular-nums opacity-80">({built.length})</span>}
        </button>
      </header>

      <div className="mb-5 rounded-[24px] border border-line bg-carbon p-5">
        <label className="text-[11px] font-bold uppercase tracking-wider text-ink-3">Workout name</label>
        <input
          type="text"
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="e.g. My Tuesday Leg Day"
          className="mt-1.5 w-full rounded-xl border border-line bg-graphite px-4 py-3 text-sm font-semibold text-ink placeholder-ink-3 focus:border-volt focus:outline-none"
        />
        {built.length > 0 && !title.trim() && (
          <p className="mt-2 text-[11px] font-medium text-ink-3">Enter a workout name to enable Save.</p>
        )}
      </div>

      {/* Your built list */}
      <div className="mb-6 rounded-[24px] border border-line bg-carbon p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold uppercase tracking-wide text-ink">Your exercises ({built.length})</h3>
          {built.length > 0 && (
            <span className="font-numeric flex items-center gap-1 text-xs font-semibold text-ink-3 tabular-nums">
              <Clock3 className="h-3.5 w-3.5 text-volt" strokeWidth={1.5} /> ~{estimatedMinutes} min
            </span>
          )}
        </div>

        {built.length === 0 ? (
          <div className="mt-3 rounded-2xl border border-dashed border-line p-6 text-center">
            <Dumbbell className="mx-auto h-6 w-6 text-ink-3" strokeWidth={1.5} />
            <p className="mt-2 text-xs text-ink-3">Add exercises from the library below to start building.</p>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {built.map((ex, idx) => (
              <div key={ex.demoId} className="scroll-mt-24 rounded-2xl border border-line bg-graphite p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{idx + 1}. {ex.name}</p>
                    <p className="truncate text-[11px] text-ink-3">{ex.targetMuscle}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveExercise(idx, -1)}
                      disabled={idx === 0}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-carbon text-ink-2 hover:text-ink disabled:opacity-30"
                      aria-label={`Move ${ex.name} up`}
                    >
                      <ChevronUp className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveExercise(idx, 1)}
                      disabled={idx === built.length - 1}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-carbon text-ink-2 hover:text-ink disabled:opacity-30"
                      aria-label={`Move ${ex.name} down`}
                    >
                      <ChevronDown className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeExercise(ex.demoId)}
                      aria-label={`Remove ${ex.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-carbon text-ink-3 hover:bg-ember/15 hover:text-ember"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateExercise(ex.demoId, { timed: false })}
                    className={`rounded-full px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide ${!ex.timed ? "bg-volt text-void" : "border border-line bg-carbon text-ink-2"}`}
                  >
                    <Hash className="mr-1 inline h-3 w-3" /> Reps
                  </button>
                  <button
                    type="button"
                    onClick={() => updateExercise(ex.demoId, { timed: true })}
                    className={`rounded-full px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide ${ex.timed ? "bg-volt text-void" : "border border-line bg-carbon text-ink-2"}`}
                  >
                    <Clock3 className="mr-1 inline h-3 w-3" /> Timed
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div>
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-ink-3">Sets</span>
                    <div className="mt-1 flex items-center gap-1.5 rounded-xl border border-line bg-carbon px-1.5 py-1">
                      <button type="button" aria-label={`Decrease sets for ${ex.name}`} onClick={() => updateExercise(ex.demoId, { sets: Math.max(1, ex.sets - 1) })} className="rounded-lg p-1 text-ink-3 hover:text-ink"><Minus className="h-3 w-3" /></button>
                      <span className="font-numeric flex-1 text-center text-xs font-bold text-ink tabular-nums">{ex.sets}</span>
                      <button type="button" aria-label={`Increase sets for ${ex.name}`} onClick={() => updateExercise(ex.demoId, { sets: Math.min(10, ex.sets + 1) })} className="rounded-lg p-1 text-ink-3 hover:text-ink"><Plus className="h-3 w-3" /></button>
                    </div>
                  </div>

                  {ex.timed ? (
                    <div>
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-ink-3">Seconds</span>
                      <div className="mt-1 flex items-center gap-1.5 rounded-xl border border-line bg-carbon px-1.5 py-1">
                        <button type="button" aria-label={`Decrease seconds for ${ex.name}`} onClick={() => updateExercise(ex.demoId, { durationSeconds: Math.max(10, ex.durationSeconds - 5) })} className="rounded-lg p-1 text-ink-3 hover:text-ink"><Minus className="h-3 w-3" /></button>
                        <span className="font-numeric flex-1 text-center text-xs font-bold text-ink tabular-nums">{ex.durationSeconds}</span>
                        <button type="button" aria-label={`Increase seconds for ${ex.name}`} onClick={() => updateExercise(ex.demoId, { durationSeconds: Math.min(180, ex.durationSeconds + 5) })} className="rounded-lg p-1 text-ink-3 hover:text-ink"><Plus className="h-3 w-3" /></button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-ink-3">Reps</span>
                      <div className="mt-1 flex items-center gap-1.5 rounded-xl border border-line bg-carbon px-1.5 py-1">
                        <button type="button" aria-label={`Decrease reps for ${ex.name}`} onClick={() => updateExercise(ex.demoId, { reps: Math.max(1, ex.reps - 1) })} className="rounded-lg p-1 text-ink-3 hover:text-ink"><Minus className="h-3 w-3" /></button>
                        <span className="font-numeric flex-1 text-center text-xs font-bold text-ink tabular-nums">{ex.reps}</span>
                        <button type="button" aria-label={`Increase reps for ${ex.name}`} onClick={() => updateExercise(ex.demoId, { reps: Math.min(50, ex.reps + 1) })} className="rounded-lg p-1 text-ink-3 hover:text-ink"><Plus className="h-3 w-3" /></button>
                      </div>
                    </div>
                  )}

                  <div>
                    <span className="block text-[11px] font-bold uppercase tracking-wider text-ink-3">Rest (s)</span>
                    <div className="mt-1 flex items-center gap-1.5 rounded-xl border border-line bg-carbon px-1.5 py-1">
                      <button type="button" aria-label={`Decrease rest for ${ex.name}`} onClick={() => updateExercise(ex.demoId, { restSeconds: Math.max(0, ex.restSeconds - 5) })} className="rounded-lg p-1 text-ink-3 hover:text-ink"><Minus className="h-3 w-3" /></button>
                      <span className="font-numeric flex-1 text-center text-xs font-bold text-ink tabular-nums">{ex.restSeconds}</span>
                      <button type="button" aria-label={`Increase rest for ${ex.name}`} onClick={() => updateExercise(ex.demoId, { restSeconds: Math.min(120, ex.restSeconds + 5) })} className="rounded-lg p-1 text-ink-3 hover:text-ink"><Plus className="h-3 w-3" /></button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {built.length === 0 && (
          <p className="mt-3 text-center text-[11px] text-ink-3">
            Add at least one exercise from the library below to save.
          </p>
        )}
      </div>

      {/* Exercise library picker */}
      <div className="rounded-[24px] border border-line bg-carbon p-5">
        <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-volt" /><h3 className="text-sm font-bold uppercase tracking-wide text-ink">Add from the library</h3></div>

        <div className="relative mt-3">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" strokeWidth={1.5} />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search exercises..."
            className="w-full rounded-xl border border-line bg-graphite py-2.5 pl-10 pr-3 text-sm text-ink placeholder-ink-3 focus:border-volt focus:outline-none"
          />
        </div>

        <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-1 pr-8 [mask-image:linear-gradient(to_right,black_0%,black_94%,transparent_100%)]">
          {categories.map(c => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide transition-all ${category === c ? "bg-volt text-void" : "border border-line bg-graphite text-ink-2 hover:text-ink"}`}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="no-scrollbar mt-3 max-h-[380px] space-y-2 overflow-y-auto">
          {filteredLibrary.map(demo => {
            const added = built.some(b => b.demoId === demo.id);
            return (
              <button
                key={demo.id}
                type="button"
                onClick={() => addExercise(demo)}
                disabled={added}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all ${added ? "border-emerald/40 bg-emerald/10" : "border-line bg-graphite hover:border-line-strong"}`}
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-ink">{demo.name}</p>
                  <p className="truncate text-[11px] text-ink-3">{demo.category} · {demo.focus}</p>
                </div>
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${added ? "bg-emerald text-void" : "bg-carbon text-ink-2 border border-line"}`}>
                  {added ? "✓" : <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />}
                </span>
              </button>
            );
          })}
          {filteredLibrary.length === 0 && (
            <p className="py-6 text-center text-xs text-ink-3">No exercises match your search.</p>
          )}
        </div>
      </div>

      {/* Save CTA cleanly anchored at end of builder flow without occluding search */}
      <div className="mt-5 rounded-2xl border border-line bg-carbon p-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave}
          className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition-all active:scale-[0.98] ${
            canSave
              ? "bg-volt text-void shadow-sm"
              : "cursor-not-allowed border border-line bg-graphite text-ink-3"
          }`}
        >
          <Save className="h-4 w-4" strokeWidth={1.5} /> Save workout
        </button>
      </div>
    </div>
  );
}
