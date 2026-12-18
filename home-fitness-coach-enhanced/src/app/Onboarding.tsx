import { track } from "../core/track";
import { EV } from "../core/analyticsEvents";
import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Sparkles, Trophy, ChevronRight, ChevronLeft } from "lucide-react";
import Dumbbell3D from "../features/exercises/Dumbbell3DLazy";
import heroPullupStrip from "../assets/ui/hero-pullup-strip.jpg";
import { tapFeedback, successFeedback } from "../core/haptics";
import { SPRING_SNAP, SPRING_WEIGHTED } from "../design/motion";
import { useT, type TKey } from "../i18n";
import LanguageSwitch from "../shared/LanguageSwitch";

const SLIDES = [
  {
    icon: Sparkles,
    hero3d: false,
    heroPhoto: true,
    title: "onb.s1.title" as TKey,
    body: "onb.s1.body" as TKey,
  },
  {
    icon: Trophy,
    hero3d: false,
    heroPhoto: false,
    title: "onb.s2.title" as TKey,
    body: "onb.s2.body" as TKey,
  },
];

export default function Onboarding({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const slide = SLIDES[step];
  const Icon = slide.icon;
  const isLast = step === SLIDES.length - 1;

  const goTo = (delta: number) => {
    tapFeedback();
    setDirection(delta);
    track(EV.onboardingStep, { step: Math.max(0, Math.min(SLIDES.length - 1, step + delta)) });
    setStep((s) => Math.max(0, Math.min(SLIDES.length - 1, s + delta)));
  };

  const handleFinish = () => {
    successFeedback();
    track(EV.onboardingComplete);
    onDone();
  };

  return (
    <div
      className="fixed inset-0 z-[210] flex flex-col justify-between bg-void px-5 text-ink"
      style={{
        paddingTop: "max(1rem, calc(env(safe-area-inset-top, 0px) + 12px))",
        paddingBottom: "max(1.5rem, calc(env(safe-area-inset-bottom, 0px) + 20px))",
      }}
    >
      {/* Top bar: Language switcher + Skip */}
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <LanguageSwitch />
        <button
          type="button"
          onClick={handleFinish}
          aria-label={t("onb.skipAria")}
          className="min-h-[40px] rounded-full px-3 text-xs font-semibold text-ink-2 transition hover:text-ink"
        >
          {t("common.skip")}
        </button>
      </div>

      {/* Centered content */}
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center py-6">
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div
            key={step}
            custom={direction}
            initial={{ opacity: 0, x: direction > 0 ? 28 : -28 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction > 0 ? -28 : 28 }}
            transition={SPRING_WEIGHTED}
            className="w-full text-center"
          >
            {slide.heroPhoto ? (
              <div className="relative mx-auto h-64 w-full overflow-hidden rounded-[28px] border border-line bg-carbon shadow-lg">
                <img
                  src={heroPullupStrip}
                  alt=""
                  className="h-full w-full object-cover object-[50%_25%]"
                  draggable={false}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
              </div>
            ) : (
              <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-3xl border border-line bg-carbon text-volt shadow-sm">
                {slide.hero3d ? (
                  <Dumbbell3D size={64} />
                ) : (
                  <Icon className="h-10 w-10 text-volt" strokeWidth={1.5} />
                )}
              </div>
            )}

            <h1 className="font-display mt-8 text-3xl font-bold tracking-tight text-ink">
              {t(slide.title)}
            </h1>
            <p className="mx-auto mt-2.5 max-w-[30ch] text-sm leading-relaxed text-ink-2">
              {t(slide.body)}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom controls */}
      <div className="mx-auto w-full max-w-md space-y-5">
        <div className="flex items-center justify-center gap-1.5">
          {SLIDES.map((_, i) => (
            <button
              key={i}
              onClick={() => {
                tapFeedback();
                setDirection(i > step ? 1 : -1);
                setStep(i);
              }}
              aria-label={t("onb.gotoAria", { n: i + 1 })}
              className={`h-1.5 rounded-full transition-all ${
                i === step ? "w-6 bg-volt" : "w-1.5 bg-line-strong hover:bg-ink-3"
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          {step > 0 && (
            <motion.button
              type="button"
              transition={SPRING_SNAP}
              onClick={() => goTo(-1)}
              className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl border border-line bg-carbon text-ink-2 transition hover:border-line-strong hover:text-ink active:scale-[0.98]"
              aria-label={t("onb.prevAria")}
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={1.5} />
            </motion.button>
          )}
          <motion.button
            type="button"
            transition={SPRING_SNAP}
            onClick={() => (isLast ? handleFinish() : goTo(1))}
            className="flex min-h-[52px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-volt text-sm font-bold text-void transition active:scale-[0.98]"
          >
            <span>{isLast ? t("onb.start") : t("onb.next")}</span>
            <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
          </motion.button>
        </div>
      </div>
    </div>
  );
}
