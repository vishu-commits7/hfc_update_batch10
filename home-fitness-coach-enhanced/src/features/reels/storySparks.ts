import { useCallback, useEffect, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { db } from "../../core/firebase";
import { DEMO } from "../../core/demo";
import { tapFeedback } from "../../core/haptics";

const LOCAL_SPARKS_KEY = "ap_local_story_sparks_v1";

function readLocalSparks(uid?: string | null): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(LOCAL_SPARKS_KEY + ":" + (uid ?? "guest"));
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function writeLocalSpark(id: string, sparked: boolean, uid?: string | null) {
  try {
    const map = readLocalSparks(uid);
    if (sparked) map[id] = true;
    else delete map[id];
    localStorage.setItem(LOCAL_SPARKS_KEY + ":" + (uid ?? "guest"), JSON.stringify(map));
  } catch {
    /* ignore quota errors */
  }
}

/**
 * Lightweight Story "Spark" counter (uses aggregate getCountFromServer + own single doc
 * instead of downloading a full subcollection or causing hotspots on the creator doc).
 */
export function useStorySpark(instantId: string | null | undefined, uid: string | null | undefined) {
  const [sparkCount, setSparkCount] = useState(0);
  const [hasSparked, setHasSparked] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSparkCount(0);
    setHasSparked(false);
    if (!instantId) return;
    if (DEMO || !uid) {
      const sparked = Boolean(readLocalSparks(uid)[instantId]);
      setHasSparked(sparked);
      setSparkCount(sparked ? 1 : 0);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const [cntSnap, mySnap] = await Promise.all([
          getCountFromServer(collection(db, "instantSparks", instantId, "users")),
          getDoc(doc(db, "instantSparks", instantId, "users", uid)),
        ]);
        if (cancelled) return;
        setSparkCount(cntSnap.data().count || 0);
        setHasSparked(mySnap.exists());
      } catch {
        if (!cancelled) {
          const sparked = Boolean(readLocalSparks(uid)[instantId]);
          setHasSparked(sparked);
          setSparkCount(sparked ? 1 : 0);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [instantId, uid]);

  const toggleSpark = useCallback(async () => {
    if (!instantId || busy) return;
    tapFeedback();
    const next = !hasSparked;
    setHasSparked(next);
    setSparkCount((c) => Math.max(0, c + (next ? 1 : -1)));
    writeLocalSpark(instantId, next, uid);

    if (DEMO || !uid) return;
    setBusy(true);
    try {
      const ref = doc(db, "instantSparks", instantId, "users", uid);
      if (next) {
        await setDoc(ref, { uid, createdAt: serverTimestamp() });
      } else {
        await deleteDoc(ref);
      }
    } catch {
      writeLocalSpark(instantId, !next, uid);
      setHasSparked(!next);
      setSparkCount(c => Math.max(0, c + (next ? -1 : 1)));
    } finally {
      setBusy(false);
    }
  }, [instantId, uid, hasSparked, busy]);

  return { sparkCount, hasSparked, busy, toggleSpark };
}
