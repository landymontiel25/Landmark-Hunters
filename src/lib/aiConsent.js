import { useSyncExternalStore } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { fetchJson } from './friendlyError';

// Mapr AI consent (owner, 2026-12-31; App Store guideline 5.1.2(i)). Before
// anything of yours (what you type, where you are, your taste, your trip, a
// photo) goes to an AI provider (Meta's Muse Spark or Anthropic's Claude),
// the app asks once (MaprAiConsentSheet). Until you say yes, and whenever
// you turn "Mapr AI" off in Settings, every AI call in the app stops here,
// before it leaves the phone: aiFetch and aiFetchJson are the only way the
// app calls an AI route. Everything else (the map, check-ins, guides,
// itineraries, search by name) works the same without it.
//
// Stored on this phone ('lh.aiConsent': 'granted' or 'declined'; nothing
// means not asked yet) and, when signed in, on the owner-only
// users/{uid}/private/main.aiConsent (true or false), so the server can
// refuse too (api/_lib/aiConsent.js) and the answer follows the account.

export const AI_CONSENT_KEY = 'lh.aiConsent';

// The /api routes that send something of the person's own to an AI
// provider. A route not listed here never reaches an AI model with the
// person's data (api/landmark-ratings.js only matches catalog places).
export const AI_ROUTES = [
  'plan-ai',
  'smart-search',
  'pick-reasons',
  'why-go',
  'classify-interest',
  'verify-landmark',
  'guide-analyze',
  'photo-bonus',
  'community-photo-bonus',
];

export const AI_OFF_MESSAGE = 'Mapr AI is off. Turn it on in Settings to use this.';

const subs = new Set();
const subscribe = (cb) => {
  subs.add(cb);
  return () => subs.delete(cb);
};
const notify = () => subs.forEach((f) => f());

let memory = null; // when storage is blocked, the answer still holds this session

/** 'granted' | 'declined' | null (not asked yet). */
export function aiConsent() {
  try {
    const v = localStorage.getItem(AI_CONSENT_KEY);
    if (v === 'granted' || v === 'declined') return v;
  } catch {
    // Private mode: fall through to memory.
  }
  // The test suite's default (src/test/aiConsentGranted.js): the tests
  // written before this gate assume the person said yes.
  return memory ?? globalThis.__lhAiConsentDefault ?? null;
}

export const aiAllowed = () => aiConsent() === 'granted';

// Tests: forget this session's answer.
export function _resetAiConsent() {
  memory = null;
}

function storeLocal(value) {
  memory = value;
  try {
    if (value) localStorage.setItem(AI_CONSENT_KEY, value);
    else localStorage.removeItem(AI_CONSENT_KEY);
  } catch {
    // Storage full or blocked: memory holds it.
  }
  notify();
}

async function writeAccount(uid, granted) {
  if (!db || !uid) return;
  await setDoc(doc(db, 'users', uid, 'private', 'main'), { aiConsent: !!granted, aiConsentAt: Date.now(), updatedAt: serverTimestamp() }, { merge: true });
}

/**
 * Allow (true) or Not now / off (false). Takes effect on this phone at once;
 * the account copy is best effort (offline: it's written the next time the
 * private doc loads, applyAccountAiConsent).
 */
export async function setAiConsent(granted, { uid = null, write = writeAccount } = {}) {
  storeLocal(granted ? 'granted' : 'declined');
  try {
    await write(uid, granted);
  } catch {
    /* the phone's answer stands; synced on the next load */
  }
}

/**
 * The account's private doc loaded (FriendsContext): its answer wins on this
 * phone. With none there yet, the phone's answer stands; it goes up to the
 * account only when the person answers (setAiConsent), so a cached, older
 * copy of the doc can never write over a newer answer.
 */
export function applyAccountAiConsent(uid, data) {
  const v = data?.aiConsent;
  if (typeof v !== 'boolean') return;
  const want = v ? 'granted' : 'declined';
  if (aiConsent() !== want) storeLocal(want);
}

/** The answer ('granted' | 'declined' | null) for the sheet and the Settings switch; every reader updates at once. */
export function useAiConsent() {
  return useSyncExternalStore(subscribe, aiConsent, () => null);
}

// "plan-ai" from ".../api/plan-ai?x=1"
export function aiRouteOf(url) {
  const m = /\/api\/([a-z0-9-]+)/i.exec(String(url || ''));
  return m && AI_ROUTES.includes(m[1]) ? m[1] : null;
}

export class AiConsentError extends Error {
  constructor(route) {
    super(AI_OFF_MESSAGE);
    this.name = 'AiConsentError';
    this.code = 'ai-consent-required';
    this.status = 403;
    this.userMessage = AI_OFF_MESSAGE;
    this.route = route;
  }
}

export const isAiConsentError = (e) => e?.code === 'ai-consent-required';

// Throws before anything is sent when the call would reach an AI provider
// and Mapr AI isn't on. `ai: true` marks a call to a shared route that only
// sometimes uses AI (a photo mission's answer).
function gate(url, { ai = false } = {}) {
  const route = aiRouteOf(url) || (ai ? 'ai' : null);
  if (route && !aiAllowed()) throw new AiConsentError(route);
}

/** fetch for AI routes: throws AiConsentError (nothing sent) while Mapr AI is off. */
export async function aiFetch(url, options, { fetchImpl = (...a) => fetch(...a), ai = false } = {}) {
  gate(url, { ai });
  return fetchImpl(url, options);
}

/** fetchJson (friendlyError.js) for AI routes, with the same gate. */
export async function aiFetchJson(url, options, opts) {
  gate(url);
  return fetchJson(url, options, opts);
}
