import React, { useState, useEffect, useMemo } from "react";
import { ProgressLog, ProgressExercise } from "../../types";
import gymWorkoutVictory from "../../assets/ui/gym-workout-victory.jpg";
import ConfirmDialog from "../../shared/ConfirmDialog";
import { 
  Plus, 
  Trash2, 
  TrendingUp, 
  BarChart2, 
  Activity, 
  PlusCircle, 
  ChevronDown, 
  ChevronUp, 
  Sparkles,
  Info
} from "lucide-react";
import { 
  ResponsiveContainer, 
  LineChart, 
  Line, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip 
} from "recharts";

// 10 bodyweight list from ExerciseLibrary for dropdown
const DEFAULT_DEMOS = [
  "Classic Push-ups",
  "Bodyweight Squats",
  "Forearm Plank Hold",
  "Reverse Lunges",
  "Full-Body Burpees",
  "Glute Bridges",
  "Mountain Climbers",
  "Chair Tricep Dips",
  "Jumping Jacks",
  "Bicycle Crunches"
];

export default function ProgressTracker({ preselectedExercise }: { preselectedExercise?: string }) {
  const [activeTab, setActiveTab] = useState<"log" | "analytics" | "history">("analytics");
  
  // Load persistent progress logs
  const [progLogs, setProgLogs] = useState<ProgressLog[]>(() => {
    const saved = localStorage.getItem("kinetic_progress_tracker_logs");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {}
    }
    return [];
  });

  // Save to localStorage
  useEffect(() => {
    localStorage.setItem("kinetic_progress_tracker_logs", JSON.stringify(progLogs));
  }, [progLogs]);

  // Expand state for history list
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  // Form states for adding a manual log
  const [logDate, setLogDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [logTitle, setLogTitle] = useState("");
  const [logFeeling, setLogFeeling] = useState<"Energetic" | "Satisfied" | "Sore" | "Tired" | "Exhausted">("Satisfied");
  const [logNotes, setLogNotes] = useState("");
  const [formExercises, setFormExercises] = useState<ProgressExercise[]>([
    {
      exerciseName: preselectedExercise || "Classic Push-ups",
      sets: [{ reps: 12, weight: 0 }]
    }
  ]);

  // Handle preselected exercise navigation switch from library
  useEffect(() => {
    if (preselectedExercise) {
      setFormExercises([
        {
          exerciseName: preselectedExercise,
          sets: [{ reps: 12, weight: 0 }]
        }
      ]);
      setActiveTab("log");
    }
  }, [preselectedExercise]);

  // Set default exercise name for progression charting
  const [chartExName, setChartExName] = useState(() => {
    if (preselectedExercise) return preselectedExercise;
    return "Classic Push-ups";
  });

  // Form confirmation modal state (replaces native window.confirm)
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    onConfirm: () => void;
  }>({
    open: false,
    title: "",
    message: "",
    onConfirm: () => {}
  });

  // Extract unique logged exercise names to populate filter dropdown (memoized)
  const uniqueLoggedExercises = useMemo((): string[] => {
    const names = new Set<string>();
    progLogs.forEach(log => {
      log.exercises.forEach(ex => {
        if (ex.exerciseName) {
          names.add(ex.exerciseName);
        }
      });
    });
    // Fallback to defaults if empty
    if (names.size === 0) {
      DEFAULT_DEMOS.forEach(n => names.add(n));
    }
    return Array.from(names);
  }, [progLogs]);

  // --- HANDLERS FOR MANUALLY LOGGING EXERCISES ---

  const handleAddFormExercise = () => {
    setFormExercises(prev => [
      ...prev,
      { exerciseName: "Classic Push-ups", sets: [{ reps: 10, weight: 0 }] }
    ]);
  };

  const handleRemoveFormExercise = (idx: number) => {
    setFormExercises(prev => prev.filter((_, i) => i !== idx));
  };

  const handleFormExNameChange = (exIdx: number, val: string) => {
    setFormExercises(prev => {
      const copy = [...prev];
      copy[exIdx] = { ...copy[exIdx], exerciseName: val };
      return copy;
    });
  };

  const handleAddFormSet = (exIdx: number) => {
    setFormExercises(prev => {
      const copy = [...prev];
      const lastSet = copy[exIdx].sets[copy[exIdx].sets.length - 1] || { reps: 10, weight: 0 };
      copy[exIdx] = {
        ...copy[exIdx],
        sets: [...copy[exIdx].sets, { reps: lastSet.reps, weight: lastSet.weight }]
      };
      return copy;
    });
  };

  const handleRemoveFormSet = (exIdx: number, setIdx: number) => {
    setFormExercises(prev => {
      const copy = [...prev];
      copy[exIdx] = {
        ...copy[exIdx],
        sets: copy[exIdx].sets.filter((_, i) => i !== setIdx)
      };
      return copy;
    });
  };

  const handleFormSetChange = (exIdx: number, setIdx: number, field: "reps" | "weight", val: number) => {
    setFormExercises(prev => {
      const copy = [...prev];
      const setsCopy = [...copy[exIdx].sets];
      setsCopy[setIdx] = { ...setsCopy[setIdx], [field]: val };
      copy[exIdx] = { ...copy[exIdx], sets: setsCopy };
      return copy;
    });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    const newLog: ProgressLog = {
      id: `prog_log_${Date.now()}`,
      date: logDate,
      workoutTitle: logTitle.trim() || "Strength Routine",
      feeling: logFeeling,
      notes: logNotes.trim() || undefined,
      exercises: formExercises
    };

    setProgLogs(prev => [newLog, ...prev]);
    
    // Reset form & route back
    setLogTitle("");
    setLogNotes("");
    setFormExercises([{ exerciseName: "Classic Push-ups", sets: [{ reps: 12, weight: 0 }] }]);
    setActiveTab("analytics");
    
    // Auto set chart selection to the first exercise logged
    if (newLog.exercises[0]?.exerciseName) {
      setChartExName(newLog.exercises[0].exerciseName);
    }
  };

  const handleDeleteLog = (id: string) => {
    setConfirmState({
      open: true,
      title: "Delete Workout Entry",
      message: "Are you sure you want to delete this workout entry from your registry? This action cannot be undone.",
      confirmLabel: "Delete Entry",
      onConfirm: () => {
        setProgLogs(prev => prev.filter(log => log.id !== id));
        setConfirmState(c => ({ ...c, open: false }));
      }
    });
  };

  const handleClearAllProgress = () => {
    setConfirmState({
      open: true,
      title: "Clear All Progress Logs",
      message: "WARNING: This will clear your entire progressive tracking registry. Are you sure you want to proceed?",
      confirmLabel: "Clear All Logs",
      onConfirm: () => {
        setProgLogs([]);
        setConfirmState(c => ({ ...c, open: false }));
      }
    });
  };

  // --- ANALYTICS CALCULATIONS (Memoized to prevent chart re-computation on every form keystroke) ---
  
  // 1. Weight progression data for selected exercise
  const chartData = useMemo(() => {
    // Filter logs that contain the selected exercise, sort them chronologically (oldest first)
    const sortedLogs = [...progLogs].sort((a, b) => a.date.localeCompare(b.date));
    
    const data: { date: string; maxWeight: number; totalVolume: number; maxReps: number }[] = [];
    
    sortedLogs.forEach(log => {
      const matchedEx = log.exercises.find(ex => ex.exerciseName.toLowerCase() === chartExName.toLowerCase());
      if (matchedEx && matchedEx.sets.length > 0) {
        let maxW = 0;
        let maxR = 0;
        let vol = 0;
        matchedEx.sets.forEach(set => {
          if (set.weight > maxW) maxW = set.weight;
          if (set.reps > maxR) maxR = set.reps;
          vol += set.reps * (set.weight || 1); // multiply reps by weight, fallback to 1 for bodyweight volume
        });
        
        data.push({
          date: new Date(log.date).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
          maxWeight: maxW,
          totalVolume: vol,
          maxReps: maxR
        });
      }
    });
    
    return data;
  }, [progLogs, chartExName]);

  // 2. Workout frequency calculation
  // Group workouts by date to show consistency
  const freqData = useMemo(() => {
    // Sort logs chronologically (oldest first)
    const sortedLogs = [...progLogs].sort((a, b) => a.date.localeCompare(b.date));
    
    const frequencyMap: Record<string, number> = {};
    
    sortedLogs.forEach(log => {
      const dateKey = new Date(log.date).toLocaleDateString(undefined, { month: "short", day: "numeric" });
      frequencyMap[dateKey] = (frequencyMap[dateKey] || 0) + 1;
    });

    return Object.keys(frequencyMap).map(key => ({
      date: key,
      Sessions: frequencyMap[key]
    }));
  }, [progLogs]);

  return (
    <div className="mx-auto max-w-6xl animate-fade-in pb-12 text-ink" id="progress-tracker-view">

      {/* Real-photo hero banner */}
      <div className="relative mb-6 overflow-hidden rounded-[24px] border border-line bg-carbon">
        <div className="absolute inset-0">
          <img src={gymWorkoutVictory} alt="Progress Athlete" className="h-full w-full object-cover object-[50%_25%] opacity-85" draggable={false} />
          <div className="absolute inset-0 bg-gradient-to-r from-[#141416]/90 via-[#141416]/65 to-transparent" />
        </div>
        <div data-overlay="true" className="relative z-10 max-w-[72%] px-5 py-6 sm:max-w-[60%] sm:px-7 sm:py-8">
          <span className="keep-white text-[11px] font-semibold uppercase tracking-widest text-[#7DE0BA]">Your journey</span>
          <h2 className="keep-white font-display mt-1 text-xl font-bold tracking-tight text-white sm:text-2xl">Progress that compounds</h2>
          <p className="keep-white mt-1.5 text-xs leading-5 text-white/80 sm:text-sm">Every logged set adds to the story. Track it here.</p>
        </div>
      </div>

      {/* Tab Selectors Row */}
      <div className="mb-8 flex flex-col items-start justify-between gap-4 border-b border-line pb-6 sm:flex-row sm:items-center">
        <div className="flex w-full gap-1.5 rounded-2xl border border-line bg-carbon p-1 sm:w-auto">
          <button
            onClick={() => setActiveTab("analytics")}
            className={`flex-1 sm:flex-initial py-2.5 px-5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              activeTab === "analytics"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
            id="tab-btn-analytics"
          >
            <TrendingUp className="h-3.5 w-3.5 inline mr-1.5" />
            Analytics Deck
          </button>
          
          <button
            onClick={() => setActiveTab("log")}
            className={`flex-1 sm:flex-initial py-2.5 px-5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              activeTab === "log"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
            id="tab-btn-logger"
          >
            <Plus className="h-3.5 w-3.5 inline mr-1.5" />
            Log Workout
          </button>

          <button
            onClick={() => setActiveTab("history")}
            className={`flex-1 sm:flex-initial py-2.5 px-5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              activeTab === "history"
                ? "bg-slate-900 text-white shadow-xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
            id="tab-btn-history-list"
          >
            <Activity className="h-3.5 w-3.5 inline mr-1.5" />
            Registry
          </button>
        </div>

        {activeTab === "history" && progLogs.length > 0 && (
          <button
            onClick={handleClearAllProgress}
            className="text-xs font-bold text-rose-600 hover:text-rose-700 flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-rose-50"
            id="btn-clear-prog-tracker"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Reset Log
          </button>
        )}
      </div>

      {/* --- Tab 1: ANALYTICS VIEW --- */}
      {activeTab === "analytics" && (
        <div className="space-y-6 animate-fade-in">
          {progLogs.length === 0 ? (
            <div className="rounded-[32px] border border-slate-100 bg-white p-12 text-center max-w-xl mx-auto shadow-xs">
              <BarChart2 className="mx-auto h-12 w-12 text-slate-300 mb-4" />
              <h3 className="text-xl font-bold text-slate-900 tracking-wide uppercase italic">No Progress Metrics Registered</h3>
              <p className="text-sm text-slate-500 mt-2 leading-relaxed font-sans">
                Log a workout session first using the <strong className="font-bold text-slate-700">Log Workout</strong> tab above. You'll be able to track dates, sets, reps and weights to see a full progression chart.
              </p>
              <button
                onClick={() => setActiveTab("log")}
                className="mt-6 inline-flex items-center justify-center rounded-2xl bg-slate-900 text-white font-black px-6 py-3.5 text-xs uppercase tracking-wider hover:bg-slate-800"
              >
                Log First Session
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6">
              
              {/* Weight Progression Chart */}
              <div className="rounded-[32px] border border-slate-100 bg-white p-5 sm:p-6 space-y-6 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <span className="text-[11px] uppercase tracking-widest text-blue-600 font-extrabold block">Strength Over Time</span>
                    <h2 className="text-xl font-black text-slate-900 uppercase mt-0.5">Weight Progression</h2>
                  </div>

                  {/* Dropdown for unique exercises */}
                  <div className="relative">
                    <select
                      value={chartExName}
                      onChange={(e) => setChartExName(e.target.value)}
                      className="min-h-[44px] cursor-pointer rounded-xl border border-line bg-graphite px-4 py-2.5 text-xs font-semibold text-ink focus:border-volt focus:outline-none"
                    >
                      {uniqueLoggedExercises.map(name => (
                        <option key={name} value={name} className="bg-carbon text-ink">
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {chartData.length < 2 ? (
                  <div className="flex h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-graphite/60 p-8 text-center">
                    <Sparkles className="mb-2.5 h-7 w-7 text-volt" strokeWidth={1.5} />
                    <p className="text-xs font-semibold uppercase tracking-wider text-ink">Awaiting Progressive Entries</p>
                    <p className="mt-1.5 max-w-xs text-[11px] leading-relaxed text-ink-3">
                      Log at least <span className="font-numeric tabular-nums">2</span> distinct date entries for <strong className="font-semibold text-ink">{chartExName}</strong> to plot a progression curve.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-end gap-4 text-[11px] font-medium text-ink-2">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-volt" /> Peak Load (lbs)
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-emerald" /> Max Reps
                      </span>
                    </div>
                    <div className="h-72 w-full font-sans text-[11px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData} margin={{ top: 10, right: 10, left: -16, bottom: 5 }}>
                          <XAxis
                            dataKey="date"
                            stroke="var(--ink-3)"
                            tick={{ fill: "var(--ink-3)", fontSize: 11 }}
                            axisLine={{ stroke: "var(--line)" }}
                            tickLine={false}
                          />
                          <YAxis
                            stroke="var(--ink-3)"
                            tick={{ fill: "var(--ink-3)", fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "var(--carbon)",
                              borderColor: "var(--line)",
                              borderRadius: "12px",
                              color: "var(--ink)",
                              boxShadow: "var(--shadow-lg)",
                            }}
                            labelStyle={{ color: "var(--ink-2)", marginBottom: "4px" }}
                            itemStyle={{ color: "var(--ink)" }}
                          />
                          <Line
                            type="monotone"
                            dataKey="maxWeight"
                            name="Peak Load (lbs)"
                            stroke="var(--volt)"
                            strokeWidth={2}
                            dot={false}
                            activeDot={{ r: 5, fill: "var(--volt)", strokeWidth: 0 }}
                          />
                          <Line
                            type="monotone"
                            dataKey="maxReps"
                            name="Max Reps"
                            stroke="var(--emerald)"
                            strokeWidth={1.75}
                            dot={false}
                            activeDot={{ r: 4, fill: "var(--emerald)", strokeWidth: 0 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
                
                {/* Stats brief for selected ex */}
                <div className="grid grid-cols-1 gap-3 border-t border-line pt-4 text-xs text-ink-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-line bg-graphite p-3.5">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-3">First Logged Load</span>
                    <span className="font-numeric mt-1 block text-sm font-bold text-ink tabular-nums">
                      {chartData[0]?.maxWeight ?? 0} lbs ({chartData[0]?.maxReps ?? 0} reps)
                    </span>
                  </div>
                  <div className="rounded-xl border border-line bg-graphite p-3.5">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-3">Personal Record (PR)</span>
                    <span className="font-numeric mt-1 block text-sm font-bold text-emerald tabular-nums">
                      {Math.max(...chartData.map(d => d.maxWeight), 0)} lbs
                    </span>
                  </div>
                  <div className="rounded-xl border border-line bg-graphite p-3.5">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-volt">Total Rep Volume</span>
                    <span className="font-numeric mt-1 block text-sm font-bold text-ink tabular-nums">
                      {chartData.reduce((acc, d) => acc + d.totalVolume, 0)} total rep-lbs
                    </span>
                  </div>
                </div>
              </div>

              {/* Training Frequency & Consistency */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
                
                {/* Frequency chart container */}
                <div className="space-y-6 rounded-[24px] border border-line bg-carbon p-5 md:col-span-7">
                  <div>
                    <span className="block text-[11px] font-semibold uppercase tracking-widest text-volt">Weekly Consistency</span>
                    <h2 className="font-display mt-0.5 text-lg font-bold tracking-tight text-ink">Workout Frequency</h2>
                  </div>

                  <div className="h-56 w-full font-sans text-[11px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={freqData} margin={{ top: 5, right: 5, left: -24, bottom: 5 }}>
                        <XAxis
                          dataKey="date"
                          stroke="var(--ink-3)"
                          tick={{ fill: "var(--ink-3)", fontSize: 11 }}
                          axisLine={{ stroke: "var(--line)" }}
                          tickLine={false}
                        />
                        <YAxis
                          stroke="var(--ink-3)"
                          tick={{ fill: "var(--ink-3)", fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                          allowDecimals={false}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "var(--carbon)",
                            borderColor: "var(--line)",
                            borderRadius: "12px",
                            color: "var(--ink)",
                            boxShadow: "var(--shadow-lg)",
                          }}
                          cursor={{ fill: "var(--line-faint)" }}
                        />
                        <Bar dataKey="Sessions" name="Completed Sessions" fill="var(--volt)" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <p className="rounded-xl border border-line bg-graphite p-3.5 text-[11px] leading-relaxed text-ink-2">
                    Training consistency generates active muscle remodeling. Keep logging your sessions to maintain a high performance frequency.
                  </p>
                </div>

                {/* Core insights metrics panel */}
                <div className="flex flex-col justify-between rounded-[24px] border border-line bg-carbon p-6 md:col-span-5">
                  <div>
                    <span className="block text-[11px] font-semibold uppercase tracking-widest text-ink-3">Insights</span>
                    <h3 className="font-display mb-4 mt-0.5 text-lg font-bold tracking-tight text-ink">Consolidated Metrics</h3>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between border-b border-line pb-3 text-xs">
                        <span className="font-medium text-ink-2">Total Registered Entries</span>
                        <span className="font-numeric font-bold text-ink tabular-nums">{progLogs.length} Sessions</span>
                      </div>
                      <div className="flex items-center justify-between border-b border-line pb-3 text-xs">
                        <span className="font-medium text-ink-2">Unique Movements Loaded</span>
                        <span className="font-numeric font-bold text-ink tabular-nums">{uniqueLoggedExercises.length} Movements</span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink-2">Most Active Day</span>
                        <span className="font-semibold uppercase text-volt">Sunday</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 flex items-start gap-3 rounded-2xl border border-line bg-graphite p-4">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-volt" strokeWidth={1.5} />
                    <p className="text-[11px] leading-relaxed text-ink-2">
                      All your progress logs reside strictly in local client storage, completely isolated and safe on your device.
                    </p>
                  </div>
                </div>

              </div>

            </div>
          )}
        </div>
      )}

      {/* --- Tab 2: WORKOUT LOGGER FORM --- */}
      {activeTab === "log" && (
        <div className="mx-auto max-w-3xl overflow-hidden rounded-[24px] border border-line bg-carbon p-6 sm:p-8 animate-fade-in">
          <div className="mb-6">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-volt">New Performance Log</span>
            <h2 className="font-display mt-0.5 text-xl font-bold tracking-tight text-ink">Manual Entry Console</h2>
            <p className="mt-1 text-xs text-ink-2">Record dates, movements, sets, and loads to lock in precise strength progress charts.</p>
          </div>

          <form onSubmit={handleFormSubmit} className="space-y-6">
            
            {/* Meta Row: Date & Title */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Workout Date</label>
                <input
                  type="date"
                  required
                  value={logDate}
                  onChange={(e) => setLogDate(e.target.value)}
                  className="font-numeric min-h-[44px] w-full rounded-xl border border-line bg-graphite px-4 py-2.5 text-sm text-ink tabular-nums focus:border-volt focus:outline-none"
                />
              </div>

              <div className="space-y-2">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Workout Name / Block</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Upper Body Power, Squat PR day..."
                  value={logTitle}
                  onChange={(e) => setLogTitle(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-line bg-graphite px-4 py-2.5 text-sm text-ink placeholder-ink-3 focus:border-volt focus:outline-none"
                />
              </div>
            </div>

            {/* Dynamic Exercise Logs stack */}
            <div className="space-y-4 border-t border-line pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-widest text-ink-3">Exercises & Sets performed</h3>
                <button
                  type="button"
                  onClick={handleAddFormExercise}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-volt transition hover:bg-volt/10 active:scale-[0.98]"
                >
                  <PlusCircle className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Add Exercise
                </button>
              </div>

              <div className="space-y-4">
                {formExercises.map((ex, exIdx) => (
                  <div 
                    key={exIdx}
                    className="relative space-y-4 rounded-2xl border border-line bg-graphite p-4 sm:p-5"
                  >
                    {/* Delete exercise button */}
                    {formExercises.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveFormExercise(exIdx)}
                        className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-xl text-ink-3 transition hover:bg-ember/10 hover:text-ember"
                        title="Remove Exercise"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                    )}

                    {/* Ex Selection */}
                    <div className="w-full space-y-2 sm:max-w-md">
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Select Exercise</label>
                      <select
                        value={ex.exerciseName}
                        onChange={(e) => handleFormExNameChange(exIdx, e.target.value)}
                        className="min-h-[44px] w-full rounded-xl border border-line bg-carbon px-3 py-2.5 text-xs font-semibold text-ink focus:border-volt focus:outline-none"
                      >
                        {DEFAULT_DEMOS.map(name => (
                          <option key={name} value={name} className="bg-carbon text-ink">{name}</option>
                        ))}
                        {/* Custom types supported */}
                        <option value="Dumbbell Bicep Curls" className="bg-carbon text-ink">Dumbbell Bicep Curls</option>
                        <option value="Dumbbell Shoulder Press" className="bg-carbon text-ink">Dumbbell Shoulder Press</option>
                        <option value="Bodyweight Pull-ups" className="bg-carbon text-ink">Bodyweight Pull-ups</option>
                        <option value="Kettlebell Swings" className="bg-carbon text-ink">Kettlebell Swings</option>
                      </select>
                    </div>

                    {/* Sets headers and rows */}
                    <div className="space-y-2 border-t border-line pt-3">
                      <div className="grid grid-cols-12 gap-3 px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
                        <div className="col-span-2">Set</div>
                        <div className="col-span-4">Reps Done</div>
                        <div className="col-span-4">Weight (lbs)</div>
                        <div className="col-span-2 text-center">Delete</div>
                      </div>

                      {/* Set Inputs */}
                      <div className="space-y-2">
                        {ex.sets.map((set, setIdx) => (
                          <div 
                            key={setIdx}
                            className="grid grid-cols-12 items-center gap-3"
                          >
                            <div className="col-span-2 pl-1 font-numeric text-xs font-semibold text-ink-2 tabular-nums">
                              #{setIdx + 1}
                            </div>
                            
                            <div className="col-span-4">
                              <input
                                type="number"
                                required
                                min="0"
                                value={set.reps}
                                onChange={(e) => handleFormSetChange(exIdx, setIdx, "reps", parseInt(e.target.value) || 0)}
                                className="font-numeric min-h-[40px] w-full rounded-lg border border-line bg-carbon px-3 py-1.5 text-xs font-semibold text-ink tabular-nums focus:border-volt focus:outline-none"
                              />
                            </div>

                            <div className="col-span-4">
                              <input
                                type="number"
                                required
                                min="0"
                                placeholder="0 for bodyweight"
                                value={set.weight}
                                onChange={(e) => handleFormSetChange(exIdx, setIdx, "weight", parseFloat(e.target.value) || 0)}
                                className="font-numeric min-h-[40px] w-full rounded-lg border border-line bg-carbon px-3 py-1.5 text-xs font-semibold text-ink tabular-nums focus:border-volt focus:outline-none"
                              />
                            </div>

                            <div className="col-span-2 flex justify-center">
                              <button aria-label="Remove this set"
                                type="button"
                                disabled={ex.sets.length <= 1}
                                onClick={() => handleRemoveFormSet(exIdx, setIdx)}
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-ink-3 transition hover:bg-ember/10 hover:text-ember disabled:cursor-not-allowed disabled:opacity-20"
                              >
                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAddFormSet(exIdx)}
                        className="mt-1 flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-volt transition hover:bg-volt/10"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.5} /> Add Set
                      </button>
                    </div>

                  </div>
                ))}
              </div>
            </div>

            {/* Feelings & Notes */}
            <div className="space-y-4 border-t border-line pt-4">
              <div className="space-y-2">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Session Feel</label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {(["Energetic", "Tired", "Satisfied", "Sore", "Exhausted"] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setLogFeeling(opt)}
                      className={`min-h-[44px] rounded-xl border px-2 py-2 text-center text-xs font-semibold transition active:scale-[0.98] ${
                        logFeeling === opt
                          ? "border-volt bg-volt/15 text-ink"
                          : "border-line bg-graphite text-ink-2 hover:border-line-strong"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Training Notes (Optional)</label>
                <textarea
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder="Record settings, barbell speed, recovery state, or physical performance details..."
                  rows={2}
                  className="w-full rounded-xl border border-line bg-graphite p-3 text-xs text-ink placeholder-ink-3 focus:border-volt focus:outline-none"
                />
              </div>
            </div>

            {/* Submit */}
            <button
              type="submit"
              className="min-h-[48px] w-full rounded-2xl bg-volt py-3.5 text-center text-xs font-bold uppercase tracking-widest text-void transition hover:brightness-110 active:scale-[0.98]"
              id="btn-log-session-submit"
            >
              Commit Session Log
            </button>

          </form>
        </div>
      )}

      {/* --- Tab 3: SESSION HISTORY LIST --- */}
      {activeTab === "history" && (
        <div className="space-y-4 animate-fade-in">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-ink-3">
            Detailed Sessions Registry (<span className="font-numeric tabular-nums">{progLogs.length}</span>)
          </h2>
          
          {progLogs.length === 0 ? (
            <div className="rounded-2xl border border-line bg-carbon p-8 text-center text-sm text-ink-2">
              No sessions tracked yet. Create one above!
            </div>
          ) : (
            <div className="space-y-3">
              {progLogs.map((log) => {
                const isExpanded = expandedLogId === log.id;
                return (
                  <div 
                    key={log.id}
                    className={`rounded-2xl border bg-carbon transition ${
                      isExpanded 
                        ? "border-volt/50" 
                        : "border-line hover:border-line-strong"
                    }`}
                  >
                    
                    {/* Collapsed Header Bar */}
                    <div 
                      onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                      className="flex cursor-pointer select-none items-center justify-between gap-4 p-5"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="max-w-xs truncate text-sm font-bold tracking-tight text-ink sm:max-w-md sm:text-base">
                            {log.workoutTitle}
                          </h3>
                          <span className="inline-flex items-center gap-1 rounded-full border border-volt/25 bg-volt/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-volt">
                            {log.feeling}
                          </span>
                        </div>
                        
                        <div className="flex items-center gap-2.5 text-xs font-medium text-ink-3">
                          <span className="font-numeric tabular-nums">{new Date(log.date).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</span>
                          <span>•</span>
                          <span className="font-numeric tabular-nums">{log.exercises.length} Movements Logged</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteLog(log.id);
                          }}
                          className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-3 transition hover:bg-ember/10 hover:text-ember"
                          title="Delete entry"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                        
                        <div className="text-ink-2">
                          {isExpanded ? <ChevronUp className="h-5 w-5" strokeWidth={1.5} /> : <ChevronDown className="h-5 w-5" strokeWidth={1.5} />}
                        </div>
                      </div>
                    </div>

                    {/* Expanded Detail area */}
                    {isExpanded && (
                      <div className="space-y-4 border-t border-line px-5 pb-5 pt-4">
                        
                        {log.notes && (
                          <div className="rounded-xl border border-line bg-graphite p-3.5 text-xs italic text-ink-2">
                            &ldquo;{log.notes}&rdquo;
                          </div>
                        )}

                        <div className="space-y-3">
                          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Movement Loadouts</h4>
                          
                          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            {log.exercises.map((ex, exIdx) => (
                              <div key={exIdx} className="space-y-2 rounded-xl border border-line bg-graphite p-4">
                                <span className="block border-b border-line pb-1.5 text-xs font-bold text-ink">
                                  {ex.exerciseName}
                                </span>
                                
                                <div className="space-y-1.5 text-xs">
                                  {ex.sets.map((set, setIdx) => (
                                    <div key={setIdx} className="flex items-center justify-between font-numeric text-[11px] text-ink-3 tabular-nums">
                                      <span>Set #{setIdx + 1}</span>
                                      <span className="font-semibold text-ink">
                                        {set.reps} reps {set.weight > 0 ? `@ ${set.weight} lbs` : "• Bodyweight"}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                      </div>
                    )}

                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Custom Confirmation Modal */}
      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        danger={true}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState(c => ({ ...c, open: false }))}
      />

    </div>
  );
}
