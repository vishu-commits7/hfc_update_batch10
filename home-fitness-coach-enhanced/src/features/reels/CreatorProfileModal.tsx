import { shareContent } from "../../core/nativeBridge";
import { useState } from "react";
import {
  X,
  CheckCircle2,
  Share2,
  Swords,
  Play,
  Film,
  Archive,
  Eye,
  Calendar,
  Zap,
  MessageCircle,
} from "lucide-react";
import {
  Creator,
  CreatorReel,
  getReelsForCreator,
  isFollowingCreator,
  toggleFollowCreator,
} from "./socialFeed";
import { tapFeedback } from "../../core/haptics";
import OverlayPortal from "../../shared/ui/OverlayPortal";

interface CreatorProfileModalProps {
  creator: Creator;
  onClose: () => void;
  onStartLiveChallenge: (creator: Creator, reel?: CreatorReel) => void;
  onSelectReel?: (reel: CreatorReel) => void;
  onOpenChat?: (creatorId: string) => void;
}

function CreatorProfileModalInner({
  creator,
  onClose,
  onStartLiveChallenge,
  onSelectReel,
  onOpenChat,
}: CreatorProfileModalProps) {
  const [isFollowing, setIsFollowing] = useState(() => isFollowingCreator(creator.id));
  const [activeTab, setActiveTab] = useState<"new" | "old">("new");
  const [previewReel, setPreviewReel] = useState<CreatorReel | null>(null);

  const { newReels, oldReels } = getReelsForCreator(creator.id);
  const displayFollowers = isFollowing ? 1 : 0;

  const handleFollowToggle = () => {
    tapFeedback();
    const next = toggleFollowCreator(creator.id);
    setIsFollowing(next);
  };

  const formatNumber = (num: number) => {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + "M";
    if (num >= 1000) return (num / 1000).toFixed(1) + "K";
    return num.toString();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${creator.name} creator profile`}
      className="theme-obsidian fixed inset-0 z-[255] flex items-center justify-center bg-black/85 p-0 sm:p-4 animate-fade-in select-none"
    >
      <div className="relative h-full w-full max-w-[480px] bg-carbon text-ink flex flex-col justify-between overflow-hidden sm:rounded-[36px] border border-line shadow-2xl">
        {/* Top Navigation Bar */}
        <div
          className="flex items-center justify-between px-4 pb-3 border-b border-line bg-carbon sticky top-0 z-20"
          style={{ paddingTop: "max(env(safe-area-inset-top, 0px), 36px)" }}
        >
          <button
            onClick={() => {
              tapFeedback();
              onClose();
            }}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-graphite text-ink-2 hover:text-ink active:scale-95"
            aria-label="Close creator profile"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-black text-ink">{creator.handle}</span>
            {creator.verified && (
              <CheckCircle2 className="h-4 w-4 fill-emerald text-white" />
            )}
          </div>
          <button
            onClick={() => {
              tapFeedback();
              void shareContent({
                title: `${creator.name} on Apex Pulse`,
                text: `Check out ${creator.name} on Apex Pulse.`,
              });
            }}
            className="p-1.5 rounded-full bg-graphite text-ink-2 hover:text-ink"
            aria-label="Share creator profile"
          >
            <Share2 className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Profile Body */}
        <div className="flex-1 overflow-y-auto no-scrollbar">
          {/* Header Stats Block */}
          <div className="p-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              {/* Avatar */}
              <div className="relative shrink-0">
                <div className="h-20 w-20 rounded-full bg-volt p-[2px]">
                  <div className="h-full w-full overflow-hidden rounded-full border-2 border-carbon bg-void">
                    <img
                      src={creator.avatar}
                      alt={creator.name}
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = "/assets/coaches/coach-beast-male.jpg";
                      }}
                    />
                  </div>
                </div>
                <div className="font-numeric absolute -bottom-2 -right-2 rounded-full border-2 border-carbon bg-graphite px-2 py-0.5 text-[10px] font-bold text-volt shadow-sm tabular-nums">
                  {creator.ratingElo} ELO
                </div>
              </div>

              {/* 3 Metric Columns */}
              <div className="flex flex-1 items-center justify-around text-center">
                <div>
                  <p className="font-numeric text-base font-bold text-ink tabular-nums">{newReels.length + oldReels.length}</p>
                  <p className="text-[11px] font-semibold uppercase text-ink-3">Reels</p>
                </div>
                <div>
                  <p className="font-numeric text-base font-bold text-ink tabular-nums">{formatNumber(displayFollowers)}</p>
                  <p className="text-[11px] font-semibold uppercase text-ink-3">Followers</p>
                </div>
                <div>
                  <p className="font-numeric text-base font-bold text-ink tabular-nums">{creator.following}</p>
                  <p className="text-[11px] font-semibold uppercase text-ink-3">Following</p>
                </div>
              </div>
            </div>

            {/* Bio & Details */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold text-ink">{creator.name}</h2>
                <span className="rounded-full border border-volt/25 bg-volt/10 px-2 py-0.5 text-[11px] font-semibold text-volt">
                  {creator.tier}
                </span>
              </div>
              <p className="text-xs font-normal leading-relaxed text-ink-2">
                {creator.bio}
              </p>

              {/* Specialty & Biomechanics Card */}
              <div className="mt-2 space-y-1 rounded-2xl border border-line bg-graphite p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-volt">
                  <Zap className="h-3 w-3" strokeWidth={1.5} /> Specialty: {creator.specialtyExercise}
                </div>
                <p className="text-[11px] text-ink-2 font-medium">
                  Target: {creator.targetMuscle}
                </p>
                <p className="text-xs text-ink-3 font-normal leading-relaxed">
                  {creator.scientificFocus}
                </p>
              </div>
            </div>

            {/* Action Buttons: Follow + Message + LIVE 1V1 CHALLENGE */}
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleFollowToggle}
                  className={`flex items-center justify-center gap-1.5 py-2.5 rounded-2xl text-xs font-black transition active:scale-95 ${
                    isFollowing
                      ? "bg-graphite border border-line text-ink"
                      : "bg-volt text-void shadow-sm"
                  }`}
                >
                  {isFollowing ? "Following" : "+ Follow"}
                </button>

                {onOpenChat && (
                <button
                  type="button"
                  onClick={() => {
                    tapFeedback();
                    if (onOpenChat) onOpenChat(creator.id);
                  }}
                  className="flex items-center justify-center gap-1.5 py-2.5 rounded-2xl text-xs font-black bg-graphite border border-line text-ink hover:border-line-strong active:scale-95 transition"
                >
                  <MessageCircle className="h-4 w-4 text-emerald" />
                  <span>Message</span>
                </button>
                )}
              </div>

              {/* LIVE CHALLENGE BUTTON */}
              <button
                type="button"
                onClick={() => {
                  tapFeedback();
                  onStartLiveChallenge(creator, newReels[0]);
                }}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl text-xs font-black bg-volt text-void shadow-sm active:scale-95 transition uppercase tracking-wider"
              >
                <Swords className="h-4 w-4" />
                <span>Challenge in Arena</span>
              </button>
            </div>
          </div>

          {/* Reels Tabs (Latest Reels vs Vault Old Reels) */}
          <div className="border-t border-line mt-2">
            <div className="flex border-b border-line">
              <button
                type="button"
                onClick={() => setActiveTab("new")}
                className={`flex-1 flex items-center justify-center gap-2 py-3 text-xs font-black border-b-2 transition ${
                  activeTab === "new"
                    ? "border-volt text-volt"
                    : "border-transparent text-ink-3 hover:text-ink"
                }`}
              >
                <Film className="h-4 w-4" />
                <span>Latest Reels ({newReels.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("old")}
                className={`flex-1 flex items-center justify-center gap-2 py-3 text-xs font-black border-b-2 transition ${
                  activeTab === "old"
                    ? "border-gold text-gold"
                    : "border-transparent text-ink-3 hover:text-ink"
                }`}
              >
                <Archive className="h-4 w-4" />
                <span>Vault ({oldReels.length})</span>
              </button>
            </div>

            {/* Reels Grid (3 columns, 9:16 aspect preview) */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-void">
              {(activeTab === "new" ? newReels : oldReels).map((reel) => (
                <div
                  key={reel.id}
                  onClick={() => {
                    tapFeedback();
                    if (onSelectReel) {
                      onSelectReel(reel);
                    } else {
                      setPreviewReel(reel);
                    }
                  }}
                  className="group relative aspect-[9/14] bg-zinc-900 rounded-lg overflow-hidden cursor-pointer"
                >
                  {reel.type === "video" ? (
                    <video
                      src={`${reel.mediaUrl}#t=0.1`}
                      poster={creator.avatar}
                      preload="metadata"
                      className="h-full w-full object-cover group-hover:scale-105 transition duration-300"
                      muted
                      playsInline
                    />
                  ) : (
                    <img
                      src={reel.mediaUrl}
                      alt=""
                      className="h-full w-full object-cover group-hover:scale-105 transition duration-300"
                    />
                  )}

                  {/* Top-Right Badge */}
                  <div className="absolute top-1 right-1 z-10">
                    <div className="h-4 w-4 rounded-full bg-black/60 backdrop-blur flex items-center justify-center text-white">
                      <Play className="h-2.5 w-2.5 fill-current" />
                    </div>
                  </div>

                  {/* Bottom Stats & Publish Date Overlay */}
                  <div className="absolute inset-x-0 bottom-0 p-1.5 pt-5 bg-gradient-to-t from-black/95 via-black/60 to-transparent flex flex-col justify-end text-[11px] text-white">
                    <div className="flex items-center gap-1 font-bold">
                      <Eye className="h-2.5 w-2.5" />
                      <span>{reel.views}</span>
                    </div>
                    <div className="text-[8px] text-white/70 truncate flex items-center gap-0.5 mt-0.5">
                      <Calendar className="h-2 w-2 shrink-0" />
                      <span className="truncate">{reel.publishedDate.split("·")[0].trim()}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Reel Fullscreen Preview Modal if clicked */}
        {previewReel && (
          <div
            className="absolute inset-0 z-30 bg-black flex flex-col justify-between"
            onClick={() => setPreviewReel(null)}
          >
            <div className="relative flex-1 flex items-center justify-center bg-black">
              {previewReel.type === "video" ? (
                <video
                  src={previewReel.mediaUrl}
                  autoPlay
                  loop
                  controls
                  playsInline
                  className="h-full w-full object-contain"
                />
              ) : (
                <img
                  src={previewReel.mediaUrl}
                  alt=""
                  className="h-full w-full object-contain"
                />
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setPreviewReel(null);
                }}
                className="absolute top-4 left-4 p-2 rounded-full bg-black/60 text-white z-40 backdrop-blur"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {/* Challenge CTA at bottom */}
            <div className="p-4 bg-zinc-950 border-t border-white/10 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-black text-white">{previewReel.caption}</p>
                <p className="text-[11px] text-cyan-300 mt-0.5">
                  Published: {previewReel.publishedDate}
                </p>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onStartLiveChallenge(creator, previewReel);
                }}
                className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950 shadow-md active:scale-95"
              >
                <Swords className="h-3.5 w-3.5 fill-slate-950" />
                Challenge
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function CreatorProfileModal(props: CreatorProfileModalProps) {
  return (
    <OverlayPortal>
      <CreatorProfileModalInner {...props} />
    </OverlayPortal>
  );
}
