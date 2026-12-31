import { useSyncExternalStore } from "react";
import { lyricAt, songs } from "./soundtrack";

const volumeKey = "kinetic_lofi_volume";
function initialVolume() {
  try {
    const volume = Number(localStorage.getItem(volumeKey) ?? "0.45");
    if (volume >= 0 && volume <= 1) return volume;
  } catch { /* Storage is optional. */ }
  return 0.45;
}

type Playback = "paused" | "loading" | "playing" | "error";
interface MusicState {
  index: number;
  status: Playback;
  volume: number;
  repeatOne: boolean;
  shuffle: boolean;
  selection: readonly number[];
  autoStart: boolean;
  open: boolean;
}

// One player survives route changes. Only time subscribers update on timeupdate.
const catalogue = songs.map((_, i) => i);
const randomTrack = (pool: readonly number[]) => pool[Math.floor(Math.random() * pool.length)];
let state: MusicState = {
  index: randomTrack(catalogue), status: "paused", volume: initialVolume(), repeatOne: false,
  open: false, shuffle: true, selection: [], autoStart: false,
};
let remaining: number[] = [];
let history: number[] = [];
let forward: number[] = [];

function pool() { return state.selection.length ? state.selection : catalogue; }
function rebuild(index: number) {
  remaining = pool().filter(i => i !== index);
  history = [];
  forward = [];
}
rebuild(state.index);

function nextIndex() {
  const tracks = pool();
  if (forward.length) return forward.pop()!;
  if (!state.shuffle) return tracks[(tracks.indexOf(state.index) + 1) % tracks.length];
  if (!remaining.length) remaining = [...tracks];
  const candidates = remaining.length > 1 ? remaining.filter(i => i !== state.index) : remaining;
  const next = randomTrack(candidates);
  remaining.splice(remaining.indexOf(next), 1);
  return next;
}
function advance(direction: -1 | 1) {
  const tracks = pool();
  if (direction === -1) {
    const previous = history.pop() ?? tracks[(Math.max(0, tracks.indexOf(state.index)) - 1 + tracks.length) % tracks.length];
    if (tracks.includes(state.index)) forward.push(state.index);
    remaining = remaining.filter(i => i !== previous);
    play(previous);
  } else {
    const next = nextIndex();
    if (tracks.includes(state.index)) history = [...history.slice(-99), state.index];
    play(next);
  }
}
function select(selection: number[]) {
  update({selection, repeatOne: false});
  const next = pool();
  if (!next.includes(state.index) && state.status !== "playing" && state.status !== "loading") {
    const index = state.shuffle ? randomTrack(next) : next[0];
    if (audio) audio.src = songs[index].src;
    update({ index, status: "paused" });
    tick(0);
  }
  rebuild(state.index);
}
let audio: HTMLAudioElement | undefined;
let lastVolume = state.volume || 0.45;
let ducked = false;
let request = 0;
let position = 0;

function channel() {
  const listeners = new Set<() => void>();
  return {
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
    emit() { listeners.forEach(fn => fn()); },
  };
}
const changes = channel();
const clock = channel();
function update(patch: Partial<MusicState>) {
  state = { ...state, ...patch };
  changes.emit();
}
function tick(seconds: number) {
  position = seconds;
  clock.emit();
}
function applyVolume() {
  if (audio) audio.volume = state.volume * (ducked ? 0.2 : 1);
}
function pauseIfHidden() {
  if (document.hidden) pause();
}
function createPlayer() {
  const el = new Audio();
  el.preload = "none";
  el.ontimeupdate = () => tick(el.currentTime);
  el.onplaying = () => { if (!el.paused) update({ status: "playing" }); };
  el.onpause = () => {
    if (el.paused && !el.ended && state.status !== "error") update({ status: "paused" });
  };
  el.onerror = () => { if (el.error) update({ status: "error" }); };
  el.onended = () => {
    if (!el.ended || state.status === "paused") return;
    if (document.hidden) return pause();
    if (state.repeatOne) play();
    else advance(1);
  };
  document.addEventListener("visibilitychange", pauseIfHidden);
  window.addEventListener("pagehide", pause);
  return el;
}
function play(index = state.index) {
  if (!songs[index]) return;
  const id = ++request;
  const reload = !audio || index !== state.index || state.status === "error";
  const el = (audio ??= createPlayer());
  update({ index, status: "loading" });
  if (reload) {
    el.src = songs[index].src;
    tick(0);
  } else if (el.ended) {
    el.currentTime = 0;
    tick(0);
  }
  applyVolume();
  // Keep play inside the original user gesture for Android WebView.
  void el.play().catch(() => {
    if (id === request) update({ status: "error" });
  });
}
function pause() {
  ++request;
  audio?.pause();
  if (state.status !== "paused") update({ status: "paused" });
}

export const lofiMusic = {
  play(index = state.index) {
    if (!songs[index]) return;
    rebuild(index);
    play(index);
  },
  pause,
  toggleTrack(index: number) {
    if (!songs[index]) return;
    const picked = state.selection;
    select(picked.includes(index) ? picked.filter(i => i !== index) : [...picked, index]);
  },
  clearMix() { select([]); },
  shuffle() {
    update({shuffle: !state.shuffle, repeatOne: false});
    rebuild(state.index);
  },
  toggleAutoStart() { update({autoStart: !state.autoStart}); },
  startWorkout() {
    if (state.autoStart && state.status !== "playing" && state.status !== "loading") {
      if (pool().includes(state.index)) play();
      else advance(1);
    }
  },
  toggle() {
    if (state.status === "playing" || state.status === "loading") pause();
    else play();
  },
  skip: advance,
  seek(seconds: number) {
    if (!audio) {
      audio = createPlayer();
      audio.src = songs[state.index].src;
    }
    audio.currentTime = Math.max(0, Math.min(seconds, songs[state.index].length));
    tick(audio.currentTime);
  },
  toggleMute() { lofiMusic.setVolume(state.volume ? 0 : lastVolume); },
  setVolume(volume: number) {
    if (volume > 0) lastVolume = volume;
    update({ volume });
    applyVolume();
    try { localStorage.setItem(volumeKey, String(volume)); } catch { /* session only */ }
  },
  duck(on: boolean) { ducked = on; applyVolume(); },
  repeat() { update({ repeatOne: !state.repeatOne }); },
  open() { update({ open: true }); },
  close() { update({ open: false }); },
  reset() {
    pause();
    if (audio) {
      document.removeEventListener("visibilitychange", pauseIfHidden);
      window.removeEventListener("pagehide", pause);
      audio.ontimeupdate = audio.onplaying = audio.onpause = audio.onerror = audio.onended = null;
      audio.removeAttribute("src");
      audio.load();
    }
    audio = undefined;
    ducked = false;
    update({ index: randomTrack(catalogue), open: false, repeatOne: false, selection: [], shuffle: true, autoStart: false });
    rebuild(state.index);
    tick(0);
  },
};

export const useMusic = () => useSyncExternalStore(changes.subscribe, () => state);
export const usePosition = () => useSyncExternalStore(clock.subscribe, () => position);
export const useLyric = () => useSyncExternalStore(clock.subscribe, () => lyricAt(songs[state.index], position));
