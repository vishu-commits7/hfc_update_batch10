import { songs } from "../../core/soundtrack";
import { storySongs } from "../trails/trails";
import { lofiMusic } from "../../core/lofiMusic";

export interface AppMusicTrack {
  id: string;
  title: string;
  bpm: number;
  tag: string;
}

export const APP_MUSIC_TRACKS: readonly AppMusicTrack[] = [
  { id: "phonk", title: "Phonk Apex 808 - Heavy Drift", bpm: 140, tag: "Phonk" },
  { id: "trap", title: "Iron Temple - Trap Beat", bpm: 132, tag: "Trap" },
  { id: "synth", title: "Neon Sprint - Synthwave", bpm: 128, tag: "Synth" },
  { id: "edm", title: "Beast Mode - Bass Drop", bpm: 145, tag: "EDM" },
  { id: "lofi", title: "5AM Grind - Lo-Fi", bpm: 88, tag: "Chill" },
  { id: "orig", title: "Original Audio", bpm: 0, tag: "Live Mic" },
] as const;

// These masters are already in the workout player. Milestones unlock attaching them to posts.
export const STORY_MASTERS = storySongs.map(p=>({
  id:"trail-"+p.id, title:p.title, tag:"Apex original", bpm:0, prize:p,
  src:songs.find(s=>s.title===p.title)!.src,
}));

const BEAT_PROFILES: Record<string, { bass: number[]; lead: number; wave: OscillatorType }> = {
  phonk: { bass: [55, 55, 65.4, 49], lead: 220, wave: "sawtooth" },
  iron: { bass: [65.4, 65.4, 73.4, 58.3], lead: 261.6, wave: "triangle" },
  trap: { bass: [65.4, 65.4, 73.4, 58.3], lead: 261.6, wave: "triangle" },
  synth: { bass: [82.4, 98, 110, 73.4], lead: 329.6, wave: "sawtooth" },
  edm: { bass: [73.4, 73.4, 87.3, 65.4], lead: 293.7, wave: "square" },
  lofi: { bass: [65.4, 73.4, 61.7, 55], lead: 246.9, wave: "sine" },
};

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== "closed") return sharedAudioCtx;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    sharedAudioCtx = new AudioCtx();
  } catch {
    sharedAudioCtx = null;
  }
  return sharedAudioCtx;
}

/** Call inside user click handlers so Android WebView unlocks Web Audio before playback starts. */
export function unlockBeatAudio(): void {
  const ctx = getSharedAudioContext();
  if (ctx && ctx.state === "suspended") {
    void ctx.resume().catch(() => {});
  }
}

/** Starts a lightweight beat loop using one shared AudioContext and reports active running state. */
export function startBeatLoop(
  trackId: string,
  bpm: number,
  onStateChange?: (running: boolean) => void,
): () => void {
  const master=STORY_MASTERS.find(m=>m.id===trackId);
  if(master && typeof window!=="undefined"){
    lofiMusic.pause();
    const audio=new Audio(master.src);
    let closed=false;
    audio.loop=true;
    audio.onplaying=()=>{if(!closed)onStateChange?.(true);};
    audio.onerror=()=>{if(!closed)onStateChange?.(false);};
    audio.onpause=()=>{if(!closed)onStateChange?.(false);};
    const hide=()=>{if(document.hidden) audio.pause();};
    document.addEventListener("visibilitychange",hide);
    void audio.play().catch(()=>{if(!closed)onStateChange?.(false);});
    return ()=>{
      closed=true;
      document.removeEventListener("visibilitychange",hide);
      audio.pause();audio.removeAttribute("src");audio.load();
    };
  }
  if (bpm <= 0 || typeof window === "undefined") {
    onStateChange?.(false);
    return () => {};
  }
  lofiMusic.pause();
  const prof = BEAT_PROFILES[trackId] || BEAT_PROFILES.phonk;
  const ctx = getSharedAudioContext();
  if (!ctx) {
    onStateChange?.(false);
    return () => {};
  }

  let stopped = false;
  let step = 0;

  if (ctx.state === "suspended") {
    void ctx.resume().then(() => {
      if (!stopped) onStateChange?.(ctx.state === "running");
    }).catch(() => {
      if (!stopped) onStateChange?.(false);
    });
  } else {
    onStateChange?.(ctx.state === "running");
  }

  const playStep = () => {
    if (stopped) return;
    try {
      if (ctx.state === "suspended") {
        void ctx.resume().then(() => {
          if (!stopped && ctx.state !== "suspended") onStateChange?.(true);
        }).catch(() => {});
        return;
      }

      const now = ctx.currentTime;
      const subOsc = ctx.createOscillator();
      const subGain = ctx.createGain();
      const f = prof.bass[step % prof.bass.length];
      subOsc.type = "triangle";
      subOsc.frequency.setValueAtTime(f * 1.8, now);
      subOsc.frequency.exponentialRampToValueAtTime(f, now + 0.08);
      subGain.gain.setValueAtTime(0.18, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      subOsc.connect(subGain);
      subGain.connect(ctx.destination);
      subOsc.start(now);
      subOsc.stop(now + 0.24);

      const synth = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const sGain = ctx.createGain();
      synth.type = prof.wave;
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(950, now);
      synth.frequency.setValueAtTime(prof.lead * (step % 2 === 0 ? 1 : 1.189), now);
      sGain.gain.setValueAtTime(0.045, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      synth.connect(filter);
      filter.connect(sGain);
      sGain.connect(ctx.destination);
      synth.start(now);
      synth.stop(now + 0.2);

      step += 1;
      onStateChange?.(true);
    } catch {
      onStateChange?.(false);
    }
  };

  playStep();
  const id = window.setInterval(playStep, Math.round((60 / bpm) * 500));
  return () => {
    stopped = true;
    window.clearInterval(id);
  };
}

export function findTrackByTitle(title?: string): AppMusicTrack | undefined {
  if (!title) return undefined;
  return APP_MUSIC_TRACKS.find((t) => t.title === title) ?? STORY_MASTERS.find(t=>t.title===title);
}
