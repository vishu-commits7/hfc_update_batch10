// Run against a fresh Firestore emulator with this repository's rules on loopback.
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import {
  collection, connectFirestoreEmulator, deleteDoc, doc, getDocFromServer, getDocsFromServer,
  getFirestore, query, serverTimestamp, setDoc, setLogLevel, updateDoc, where, writeBatch,
} from "firebase/firestore";

setLogLevel("silent");
const apps = [];
function client(uid) {
  const app = initializeApp({projectId: "demo-apex-social"}, uid);
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "127.0.0.1", 8784, { mockUserToken: { sub: uid, user_id: uid } });
  return db;
}
const a = client("alice_team"), b = client("bob"), other = client("team");
const read = (db, key) => getDocFromServer(doc(db, key));
const deny = promise => assert.rejects(promise, {code: "permission-denied"});
const chat = "chats/alice_team_bob";
const story = "userStories/st_1", instant = "friendInstants/inst_1";
const follow = "follows/bob_alice_team", back = "follows/alice_team_bob";
const edge = (followerUid, followeeUid) => ({ followerUid, followeeUid, status: "pending", createdAt: serverTimestamp() });
const post = kind => ({ownerUid:"alice_team", kind, photo:"data:image/jpeg;base64,/9j/2Q==", quote:"Cool down", createdAt:serverTimestamp(), expiresAt:Date.now()+300000});
function send(db, from, id) {
  const batch = writeBatch(db);
  batch.set(doc(db, chat), {members:["alice_team","bob"],lastSender:from,lastMessage:"Hello",updatedAt:serverTimestamp()}, {merge:true});
  batch.set(doc(db, chat+"/messages/"+id), {from, text:"Hello",createdAt:serverTimestamp()});
  return batch.commit();
}
try {
  await setDoc(doc(a,"users/alice_team"), {accountPublic:false});
  await setDoc(doc(a,story),post("story"));
  await setDoc(doc(a,instant),post("instant"));
  await deny(setDoc(doc(a,"friendInstants/wrong"),post("story")));
  await deny(setDoc(doc(a,"userStories/st_expired"),{...post("story"),expiresAt:1}));
  await deny(updateDoc(doc(b,story),{quote:"Changed"}));
  await deny(read(b,story));
  await deny(read(b,instant));
  assert.equal((await read(a,chat)).exists(),false);
  await setDoc(doc(b,follow),edge("bob","alice_team"));
  await deny(read(other,follow));
  await deny(updateDoc(doc(b,follow),{status:"accepted"}));
  await deny(send(b,"bob","pending"));
  console.log("PASS rejected pending messages");
  await updateDoc(doc(a,follow),{status:"accepted"});
  assert.equal((await read(b,story)).data().quote,"Cool down");
  await deny(read(b,instant));
  const list = (db, name) => getDocsFromServer(query(collection(db,name),where("ownerUid","==","alice_team"),where("expiresAt",">",Date.now()+30000)));
  assert.equal((await list(b,"userStories")).size,1);
  await setDoc(doc(a,back),edge("alice_team","bob"));
  await updateDoc(doc(b,back),{status:"accepted"});
  assert.equal((await list(b,"friendInstants")).size,1);
  await updateDoc(doc(a,instant),{quote:"Walk"});
  assert.equal((await read(b,instant)).data().quote,"Walk");
  console.log("PASS stories and instants queries");
  await setDoc(doc(b,"instantSparks/inst_1/users/bob"),{uid:"bob",createdAt:serverTimestamp()});
  await deny(read(other,"instantSparks/inst_1/users/bob"));
  console.log("PASS photo, edit, expiry, audience, requests, mutual friends and reactions");
  await send(a,"alice_team","first");
  const first = chat+"/messages/first";
  assert.equal((await read(b,first)).data().text,"Hello");
  await deny(read(other,chat));
  await deny(read(other,first));
  await deny(send(a,"bob","forged"));
  await setDoc(doc(b,chat),{deliveredAt:{bob:serverTimestamp()}},{merge:true});
  await setDoc(doc(b,chat),{readAt:{bob:serverTimestamp()},deliveredAt:{bob:serverTimestamp()}},{merge:true});
  await deny(updateDoc(doc(a,chat),{"readAt.bob":serverTimestamp()}));
  await deny(updateDoc(doc(a,chat),{members:["alice_team","team"]}));
  await send(b,"bob","second");
  console.log("PASS first message, reply, member-only history, sender and receipt checks");
  await updateDoc(doc(a,"users/alice_team"),{accountPublic:true});
  await read(other,story);
  const block = "users/alice_team/blocks/bob";
  await setDoc(doc(a,block),{at:serverTimestamp()});
  await deny(read(b,story));
  await deny(read(b,instant));
  await deny(send(b,"bob","blocked"));
  await deny(send(a,"alice_team","blocked2"));
  await deleteDoc(doc(a,back));
  await deleteDoc(doc(b,follow));
  await deny(setDoc(doc(b,follow),edge("bob","alice_team")));
  await deleteDoc(doc(a,block));
  await deny(send(a,"alice_team","unfollow"));
  await deny(setDoc(doc(b,chat+"/messages/direct"),{from:"bob",text:"Hello",createdAt:serverTimestamp()}));
  await deny(deleteDoc(doc(b,story)));
  await deleteDoc(doc(a,story));
  assert.equal((await list(a,"userStories")).size,0);
  console.log("PASS public profile, block in both directions, unfollow and delete");
} finally {
  await Promise.all(apps.map(deleteApp));
}
