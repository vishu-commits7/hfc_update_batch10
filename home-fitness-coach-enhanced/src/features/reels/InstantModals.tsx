import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Flag, Globe, ImagePlus, Lock, Music, Pause, Pencil, Play, RefreshCw, Tag, Trash2, X } from "lucide-react";
import { useBackClose } from "../../core/backStack";
import { compressImageToDataUrl } from "../../core/imageCompress";
import { celebrateFeedback, tapFeedback } from "../../core/haptics";
import ReportSheet from "../safety/ReportSheet";
import { APP_MUSIC_TRACKS, findTrackByTitle, startBeatLoop, unlockBeatAudio } from "./musicTracks";
import { isInstantOwner, type InstantAudience, type UserInstant } from "./instantsStore";

const OPTIONAL_TAGS = ["PR", "Form", "Sweat", "Focus"] as const;

interface InstantComposerModalProps {
  open: boolean;
  initial?: UserInstant | null;
  darkSurface?: boolean;
  onClose: () => void;
  onSave: (data: { vibe?: string; quote: string; photo?: string; musicTrack?: string; audience: InstantAudience }) => void;
}

export function InstantComposerModal({
  open,
  initial,
  darkSurface = false,
  onClose,
  onSave,
}: InstantComposerModalProps) {
  useBackClose(open, onClose);
  const [caption, setCaption] = useState("");
  const [vibe, setVibe] = useState<string>("");
  const [photo, setPhoto] = useState<string | undefined>(undefined);
  const [musicTrack, setMusicTrack] = useState<string | undefined>(undefined);
  const [audience, setAudience] = useState<InstantAudience>("public");
  const [showTags, setShowTags] = useState(false);
  const [showMusic, setShowMusic] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const stopAudioRef = useRef<(() => void) | null>(null);

  const stopAudio = () => {
    stopAudioRef.current?.();
    stopAudioRef.current = null;
    setPreviewId(null);
  };

  useEffect(() => {
    if (!open) {
      stopAudio();
      return;
    }
    setCaption(initial?.quote ?? "");
    setVibe(initial?.vibe ?? "");
    setPhoto(initial?.photo);
    setMusicTrack(initial?.musicTrack);
    setAudience(initial?.audience === "followers" ? "followers" : "public");
    setShowTags(Boolean(initial?.vibe));
    setShowMusic(false);
    return stopAudio;
  }, [open, initial]);

  if (!open || typeof document === "undefined") return null;

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || file.size > 10 * 1024 * 1024) return;
    try {
      let dataUrl = await compressImageToDataUrl(file, 720, 0.72);
      if (dataUrl.length > 210_000) {
        dataUrl = await compressImageToDataUrl(file, 540, 0.6);
      }
      if (dataUrl.length <= 235_000) setPhoto(dataUrl);
    } catch {
      /* unreadable image */
    }
  };

  const togglePreview = (id: string, title: string, bpm: number) => {
    tapFeedback();
    unlockBeatAudio();
    if (previewId === id) {
      stopAudio();
      return;
    }
    stopAudio();
    if (bpm <= 0) return;
    // Previewing a track also attaches it so users who tap Play and hit Share keep their song.
    setMusicTrack(title);
    setPreviewId(id);
    stopAudioRef.current = startBeatLoop(id, bpm);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = caption.trim();
    if (!clean && !photo) return;
    stopAudio();
    celebrateFeedback();
    onSave({
      vibe: vibe.trim() || undefined,
      quote: clean,
      photo,
      musicTrack,
      audience,
    });
  };

  return createPortal(
    <div
      data-overlay="true"
      onClick={() => { stopAudio(); onClose(); }}
      className={`fixed inset-0 z-[160] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4 ${darkSurface ? "theme-obsidian" : ""}`}
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="no-scrollbar max-h-[88dvh] w-full max-w-md space-y-3 overflow-y-auto rounded-t-[28px] rounded-b-none border border-b-0 border-line bg-carbon p-5 shadow-2xl sm:rounded-[28px] sm:border-b"
        style={{ paddingBottom: "max(env(safe-area-inset-bottom, 0px), 24px)" }}
      >
        <div className="flex justify-center sm:hidden">
          <span className="h-1 w-10 rounded-full bg-[var(--line-strong)]" />
        </div>

        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-bold text-ink">
            {initial ? "Edit Instant" : "Instant"}
          </h2>
          <button
            type="button"
            aria-label="Close Post Instant"
            onClick={() => { stopAudio(); onClose(); }}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-graphite text-ink-2 hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <textarea
          rows={3}
          maxLength={160}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Write your caption…"
          className="w-full resize-none rounded-2xl border border-line bg-graphite p-3.5 text-sm text-ink placeholder-ink-3 outline-none focus:border-volt"
          autoFocus
        />

        {photo && (
          <div className="relative overflow-hidden rounded-2xl border border-line bg-graphite">
            <img src={photo} alt="" className="max-h-44 w-full object-cover" />
            <button
              type="button"
              onClick={() => setPhoto(undefined)}
              aria-label="Remove photo"
              className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Compact action row: Photo | Music | Optional Tag */}
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-line bg-graphite px-3 py-1.5 text-xs font-semibold text-ink-2 hover:text-ink">
            <ImagePlus className="h-3.5 w-3.5 text-volt" strokeWidth={1.5} />
            <span>{photo ? "Photo ✓" : "Photo"}</span>
            <input type="file" accept="image/*" onChange={handlePhotoPick} className="hidden" />
          </label>

          <button
            type="button"
            onClick={() => { tapFeedback(); setShowMusic((m) => !m); }}
            className={`flex min-h-[38px] max-w-[200px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              musicTrack || showMusic
                ? "border-volt/40 bg-volt/10 text-volt"
                : "border-line bg-graphite text-ink-2 hover:text-ink"
            }`}
          >
            <Music className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
            <span className="truncate">{musicTrack ? musicTrack.split(" - ")[0] : "Music"}</span>
          </button>

          <button
            type="button"
            onClick={() => { tapFeedback(); setShowTags((t) => !t); }}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              vibe || showTags
                ? "border-volt/40 bg-volt/10 text-volt"
                : "border-line bg-graphite text-ink-2 hover:text-ink"
            }`}
          >
            <Tag className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{vibe || "Tag"}</span>
          </button>
        </div>

        {showTags && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-line bg-graphite p-2.5">
            {OPTIONAL_TAGS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setVibe(vibe === t ? "" : t)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  vibe === t ? "bg-volt text-void" : "border border-line bg-carbon text-ink-2"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        )}

        {showMusic && (
          <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-2xl border border-line bg-graphite p-2 no-scrollbar">
            {APP_MUSIC_TRACKS.filter((t) => t.bpm > 0).map((tr) => {
              const selected = musicTrack === tr.title;
              const playing = previewId === tr.id;
              return (
                <div
                  key={tr.id}
                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 ${
                    selected ? "border-volt bg-volt/10" : "border-line bg-carbon"
                  }`}
                >
                  <button
                    type="button"
                    aria-label={playing ? "Stop track" : "Preview track"}
                    onClick={() => togglePreview(tr.id, tr.title, tr.bpm)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-graphite text-ink"
                  >
                    {playing ? <Pause className="h-3.5 w-3.5 text-volt" /> : <Play className="ml-0.5 h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      tapFeedback();
                      unlockBeatAudio();
                      stopAudio();
                      setMusicTrack(selected ? undefined : tr.title);
                      if (!selected) setShowMusic(false);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-xs font-bold text-ink">{tr.title}</p>
                    <p className="text-[10px] text-ink-2">{tr.tag} · {tr.bpm} BPM</p>
                  </button>
                  {selected && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-volt/15 px-2 py-0.5 text-[10px] font-bold text-volt shrink-0">
                      <Check className="h-3 w-3" /> Selected
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div role="radiogroup" aria-label="Audience" className="grid w-full grid-cols-2 rounded-2xl border border-line bg-graphite p-1">
            {(
              [
                ["public", "Everyone", Globe],
                ["followers", "Followers", Lock],
              ] as const
            ).map(([val, label, Icon]) => {
              const active = audience === val;
              return (
                <button
                  key={val}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => { tapFeedback(); setAudience(val); }}
                  className={`flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
                    active ? "bg-carbon text-ink shadow-xs" : "text-ink-3 hover:text-ink"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          disabled={!caption.trim() && !photo}
          className="flex min-h-[46px] w-full items-center justify-center rounded-2xl bg-volt text-sm font-bold text-void transition active:scale-[0.98] disabled:opacity-40"
        >
          {initial ? "Save" : "Share"}
        </button>
      </form>
    </div>,
    document.body,
  );
}

interface InstantViewerModalProps {
  instant: UserInstant | null;
  currentUid?: string | null;
  darkSurface?: boolean;
  onClose: () => void;
  onEdit: (instant: UserInstant) => void;
  onDelete: (id: string) => void;
  onRetrySync?: (id: string) => void;
}

export function InstantViewerModal({
  instant,
  currentUid = null,
  darkSurface = false,
  onClose,
  onEdit,
  onDelete,
  onRetrySync,
}: InstantViewerModalProps) {
  useBackClose(Boolean(instant), onClose);
  const [playing, setPlaying] = useState(false);
  const [reporting, setReporting] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  const canManage = isInstantOwner(instant, currentUid);

  const stop = () => {
    stopRef.current?.();
    stopRef.current = null;
    setPlaying(false);
  };

  useEffect(() => {
    stop();
    if (!instant?.musicTrack) return stop;
    const track = findTrackByTitle(instant.musicTrack);
    if (track && track.bpm > 0) {
      stopRef.current = startBeatLoop(track.id, track.bpm, setPlaying);
    }
    return stop;
  }, [instant?.id, instant?.musicTrack]);

  if (!instant || typeof document === "undefined") return null;
  const track = findTrackByTitle(instant.musicTrack);

  return createPortal(
    <div
      data-overlay="true"
      className={`fixed inset-0 z-[155] flex items-center justify-center bg-black/85 p-5 backdrop-blur-sm ${darkSurface ? "theme-obsidian" : ""}`}
      onClick={() => { stop(); onClose(); }}
    >
      <div
        className="relative w-full max-w-sm space-y-4 overflow-hidden rounded-[28px] border border-line bg-carbon p-6 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {instant.ownerName && !canManage && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                {instant.ownerAvatar ? (
                  <img src={instant.ownerAvatar} alt="" className="h-5 w-5 rounded-full object-cover" />
                ) : (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-graphite text-[10px] font-bold text-ink">
                    {instant.ownerName.slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span>{instant.ownerName}</span>
              </span>
            )}
            {instant.vibe && (
              <span className="rounded-full bg-volt/15 px-3 py-1 text-[11px] font-semibold uppercase text-volt">
                {instant.vibe}
              </span>
            )}
            {canManage && (
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-graphite px-2.5 py-0.5 text-[10px] font-semibold text-ink-2">
                {instant.audience === "followers" ? <Lock className="h-3 w-3" strokeWidth={1.5} /> : <Globe className="h-3 w-3" strokeWidth={1.5} />}
                <span>{instant.audience === "followers" ? "Followers" : "Everyone"}</span>
              </span>
            )}
            <span className="text-xs text-ink-3">{instant.createdAt}</span>
          </div>
          <button
            type="button"
            aria-label="Close Instant"
            onClick={() => { stop(); onClose(); }}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-graphite text-ink-2 hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {instant.photo && (
          <img
            src={instant.photo}
            alt={instant.vibe || "Instant"}
            className="max-h-72 w-full rounded-2xl object-cover"
          />
        )}

        {instant.quote && (
          <p className="text-base font-bold leading-snug text-ink">{instant.quote}</p>
        )}

        {instant.musicTrack && (
          <button
            type="button"
            onClick={() => {
              tapFeedback();
              unlockBeatAudio();
              if (playing) {
                stop();
              } else if (track && track.bpm > 0) {
                stopRef.current = startBeatLoop(track.id, track.bpm, setPlaying);
              }
            }}
            className={`mx-auto inline-flex max-w-full items-center gap-2.5 rounded-full border px-3.5 py-2 text-xs font-semibold active:scale-95 ${
              playing
                ? "border-volt/40 bg-volt/10 text-ink"
                : "border-line bg-graphite text-ink"
            }`}
          >
            {playing ? (
              <span className="flex h-3 items-end gap-[2px] shrink-0" aria-hidden>
                <span className="h-2 w-[2.5px] rounded-full bg-volt animate-pulse" />
                <span className="h-3 w-[2.5px] rounded-full bg-volt animate-pulse" style={{ animationDelay: "150ms" }} />
                <span className="h-1.5 w-[2.5px] rounded-full bg-volt animate-pulse" style={{ animationDelay: "300ms" }} />
              </span>
            ) : (
              <Play className="h-3.5 w-3.5 text-volt shrink-0" />
            )}
            <span className="truncate">{instant.musicTrack}</span>
            <span className="shrink-0 rounded-full bg-carbon px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-volt">
              {playing ? "Playing" : "Play"}
            </span>
          </button>
        )}

        {canManage && (instant.syncError || instant.synced === false) && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/12 px-3 py-2 text-left text-[11px] text-ink">
            <span className="min-w-0 flex-1 truncate">
              {instant.syncError || "Not synced to cloud yet."}
            </span>
            {onRetrySync && currentUid && (
              <button
                type="button"
                onClick={() => { tapFeedback(); onRetrySync(instant.id); }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-graphite px-2.5 py-1 font-bold text-ink active:scale-95"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {canManage ? (
          <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
            <button
              type="button"
              aria-label="Edit Instant"
              onClick={() => { tapFeedback(); stop(); onEdit(instant); }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-line bg-graphite px-3.5 text-xs font-semibold text-ink transition hover:border-line-strong"
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Edit</span>
            </button>
            <button
              type="button"
              aria-label="Delete Instant"
              onClick={() => { tapFeedback(); stop(); onDelete(instant.id); onClose(); }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-line bg-graphite px-3.5 text-xs font-semibold text-ember transition hover:border-ember/40"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Delete</span>
            </button>
          </div>
        ) : instant.ownerUid && instant.ownerUid !== "guest" ? (
          <div className="flex justify-center border-t border-line pt-3">
            <button
              type="button"
              onClick={() => { tapFeedback(); setReporting(true); }}
              className="inline-flex min-h-[34px] items-center gap-1.5 px-3 text-xs font-semibold text-ink-3 transition hover:text-ink"
            >
              <Flag className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Report or block</span>
            </button>
          </div>
        ) : null}
      </div>
      {reporting && instant.ownerUid && (
        <ReportSheet
          target={{
            type: "user",
            targetId: instant.ownerUid,
            ownerUid: instant.ownerUid,
            ownerName: instant.ownerName || "Athlete",
          }}
          onClose={() => setReporting(false)}
          onDone={() => { setReporting(false); stop(); onClose(); }}
        />
      )}
    </div>,
    document.body,
  );
}
