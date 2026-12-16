import type { Workout } from "../../types";

export const WORKOUT_CHECKPOINT_KEY = "apex_active_session_v1";
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

export interface WorkoutCheckpoint {
  workout: Workout;
  currentExerciseIndex: number;
  currentSet: number;
  gameState: "active" | "rest";
  timeLeft: number;
  totalSecondsActive: number;
  savedAt: number;
}

export function saveWorkoutCheckpoint(cp: WorkoutCheckpoint): void {
  try {
    localStorage.setItem(WORKOUT_CHECKPOINT_KEY, JSON.stringify(cp));
  } catch {
    /* ignore storage quota errors */
  }
}

export function readWorkoutCheckpoint(): WorkoutCheckpoint | null {
  try {
    const raw = localStorage.getItem(WORKOUT_CHECKPOINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkoutCheckpoint;
    if (
      !parsed?.workout?.id ||
      !Array.isArray(parsed.workout.exercises) ||
      typeof parsed.savedAt !== "number" ||
      Date.now() - parsed.savedAt > MAX_AGE_MS
    ) {
      localStorage.removeItem(WORKOUT_CHECKPOINT_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearWorkoutCheckpoint(): void {
  try {
    localStorage.removeItem(WORKOUT_CHECKPOINT_KEY);
  } catch {
    /* ignore */
  }
}
