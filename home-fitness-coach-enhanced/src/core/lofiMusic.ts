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
  open: boolean;
}

// One player survives route changes. Only time subscribers update on timeupdate.
let state: MusicState = { index: 0, status: "paused", volume: initialVolume(), repeatOne: false, open: false };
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
    play(state.repeatOne ? state.index : (state.index + 1) % songs.length);
  };
  document.addEventListener("visibilitychange", pauseIfHidden);
  window.addEventListener("pagehide", pause);
  return el;
}
function play(index = state.index) {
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
  play, pause,
  toggle() {
    if (state.status === "playing" || state.status === "loading") pause();
    else play();
  },
  skip(direction: -1 | 1) { play((state.index + direction + songs.length) % songs.length); },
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
    update({ index: 0, open: false, repeatOne: false });
    tick(0);
  },
};

export const useMusic = () => useSyncExternalStore(changes.subscribe, () => state);
export const usePosition = () => useSyncExternalStore(clock.subscribe, () => position);
export const useLyric = () => useSyncExternalStore(clock.subscribe, () => lyricAt(songs[state.index], position));
