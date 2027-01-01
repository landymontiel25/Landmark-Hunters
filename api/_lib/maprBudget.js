import { isTimeoutError } from './upstream.js';

// Mapr chat's time budget (owner, 2026-12-31: a Park City Banksy question
// sat on the typing dots and never answered). One overall budget per reply,
// counted from the moment the request arrives, so plan-ai answers in JSON
// well inside Vercel's 60 s maxDuration (vercel.json) and before the app's
// own abort (src/screens/Mapr.jsx):
//   - every model call gets min(time left - CALL_SAFETY_MS, its cap), the
//     first one at most FIRST_CALL_CAP_MS
//   - a guard's retry (search first, check the route, JSON only...) runs
//     only with RETRY_FLOOR_MS left; otherwise Mapr answers with what it has
//   - another tool round runs only with ROUND_FLOOR_MS left
//   - Spark's Claude fallback only for a fast failure (a 4xx, billing, a
//     reply in the wrong shape) with FALLBACK_FLOOR_MS left, never after a
//     Spark timeout
export const MAPR_BUDGET_MS = 45_000;
export const FIRST_CALL_CAP_MS = 35_000;
export const CALL_CAP_MS = 30_000;
export const CALL_SAFETY_MS = 2_000;
// Less than this isn't worth starting a model call for.
export const MIN_CALL_MS = 5_000;
export const RETRY_FLOOR_MS = 15_000;
export const ROUND_FLOOR_MS = 10_000;
export const FALLBACK_FLOOR_MS = 20_000;

// Mapr's answer when the time runs out before it has one: in its own
// voice, with a tap to ask again.
export const TIME_UP_REPLY = "That one took me too long, so I stopped rather than guess. Want me to try again?";
export const TIME_UP_QUICK_REPLIES = ['Try again'];

export class MaprTimeUp extends Error {
  constructor(message = 'Mapr ran out of time') {
    super(message);
    this.name = 'MaprTimeUp';
  }
}

// A model call that ran out of its time, or never started for lack of it.
export const isTimeUp = (err) => err instanceof MaprTimeUp || isTimeoutError(err);

export function maprBudget(start = Date.now(), { budgetMs = MAPR_BUDGET_MS, now = () => Date.now() } = {}) {
  const left = () => start + budgetMs - now();
  return {
    left,
    elapsed: () => now() - start,
    // The timeout for the next model call, or 0 when there's no room for one.
    callMs(first = false) {
      const ms = Math.min(left() - CALL_SAFETY_MS, first ? FIRST_CALL_CAP_MS : CALL_CAP_MS);
      return ms >= MIN_CALL_MS ? ms : 0;
    },
    roomForRetry: () => left() >= RETRY_FLOOR_MS,
    roomForRound: () => left() >= ROUND_FLOOR_MS,
    roomForFallback: () => left() >= FALLBACK_FLOOR_MS,
  };
}

// Runs one model call under its own deadline: the SDK gets the timeout and
// an abort signal, and a timer makes sure the reply never waits past it
// even if the request hangs after its headers.
export function withDeadline(ms, run) {
  const ctrl = new AbortController();
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      ctrl.abort();
      reject(new MaprTimeUp(`model call timed out after ${ms} ms`));
    }, ms);
  });
  return Promise.race([Promise.resolve().then(() => run({ timeout: ms, signal: ctrl.signal })), deadline]).finally(() => clearTimeout(timer));
}

// The one timing line per Mapr reply or timeout (never a key or a message):
// "mapr timing outcome=reply provider=spark model=muse-spark-1.3
// calls=spark:1200,claude:900 modelMs=2100 totalMs=2600".
export function timingLine({ outcome, provider, model, calls = [], totalMs }) {
  const list = calls.map((c) => `${c.provider}:${c.ms}${c.timedOut ? '!' : ''}`).join(',') || 'none';
  const modelMs = calls.reduce((s, c) => s + c.ms, 0);
  return `mapr timing outcome=${outcome} provider=${provider} model=${model} calls=${list} modelMs=${modelMs} totalMs=${totalMs}`;
}
