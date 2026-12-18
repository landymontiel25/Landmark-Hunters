// A wait that grows between "send me a code / an email" taps (security
// audit, attack 10). Text messages and Firebase's emails go straight from
// the app to Firebase, so nothing on our server can count them; this is the
// app's own brake. It only slows honest taps and simple scripts that drive
// the app: anyone calling Firebase directly skips it. The real limits are
// Firebase's and the Console settings in docs/open-work.md ("SMS sending").
//
// The wait after each send, in order: 30 seconds, 1 minute, 2 minutes,
// 5 minutes, then one an hour. It starts over once a whole day passes with
// nothing sent. Every send is counted twice, once for what it went to (the
// number or the email) and once for this device, and the longer of the two
// waits wins, so switching numbers doesn't start the clock over.
//
// Saved on this device (localStorage), so closing the app doesn't reset it.
// The number or email is never stored as typed, only a short hash of it.
// Storage can be blocked (private mode): then it holds for this session only.

export const COOLDOWN_STEPS_S = [30, 60, 120, 300, 3600];
export const COOLDOWN_RESET_MS = 24 * 60 * 60 * 1000;

const PREFIX = 'lh.cooldown.v1.';
const memory = new Map();

// Seconds to wait after the `count`-th send (1 = the first one).
export function waitAfterSend(count) {
  if (!Number.isFinite(count) || count < 1) return 0;
  return COOLDOWN_STEPS_S[Math.min(count, COOLDOWN_STEPS_S.length) - 1];
}

const validState = (s) => s && Number.isFinite(s.count) && s.count > 0 && Number.isFinite(s.last);

// Milliseconds left before the next send is allowed, 0 when it's allowed now.
export function remainingMs(state, now = Date.now()) {
  if (!validState(state)) return 0;
  if (now - state.last >= COOLDOWN_RESET_MS) return 0;
  return Math.max(0, state.last + waitAfterSend(state.count) * 1000 - now);
}

// The state after one more send at `now`.
export function afterSend(state, now = Date.now()) {
  if (!validState(state) || now - state.last >= COOLDOWN_RESET_MS) return { count: 1, last: now };
  return { count: state.count + 1, last: now };
}

// "1:20", "0:05", "59:59". Rounds up, so it never shows 0:00 while waiting.
export function formatWait(ms) {
  const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// "You can ask for a new code in 1:20." (`thing`: "code", "email").
export function cooldownMessage(ms, thing = 'code') {
  if (!(ms > 0)) return '';
  return `You can ask for a new ${thing} in ${formatWait(ms)}.`;
}

// A short, stable hash so the storage key never holds the number or email.
export function hashTarget(target) {
  const s = String(target ?? '').trim().toLowerCase();
  let h = 5381;
  for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

const keysFor = (scope, target) => {
  const keys = [`${PREFIX}${scope}.device`];
  if (target) keys.push(`${PREFIX}${scope}.t.${hashTarget(target)}`);
  return keys;
};

function load(key) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (validState(parsed)) return parsed;
    }
  } catch {
    /* blocked storage: fall back to memory */
  }
  return memory.get(key) || null;
}

function save(key, state) {
  memory.set(key, state);
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    /* blocked or full: memory keeps it for this session */
  }
}

// `scope` names the button ('sms', 'verify-email', 'password-reset').
// `target` is the number or email (optional: then only the device counts).
export function cooldownRemaining(scope, target, now = Date.now()) {
  return Math.max(0, ...keysFor(scope, target).map((k) => remainingMs(load(k), now)));
}

// Call once a send went out.
export function noteSent(scope, target, now = Date.now()) {
  for (const k of keysFor(scope, target)) save(k, afterSend(load(k), now));
}

// For tests.
export function clearCooldowns() {
  memory.clear();
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) localStorage.removeItem(k);
    }
  } catch {
    /* ignore */
  }
}
