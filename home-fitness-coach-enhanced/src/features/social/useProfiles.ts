import { useEffect, useState } from "react";
import { getProfile, type SocialProfile } from "./social";

const cache = new Map<string, SocialProfile | null>();
const inflight = new Map<string, Promise<void>>();

/** Fetches (and caches) public profiles for a list of uids. */
export function useProfiles(uids: string[]): Map<string, SocialProfile | null> {
  const [, bump] = useState(0);
  const key = uids.slice().sort().join(",");

  useEffect(() => {
    let alive = true;
    uids.forEach(uid => {
      if (cache.has(uid)) return;
      let pending = inflight.get(uid);
      if (!pending) {
        pending = getProfile(uid)
          .then(v => { cache.set(uid, v); })
          .catch(() => { /* a later render can retry */ })
          .finally(() => { inflight.delete(uid); });
        inflight.set(uid, pending);
      }
      // Every active list needs a render, even when another screen started the request.
      void pending.then(() => { if (alive) bump(n => n + 1); });
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return cache;
}
