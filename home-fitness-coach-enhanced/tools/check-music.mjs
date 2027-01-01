import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";

const storage = new Map();
const players = [];
const document = new EventTarget();
const window = new EventTarget();
const react = { useSyncExternalStore: (_, snapshot) => snapshot() };
class Audio {
  currentTime = 0;
  paused = true;
  ended = false;
  constructor() { players.push(this); }
  async play() {
    this.paused = false;
    this.ended = false;
    this.onplaying();
  }
  pause() { this.paused = true; this.onpause(); }
  end() { this.ended = true; this.paused = true; this.onended(); }
  removeAttribute() {}
  load() {}
}
function load(file, deps = {}) {
  const src = readFileSync(new URL("../src/core/" + file, import.meta.url), "utf8");
  const { code } = transformSync(src, { loader: "ts", format: "cjs" });
  const module = { exports: {} };
  runInNewContext(code, {
    module, window, document, Audio,
    require: id => deps[id],
    localStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
  });
  return module.exports;
}

const soundtrack = load("soundtrack.ts");
for (const song of soundtrack.songs) {
  assert(existsSync(new URL("../public" + song.src, import.meta.url)), song.src);
  assert(song.length > 0);
  if (song.lyrics.length) assert.equal(song.lyrics[0][0], 0);
  let last = -1;
  for (const [time, line] of song.lyrics) {
    assert(time > last && time < song.length && line.trim());
    assert.equal(soundtrack.lyricAt(song, time), line);
    last = time;
  }
}
assert.equal(soundtrack.songs.length, 17);
assert.equal(soundtrack.songs.filter(s => s.lyrics.length > 0).length, 3);
assert.equal(new Set(soundtrack.songs.map(s => s.src)).size, 17);
const { lofiMusic: music, useMusic, useLyric } = load("lofiMusic.ts", { react, "./soundtrack": soundtrack });
music.open();
assert.equal(players.length, 0, "opening should not start or download music");
music.toggle();
const [player] = players;
assert.equal(useMusic().status, "playing");
music.close();
assert.equal(player.paused, false);
music.setVolume(0.6);
music.duck(true);
assert(player.volume > 0 && player.volume < 0.2);
music.duck(false);
assert.equal(player.volume, 0.6);
assert(useMusic().shuffle);
const cycle = new Set([useMusic().index]);
for (let i = 1; i < soundtrack.songs.length; i++) {
  player.end();
  assert(!cycle.has(useMusic().index));
  cycle.add(useMusic().index);
}
const last = useMusic().index;
player.end();
assert.notEqual(last, useMusic().index);
const fresh = useMusic().index;
music.skip(-1);
assert.equal(last, useMusic().index);
music.skip(1);
assert.equal(fresh, useMusic().index);
music.toggleTrack(3);
music.toggleTrack(8);
music.play(3);
for(let i = 0; i < 12; i++) {
  player.end();
  assert.equal(useMusic().index, i % 2 ? 3 : 8);
}
music.clearMix();
music.shuffle();
music.play(0);
music.seek(12);
assert.equal(useLyric(), soundtrack.lyricAt(soundtrack.songs[0], 12));
player.end();
assert.equal(useMusic().index, 1);
music.repeat();
player.end();
assert.equal(useMusic().index, 1);
music.skip(1);
assert.equal(useMusic().index, 2);
music.play(soundtrack.songs.length - 1);
music.skip(1);
assert.equal(useMusic().index, 0);
music.pause();
music.startWorkout();
assert(player.paused);
music.toggleAutoStart();
music.startWorkout();
assert(!player.paused);
assert.equal(players.length, 1);
let timer;
window.setTimeout = fn => {timer=fn; return 1;};
window.clearTimeout = () => {timer=undefined;};
music.play(0);
music.seek(11);
player.onwaiting();
assert.equal(typeof timer, "function");
timer();
assert.equal(player.currentTime,11);
assert.equal(useMusic().status,"playing");
player.onstalled();
timer();
assert.equal(useMusic().status,"error","recovery must stop after a single retry");
music.play(1);
player.onwaiting();
const stale=timer;
music.skip(1);
const selected=player.src;
stale();
assert.equal(player.src,selected,"a stale stall cannot restart a skipped song");
document.hidden = true;
document.dispatchEvent(new Event("visibilitychange"));
assert(player.paused);
music.reset();
assert.equal(useMusic().status, "paused");
assert(useMusic().shuffle && !useMusic().autoStart && !useMusic().selection.length);
console.log("Music playback, timed lyrics and local file checks passed.");
