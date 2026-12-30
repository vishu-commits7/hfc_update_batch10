import type { ChatMessage } from "./social";

export const DEMO_FRIENDS = [
  { uid: "demo_marcus", name: "Marcus Vance", handle: "iron_marcus", last: "Ready for 25 push-ups?", time: "2m" },
  { uid: "demo_priya", name: "Priya Nair", handle: "priya_hiit", last: "Hit a new 10m plank streak!", time: "18m" },
  { uid: "demo_devon", name: "Devon Brooks", handle: "devon_lift", last: "Arena rematch tonight?", time: "1h" },
];

// Demo messages stay in this tab and never reach a signed-in user's inbox.
const threads = new Map<string, ChatMessage[]>();
export function demoThread(uid: string) {
  const friend = DEMO_FRIENDS.find(f => f.uid === uid);
  if (!threads.has(uid)) threads.set(uid, friend ? [
    { id: uid, text: friend.last, from: uid, createdAt: Date.now() - parseInt(friend.time) * (friend.time.endsWith("h") ? 3600000 : 60000), pending: false },
  ] : []);
  return threads.get(uid)!;
}
export function sendDemo(uid: string, from: string, text: string) {
  const next = [...demoThread(uid), { id: crypto.randomUUID(), from, text, createdAt: Date.now(), pending: false }];
  threads.set(uid, next);
  return next;
}
