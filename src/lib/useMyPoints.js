import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAuth } from './AuthContext';
import { readPersisted, writePersisted } from './usePersistentState';
import { subscribeMyLeaderboardEntry } from './leaderboard';
import { useTodayKey } from './useTodayKey';

// Your points, the one number every screen shows for them: the header's
// trophy chip and each quiz's "Total points" (TriviaQuiz.jsx,
// LandmarkQuiz.jsx). It is your own leaderboard entry for the period you
// picked (Week / Month / Year, remembered as leaderboard.period, the same
// choice Profile and the full standings page use), read live, so the
// server's writes (a quiz's points, the streak day a quiz secures) show
// everywhere at once without a reload, and two screens can never disagree.
// Every point the server pays lands on these entries (leaderboardPoints.js).

const PERIOD_KEY = 'leaderboard.period';
export const POINTS_PERIODS = [
  { id: 'weekly', label: 'Week' },
  { id: 'monthly', label: 'Month' },
  { id: 'yearly', label: 'Year' },
];

const listeners = new Set();

function readPeriod() {
  const saved = readPersisted(PERIOD_KEY);
  return POINTS_PERIODS.some((p) => p.id === saved) ? saved : 'weekly';
}

function subscribePeriod(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Changes the period for every mounted reader at once.
export function setPointsPeriod(id) {
  if (!POINTS_PERIODS.some((p) => p.id === id)) return;
  writePersisted(PERIOD_KEY, id);
  listeners.forEach((l) => l());
}

// { period, periodLabel, setPeriod, points, retry }: points is a number, null while
// loading (or signed out), or 'error' if it couldn't be read.
export function useMyPoints() {
  const { user, firebaseEnabled } = useAuth();
  const uid = user?.uid || null;
  const period = useSyncExternalStore(subscribePeriod, readPeriod, () => 'weekly');
  // A new day can be a new week, month or year: re-key the entry then.
  const today = useTodayKey();
  const [state, setState] = useState(null); // { uid, period, points }
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (firebaseEnabled === false || !uid) return undefined;
    return subscribeMyLeaderboardEntry(
      period,
      uid,
      (entry) => setState({ uid, period, points: Number(entry?.points) || 0 }),
      () => setState({ uid, period, points: 'error' })
    );
  }, [firebaseEnabled, uid, period, today, attempt]);
  const points = state && state.uid === uid && state.period === period ? state.points : null;
  return {
    period,
    periodLabel: POINTS_PERIODS.find((p) => p.id === period).label,
    setPeriod: setPointsPeriod,
    points,
    retry: () => {
      setState(null);
      setAttempt((n) => n + 1);
    },
  };
}
