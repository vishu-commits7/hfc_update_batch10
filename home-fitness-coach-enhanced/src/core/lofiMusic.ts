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

// Keep one upcoming selection stable so shuffle and the preloaded track agree.
let upcoming:number|undefined;
function peekNext() {
  const tracks=pool();
  if(forward.length)return forward[forward.length-1];
  if(!state.shuffle)return tracks[(tracks.indexOf(state.index)+1)%tracks.length];
  if(!remaining.length)remaining=[...tracks];
  const candidates=remaining.length>1?remaining.filter(i=>i!==state.index):remaining;
  if(upcoming===undefined||!candidates.includes(upcoming))upcoming=randomTrack(candidates);
  return upcoming;
}
function nextIndex() {
  const tracks = pool();
  if (forward.length) return forward.pop()!;
  if (!state.shuffle) return tracks[(tracks.indexOf(state.index) + 1) % tracks.length];
  if (!remaining.length) remaining = [...tracks];
  const candidates = remaining.length > 1 ? remaining.filter(i => i !== state.index) : remaining;
  const next = upcoming!==undefined&&candidates.includes(upcoming)?upcoming:randomTrack(candidates);
  upcoming=undefined;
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
    if (currentBlob) URL.revokeObjectURL(currentBlob);
    currentBlob=undefined; clearWarm();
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
let warm:{index:number;url?:string;abort:AbortController}|undefined;
let currentBlob:string|undefined;
let recovery:number|undefined;
let retried=false;
function clearWarm(){
  warm?.abort.abort();
  if(warm?.url)URL.revokeObjectURL(warm.url);
  warm=undefined;
}
function warmNext(){
  // Cache only one local file, after playback has started. Never create a second decoder.
  if(typeof fetch==="undefined" || typeof AbortController==="undefined" || document.hidden || state.repeatOne)return;
  const index=peekNext();
  if(index===state.index||warm?.index===index)return;
  clearWarm();
  const target={index,abort:new AbortController()};
  warm=target;
  void fetch(songs[index].src,{signal:target.abort.signal}).then(async response=>{
    if(!response.ok || response.status===206)return;
    const blob=await response.blob();
    if(warm===target&&blob.size>0&&blob.size<8_000_000&&blob.type.startsWith("audio/"))warm.url=URL.createObjectURL(blob);
  }).catch(()=>{ /* playback can still use the packaged source */ });
}
function stopRecovery(){
  if(recovery!==undefined)window.clearTimeout(recovery);
  recovery=undefined;
}
function recover(el:HTMLAudioElement,delay:number){
  if(typeof window.setTimeout!=="function" || state.status==="paused" || el!==audio || recovery!==undefined)return;
  const id=request, at=position;
  recovery=window.setTimeout(()=>{
    recovery=undefined;
    if(id!==request || document.hidden || audio!==el || state.status==="paused" || el.ended || position>at+.15)return;
    if(retried){pause();update({status:"error"});return;}
    retried=true;
    const seek=Number.isFinite(at)?at:0;
    update({status:"loading"});
    el.src=songs[state.index].src;
    if(currentBlob){URL.revokeObjectURL(currentBlob);currentBlob=undefined;}
    el.load();
    if(seek>0)try{el.currentTime=seek;}catch{ /* fresh stream */ }
    recover(el,8000);
    void el.play().catch(()=>{if(id===request){stopRecovery();update({status:"error"});}});
  },delay);
}
function pauseIfHidden() {
  if (document.hidden) pause();
}
function createPlayer() {
  const el = new Audio();
  el.preload = "auto";
  el.onwaiting=()=>recover(el,4500);
  el.onstalled=()=>recover(el,4500);
  el.ontimeupdate = () => tick(el.currentTime);
  el.onplaying = () => { if (el!==audio||el.paused)return; stopRecovery();update({status:"playing"});warmNext(); };
  el.onpause = () => {
    if (el===audio && el.paused && !el.ended && state.status === "playing") update({ status: "paused" });
  };
  el.onerror = () => { if(el.error){stopRecovery();recover(el,150);} };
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
  stopRecovery(); retried=false;
  const id = ++request;
  const reload = !audio || !!audio.error || index !== state.index || state.status === "error";
  const el = (audio ??= createPlayer());
  update({ index, status: "loading" });
  if (reload) {
    const previous=currentBlob;
    currentBlob=warm?.index===index?warm.url:undefined;
    if(currentBlob&&warm)warm.url=undefined;
    clearWarm();
    el.src=currentBlob??songs[index].src;
    if(previous)URL.revokeObjectURL(previous);
    tick(0);
  } else if (el.ended) {
    el.currentTime = 0;
    tick(0);
  }
  applyVolume();
  // Keep play inside the original user gesture for Android WebView.
  recover(el,8000);
  void el.play().catch(error => {
    if(id!==request)return;
    stopRecovery();
    if(error?.name==="NotAllowedError")update({status:"paused"});
    else recover(el,180);
  });
}
function pause() {
  ++request;stopRecovery();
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
      audio.onwaiting = audio.onstalled = audio.ontimeupdate = audio.onplaying = audio.onpause = audio.onerror = audio.onended = null;
      audio.removeAttribute("src");
      audio.load();
    }
    clearWarm();upcoming=undefined;
    if(currentBlob)URL.revokeObjectURL(currentBlob);
    currentBlob=undefined;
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
