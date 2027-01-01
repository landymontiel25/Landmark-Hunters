import { createHash, createHmac } from 'node:crypto';
import { verifyIdToken } from './verifyAuth.js';
import { clientIp, isRateLimited } from './rateLimit.js';
import { appCheckGate, platformHint } from './appCheck.js';
import { refuseBadOrigin } from './originCheck.js';
import { withCors } from './cors.js';
import { takeDailyQuota } from './usageQuota.js';
import { isFictionalNumber, isProduction } from './phoneNumbers.js';

// The preflight before a phone code text (api/phone-send-check.js). The app
// can't rate-limit Firebase's own SMS send, so src/lib/phoneVerify.js asks
// here first and sends only on { ok: true }. Checked, in order: the Origin
// (originCheck.js), App Check (APP_CHECK_MODE), a verified sign-in, an
// in-memory burst limit per account, then the shared daily counts per IP,
// per account and per number (usageQuota.js 'sms-ip', 'sms-account',
// 'sms-number'), each failing closed.
//
// What it can't do: a script that skips this and calls Firebase directly
// is stopped only by Firebase's own defenses (SMS region policy, SMS toll
// fraud protection, App Check on Auth; docs/phone-sms.md has the console
// steps). This stops the app itself from being the pump.
//
// Every refusal reads the same, and nothing here looks an account or a
// number up, so the answer never says whether either exists.

export const PHONE_SEND_BURST = { limit: 3, windowMs: 10 * 60 * 1000 };

export const REFUSED = { code: 'phone-send-limit', error: 'Too many code requests. Wait a while, then try again.' };
export const INVALID = { code: 'phone-invalid', error: "That number doesn't look right. Check it and try again." };
export const UNAVAILABLE = { code: 'phone-send-unavailable', error: "Phone verification isn't working right now. Try again in a minute." };
export const SIGN_IN = { code: 'sign-in-required', error: 'Sign in first.' };

const E164 = /^\+[1-9]\d{7,14}$/;

/**
 * Why a number is refused before anything is counted, or null. 'invalid':
 * not E.164; 'premium': a North American premium-rate (900) or malformed
 * number, or one digit repeated (toll fraud and probing); 'test-number':
 * the fictional range, on production only.
 */
export function numberProblem(e164, env = process.env) {
  const n = String(e164 || '');
  if (!E164.test(n)) return 'invalid';
  const digits = n.slice(1);
  // A country code, then one digit repeated (+1 111 111 1111, +44 7777 777777).
  if (/^\d{1,3}?(\d)\1{6,}$/.test(digits)) return 'premium';
  if (digits.startsWith('1')) {
    if (digits.length !== 11) return 'invalid';
    const area = digits.slice(1, 4);
    const exchange = digits.slice(4, 7);
    if (!/^[2-9]\d{2}$/.test(area) || !/^[2-9]\d{2}$/.test(exchange)) return 'invalid';
    if (area === '900' || /^[2-9]11$/.test(area)) return 'premium';
  }
  if (isProduction(env) && isFictionalNumber(n)) return 'test-number';
  return null;
}

// The number's id in the counters: keyed with PHONE_HASH_KEY when it is set
// (a plain hash of a phone number can be reversed by trying every number).
// Unset, it falls back to an unkeyed SHA-256 and logs one warning per
// instance, so sends keep working (referral verification needs them) until
// the key is set. Counter docs expire after three days (usageQuota.js
// KEEP_MS).
let warnedNoKey = false;
export function numberKey(e164, env = process.env) {
  const key = String(env.PHONE_HASH_KEY || '');
  if (!key && !warnedNoKey) {
    warnedNoKey = true;
    try {
      console.warn(JSON.stringify({ type: 'phone_hash_key_missing', note: 'PHONE_HASH_KEY is not set; phone numbers are counted by an unkeyed hash.' }));
    } catch {
      /* logging must never break a reply */
    }
  }
  const h = key ? createHmac('sha256', key) : createHash('sha256').update('lh-sms:');
  return h.update(String(e164)).digest('hex').slice(0, 32);
}

function log(line) {
  try {
    console.warn(JSON.stringify({ type: 'phone_send_check', ...line }));
  } catch {
    /* logging must never break a reply */
  }
}

/** The handler. `verify` and `quota` are swappable for tests. */
export async function phoneSendCheck(req, res, { verify = verifyIdToken, quota = takeDailyQuota, env = process.env } = {}) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (refuseBadOrigin(req, res, env)) return undefined;
  if (!(await appCheckGate(req, res, 'phone-send-check'))) return undefined;
  const account = await verify(req);
  if (!account?.uid) return res.status(401).json(SIGN_IN);
  const platform = platformHint(req);
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  // Country code only (the first digits), never the number.
  const cc = phone.slice(1, 3);
  const problem = numberProblem(phone, env);
  if (problem) {
    log({ outcome: 'refused', reason: problem, cc, platform });
    return res.status(400).json(INVALID);
  }
  if (isRateLimited(req, 'phone-send', { ...PHONE_SEND_BURST, id: account.uid })) {
    log({ outcome: 'refused', reason: 'burst', cc, platform });
    return res.status(429).json(REFUSED);
  }
  const guest = account.isAnonymous === true ? { guest: true } : {};
  const steps = [
    ['ip', () => quota('sms-ip', { ip: clientIp(req) })],
    ['account', () => quota('sms-account', { uid: account.uid, ...guest, burst: { key: 'phone-send', ...PHONE_SEND_BURST } })],
    ['number', () => quota('sms-number', { uid: `num-${numberKey(phone, env)}` })],
  ];
  for (const [which, take] of steps) {
    const taken = await take();
    if (taken.ok) continue;
    if (taken.reason === 'unavailable') {
      log({ outcome: 'unavailable', reason: which, cc, platform });
      return res.status(503).json(UNAVAILABLE);
    }
    log({ outcome: 'refused', reason: `${which}-${taken.reason}`, cc, platform });
    return res.status(429).json(REFUSED);
  }
  return res.status(200).json({ ok: true });
}

export function resetPhoneHashWarningForTests() {
  warnedNoKey = false;
}

export default withCors((req, res) => phoneSendCheck(req, res));
