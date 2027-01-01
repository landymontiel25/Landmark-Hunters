import { filterFlags, FILTER_LISTS } from './tipFilter.js';

// The one word filter for every bit of text other people see (App Store
// guideline 1.2; docs/moderation.md). Two tiers:
//   block  slurs and threats: refused outright, with a plain message
//   hold   profanity, spam and contact details (a phone number, an email)
// What a hold does depends on where the text goes (TEXT_KINDS):
//   held    reviews, replies, tips: saved but hidden from everyone else
//           until the owner approves it on the admin dashboard
//   strict  profile bio, @username, display name, a shared itinerary's
//           title: short and always public, so a hold is refused too
//   block   group trip and Mapr project names (seen only by the friends
//           you invite), added landmarks (every one already waits for the
//           owner's approval) and notes kept on a rating (why you love a
//           place, why your answer changed): only the block tier is refused
//
// The client runs this before it writes. Text the client writes straight to
// Firestore is checked again by firestore.rules with the regexes below
// (blockedText, heldText, blockedName), generated from the same lists;
// textFilter.test.js fails if the rules copy drifts. Rules can't undo
// spacing tricks ("f a g") the way filterFlags does, so the rules are the
// floor and this file is the full check. Anything the rules would refuse,
// this refuses first (it runs the rules regexes too), so a save never fails
// on a rule the app didn't explain.

export const TEXT_KINDS = {
  review: 'held',
  reply: 'held',
  tip: 'held',
  bio: 'strict',
  username: 'strict',
  displayName: 'strict',
  itineraryTitle: 'strict',
  groupName: 'block',
  projectName: 'block',
  landmark: 'block',
  note: 'block',
};

export const BLOCK_MESSAGE = "That has words we don't allow here. Change them and try again.";
export const STRICT_MESSAGE = "That has words or contact details we don't allow here. Change them and try again.";
export const HELD_MESSAGE = 'Saved. Other people will see it once it has been reviewed.';

// Look-alikes, the same ones normalizeForFilter swaps back.
const LEET = { a: '[a4@]', b: '[b8]', e: '[e3]', g: '[g69]', i: '[i1!|]', o: '[o0]', s: '[s5$]', t: '[t7]' };
const letters = (w, sep = '') => [...w].map((c) => LEET[c] || c).join(sep);

const EDGE_L = '(^|[^a-z0-9])';
const EDGE_R = '([^a-z0-9]|$)';
// The same threats and spam as tipFilter.js: explicit ones only.
const THREATS = ['kill (your ?self|urself)', 'kys', 'go die', 'i(.| wi)ll (hurt|kill|shoot) you'];
const SPAM = ['dm me', 'promo code', 'coupon code', 'follow me on', 'send nudes'];
const EMAIL = '[^ @]+@[^ @]+[.][a-z][a-z]+';
// Written like a phone number: separated groups, or a leading +. Never a
// bare run of digits.
const PHONE = '[+][0-9][0-9 .-]{8,}[0-9]|[(]?[0-9]{3}([)][ .-]?|[ .-])[0-9]{3}[ .-][0-9]{4}';
// A handle or name that starts a word with one of these, dots or
// underscores between the letters or not ("fuckface", "f.u.c.k_er",
// "xx_nigga"). A word boundary on the left, so a root inside an ordinary
// word or name ("scunthorpe_fan", "pornthip", "peacock") never trips.
const NAME_ROOTS = ['fuck', 'motherfuck', 'nigger', 'nigga', 'faggot', 'whore', 'onlyfans', 'blowjob', 'handjob', 'jizz', 'killyourself'];

const { SLURS_SQUEEZED, SLURS_WORDS, WORDS } = FILTER_LISTS;
const BLOCK_CORE =
  `${EDGE_L}((sand)?(${SLURS_SQUEEZED.map((w) => letters(w, '[._*-]?')).join('|')})(s|z|es|as|az)?` +
  `|${SLURS_WORDS.map((w) => letters(w)).join('|')}|${THREATS.join('|')})${EDGE_R}`;
const HOLD_CORE = `${EDGE_L}(${WORDS.map((w) => letters(w)).join('|')}|${SPAM.join('|')})${EDGE_R}|${EMAIL}|${PHONE}`;
const NAME_CORE = `(^|[^a-z])(${NAME_ROOTS.map((w) => letters(w, '[._]*')).join('|')})`;

// Full-match patterns, as firestore.rules' matches() takes them, on the
// lowercased text.
const full = (core) => `[\\s\\S]*(${core})[\\s\\S]*`;
export const RULES_PATTERNS = { blockedText: full(BLOCK_CORE), heldText: full(HOLD_CORE), blockedName: full(NAME_CORE) };
// The same patterns as they're written inside a rules string literal.
export const rulesLiteral = (pattern) => pattern.replace(/\\/g, '\\\\');

const BLOCK_RE = new RegExp(BLOCK_CORE);
const HOLD_RE = new RegExp(HOLD_CORE);
const NAME_RE = new RegExp(NAME_CORE);

// What firestore.rules would say about this text (lowercased, like the rules).
export function rulesFlags(text) {
  const low = String(text || '').toLowerCase();
  return { blocked: BLOCK_RE.test(low), held: HOLD_RE.test(low), name: NAME_RE.test(low) };
}

// { verdict: 'ok' | 'hold' | 'block', reasons, message }. kind: a TEXT_KINDS
// key. message is the plain line to show (null when ok).
export function screenText(text, kind = 'review') {
  const mode = TEXT_KINDS[kind] || 'held';
  const f = filterFlags(text);
  const r = rulesFlags(text);
  const isName = kind === 'username' || kind === 'displayName';
  const reasons = [];
  if (f.slur) reasons.push('slur');
  if (f.threat) reasons.push('threat');
  if (r.blocked && !f.slur && !f.threat) reasons.push('slur');
  if (isName && r.name) reasons.push('name');
  const blocked = reasons.length > 0;
  if (f.profanity || (r.held && !f.spam && !f.contact)) reasons.push('profanity');
  if (f.spam) reasons.push('spam');
  if (f.contact) reasons.push('contact');
  const held = !blocked && reasons.length > 0;
  if (blocked) return { verdict: 'block', reasons, message: BLOCK_MESSAGE };
  if (!held) return { verdict: 'ok', reasons: [], message: null };
  if (mode === 'strict') return { verdict: 'block', reasons, message: STRICT_MESSAGE };
  if (mode === 'block') return { verdict: 'ok', reasons, message: null };
  return { verdict: 'hold', reasons, message: HELD_MESSAGE };
}

// An Error whose message is shown as-is (friendlyError reads userMessage).
export function textRefused(result) {
  const err = new Error(result.message || BLOCK_MESSAGE);
  err.userMessage = result.message || BLOCK_MESSAGE;
  err.code = 'text-refused';
  return err;
}
