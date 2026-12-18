import React, { useMemo, useState } from "react";
import { motion, AnimatePresence, type Transition, type Variants } from "motion/react";
import {
  Mars, NonBinary, ChevronRight, ChevronLeft, X, Sparkles,
  Ruler, Weight, Cake, Check, Minus, Plus, SkipForward
} from "lucide-react";
import { calculateBMI, bmiCategory, cmToFtIn, ftInToCm, kgToLb, lbToKg } from "../features/progress/wellness";
import Dumbbell3D from "../features/exercises/Dumbbell3DLazy";
import { audio } from "../core/audio";
import { createPortal } from "react-dom";
import { Venus as VenusIcon } from "lucide-react";
import { useBackClose } from "../core/backStack";
import coachMalePhoto from "../assets/coach/coach-male.png";
import coachFemalePhoto from "../assets/coach/coach-female.png";

type Gender = "male" | "female" | "other";

export interface PersonalizeData {
  gender?: Gender;
  age?: number;
  heightCm?: number;
  weightKg?: number;
}

interface PersonalizeFlowProps {
  mode: "onboarding" | "edit";
  initial: PersonalizeData;
  onComplete: (data: PersonalizeData) => void;
  onSkip?: () => void;
  onClose?: () => void;
}

// The "race" step is gone. It existed only to pick which of two
// photographic models appeared in the Academy; now that every demo is the
// posed figure, the question had no effect on anything and was asking a
// new user to state their race before they had seen the app.
const ONBOARDING_STEPS = ["choice", "gender", "age", "height", "weight", "summary"] as const;
const EDIT_STEPS = ["gender", "age", "height", "weight", "summary"] as const;

const stepVariants: Variants = {
  enter: (dir: number) => ({ x: dir > 0 ? 28 : -28, opacity: 0, scale: 0.98 }),
  center: { x: 0, opacity: 1, scale: 1, transition: { duration: 0.18, ease: "easeOut" as const } },
  exit: (dir: number) => ({ x: dir > 0 ? -28 : 28, opacity: 0, scale: 0.98, transition: { duration: 0.12, ease: "easeIn" as const } }),
};

const springTransition: Transition = { duration: 0.2, ease: "easeOut" as const };

function GenderCard({
  active, onClick, icon: Icon, label, photo,
}: { active: boolean; onClick: () => void; icon?: any; label: string; glow?: string; ringColors?: string; photo?: string }) {
  return (
    <motion.button
      onClick={onClick}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.98 }}
      className={`relative flex flex-1 flex-col items-center gap-3 overflow-hidden rounded-[26px] border p-4 pt-5 transition-colors ${
        active ? "border-volt bg-graphite shadow-sm" : "border-line bg-carbon hover:border-line-strong"
      }`}
    >
      <motion.div
        animate={{ scale: active ? 1.04 : 1 }}
        transition={springTransition}
        className="relative h-20 w-20"
      >
        <div
          className={`h-full w-full overflow-hidden rounded-full bg-graphite transition ${
            active ? "ring-2 ring-volt ring-offset-2 ring-offset-carbon" : "ring-1 ring-line"
          }`}
        >
          {photo ? (
            <img src={photo} alt="" className="h-full w-full object-cover object-top" draggable={false} />
          ) : (
            <div className={`flex h-full w-full items-center justify-center ${active ? "bg-volt text-void" : "bg-graphite text-ink-2"}`}>
              {Icon && <Icon className="h-8 w-8" />}
            </div>
          )}
        </div>
        {active && (
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={springTransition} className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full bg-volt text-void">
            <Check className="h-3.5 w-3.5" strokeWidth={3} />
          </motion.div>
        )}
      </motion.div>

      <span className={`text-xs font-bold uppercase tracking-wider ${active ? "text-ink" : "text-ink-2"}`}>{label}</span>
    </motion.button>
  );
}

function NumberStepper({
  value, onChange, min, max, step = 1, suffix = "",
}: { value: number; onChange: (n: number) => void; min: number; max: number; step?: number; suffix?: string }) {
  return (
    <div className="flex flex-col items-center gap-6">
      <AnimatePresence mode="popLayout">
        <motion.div
          key={value}
          initial={{ y: 14, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -14, opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="text-7xl font-black tracking-tighter text-ink tabular-nums"
        >
          {value}<span className="ml-1 text-2xl font-bold text-ink-2">{suffix}</span>
        </motion.div>
      </AnimatePresence>

      <div className="flex w-full items-center gap-4">
        <motion.button
          onClick={() => onChange(Math.max(min, value - step))}
          aria-label="Decrease"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-line bg-carbon text-ink hover:border-line-strong"
        >
          <Minus className="h-5 w-5" />
        </motion.button>

        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={e => onChange(parseFloat(e.target.value))}
          className="h-1.5 w-full flex-1 cursor-pointer appearance-none rounded-full bg-graphite accent-[var(--volt)]"
        />

        <motion.button
          onClick={() => onChange(Math.min(max, value + step))}
          aria-label="Increase"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-line bg-carbon text-ink hover:border-line-strong"
        >
          <Plus className="h-5 w-5" />
        </motion.button>
      </div>
    </div>
  );
}

export default function PersonalizeFlow({ mode, initial, onComplete, onSkip, onClose }: PersonalizeFlowProps) {
  const steps = mode === "onboarding" ? ONBOARDING_STEPS : EDIT_STEPS;
  const [stepIndex, setStepIndex] = useState(0);
  const [direction, setDirection] = useState(1);

  useBackClose(mode === "edit" && Boolean(onClose), () => onClose?.());
  const [gender, setGender] = useState<Gender | undefined>(initial.gender ?? "male");
  const [age, setAge] = useState(initial.age ?? 25);
  const [heightCm, setHeightCm] = useState(initial.heightCm ?? 170);
  const [weightKg, setWeightKg] = useState(initial.weightKg ?? 65);
  const [heightUnit, setHeightUnit] = useState<"cm" | "ft">("cm");
  const [weightUnit, setWeightUnit] = useState<"kg" | "lb">("kg");

  // Each question is genuinely optional: a value only "counts" once the
  // person actually accepts that step (via Continue). The top-right "Skip"
  // link advances without marking the step touched, so a skipped question
  // is saved as unset rather than silently persisting a default number.
  const [touched, setTouched] = useState<Record<string, boolean>>({
    gender: initial.gender !== undefined,
    age: initial.age !== undefined,
    height: initial.heightCm !== undefined,
    weight: initial.weightKg !== undefined,
  });

  const step = steps[stepIndex];
  const questionSteps = steps.filter(s => s !== "choice" && s !== "summary");
  const questionPosition = questionSteps.indexOf(step as any);

  const go = (delta: number) => {
    setDirection(delta);
    setStepIndex(i => Math.max(0, Math.min(steps.length - 1, i + delta)));
  };

  const acceptAndGo = () => {
    setTouched(t => ({ ...t, [step]: true }));
    go(1);
  };

  const finish = () => {
    onComplete({
      gender: touched.gender ? gender : undefined,
      age: touched.age ? age : undefined,
      heightCm: touched.height ? heightCm : undefined,
      weightKg: touched.weight ? weightKg : undefined,
    });
  };

  const ftIn = useMemo(() => cmToFtIn(heightCm), [heightCm]);
  const lb = useMemo(() => kgToLb(weightKg), [weightKg]);
  const bmi = touched.height && touched.weight ? calculateBMI(heightCm, weightKg) : 0;
  const cat = bmiCategory(bmi);

  const catColorClass =
    cat.color === "blue" ? "text-cyan" :
    cat.color === "emerald" ? "text-emerald" :
    cat.color === "amber" ? "text-gold" :
    cat.color === "rose" ? "text-ember" : "text-ink-2";

  // Spoken narration on arrival at the summary screen — the same on-device
  // voice engine used mid-workout, so the personalize flow doesn't feel
  // silent even before any workout has started. Respects the user's saved
  // mute preference and never repeats for the same visit to this step.
  const announcedRef = React.useRef(false);
  React.useEffect(() => {
    if (step !== "summary" || announcedRef.current) return;
    announcedRef.current = true;
    const muted = localStorage.getItem("kinetic_sound_muted") === "true";
    audio.setMute(muted);
    const answered = [touched.gender, touched.age, touched.height, touched.weight].filter(Boolean).length;
    audio.speak(
      answered === 0
        ? "All set. You skipped personalization for now — you can add these details any time from Settings."
        : "You're all set. Your profile is saved, and your plan is now personalized."
    );
    return () => audio.stopSpeaking();
  }, [step]);

  const content = (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-void text-ink p-0 sm:p-6">
      <div className="relative flex h-full w-full max-w-lg flex-col overflow-hidden bg-void shadow-2xl sm:h-[min(880px,92vh)] sm:rounded-[36px] sm:border sm:border-line">

        {/* Top bar: progress + close/skip */}
        <div
          className="relative z-10 flex items-center gap-3 px-6 pb-2"
          style={{ paddingTop: "max(1.5rem, calc(env(safe-area-inset-top, 0px) + 12px))" }}
        >
          {step !== "choice" && stepIndex > 0 && (
            <button aria-label="Previous step" onClick={() => go(-1)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-carbon text-ink-2 hover:text-ink">
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}

          {questionPosition >= 0 && (
            <div className="flex flex-1 items-center gap-1.5">
              {questionSteps.map((_, i) => (
                <div key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-graphite">
                  {i <= questionPosition && (
                    <motion.div layoutId={`fill-${i}`} className="h-full rounded-full bg-volt" initial={{ width: 0 }} animate={{ width: "100%" }} transition={springTransition} />
                  )}
                </div>
              ))}
            </div>
          )}

          {(step === "choice" || step === "summary") && <div className="flex-1" />}

          {mode === "edit" && (
            <button onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-carbon text-ink-2 hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          )}
          {mode !== "edit" && questionPosition >= 0 && (
            <button onClick={() => go(1)} className="flex shrink-0 items-center gap-1 rounded-full border border-line bg-carbon px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-2 hover:text-ink">
              Skip <SkipForward className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Step content */}
        <div className="relative z-10 flex flex-1 items-start justify-center overflow-y-auto px-6 pt-10 pb-8 sm:pt-14">
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={step}
              custom={direction}
              variants={stepVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={springTransition}
              className="w-full"
            >
              {step === "choice" && (
                <div className="text-center">
                  <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl border border-line bg-carbon">
                    <Dumbbell3D size={72} />
                  </div>
                  <h1 className="font-display mt-6 text-3xl font-black leading-tight tracking-tight text-ink">Let's personalize<br/>your plan</h1>
                  <p className="mx-auto mt-3 max-w-xs text-sm leading-6 text-ink-2">
                    Four quick questions help tailor your workouts and calorie estimates.
                  </p>
                  <div className="mt-8 space-y-3">
                    <motion.button onClick={() => go(1)} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-volt py-4 text-sm font-bold text-void">
                      <Sparkles className="h-4 w-4" /> Personalize
                    </motion.button>
                    <button onClick={onSkip} className="w-full rounded-2xl border border-line bg-carbon py-4 text-sm font-semibold text-ink-2 hover:text-ink">
                      Skip for now
                    </button>
                  </div>
                </div>
              )}

              {step === "gender" && (
                <div>
                  <p className="text-center text-[11px] font-bold uppercase tracking-[0.2em] text-volt">Step {questionPosition + 1} of {questionSteps.length}</p>
                  <h2 className="font-display mt-3 text-center text-2xl font-bold text-ink">Gender</h2>
                  <div className="mt-8 grid grid-cols-3 gap-2.5 sm:gap-4">
                    <GenderCard active={gender === "male"} onClick={() => setGender("male")} icon={Mars} label="Male" glow="bg-volt/10" ringColors="var(--volt), transparent" photo={coachMalePhoto} />
                    <GenderCard active={gender === "female"} onClick={() => setGender("female")} icon={VenusIcon} label="Female" glow="bg-volt/10" ringColors="var(--volt), transparent" photo={coachFemalePhoto} />
                    <GenderCard active={gender === "other"} onClick={() => setGender("other")} icon={NonBinary} label="Other" glow="bg-volt/10" ringColors="var(--volt), transparent" />
                  </div>
                  <motion.button
                    disabled={!gender}
                    onClick={acceptAndGo}
                    className="mt-8 flex w-full items-center justify-center gap-2 rounded-2xl bg-volt py-4 text-sm font-bold text-void disabled:opacity-30"
                  >
                    Continue <ChevronRight className="h-4 w-4" />
                  </motion.button>
                </div>
              )}

              {step === "age" && (
                <div>
                  <p className="text-center text-[11px] font-bold uppercase tracking-[0.2em] text-volt">Step {questionPosition + 1} of {questionSteps.length}</p>
                  <div className="mx-auto mt-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-carbon text-volt"><Cake className="h-5 w-5" /></div>
                  <h2 className="font-display mt-4 text-center text-2xl font-bold text-ink">Age</h2>
                  <div className="mt-8">
                    <NumberStepper value={age} onChange={setAge} min={10} max={90} suffix="yrs" />
                  </div>
                  <motion.button onClick={acceptAndGo} className="mt-10 flex w-full items-center justify-center gap-2 rounded-2xl bg-volt py-4 text-sm font-bold text-void">
                    Continue <ChevronRight className="h-4 w-4" />
                  </motion.button>
                </div>
              )}

              {step === "height" && (
                <div>
                  <p className="text-center text-[11px] font-bold uppercase tracking-[0.2em] text-volt">Step {questionPosition + 1} of {questionSteps.length}</p>
                  <div className="mx-auto mt-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-carbon text-volt"><Ruler className="h-5 w-5" /></div>
                  <h2 className="font-display mt-4 text-center text-2xl font-bold text-ink">Height</h2>

                  <div className="mx-auto mt-5 flex w-fit rounded-full border border-line bg-carbon p-1">
                    {(["cm", "ft"] as const).map(u => (
                      <button key={u} onClick={() => setHeightUnit(u)} className={`rounded-full px-4 py-1.5 text-[11px] font-bold uppercase ${heightUnit === u ? "bg-volt text-void" : "text-ink-2"}`}>{u === "cm" ? "cm" : "ft / in"}</button>
                    ))}
                  </div>

                  <div className="mt-8">
                    {heightUnit === "cm" ? (
                      <NumberStepper value={heightCm} onChange={setHeightCm} min={120} max={220} suffix="cm" />
                    ) : (
                      <div className="flex flex-col items-center gap-6">
                        <div className="text-7xl font-black tracking-tighter text-ink tabular-nums">
                          {ftIn.ft}<span className="text-3xl text-ink-2">'</span>{ftIn.inch}<span className="text-3xl text-ink-2">"</span>
                        </div>
                        <input
                          type="range" min={48} max={84} value={Math.round(heightCm / 2.54)}
                          onChange={e => setHeightCm(ftInToCm(Math.floor(parseInt(e.target.value) / 12), parseInt(e.target.value) % 12))}
                          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-graphite accent-[var(--volt)]"
                        />
                      </div>
                    )}
                  </div>
                  <motion.button onClick={acceptAndGo} className="mt-10 flex w-full items-center justify-center gap-2 rounded-2xl bg-volt py-4 text-sm font-bold text-void">
                    Continue <ChevronRight className="h-4 w-4" />
                  </motion.button>
                </div>
              )}

              {step === "weight" && (
                <div>
                  <p className="text-center text-[11px] font-bold uppercase tracking-[0.2em] text-volt">Step {questionPosition + 1} of {questionSteps.length}</p>
                  <div className="mx-auto mt-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-carbon text-volt"><Weight className="h-5 w-5" /></div>
                  <h2 className="font-display mt-4 text-center text-2xl font-bold text-ink">Weight</h2>

                  <div className="mx-auto mt-5 flex w-fit rounded-full border border-line bg-carbon p-1">
                    {(["kg", "lb"] as const).map(u => (
                      <button key={u} onClick={() => setWeightUnit(u)} className={`rounded-full px-4 py-1.5 text-[11px] font-bold uppercase ${weightUnit === u ? "bg-volt text-void" : "text-ink-2"}`}>{u}</button>
                    ))}
                  </div>

                  <div className="mt-8">
                    {weightUnit === "kg" ? (
                      <NumberStepper value={weightKg} onChange={setWeightKg} min={30} max={180} suffix="kg" />
                    ) : (
                      <NumberStepper value={lb} onChange={v => setWeightKg(lbToKg(v))} min={66} max={400} suffix="lb" />
                    )}
                  </div>
                  <motion.button onClick={acceptAndGo} className="mt-10 flex w-full items-center justify-center gap-2 rounded-2xl bg-volt py-4 text-sm font-bold text-void">
                    Continue <ChevronRight className="h-4 w-4" />
                  </motion.button>
                </div>
              )}

              {step === "summary" && (
                <div className="text-center">
                  <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={springTransition} className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-volt text-void">
                    <Check className="h-8 w-8" strokeWidth={3} />
                  </motion.div>
                  <h1 className="font-display mt-6 text-2xl font-bold text-ink">Ready</h1>
                  <div className="mt-7 grid grid-cols-2 gap-3">
                    <div className="rounded-2xl border border-line bg-carbon p-4 text-left">
                      <p className="text-[11px] font-bold uppercase tracking-widest text-ink-3">Profile</p>
                      <p className="mt-1 text-sm font-bold text-ink capitalize">
                        {touched.gender ? (gender === "other" ? "Other" : gender) : "Skipped"} · {touched.age ? `${age}y` : "—"}
                      </p>
                      <p className="text-xs text-ink-2">{touched.height ? `${heightCm}cm` : "—"} · {touched.weight ? `${weightKg}kg` : "—"}</p>
                    </div>
                    <div className="rounded-2xl border border-line bg-carbon p-4 text-left">
                      <p className="text-[11px] font-bold uppercase tracking-widest text-ink-3">BMI</p>
                      <p className="mt-1 text-2xl font-bold text-ink">{bmi > 0 ? bmi : "—"}</p>
                      <p className={`text-xs font-bold ${catColorClass}`}>{cat.label}</p>
                    </div>
                  </div>

                  <motion.button onClick={finish} className="mt-8 flex w-full items-center justify-center gap-2 rounded-2xl bg-volt py-4 text-sm font-bold text-void">
                    {mode === "onboarding" ? "Get started" : "Save changes"} <ChevronRight className="h-4 w-4" />
                  </motion.button>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(content, document.body) : content;
}
