import { useTrail } from "../trails/TrailProvider";
import { joinVibe, splitVibe, prizes, quest, themes, unlocked, type Effect } from "../trails/trails";
import { StoryLayer } from "../trails/TrailArt";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Clock,
  Flag,
  ImagePlus,
  Music,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { useBackClose } from "../../core/backStack";
import { pushDarkSystemBars } from "../../core/nativeBridge";
import { compressImageToDataUrl } from "../../core/imageCompress";
import { celebrateFeedback, tapFeedback } from "../../core/haptics";
import ReportSheet from "../safety/ReportSheet";
import { STORY_MASTERS, APP_MUSIC_TRACKS, findTrackByTitle, startBeatLoop, unlockBeatAudio } from "./musicTracks";
import {
  useUserInstants,
  formatTimeRemaining,
  isInstantOwner,
  itemKind,
  type EphemeralKind,
  type UserInstant,
} from "./instantsStore";
import { useMyIdentity } from "../social/useSocial";
import { useStorySpark } from "./storySparks";

const OPTIONAL_TAGS = ["PR", "Form", "Sweat", "Focus"] as const;
const STORY_DURATION_MS = 6500;
export interface PulseSuggestion {
  label: string;
  workoutId?: string;
}

interface InstantComposerModalProps {
  open: boolean;
  initial?: UserInstant | null;
  darkSurface?: boolean;
  defaultKind?: EphemeralKind;
  accountPublic?: boolean;
  titleLabel?: string;
  pulseSuggestion?: PulseSuggestion | null;
  onClose: () => void;
  onSave: (data: {
    kind: EphemeralKind;
    vibe?: string;
    quote: string;
    photo?: string;
    musicTrack?: string;
    pulseLabel?: string;
    workoutId?: string;
  }) => void;
}

export function InstantComposerModal(props: InstantComposerModalProps) {
  const me = useMyIdentity();
  const openedBy = useRef(me.uid);
  useEffect(() => {
    if (!props.open) openedBy.current = me.uid;
    else if (me.uid !== openedBy.current) props.onClose();
  }, [props.open, me.uid, props.onClose]);
  if (!props.open || me.uid !== openedBy.current) return null;
  return <Composer {...props} accountPublic={me.profile?.accountPublic ?? (me.loading || !me.ready ? undefined : props.accountPublic)} signedIn={me.signedIn} />;
}

function Composer({
  open,
  initial,
  darkSurface = false,
  defaultKind = "instant",
  accountPublic, signedIn,
  pulseSuggestion = null,
  onClose,
  onSave,
}: InstantComposerModalProps & {signedIn: boolean}) {
  useBackClose(open, onClose);
  const [kind, setKind] = useState<EphemeralKind>(defaultKind);
  const [caption, setCaption] = useState("");
  const {journal}=useTrail();
  const [effect,setEffect]=useState<Effect>();
  const [showEffects,setShowEffects]=useState(false);
  const [vibe, setVibe] = useState<string>("");
  const [photo, setPhoto] = useState<string | undefined>(undefined);
  const [musicTrack, setMusicTrack] = useState<string | undefined>(undefined);
  const [attachPulse, setAttachPulse] = useState(false);
  const [showTags, setShowTags] = useState(false);
  const [showMusic, setShowMusic] = useState(false);
  const photoRequest = useRef(0);
  const [preparing, setPreparing] = useState(false);
  const [photoError, setPhotoError] = useState("");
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
    setKind(initial ? itemKind(initial) : defaultKind);
    setCaption(initial?.quote ?? "");
    const info=splitVibe(initial?.vibe);
    setVibe(info.tag);
    setEffect(info.effect);
    setShowEffects(false);
    setPhoto(initial?.photo);
    setMusicTrack(initial?.musicTrack);
    setAttachPulse(Boolean(initial?.pulseLabel));
    setShowTags(Boolean(info.tag));
    setShowMusic(false);
    setPreparing(false);
    setPhotoError("");
    return () => { photoRequest.current++; stopAudio(); };
  }, [open, initial, defaultKind]);

  if (!open || typeof document === "undefined") return null;

  const activePulseLabel = attachPulse
    ? (initial?.pulseLabel || pulseSuggestion?.label || undefined)
    : undefined;
  const activeWorkoutId = attachPulse
    ? (initial?.workoutId || pulseSuggestion?.workoutId || undefined)
    : undefined;
  const canAttachPulse = Boolean(initial?.pulseLabel || pulseSuggestion?.label);

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const request = ++photoRequest.current;
    setPhotoError("");
    setPreparing(true);
    try {
      if (file.size > 10 * 1024 * 1024) {
        setPhotoError("Choose a photo under 10 MB.");
        return;
      }
      for (const [size, quality] of [[720, 0.72], [540, 0.6], [400, 0.52]]) {
        const result = await compressImageToDataUrl(file, size, quality);
        if (request !== photoRequest.current) return;
        if (result.startsWith("data:image/jpeg;base64,") && result.length <= 235_000) {
          setPhoto(result);
          return;
        }
      }
      setPhotoError("Try a smaller photo.");
    } catch {
      if (request === photoRequest.current) setPhotoError("Couldn’t open that photo. Try another.");
    } finally {
      if (request === photoRequest.current) setPreparing(false);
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
    if (bpm <= 0 && !STORY_MASTERS.some(t=>t.id===id)) return;
    // Previewing a track also attaches it so users who tap Play and hit Share keep their song.
    setMusicTrack(title);
    setPreviewId(id);
    stopAudioRef.current = startBeatLoop(id, bpm);
  };

  const canSubmit = !preparing && !photoError && Boolean(caption.trim() || photo || activePulseLabel);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = caption.trim();
    if (!canSubmit) return;
    stopAudio();
    celebrateFeedback();
    onSave({
      kind,
      vibe: joinVibe(vibe,effect),
      quote: clean,
      photo,
      musicTrack,
      pulseLabel: activePulseLabel,
      workoutId: activeWorkoutId,
    });
  };

  const kindTitle = kind === "story" ? "Story" : "Instant";

  return createPortal(
    <div
      data-overlay="true"
      onClick={() => { stopAudio(); onClose(); }}
      className={`fixed inset-0 z-[420] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4 ${darkSurface ? "theme-obsidian" : ""}`}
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
            {initial ? `Edit ${kindTitle}` : kindTitle}
          </h2>
          <button
            type="button"
            aria-label={`Close ${kindTitle}`}
            onClick={() => { stopAudio(); onClose(); }}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-line bg-graphite text-ink-2 hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {!initial && (
          <div role="radiogroup" aria-label="Post type" className="grid grid-cols-2 rounded-2xl border border-line bg-graphite p-1">
            {(
              [
                ["instant", "Instant", Zap],
                ["story", "Story", Clock],
              ] as const
            ).map(([val, label, Icon]) => {
              const active = kind === val;
              return (
                <button
                  key={val}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => { tapFeedback(); setKind(val); }}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition ${
                    active ? "bg-carbon text-ink shadow-xs" : "text-ink-3 hover:text-ink"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span className="whitespace-nowrap">{label}</span>
                </button>
              );
            })}
          </div>
        )}

        <p role="status" className="px-1 text-xs font-medium text-ink-2">
          {!signedIn ? "Only on this device. Sign in to share." : kind === "instant"
            ? "Mutual friends only · 6 hours"
            : accountPublic == null ? "Profile privacy settings apply · 24 hours"
            : accountPublic ? "Public profile · 24 hours" : "Approved followers · 24 hours"}
        </p>
        <textarea
          aria-label="Caption"
          rows={2}
          maxLength={160}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Write your caption…"
          className="w-full resize-none rounded-2xl border border-line bg-graphite p-3.5 text-sm text-ink placeholder-ink-3 outline-none focus:border-volt"
          autoFocus
        />

        {preparing && <p role="status" className="text-xs text-ink-2">Preparing photo…</p>}
        {photoError && <div role="alert" className="flex items-center justify-between gap-2 text-xs text-crimson">
          <span>{photoError}</span>
          <button type="button" className="min-h-11 px-2 font-bold" onClick={() => setPhotoError("")}>Dismiss</button>
        </div>}
        {photo && (
          <div className="relative overflow-hidden rounded-2xl border border-line bg-graphite">
            <img src={photo} alt="Selected photo" className="max-h-44 w-full bg-graphite object-contain" />
            <StoryLayer effect={effect}/>
            <button
              type="button"
              onClick={() => { photoRequest.current++; setPreparing(false); setPhoto(undefined); setPhotoError(""); }}
              aria-label="Remove photo"
              className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {activePulseLabel && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-volt/35 bg-volt/10 px-3.5 py-2 text-xs font-semibold text-ink">
            <span className="flex min-w-0 items-center gap-1.5 truncate">
              <Zap className="h-3.5 w-3.5 shrink-0 text-volt" strokeWidth={1.75} />
              <span className="truncate">{activePulseLabel}</span>
            </span>
            <button
              type="button"
              onClick={() => setAttachPulse(false)}
              aria-label="Remove pulse stamp"
              className="shrink-0 text-ink-3 hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {!photo && effect && <div className="relative grid min-h-28 place-items-center overflow-hidden rounded-2xl bg-[#14223f] px-4 text-center text-sm font-bold text-white">
          <span className="line-clamp-2">{caption||themes[effect]}</span><StoryLayer effect={effect}/>
        </div>}
        <button type="button" aria-expanded={showEffects} onClick={()=>setShowEffects(!showEffects)}
          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-line bg-carbon px-3 text-xs font-bold">
          <span>Effects</span><span className="text-ink-2">{effect?themes[effect]:"Choose a frame"} {showEffects?"−":"+"}</span>
        </button>
        {showEffects&&<div className="grid grid-cols-3 gap-2">
          {([undefined,"tide","meteor"] as const).map(id=>{
            const locked=!!id&&!unlocked(journal,id)&&splitVibe(initial?.vibe).effect!==id;
            return <button type="button" key={id||"plain"} disabled={locked} aria-pressed={effect===id}
              onClick={()=>setEffect(id)} className="relative min-h-[74px] overflow-hidden rounded-2xl bg-[#101c38] p-1 text-center text-xs font-bold text-white aria-pressed:ring-2 aria-pressed:ring-volt">
              <StoryLayer effect={id}/><span className="relative">{id?themes[id]:"Plain"}</span>
              {locked&&<span className="relative mt-1 block text-[10px]">{quest(prizes.find(p=>p.id===id)!)}</span>}
            </button>;
          })}
        </div>}
        {/* Compact single-row action bar: Photo | Music | Tag | Pulse */}
        <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto">
          <label className="flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1 rounded-full border border-line bg-graphite px-2.5 py-1.5 text-xs font-semibold text-ink-2 hover:text-ink">
            <ImagePlus className="h-3.5 w-3.5 shrink-0 text-volt" strokeWidth={1.5} />
            <span>{photo ? "Photo ✓" : "Photo"}</span>
            <input type="file" accept="image/*" onChange={handlePhotoPick} className="hidden" />
          </label>

          <button
            type="button"
            onClick={() => { tapFeedback(); setShowMusic((m) => !m); }}
            className={`flex min-h-[44px] max-w-[132px] shrink-0 items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition ${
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
            className={`flex min-h-[44px] shrink-0 items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition ${
              vibe || showTags
                ? "border-volt/40 bg-volt/10 text-volt"
                : "border-line bg-graphite text-ink-2 hover:text-ink"
            }`}
          >
            <Tag className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
            <span>{vibe || "Tag"}</span>
          </button>

          {canAttachPulse && (
            <button
              type="button"
              onClick={() => { tapFeedback(); setAttachPulse((v) => !v); }}
              className={`flex min-h-[44px] shrink-0 items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition ${
                attachPulse
                  ? "border-volt/40 bg-volt/10 text-volt"
                  : "border-line bg-graphite text-ink-2 hover:text-ink"
              }`}
            >
              <Zap className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span>Pulse</span>
            </button>
          )}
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
          <div className="no-scrollbar max-h-48 space-y-1.5 overflow-y-auto rounded-2xl border border-line bg-graphite p-2 pb-4 [mask-image:linear-gradient(to_bottom,black_0%,black_84%,transparent_100%)]">
            {STORY_MASTERS.filter(t=>!unlocked(journal,t.prize.id)&&initial?.musicTrack!==t.title).map(t=>
              <div key={t.id} className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-xs">
                <b>{t.title}</b><span className="text-ink-2">{quest(t.prize)}</span>
              </div>)}
            {[...STORY_MASTERS.filter(t=>unlocked(journal,t.prize.id)||initial?.musicTrack===t.title),...APP_MUSIC_TRACKS.filter(t=>t.bpm>0)].map((tr) => {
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
                      setMusicTrack(tr.title);
                      setShowMusic(false);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-xs font-bold text-ink">{tr.title}</p>
                    <p className="text-[10px] text-ink-2">{tr.tag}{tr.bpm>0?" · "+tr.bpm+" BPM":" · Unlocked"}</p>
                  </button>
                  {selected && (
                    <button
                      type="button"
                      aria-label="Remove track"
                      onClick={() => {
                        tapFeedback();
                        stopAudio();
                        setMusicTrack(undefined);
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-volt/15 px-2 py-0.5 text-[10px] font-bold text-volt hover:bg-volt/25"
                    >
                      <Check className="h-3 w-3" /> Selected <X className="ml-0.5 h-2.5 w-2.5 opacity-75" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
          className="flex min-h-[46px] w-full items-center justify-center rounded-2xl bg-volt text-sm font-bold text-void transition active:scale-[0.98] disabled:opacity-40"
        >
          {preparing ? "Preparing photo…" : initial || !signedIn ? "Save" : `Share ${kindTitle}`}
        </button>
      </form>
    </div>,
    document.body,
  );
}

interface InstantViewerModalProps {
  instant: UserInstant | null;
  frames?: UserInstant[];
  initialIndex?: number;
  currentUid?: string | null;
  accountPublic?: boolean;
  darkSurface?: boolean;
  onClose: () => void;
  onEdit?: (instant: UserInstant) => void;
  onDelete: (id: string) => void;
  onRetrySync?: (id: string) => void;
  onMarkViewed?: (id: string) => void;
  onOpenProfile?: (uid: string) => void;
  onAddFrame?: () => void;
  onRunWorkout?: (workoutId: string) => void;
}

export function InstantViewerModal(props: InstantViewerModalProps) {
  if (!props.instant && !props.frames?.length) return null;
  return <LiveViewer key={props.currentUid ?? "guest"} {...props} />;
}

function LiveViewer({
  instant,
  frames,
  initialIndex = 0,
  currentUid = null,
  onClose,
  onEdit,
  onDelete,
  onRetrySync,
  onMarkViewed,
  onOpenProfile,
  onAddFrame,
  onRunWorkout,
}: InstantViewerModalProps) {
  const {uid, instants, stories} = useUserInstants();
  const deck = useMemo(() => {
    if (uid !== currentUid) return [];
    const input = frames?.length ? frames : instant ? [instant] : [];
    return input.flatMap(frame => {
      const list = itemKind(frame) === "story" ? stories : instants;
      const live = list.find(x => x.id === frame.id && x.ownerUid === frame.ownerUid);
      return live ? [live] : [];
    });
  }, [frames, instant, uid, currentUid, stories, instants]);

  const isOpen = deck.length > 0;
  useBackClose(isOpen, onClose);

  const [idx, setIdx] = useState(() => Math.max(0, Math.min(initialIndex, deck.length - 1)));
  const progressBar = useRef<HTMLDivElement>(null);
  const setProgress = (value: number) => {
    if (progressBar.current) progressBar.current.style.transform = `scaleX(${value})`;
  };
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const pressStart = useRef(0);
  useEffect(() => {
    const changed = () => { setHidden(document.hidden); setHeldPause(false); };
    document.addEventListener("visibilitychange", changed);
    return () => document.removeEventListener("visibilitychange", changed);
  }, []);
  const progressRef = useRef(0);
  const [heldPause, setHeldPause] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [reporting, setReporting] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const firstDeckKey = deck.map((d) => d.id).join("|");
  useEffect(() => {
    progressRef.current = 0;
    if (!isOpen) {
      onCloseRef.current();
      setIdx(0);
      setProgress(0);
      return;
    }
    const clamped = Math.max(0, Math.min(initialIndex, deck.length - 1));
    setIdx(clamped);
    setProgress(0);
  }, [isOpen, initialIndex, firstDeckKey, deck.length]);

  const active = deck[Math.min(idx, Math.max(0, deck.length - 1))] ?? null;
  const canManage = isInstantOwner(active, currentUid);
  const { sparkCount, hasSparked, toggleSpark } = useStorySpark(active?.id, currentUid);

  const stopAudio = () => {
    stopRef.current?.();
    stopRef.current = null;
    setPlaying(false);
  };

  // Force white Android status bar icons + dark nav bar while this dark fullscreen viewer is mounted.
  useEffect(() => {
    if (!isOpen) return;
    return pushDarkSystemBars();
  }, [isOpen]);

  // Mark active frame viewed immediately so unseen rings & rails clear once watched.
  useEffect(() => {
    if (hidden || !active?.id) return;
    onMarkViewed?.(active.id);
  }, [active?.id, onMarkViewed, hidden]);

  // Play attached music track for the currently visible frame.
  useEffect(() => {
    stopAudio();
    if (hidden || paused || reporting || !active?.musicTrack) return stopAudio;
    const track = findTrackByTitle(active.musicTrack);
    if (track && (track.bpm > 0 || track.id.startsWith("trail-"))) {
      stopRef.current = startBeatLoop(track.id, track.bpm, setPlaying);
    }
    return stopAudio;
  }, [active?.id, active?.musicTrack, hidden, paused, reporting]);

  // Smooth Story Deck timer (pauses cleanly while user holds down or Report sheet is open).
  useEffect(() => {
    if (!active || heldPause || reporting || paused || hidden) return;
    const stepMs = 50;
    const timer = window.setInterval(() => {
      const next = progressRef.current + stepMs / STORY_DURATION_MS;
      if (next >= 1) {
        progressRef.current = 0;
        setProgress(0);
        if (idx < deck.length - 1) {
          setIdx((i) => Math.min(deck.length - 1, i + 1));
        } else {
          window.clearInterval(timer);
          stopAudio();
          onCloseRef.current();
        }
        return;
      }
      progressRef.current = next;
      setProgress(next);
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [active?.id, idx, deck.length, heldPause, reporting, paused, hidden]);

  if (!active || typeof document === "undefined") return null;
  const track = findTrackByTitle(active.musicTrack);
  const kind = itemKind(active);
  const timeLeft = formatTimeRemaining(active.expiresAt, kind);
  const authorLabel = canManage ? (kind === "story" ? "Your Story" : "Your Instant") : (active.ownerName || "Athlete");
  const avatarInitial = (active.ownerName || "A").trim().slice(0, 1).toUpperCase() || "A";

  const goPrev = () => {
    tapFeedback();
    progressRef.current = 0;
    setProgress(0);
    if (idx > 0) setIdx((i) => i - 1);
  };

  const goNext = () => {
    tapFeedback();
    progressRef.current = 0;
    setProgress(0);
    if (idx < deck.length - 1) {
      setIdx((i) => i + 1);
    } else {
      stopAudio();
      onClose();
    }
  };

  return createPortal(
    <div
      data-overlay="true"
      className="keep-dark fixed inset-0 z-[410] flex flex-col bg-[#09090B] text-white select-none"
      style={{
        paddingTop: "max(var(--safe-t, 0px), env(safe-area-inset-top, 0px), 14px)",
        paddingBottom: "max(env(safe-area-inset-bottom, 0px), 18px)",
      }}
      onPointerDown={() => { pressStart.current = performance.now(); setHeldPause(true); }}
      onPointerUp={() => setHeldPause(false)}
      onPointerCancel={() => setHeldPause(false)}
      onPointerLeave={() => setHeldPause(false)}
    >
      {/* Segmented Story Deck Progress Bars */}
      <div className="flex gap-1.5 px-4 pb-2.5 pt-1">
        {deck.map((item, i) => {
          const fill = i < idx ? 1 : i === idx ? progressRef.current : 0;
          return (
            <div key={item.id} className="h-[2.5px] flex-1 overflow-hidden rounded-full bg-white/20">
              <div
                ref={i === idx ? progressBar : undefined}
                className="h-full origin-left rounded-full bg-[#F4F4F5] motion-safe:transition-transform duration-75"
                style={{ transform: `scaleX(${fill})` }}
              />
            </div>
          );
        })}
      </div>

      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 px-4 pb-3" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            disabled={canManage || !onOpenProfile || !active.ownerUid || active.ownerUid === "guest"}
            onClick={() => {
              if (!canManage && onOpenProfile && active.ownerUid && active.ownerUid !== "guest") {
                stopAudio();
                onClose();
                onOpenProfile(active.ownerUid);
              }
            }}
            className="flex min-w-0 items-center gap-2 text-left disabled:cursor-default"
          >
            {active.ownerAvatar ? (
              <img src={active.ownerAvatar} alt="" className="h-9 w-9 shrink-0 rounded-full border border-white/15 object-cover" />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-xs font-bold text-white">
                {avatarInitial}
              </span>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-bold text-white">{authorLabel}</span>
                {active.vibe && (
                  <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                    {active.vibe}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-white/65">
                <span>{active.createdAt}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
                  <Clock className="h-2.5 w-2.5" strokeWidth={1.75} />
                  {timeLeft}
                </span>
              </div>
            </div>
          </button>
        </div>

        <button
          type="button"
          aria-label={paused ? "Resume playback" : "Pause playback"}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-white"
          onClick={() => setPaused(p => !p)}
        >
          {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
        </button>
        <button
          type="button"
          aria-label={kind === "story" ? "Close Story" : "Close Instant"}
          onClick={() => { stopAudio(); onClose(); }}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 active:scale-95"
        >
          <X className="h-5 w-5" strokeWidth={1.75} />
        </button>
      </div>

      {/* Main Immersive Story Stage (Tap Left / Right to Step Frames) */}
      <div className="relative mx-2 flex-1 overflow-hidden rounded-[28px] border border-white/10 bg-[#121215]">
        {active.photo ? (
          <>
            <img src={active.photo} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-2xl" />
            <img
              src={active.photo}
              alt={active.vibe || "Story"}
              className="relative h-full w-full object-contain"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />
          </>
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center px-7 text-center"
            style={{background: "radial-gradient(110% 80% at 0% 0%, #285974, transparent 72%), radial-gradient(110% 80% at 100% 100%, #275b58, transparent 70%), #111c2b"}}>
            {active.quote ? (
              <p className="font-display max-w-full whitespace-pre-wrap text-balance text-2xl font-bold leading-snug tracking-tight text-white [overflow-wrap:anywhere]">
                {active.quote}
              </p>
            ) : (
              <p className="text-sm font-medium text-white/60">Pulse Story</p>
            )}
          </div>
        )}

        <StoryLayer effect={splitVibe(active.vibe).effect}/>
        {/* Invisible Left / Right Touch Zones */}
        <button
          type="button"
          aria-label="Previous story"
          onClick={(e) => { e.stopPropagation(); if (!e.detail || performance.now() - pressStart.current < 300) goPrev(); }}
          className="absolute inset-y-0 left-0 z-10 w-[30%] cursor-pointer bg-transparent focus:outline-none"
        />
        <button
          type="button"
          aria-label="Next story"
          onClick={(e) => { e.stopPropagation(); if (!e.detail || performance.now() - pressStart.current < 300) goNext(); }}
          className="absolute inset-y-0 right-0 z-10 w-[70%] cursor-pointer bg-transparent focus:outline-none"
        />

        {/* Overlay Metadata anchored at bottom of Stage */}
        <div
          className="absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2.5 px-5 pb-5 text-center"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {active.photo && active.quote && (
            <p className="max-w-full text-base font-bold leading-snug text-white drop-shadow [overflow-wrap:anywhere]">
              {active.quote}
            </p>
          )}

          {active.pulseLabel && (
            <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/20 bg-black/55 px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur-md">
              <Zap className="h-3.5 w-3.5 shrink-0 text-[#38BDF8]" strokeWidth={2} />
              <span className="truncate">{active.pulseLabel}</span>
              {!canManage && active.workoutId && onRunWorkout && (
                <button
                  type="button"
                  onClick={() => {
                    tapFeedback();
                    stopAudio();
                    onClose();
                    onRunWorkout(active.workoutId!);
                  }}
                  className="ml-1 shrink-0 rounded-full bg-[#F4F4F5] px-2.5 py-0.5 text-[10px] font-bold text-[#09090B] active:scale-95"
                >
                  Try workout
                </button>
              )}
            </div>
          )}

          {active.musicTrack && (
            <button
              type="button"
              onClick={() => {
                tapFeedback();
                unlockBeatAudio();
                if (playing) {
                  stopAudio();
                } else if (track && (track.bpm > 0 || track.id.startsWith("trail-"))) {
                  stopRef.current = startBeatLoop(track.id, track.bpm, setPlaying);
                }
              }}
              className={`inline-flex max-w-full items-center gap-2.5 rounded-full border px-3.5 py-2 text-xs font-semibold backdrop-blur-md active:scale-95 ${
                playing
                  ? "border-sky-400/50 bg-sky-500/20 text-white"
                  : "border-white/20 bg-black/55 text-white"
              }`}
            >
              {playing ? (
                <span className="flex h-3 items-end gap-[2px] shrink-0" aria-hidden>
                  <span className="h-2 w-[2.5px] rounded-full bg-sky-400 animate-pulse" />
                  <span className="h-3 w-[2.5px] rounded-full bg-sky-400 animate-pulse" style={{ animationDelay: "150ms" }} />
                  <span className="h-1.5 w-[2.5px] rounded-full bg-sky-400 animate-pulse" style={{ animationDelay: "300ms" }} />
                </span>
              ) : (
                <Play className="h-3.5 w-3.5 shrink-0 text-sky-400" />
              )}
              <span className="truncate">{active.musicTrack}</span>
              <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                {playing ? "Playing" : "Play"}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Sync Retry Banner (Owner Only, Only When Unsynced) */}
      {canManage && (active.syncError || active.synced !== true) && (
        <div
          className="mx-4 mt-2.5 flex items-center justify-between gap-2 rounded-2xl border border-amber-400/35 bg-amber-500/15 px-3 py-2 text-left text-[11px] text-amber-100"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span className="min-w-0 flex-1" role="status">
            {active.syncError || "Sharing…"}
          </span>
          {onRetrySync && currentUid && active.syncError && (
            <button
              type="button"
              onClick={() => { tapFeedback(); onRetrySync(active.id); }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 font-bold text-white active:scale-95"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Footer Actions */}
      <div
        className="mx-auto mt-3 flex w-full max-w-md items-center justify-between gap-2 px-4"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {canManage ? (
          <>
            <span className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/15 bg-white/10 px-3.5 text-xs font-semibold tabular-nums text-white/90">
              <Zap className="h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={2} />
              <span>{sparkCount} {sparkCount === 1 ? "Spark" : "Sparks"}</span>
            </span>

            <div className="flex shrink-0 items-center gap-2">
              {onAddFrame && (
                <button
                  type="button"
                  onClick={() => { tapFeedback(); stopAudio(); onAddFrame(); }}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#F4F4F5] px-4 text-xs font-bold text-[#09090B] active:scale-95"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                  <span>Add</span>
                </button>
              )}
              {onEdit && (active.synced || active.syncError || !currentUid) && (
                <button
                  type="button"
                  aria-label="Edit"
                  onClick={() => { tapFeedback(); stopAudio(); onEdit(active); }}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white hover:bg-white/15 active:scale-95"
                >
                  <Pencil className="h-4 w-4" strokeWidth={1.75} />
                </button>
              )}
              <button
                type="button"
                aria-label="Delete"
                onClick={() => {
                  tapFeedback();
                  stopAudio();
                  const delId = active.id;
                  onDelete(delId);
                  if (deck.length <= 1) onClose();
                  else setIdx((i) => Math.max(0, Math.min(i, deck.length - 2)));
                }}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-rose-500/35 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 active:scale-95"
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void toggleSpark()}
              className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full border text-sm font-bold transition active:scale-95 ${
                hasSparked
                  ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                  : "border-white/15 bg-white/10 text-white hover:bg-white/15"
              }`}
            >
              <Zap className={`h-4 w-4 ${hasSparked ? "fill-amber-300 text-amber-300" : "text-sky-400"}`} strokeWidth={2} />
              <span>{hasSparked ? `Sparked${sparkCount > 0 ? ` · ${sparkCount}` : ""}` : `Spark${sparkCount > 0 ? ` · ${sparkCount}` : ""}`}</span>
            </button>
            {active.ownerUid && active.ownerUid !== "guest" && (
              <button
                type="button"
                aria-label="Report or block"
                onClick={() => { tapFeedback(); setReporting(true); }}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/75 hover:text-white"
              >
                <Flag className="h-4 w-4" strokeWidth={1.5} />
              </button>
            )}
          </>
        )}
      </div>

      {reporting && active.ownerUid && (
        <ReportSheet
          target={{
            type: "user",
            targetId: active.ownerUid,
            ownerUid: active.ownerUid,
            ownerName: active.ownerName || "Athlete",
          }}
          onClose={() => setReporting(false)}
          onDone={() => { setReporting(false); stopAudio(); onClose(); }}
        />
      )}
    </div>,
    document.body,
  );
}
