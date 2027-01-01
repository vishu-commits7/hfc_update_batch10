import { AudioLines, Check, CirclePlus, ChevronRight, Shuffle, Headphones, Loader2, Pause, Play, Repeat1, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react";
import { lofiMusic, useLyric, useMusic, usePosition } from "../core/lofiMusic";
import { songs, type Song } from "../core/soundtrack";
import { useT } from "../i18n";
import { Horizon } from "./Horizon";
import { Drawer } from "./ui/Drawer";

const formatTime = (s: number) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");

function usePlayback() {
  const state = useMusic();
  return { ...state, song: songs[state.index], active: state.status === "playing" || state.status === "loading" };
}

export default function LofiMusicButton({ showLabel = false }: { showLabel?: boolean }) {
  const { active, song } = usePlayback();
  const t = useT();
  const Icon = active ? AudioLines : Headphones;
  return (
    <button type="button" aria-label={t("music.open")} aria-haspopup="dialog" onClick={lofiMusic.open}
      className={"inline-flex h-11 shrink-0 items-center justify-center gap-2 text-sm font-semibold transition-colors active:opacity-75 "
        + (showLabel ? "w-full rounded-xl border border-line px-3 " : "w-11 rounded-full ")
        + (active ? "bg-cyan/10 text-cyan" : "text-ink-2 hover:bg-graphite hover:text-ink")}>
      <Icon className="h-5 w-5" strokeWidth={1.75} />
      {showLabel && (active ? song.title : t("set.lofi"))}
    </button>
  );
}

function PlayButton({ large = false }: { large?: boolean }) {
  const t = useT();
  const { active, status, song } = usePlayback();
  const Icon = status === "loading" ? Loader2 : active ? Pause : Play;
  return (
    <button type="button" aria-label={(active ? t("music.pause") : t("music.play")) + " " + song.title}
      onClick={lofiMusic.toggle}
      className={"grid shrink-0 place-items-center rounded-full bg-ink text-void transition-transform active:scale-95 " + (large ? "h-14 w-14" : "h-11 w-11")}>
      <Icon className={status === "loading" ? "motion-safe:animate-spin" : "fill-current"} size={large ? 23 : 18}/>
    </button>
  );
}

function Cover({ phase }: {phase: Song["phase"]}) {
  return <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl"><Horizon phase={phase}/></span>;
}

export function MusicCard() {
  const t = useT();
  const { active, song, status, volume } = usePlayback();
  return (
    <div className="flex items-center gap-2 rounded-[22px] border border-line bg-carbon p-3 pr-4">
      <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-haspopup="dialog" onClick={lofiMusic.open}>
        <Cover phase={song.phase} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-xs font-medium text-ink-2">
            {volume === 0 ? <VolumeX size={14}/> : active && <AudioLines size={14} className="text-cyan"/>}
            {status === "error" ? t("music.retry") : active ? t("music.now") : t("set.lofi")}
          </span>
          <span className="mt-0.5 flex items-center gap-1 truncate text-sm font-bold text-ink">
            <span className="truncate">{song.title}</span><ChevronRight size={14} className="shrink-0 text-ink-3"/>
          </span>
        </span>
      </button>
      <PlayButton />
    </div>
  );
}

function Scrubber({ song }: { song: Song }) {
  const position = usePosition();
  const t = useT();
  return (
    <div className="flex items-center gap-2 text-xs font-medium tabular-nums text-ink-2">
      {formatTime(position)}
      <input aria-label={t("music.seek")} aria-valuetext={formatTime(position)} className="pulse-slider h-11 w-full min-w-0" style={{ backgroundSize: (position / song.length * 100) + "% 4px, 100% 4px" }}
        type="range" min={0} max={song.length} step={0.1} value={position}
        onPointerDown={e => e.stopPropagation()} onChange={e => lofiMusic.seek(e.currentTarget.valueAsNumber)} />
      {formatTime(song.length)}
    </div>
  );
}

function Lyric() {
  const lyric = useLyric();
  const { song } = usePlayback();
  const t = useT();
  return <span lang="en" className="pulse-lyric" key={lyric}>{lyric || t(`music.${song.phase}`)}</span>;
}

export function SessionLyric() {
  const { active, song } = usePlayback();
  if (!active) return null;
  return <button type="button" onClick={lofiMusic.open} className="mx-auto flex min-h-11 w-full items-center justify-center gap-2 text-center text-sm font-medium text-ink-2">
    <AudioLines size={16} className="shrink-0 text-cyan"/>{song.lyrics.length ? <Lyric/> : song.title}
  </button>;
}

const control = "grid h-11 w-11 place-items-center rounded-full transition-colors hover:bg-graphite active:bg-slate-ink";

function Player() {
  const t = useT();
  const { song, index, active, status, volume, repeatOne, selection, shuffle, autoStart } = usePlayback();
  return (
    <div className="space-y-2 text-ink">
      <div className="relative isolate flex h-[clamp(148px,25dvh,215px)] flex-col justify-end overflow-hidden rounded-[22px] p-5 text-[#fff]">
        <Horizon phase={song.phase} wide/>
        <div aria-hidden className={"absolute right-4 top-3 size-[clamp(52px,9dvh,76px)] "+(status==="playing"?"stage-playing":"")}>
          <div className="stage-record relative grid size-full place-items-center rounded-full border border-white/25 shadow-lg"
            style={{background:"conic-gradient(#0000,#bfd8ff55 40deg,#0000 74deg,#0000 170deg,#bfd8ff66 217deg,#0000 245deg),repeating-radial-gradient(#141627 0 2px,#292941 2px 3px)"}}>
            <span className="grid size-[40%] place-items-center rounded-full bg-[#ffb672]"><span className="size-1 rounded-full bg-black"/></span>
            <span className="absolute left-1/2 top-[10%] h-[16%] w-0.5 bg-white/70"/>
          </div>
        </div>
        <div className="absolute inset-0 bg-linear-to-t from-[#0b1129] via-[#0b1129]/45 via-35% to-transparent to-78%"/>
        <h3 className="relative font-display text-2xl font-bold tracking-tight">{song.title}</h3>
        <p className="relative mt-1 min-h-6 text-sm leading-snug text-[#f2f6ff]"><Lyric/></p>
      </div>
      <Scrubber song={song} />
      <div className="flex items-center justify-around">
        <button type="button" className={control + (repeatOne ? " bg-cyan/15 text-cyan" : " text-ink-2")} aria-label={t("music.repeat")} aria-pressed={repeatOne} onClick={lofiMusic.repeat}><Repeat1 size={20}/></button>
        <button type="button" className={control} aria-label={t("music.previous")} onClick={() => lofiMusic.skip(-1)}><SkipBack size={21} fill="currentColor"/></button>
        <PlayButton large/>
        <button type="button" className={control} aria-label={t("music.next")} onClick={() => lofiMusic.skip(1)}><SkipForward size={21} fill="currentColor"/></button>
        <button type="button" className={control} aria-label={volume ? t("music.mute") : t("music.unmute")} onClick={lofiMusic.toggleMute}>
          {volume ? <Volume2 size={20}/> : <VolumeX size={20}/>}
        </button>
      </div>
      {status === "error" && <p role="alert" className="text-center text-sm text-ink-2">{t("music.retry")}</p>}
      <label className="flex items-center gap-3 text-xs font-medium tabular-nums text-ink-2">
        {t("music.volume")}
        <input type="range" className="pulse-slider h-11 min-w-0 flex-1" style={{ backgroundSize: (volume * 100) + "% 4px, 100% 4px" }} min={0} max={100}
          value={Math.round(volume * 100)} onPointerDown={e => e.stopPropagation()} onChange={e => lofiMusic.setVolume(e.currentTarget.valueAsNumber / 100)}/>
        <span className="w-9 text-right">{Math.round(volume * 100)}%</span>
      </label>
      <label className="flex min-h-11 items-center justify-between gap-2 rounded-2xl bg-graphite px-3 text-xs font-semibold">
        {t("music.auto")}
        <input type="checkbox" className="h-5 w-5 accent-cyan" checked={autoStart} onChange={lofiMusic.toggleAutoStart}/>
      </label>
      <div className="border-t border-line">
        <div className="sticky -top-4 z-10 flex flex-wrap items-center justify-between gap-1 bg-carbon py-2">
          <button type="button" aria-label={t("music.shuffle")} aria-pressed={shuffle} onClick={lofiMusic.shuffle}
            className={`flex min-h-11 items-center gap-2 rounded-xl px-3 text-xs font-bold ${shuffle ? "bg-volt text-void" : "bg-graphite text-ink-2"}`}>
            <Shuffle size={16}/>{t("music.shuffle")}
          </button>
          {selection.length ? <>
            <button type="button" className="min-h-11 px-2 text-xs font-semibold text-ink-2" onClick={lofiMusic.clearMix}>{t("music.all")}</button>
            <button type="button" onClick={() => lofiMusic.play(selection[shuffle ? Math.floor(Math.random() * selection.length) : 0])}
              className="flex min-h-11 items-center gap-1 rounded-xl bg-graphite px-2 text-xs font-bold text-ink">
              <Play size={14} fill="currentColor"/>{t("music.playMix")} · {selection.length}
            </button>
          </> : <span className="pr-2 text-xs font-semibold text-ink-2">{t("music.all")} · {songs.length}</span>}
        </div>
        {songs.map((item, i) => (
          <div key={item.src} className="flex items-center gap-1 border-b border-line/60 py-0.5">
          <button type="button" onClick={() => i === index ? lofiMusic.toggle() : lofiMusic.play(i)}
            aria-current={index === i ? "true" : undefined}
            aria-label={(i === index && active ? t("music.pause") : t("music.play")) + " " + item.title}
            className={"flex min-w-0 flex-1 items-center gap-2 rounded-2xl p-2 text-left transition-colors hover:bg-graphite " + (index === i ? "bg-cyan/10" : "")}>
            <Cover phase={item.phase}/>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold leading-tight">{item.title}</span>
              <span className="block text-xs text-ink-2">{t(`music.${item.phase}`)}</span>
            </span>
            {i === index && active && <AudioLines size={18} className="text-cyan"/>}
            <span className="pr-1 text-xs tabular-nums text-ink-2">{formatTime(item.length)}</span>
          </button>
          <button type="button" aria-pressed={selection.includes(i)}
            aria-label={(selection.includes(i) ? t("music.remove") : t("music.add")) + " " + item.title}
            onClick={() => lofiMusic.toggleTrack(i)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-2">
            {selection.includes(i) ? <span className="grid h-6 w-6 place-items-center rounded-full bg-volt text-void"><Check size={16}/></span> : <CirclePlus size={20}/>}
          </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MusicDrawer() {
  const { open } = useMusic();
  const t = useT();
  return <Drawer title={t("set.lofi")} subtitle={t("set.lofiSub")} open={open} onClose={lofiMusic.close}>
    <Player/>
  </Drawer>;
}
