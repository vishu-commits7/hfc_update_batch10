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

const BEAT_PROFILES: Record<string, { bass: number[]; lead: number; wave: OscillatorType }> = {
  phonk: { bass: [55, 55, 65.4, 49], lead: 220, wave: "sawtooth" },
  iron: { bass: [65.4, 65.4, 73.4, 58.3], lead: 261.6, wave: "triangle" },
  trap: { bass: [65.4, 65.4, 73.4, 58.3], lead: 261.6, wave: "triangle" },
  synth: { bass: [82.4, 98, 110, 73.4], lead: 329.6, wave: "sawtooth" },
  edm: { bass: [73.4, 73.4, 87.3, 65.4], lead: 293.7, wave: "square" },
  lofi: { bass: [65.4, 73.4, 61.7, 55], lead: 246.9, wave: "sine" },
};

/** Starts a lightweight synthesized beat preview loop and returns a stop cleanup callback. */
export function startBeatLoop(trackId: string, bpm: number): () => void {
  if (bpm <= 0 || typeof window === "undefined") return () => {};
  const prof = BEAT_PROFILES[trackId] || BEAT_PROFILES.phonk;
  let step = 0;

  const playStep = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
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
      window.setTimeout(() => {
        void ctx.close().catch(() => {});
      }, 280);
    } catch {
      /* audio blocked or unsupported */
    }
  };

  playStep();
  const id = window.setInterval(playStep, Math.round((60 / bpm) * 500));
  return () => window.clearInterval(id);
}

export function findTrackByTitle(title?: string): AppMusicTrack | undefined {
  if (!title) return undefined;
  return APP_MUSIC_TRACKS.find((t) => t.title === title);
}
