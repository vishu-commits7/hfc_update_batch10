import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";

// Exercise the real callable without Firestore credentials or network traffic.
const source = readFileSync(new URL("../functions/src/arena2.ts", import.meta.url), "utf8");
const { code } = transformSync(source, { loader: "ts", format: "cjs" });
const rows = ["me", "blocked", "blockedMe", "open"].map(id => ({ id, ref: "matchQueue/" + id, data: () => ({ name: id }) }));
const blocked = new Set(["users/me/blocks/blocked", "users/blockedMe/blocks/me"]);
const writes = [];
const query = {
  where(field, op, value) {
    if (field === "at") {
      assert.equal(op, ">=");
      assert(Math.abs(Date.now() - value - 65_000) < 1000);
      this.fresh = true;
    }
    return this;
  },
  orderBy(field, direction) {
    assert.equal(field, "at");
    assert.equal(direction, "asc");
    return this;
  },
  limit(n) { assert(n <= 6); return this; },
};
const tx = {
  async get(ref) {
    if (ref === query) return { docs: rows };
    return { exists: blocked.has(ref), data: () => ({ displayName: "Test" }) };
  },
  set(ref, data) { writes.push({ ref, data }); },
  update(ref, data) { writes.push({ ref, data }); },
  delete(ref) { writes.push({ ref }); },
};
const db = { doc: path => path, collection: name => { assert.equal(name, "matchQueue"); return query; }, runTransaction: fn => fn(tx) };
const libs = {
  "./init": {}, "./notifyLib": {},
  "firebase-admin/firestore": { getFirestore: () => db, Timestamp: { fromMillis: t => t }, FieldValue: { serverTimestamp: () => 1 } },
  "firebase-functions/v2/https": { onCall: fn => fn, HttpsError: Error },
};
const module = { exports: {} };
runInNewContext(code, { module, require: name => libs[name] });
const match = module.exports.arenaQuickMatch;
const request = { auth: { uid: "me" }, data: { exerciseId: "squats", name: "Squats", reps: 20 } };
assert.equal((await match(request)).status, "matched");
assert(query.fresh);
assert.equal(writes[0].data.hostUid, "open");
assert.equal(writes[0].data.guestUid, "me");
assert.equal(writes[1].ref, "matchQueue/open");
writes.length = 0;
rows.pop();
assert.equal((await match(request)).status, "waiting");
assert.equal(writes.length, 1);
assert.equal(writes[0].ref, "matchQueue/me");
console.log("Arena freshness filter, self-skip, blocks in both directions and next candidate passed.");
