import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";
import { runInNewContext } from "node:vm";

// Exercise the real store and queue with in-memory storage and a delayed server.
const data = new Map();
const localStorage = {
  getItem: key => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, value),
  removeItem: key => data.delete(key),
  get length() { return data.size; },
  key: i => [...data.keys()][i],
};
const auth = { currentUser: null };
let observe, reply;
const mocks = {
  auth, DEMO: false, Capacitor: { isNativePlatform: () => true },
  useEffect: fn => fn(), useSyncExternalStore: (_, read) => read(),
  onAuthStateChanged: (_, fn) => { observe = fn; },
  clearSharedQueries() {}, clearCallCache() {},
  signInAnonymously: async () => { throw Error("disabled"); },
  callFn: () => new Promise(resolve => { reply = resolve; }),
};
function load(path) {
  const source = readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
  const { code } = transformSync(source, { loader: "ts", format: "cjs", logLevel: "silent" });
  const module = { exports: {} };
  runInNewContext(code, { module, require: () => mocks, localStorage, console });
  return module.exports;
}
const store = load("core/useAuth.ts");
const queue = load("features/workout/reportQueue.ts");
assert.equal(store.useAuthUser().loading, true);
const switchTo = uid => observe(auth.currentUser = uid ? { uid } : null);
data.set("kinetic_logs", "legacy");
switchTo("A");
assert.equal(data.get("ap_unassigned:kinetic_logs"), "legacy");
assert(!data.has("kinetic_logs"));
for (const key of ["kinetic_logs", "kinetic_gallery_entries", "apex_active_session_v1", "ap_community_msgs_v1"]) data.set(key, "private");
switchTo("A");
assert.equal(data.get("kinetic_logs"), "private");
const result = queue.reportWorkout("A", { id: "one" });
assert.equal(queue.usePendingReports(), 1);
switchTo("B");
assert(![...data.values()].includes("private"));
assert.equal(queue.usePendingReports(), 0);
assert.equal(queue.pendingReports("A").length, 0);
reply({ xp: 10 });
assert.equal(await result, null);
assert.equal(await queue.reportWorkout("A", { id: "two" }), null);
data.set("kinetic_logs", "private");
switchTo(null);
assert(!data.has("kinetic_logs"));
await assert.rejects(store.logInAsGuest(), /disabled/);
console.log("Account isolation checks passed.");
