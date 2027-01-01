import { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  Dumbbell,
  Film,
  Swords,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { tapFeedback } from "../core/haptics";
import { useBonus } from "../core/bonusAccess";
import "../shared/gameShell.css";
import { SPRING_SNAP } from "../design/motion";

export type HubNavTarget =
  | "dashboard"
  | "reels"
  | "community"
  | "beast-duels"
  | "profile-hub"
  | "exercise-library";

export interface HubCommandCenterProps {
  currentView: string;
  onNavigate: (view: HubNavTarget) => void;
  className?: string;
  unreadCount?: number;
  avatarUrl?: string | null;
  userName?: string;
}

interface HubTabConfig {
  view: HubNavTarget;
  label: string;
  icon: LucideIcon;
  subtext?: string;
  isCenterHero?: boolean;
}

// Arena is the heart of the app, so it takes the raised centre slot.
const HUB_TABS: HubTabConfig[] = [
  { view: "dashboard", label: "Train", icon: Dumbbell, subtext: "Today's Plan" },
  { view: "reels", label: "Feed", icon: Film, subtext: "Motivation" },
  { view: "beast-duels", label: "Arena", icon: Swords, subtext: "1v1 Showdown", isCenterHero: true },
  { view: "community", label: "Tribe", icon: Users, subtext: "Squads & Chat" },
  { view: "profile-hub", label: "Profile", icon: UserRound, subtext: "Records & PRs" },
];

/**
 * HubCommandCenter — Native Mobile Tab Bar & Navigation Dock.
 *
 * Designed to Google Play Store production quality:
 * - Editorial dark dock surface (#12141C) with subtle 1px hairline border.
 * - Solid icon rendering with explicit width/height to eliminate icon vanishing during re-renders.
 * - Arena sits in the raised centre slot and keeps its accent colour even when another tab is open.
 * - Respects safe-area-inset-bottom clearance.
 */
export default function HubCommandCenter({
  currentView,
  onNavigate,
  className = "",
  avatarUrl,
  userName,
}: HubCommandCenterProps) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => { setAvatarFailed(false); }, [avatarUrl]);
  useEffect(() => {
    const isEditable = (el: Element | null) =>
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      (el instanceof HTMLElement && el.isContentEditable);
    const update = () => {
      const vvShrink =
        typeof window !== "undefined" &&
        window.visualViewport != null &&
        window.visualViewport.height < window.innerHeight * 0.78;
      setKeyboardOpen(Boolean(vvShrink || isEditable(document.activeElement)));
    };
    const onBlur = () => setTimeout(update, 60);
    window.addEventListener("focusin", update);
    window.addEventListener("focusout", onBlur);
    window.visualViewport?.addEventListener("resize", update);
    return () => {
      window.removeEventListener("focusin", update);
      window.removeEventListener("focusout", onBlur);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, []);
  const {scene}=useBonus();
  const isReels = currentView === "reels";
  if (keyboardOpen) return null;
  return (
    <nav
      aria-label="Bottom Navigation Bar" data-effect={scene}
      style={{ paddingBottom: "max(env(safe-area-inset-bottom, 0px), 10px)" }}
      className={`fixed inset-x-0 bottom-0 z-50 flex items-center justify-center border-t ${
        isReels
          ? "keep-dark border-white/10 bg-[#0A0B0F] text-white"
          : "border-line bg-void shadow-[0_-4px_20px_rgba(0,0,0,0.05)]"
      } ${className}`}
    >
      <div className="relative flex h-16 w-full max-w-lg items-center justify-around px-2">
        {HUB_TABS.map((tab) => {
          const isActive =
            currentView === tab.view ||
            (tab.view === "dashboard" &&
              ["exercise-library", "exercises", "workout-builder", "ai-generator", "programs"].includes(currentView)) ||
            (tab.view === "profile-hub" &&
              ["settings", "cloud-sync", "history-logs", "progress-tracker", "premium-hub", "privacy-policy"].includes(currentView));
          const Icon = tab.icon;

          if (tab.isCenterHero) {
            return (
              <motion.button
                key={tab.view}
                type="button"
                onClick={() => {
                  tapFeedback();
                  onNavigate(tab.view);
                }}
                transition={SPRING_SNAP}
                aria-current={isActive ? "page" : undefined}
                className="relative flex min-h-[48px] min-w-[56px] flex-1 flex-col items-center justify-center gap-0.5 px-2 py-1 focus:outline-none cursor-pointer select-none active:scale-[0.98]"
              >
                <div
                  className={`pulse-crest keep-dark flex h-9 w-11 items-center justify-center rounded-xl ${
                    isActive
                      ? "bg-volt text-void"
                      : isReels
                        ? "border border-white/15 bg-white/10 text-white"
                        : "bg-graphite text-volt border border-line"
                  }`}
                >
                  <Icon
                    style={{ width: "19px", height: "19px", flexShrink: 0 }}
                    strokeWidth={1.5}
                  />
                </div>
                <span
                  className={`text-[10px] font-semibold uppercase tracking-wider ${
                    isActive ? (isReels ? "text-white" : "text-volt") : isReels ? "text-white/60" : "text-ink-3"
                  }`}
                >
                  {tab.label}
                </span>
              </motion.button>
            );
          }

          const isProfileTab = tab.view === "profile-hub";

          return (
            <motion.button
              key={tab.view}
              type="button"
              onClick={() => {
                tapFeedback();
                onNavigate(tab.view);
              }}
              transition={SPRING_SNAP}
              aria-current={isActive ? "page" : undefined}
              className="relative flex min-h-[48px] min-w-[48px] flex-1 flex-col items-center justify-center px-2 py-1 focus:outline-none cursor-pointer select-none active:scale-[0.98]"
            >
              {isActive && (
                <motion.span
                  layoutId="hub-active-pill"
                  transition={SPRING_SNAP}
                  className={`pulse-active absolute inset-x-2 inset-y-1.5 rounded-xl ${
                    isReels ? "bg-white/[0.14]" : "bg-graphite"
                  }`}
                />
              )}

              <div className="relative z-10 flex flex-col items-center gap-1">
                {isProfileTab && (avatarUrl || userName) ? (
                  avatarUrl && !avatarFailed ? (
                    <img
                      src={avatarUrl}
                      alt=""
                      onError={() => setAvatarFailed(true)}
                      className={`h-5 w-5 rounded-full object-cover border ${
                        isActive ? (isReels ? "border-white" : "border-volt") : isReels ? "border-white/25" : "border-line-strong"
                      }`}
                    />
                  ) : (
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold uppercase ${
                        isActive
                          ? "bg-volt text-void"
                          : isReels
                            ? "border border-white/20 bg-white/15 text-white"
                            : "bg-graphite text-ink border border-line"
                      }`}
                    >
                      {(userName || "A")[0]}
                    </span>
                  )
                ) : (
                  <Icon
                    style={{ width: "19px", height: "19px", flexShrink: 0 }}
                    className={
                      isActive
                        ? isReels
                          ? "text-white"
                          : "text-volt"
                        : isReels
                          ? "text-white/60 hover:text-white/85"
                          : "text-ink-3 hover:text-ink-2"
                    }
                    strokeWidth={1.5}
                  />
                )}
                <span
                  className={`text-[10px] font-semibold uppercase tracking-wider ${
                    isActive
                      ? isReels
                        ? "text-white"
                        : "text-volt"
                      : isReels
                        ? "text-white/60"
                        : "text-ink-3"
                  }`}
                >
                  {tab.label}
                </span>
              </div>
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
}
