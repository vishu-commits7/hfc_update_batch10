/** Crews: groups (5–50 members) with roles, moderation, settings, weekly workout goal, and group chat. */
import "./init";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { push } from "./notifyLib";

const db = getFirestore();
const DEFAULT_MAX_MEMBERS = 20;
const HARD_MAX_MEMBERS = 50;
const MIN_MEMBERS = 5;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = () =>
  Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");

function uidOf(req: { auth?: { uid: string } | undefined }) {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  return req.auth.uid;
}
const cleanName = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
const cleanDesc = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
const cleanRules = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.map((r) => String(r ?? "").replace(/\s+/g, " ").trim().slice(0, 120)).filter(Boolean).slice(0, 6)
    : [];

type CrewRole = "owner" | "admin" | "member";

async function profileOf(uid: string) {
  const u = (await db.doc(`users/${uid}`).get()).data() ?? {};
  return {
    name: String(u.displayName || "Athlete"),
    avatar: (u.avatarUrl as string) ?? null,
    crewId: (u.crewId as string) || "",
  };
}

async function requireCrewRole(uid: string, allow: CrewRole[]) {
  const me = await profileOf(uid);
  if (!me.crewId) throw new HttpsError("failed-precondition", "You are not in a crew.");
  const cref = db.doc(`crews/${me.crewId}`);
  const [csnap, msnap] = await Promise.all([cref.get(), cref.collection("members").doc(uid).get()]);
  if (!csnap.exists || !msnap.exists) throw new HttpsError("not-found", "Crew not found.");
  const cdata = csnap.data()!;
  const role: CrewRole =
    cdata.ownerUid === uid ? "owner" : msnap.data()?.role === "admin" ? "admin" : "member";
  if (!allow.includes(role)) {
    throw new HttpsError("permission-denied", "Only the crew owner or admins can do that.");
  }
  return { crewId: me.crewId, cref, crew: cdata, role, me };
}

export const crewCreate = onCall(async (req) => {
  const uid = uidOf(req);
  const name = cleanName(req.data?.name);
  if (name.length < 3) throw new HttpsError("invalid-argument", "Crew name needs at least 3 characters.");
  const description = cleanDesc(req.data?.description);
  const rules = cleanRules(req.data?.rules);
  const ref = db.collection("crews").doc();
  const userRef = db.doc(`users/${uid}`);
  await db.runTransaction(async (tx) => {
    const uSnap = await tx.get(userRef);
    if (uSnap.data()?.crewId) throw new HttpsError("failed-precondition", "Leave your current crew first.");
    const u = uSnap.data() ?? {};
    tx.set(ref, {
      name,
      description,
      rules,
      ownerUid: uid,
      memberCount: 1,
      maxMembers: DEFAULT_MAX_MEMBERS,
      weeklyGoal: 15,
      weekId: "",
      weekWorkouts: 0,
      announcementOnly: false,
      requireApproval: false,
      pinnedMessage: null,
      inviteCode: makeCode(),
      createdAt: FieldValue.serverTimestamp(),
    });
    tx.set(ref.collection("members").doc(uid), {
      uid,
      name: String(u.displayName || "Athlete"),
      avatar: (u.avatarUrl as string) ?? null,
      role: "owner",
      joinedAt: FieldValue.serverTimestamp(),
      weekWorkouts: 0,
      weekId: "",
    });
    tx.set(userRef, { crewId: ref.id }, { merge: true });
  });
  return { id: ref.id };
});

export const crewJoin = onCall(async (req) => {
  const uid = uidOf(req);
  const code = String(req.data?.code || "").trim().toUpperCase();
  if (!/^[A-Z2-9]{6}$/.test(code)) throw new HttpsError("invalid-argument", "That invite code isn't valid.");
  const found = await db.collection("crews").where("inviteCode", "==", code).limit(1).get();
  if (found.empty) throw new HttpsError("not-found", "No crew with that code.");
  const cref = found.docs[0].ref;
  const userRef = db.doc(`users/${uid}`);
  const result = await db.runTransaction(async (tx) => {
    const [c, uSnap] = await Promise.all([tx.get(cref), tx.get(userRef)]);
    if (uSnap.data()?.crewId) throw new HttpsError("failed-precondition", "Leave your current crew first.");
    if (!c.exists) throw new HttpsError("not-found", "Crew not found.");
    const data = c.data()!;
    const u = uSnap.data() ?? {};
    const displayName = String(u.displayName || "Athlete");
    const avatar = (u.avatarUrl as string) ?? null;
    const cap = Math.max(MIN_MEMBERS, Math.min(HARD_MAX_MEMBERS, Number(data.maxMembers || DEFAULT_MAX_MEMBERS)));
    if (Number(data.memberCount || 0) >= cap) throw new HttpsError("resource-exhausted", "This crew is full.");
    const [blocked, banned] = await Promise.all([
      tx.get(db.doc(`users/${data.ownerUid}/blocks/${uid}`)),
      tx.get(cref.collection("bans").doc(uid)),
    ]);
    if (blocked.exists || banned.exists) throw new HttpsError("permission-denied", "You can't join this crew.");

    if (data.requireApproval === true) {
      tx.set(cref.collection("requests").doc(uid), {
        uid,
        name: displayName,
        avatar,
        requestedAt: FieldValue.serverTimestamp(),
      });
      return { id: cref.id, pending: true };
    }

    tx.update(cref, { memberCount: FieldValue.increment(1) });
    tx.set(cref.collection("members").doc(uid), {
      uid,
      name: displayName,
      avatar,
      role: "member",
      joinedAt: FieldValue.serverTimestamp(),
      weekWorkouts: 0,
      weekId: "",
    });
    tx.set(userRef, { crewId: cref.id }, { merge: true });
    return { id: cref.id, pending: false };
  });
  return result;
});

async function removeMember(crewId: string, uid: string, ban = false, banName = "Athlete") {
  const cref = db.doc(`crews/${crewId}`);
  await db.runTransaction(async (tx) => {
    const c = await tx.get(cref);
    if (!c.exists) {
      tx.set(db.doc(`users/${uid}`), { crewId: FieldValue.delete() }, { merge: true });
      return;
    }
    const members = await tx.get(cref.collection("members").orderBy("joinedAt", "asc").limit(HARD_MAX_MEMBERS));
    const rest = members.docs.filter((m) => m.id !== uid);
    tx.delete(cref.collection("members").doc(uid));
    tx.set(db.doc(`users/${uid}`), { crewId: FieldValue.delete() }, { merge: true });
    if (ban) {
      tx.set(cref.collection("bans").doc(uid), {
        uid,
        name: banName.slice(0, 60),
        bannedAt: FieldValue.serverTimestamp(),
      });
    }
    if (rest.length === 0) return;
    const update: Record<string, unknown> = { memberCount: rest.length };
    if (c.data()!.ownerUid === uid) {
      // Promote longest-serving admin first, else earliest member.
      const nextOwner = rest.find((d) => d.data().role === "admin") || rest[0];
      update.ownerUid = nextOwner.id;
      tx.update(nextOwner.ref, { role: "owner" });
    }
    tx.update(cref, update);
  });
  const left = await db.collection(`crews/${crewId}/members`).limit(1).get();
  if (left.empty) await db.recursiveDelete(cref);
}

export const crewLeave = onCall(async (req) => {
  const uid = uidOf(req);
  const { crewId } = await profileOf(uid);
  if (!crewId) return { ok: true };
  await removeMember(crewId, uid);
  return { ok: true };
});

export const crewKick = onCall(async (req) => {
  const uid = uidOf(req);
  const target = String(req.data?.uid || "");
  const ban = req.data?.ban === true;
  if (!target || target === uid) throw new HttpsError("invalid-argument", "Use Leave instead.");
  const { crewId, cref } = await requireCrewRole(uid, ["owner", "admin"]);

  await db.runTransaction(async (tx) => {
    const [cSnap, actorSnap, targetSnap, membersSnap] = await Promise.all([
      tx.get(cref),
      tx.get(cref.collection("members").doc(uid)),
      tx.get(cref.collection("members").doc(target)),
      tx.get(cref.collection("members").orderBy("joinedAt", "asc").limit(HARD_MAX_MEMBERS)),
    ]);
    if (!cSnap.exists || !actorSnap.exists) throw new HttpsError("permission-denied", "Not authorized.");
    if (!targetSnap.exists) throw new HttpsError("not-found", "Not in your crew.");
    const cData = cSnap.data()!;
    const actorRole: CrewRole =
      cData.ownerUid === uid ? "owner" : actorSnap.data()?.role === "admin" ? "admin" : "member";
    if (actorRole === "member") {
      throw new HttpsError("permission-denied", "Only the crew owner or admins can do that.");
    }
    if (target === cData.ownerUid) {
      throw new HttpsError("permission-denied", "Cannot remove the crew owner.");
    }
    if (actorRole === "admin" && targetSnap.data()?.role === "admin") {
      throw new HttpsError("permission-denied", "Only the owner can remove another admin.");
    }
    const restCount = membersSnap.docs.filter((m) => m.id !== target).length;
    tx.delete(cref.collection("members").doc(target));
    tx.set(db.doc(`users/${target}`), { crewId: FieldValue.delete() }, { merge: true });
    if (ban) {
      tx.set(cref.collection("bans").doc(target), {
        uid: target,
        name: String(targetSnap.data()?.name || "Athlete").slice(0, 60),
        bannedAt: FieldValue.serverTimestamp(),
      });
    }
    if (restCount > 0) tx.update(cref, { memberCount: restCount });
  });
  const left = await db.collection(`crews/${crewId}/members`).limit(1).get();
  if (left.empty) await db.recursiveDelete(cref);
  return { ok: true };
});

export const crewUnban = onCall(async (req) => {
  const uid = uidOf(req);
  const target = String(req.data?.uid || "");
  if (!target) throw new HttpsError("invalid-argument", "Missing user id.");
  const { cref } = await requireCrewRole(uid, ["owner", "admin"]);
  await cref.collection("bans").doc(target).delete();
  return { ok: true };
});

export const crewSetGoal = onCall(async (req) => {
  const uid = uidOf(req);
  const goal = Math.max(1, Math.min(200, Math.round(Number(req.data?.goal) || 0)));
  const { cref } = await requireCrewRole(uid, ["owner", "admin"]);
  await cref.update({ weeklyGoal: goal });
  return { ok: true };
});

export const crewUpdateSettings = onCall(async (req) => {
  const uid = uidOf(req);
  const { cref, role } = await requireCrewRole(uid, ["owner", "admin"]);
  const patch: Record<string, unknown> = {};
  if (typeof req.data?.name === "string") {
    const n = cleanName(req.data.name);
    if (n.length < 3) throw new HttpsError("invalid-argument", "Crew name needs at least 3 characters.");
    patch.name = n;
  }
  if (typeof req.data?.description === "string") patch.description = cleanDesc(req.data.description);
  if (Array.isArray(req.data?.rules)) patch.rules = cleanRules(req.data.rules);
  if (typeof req.data?.announcementOnly === "boolean") patch.announcementOnly = req.data.announcementOnly;
  if (typeof req.data?.requireApproval === "boolean") patch.requireApproval = req.data.requireApproval;
  if (req.data?.weeklyGoal !== undefined) {
    patch.weeklyGoal = Math.max(1, Math.min(200, Math.round(Number(req.data.weeklyGoal) || 15)));
  }
  if (req.data?.maxMembers !== undefined && role === "owner") {
    patch.maxMembers = Math.max(MIN_MEMBERS, Math.min(HARD_MAX_MEMBERS, Math.round(Number(req.data.maxMembers) || DEFAULT_MAX_MEMBERS)));
  }
  if (Object.keys(patch).length > 0) await cref.update(patch);
  return { ok: true };
});

export const crewSetRole = onCall(async (req) => {
  const uid = uidOf(req);
  const target = String(req.data?.uid || "");
  const nextRole = req.data?.role === "admin" ? "admin" : "member";
  const { cref, crew } = await requireCrewRole(uid, ["owner"]);
  if (target === crew.ownerUid) throw new HttpsError("invalid-argument", "Use transfer ownership instead.");
  const memRef = cref.collection("members").doc(target);
  const snap = await memRef.get();
  if (!snap.exists) throw new HttpsError("not-found", "Member not found.");
  await memRef.update({ role: nextRole });
  return { ok: true };
});

export const crewTransferOwner = onCall(async (req) => {
  const uid = uidOf(req);
  const target = String(req.data?.uid || "");
  const { cref } = await requireCrewRole(uid, ["owner"]);
  if (!target || target === uid) throw new HttpsError("invalid-argument", "Select another crew member.");
  await db.runTransaction(async (tx) => {
    const [cSnap, tSnap, mySnap] = await Promise.all([
      tx.get(cref),
      tx.get(cref.collection("members").doc(target)),
      tx.get(cref.collection("members").doc(uid)),
    ]);
    if (!cSnap.exists || cSnap.data()?.ownerUid !== uid) {
      throw new HttpsError("permission-denied", "Only the current crew owner can transfer ownership.");
    }
    if (!tSnap.exists || !mySnap.exists) throw new HttpsError("not-found", "Member not found.");
    tx.update(cref, { ownerUid: target });
    tx.update(tSnap.ref, { role: "owner" });
    tx.update(mySnap.ref, { role: "admin" });
  });
  return { ok: true };
});

export const crewResetInviteCode = onCall(async (req) => {
  const uid = uidOf(req);
  const { cref } = await requireCrewRole(uid, ["owner", "admin"]);
  const nextCode = makeCode();
  await cref.update({ inviteCode: nextCode });
  return { inviteCode: nextCode };
});

export const crewRespondRequest = onCall(async (req) => {
  const uid = uidOf(req);
  const target = String(req.data?.uid || "");
  const accept = req.data?.accept === true;
  const { crewId, cref } = await requireCrewRole(uid, ["owner", "admin"]);
  const reqRef = cref.collection("requests").doc(target);

  await db.runTransaction(async (tx) => {
    // Perform ALL reads before ANY writes (Firestore transaction requirement).
    const uRef = db.doc(`users/${target}`);
    const [cSnap, rSnap, actorSnap, uSnap] = await Promise.all([
      tx.get(cref),
      tx.get(reqRef),
      tx.get(cref.collection("members").doc(uid)),
      tx.get(uRef),
    ]);
    if (!cSnap.exists || !actorSnap.exists) {
      throw new HttpsError("permission-denied", "Only crew admins can manage join requests.");
    }
    const cData = cSnap.data()!;
    const actorRole: CrewRole =
      cData.ownerUid === uid ? "owner" : actorSnap.data()?.role === "admin" ? "admin" : "member";
    if (actorRole === "member") {
      throw new HttpsError("permission-denied", "Only the crew owner or admins can do that.");
    }
    if (!rSnap.exists) return;
    if (!accept) {
      tx.delete(reqRef);
      return;
    }
    const cap = Math.max(MIN_MEMBERS, Math.min(HARD_MAX_MEMBERS, Number(cData.maxMembers || DEFAULT_MAX_MEMBERS)));
    if (Number(cData.memberCount || 0) >= cap) throw new HttpsError("resource-exhausted", "Crew is full.");
    if (uSnap.data()?.crewId) {
      tx.delete(reqRef);
      throw new HttpsError("failed-precondition", "User already joined another crew.");
    }
    const r = rSnap.data()!;
    tx.delete(reqRef);
    tx.update(cref, { memberCount: FieldValue.increment(1) });
    tx.set(cref.collection("members").doc(target), {
      uid: target,
      name: String(r.name || "Athlete"),
      avatar: (r.avatar as string) ?? null,
      role: "member",
      joinedAt: FieldValue.serverTimestamp(),
      weekWorkouts: 0,
      weekId: "",
    });
    tx.set(uRef, { crewId }, { merge: true });
  });
  return { ok: true };
});

export const crewPinMessage = onCall(async (req) => {
  const uid = uidOf(req);
  const { cref, me } = await requireCrewRole(uid, ["owner", "admin"]);
  const messageId = req.data?.messageId ? String(req.data.messageId) : "";
  if (!messageId) {
    await cref.update({ pinnedMessage: null });
    return { ok: true };
  }
  const msg = await cref.collection("messages").doc(messageId).get();
  if (!msg.exists) throw new HttpsError("not-found", "Message not found.");
  await cref.update({
    pinnedMessage: {
      id: msg.id,
      text: String(msg.data()?.text || "").slice(0, 240),
      byName: String(msg.data()?.name || me.name).slice(0, 40),
      at: Date.now(),
    },
  });
  return { ok: true };
});

export const crewDeleteMessage = onCall(async (req) => {
  const uid = uidOf(req);
  const messageId = String(req.data?.messageId || "");
  if (!messageId) throw new HttpsError("invalid-argument", "Missing message id.");
  const { cref, crew, role } = await requireCrewRole(uid, ["owner", "admin", "member"]);
  const msgRef = cref.collection("messages").doc(messageId);
  const snap = await msgRef.get();
  if (!snap.exists) return { ok: true };
  if (snap.data()?.from !== uid && role === "member") {
    throw new HttpsError("permission-denied", "Only admins or the author can delete this message.");
  }
  await msgRef.delete();
  if (crew.pinnedMessage?.id === messageId) {
    await cref.update({ pinnedMessage: null });
  }
  return { ok: true };
});

/** Push to the other members when someone posts in the crew chat. */
export const onCrewMessage = onDocumentCreated("crews/{crewId}/messages/{mid}", async (e) => {
  const m = e.data?.data();
  if (!m) return;
  const crew = (await db.doc(`crews/${e.params.crewId}`).get()).data();
  const members = await db.collection(`crews/${e.params.crewId}/members`).limit(HARD_MAX_MEMBERS).get();
  await Promise.all(
    members.docs
      .filter((d) => d.id !== m.from)
      .map((d) =>
        push(d.id, "crew", String(crew?.name || "Crew"), `${m.name || "Someone"}: ${String(m.text || "")}`, {
          type: "crew",
          crewId: e.params.crewId,
        }).catch(() => {}),
      ),
  );
});
