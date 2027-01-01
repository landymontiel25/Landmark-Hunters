import { FieldValue } from 'firebase-admin/firestore';
import { sendPushToUser } from './push.js';
import { entitlementPro, entitlementState } from './entitlements.js';

// The nightly App Store pass (api/mapr-nightly.js, docs/storekit-server.md).
//
// Trial reminder (owner, B2): one push 2 days before a Pro free trial ends,
// so nobody is charged by surprise. The nightly job runs once a day, so the
// window is trials ending 48 to 72 hours from now: each trial falls in it on
// exactly one night. Skipped when Pro is off, auto-renew is off (they
// already cancelled, nothing will be charged) or it already went out for
// this trial (trialReminderSentFor == trialEndsAt, set in a transaction
// before the push, so two runs at once send one). The push has its own
// switch in Settings (trialReminder, src/lib/alerts.js).
//
// Pro refresh: a stored pro: true whose subscription or Trip Pass has run
// out since is set to pro: false with its state (say 'expired'), for the app
// reading entitlements/{uid} directly. Routes on the server read
// entitlementPro, which already uses the time now.

export const TRIAL_REMINDER_FROM_MS = 48 * 60 * 60 * 1000;
export const TRIAL_REMINDER_TO_MS = 72 * 60 * 60 * 1000;
export const TRIAL_REMINDER = {
  title: 'Your free trial ends in 2 days',
  body: "Pro keeps going after that, and that's when you'll be charged. To cancel, open Settings on your iPhone, tap your name, then Subscriptions.",
};
const SCAN_LIMIT = 2000;

export async function sendTrialReminders(db, { nowMs = Date.now(), push = sendPushToUser } = {}) {
  const snap = await db
    .collection('entitlements')
    .where('trialEndsAt', '>=', nowMs + TRIAL_REMINDER_FROM_MS)
    .where('trialEndsAt', '<', nowMs + TRIAL_REMINDER_TO_MS)
    .limit(SCAN_LIMIT)
    .get();
  let sent = 0;
  let skipped = 0;
  for (const d of snap.docs) {
    const data = d.data();
    const due = entitlementState(data, nowMs) === 'trial' && entitlementPro(data, nowMs) && data.autoRenew !== false && data.trialReminderSentFor !== data.trialEndsAt;
    if (!due) {
      skipped += 1;
      continue;
    }
    const claimed = await db.runTransaction(async (t) => {
      const cur = await t.get(d.ref);
      const c = cur.data() || {};
      if (c.trialReminderSentFor === c.trialEndsAt || c.autoRenew === false) return false;
      t.update(d.ref, { trialReminderSentFor: c.trialEndsAt, trialReminderSentAt: FieldValue.serverTimestamp() });
      return true;
    });
    if (!claimed) {
      skipped += 1;
      continue;
    }
    await push(d.id, { title: TRIAL_REMINDER.title, body: TRIAL_REMINDER.body, data: { type: 'trial_reminder' }, pref: 'trialReminder' }).catch(() => null);
    sent += 1;
  }
  return { sent, skipped };
}

export async function refreshStorePro(db, { nowMs = Date.now() } = {}) {
  const snap = await db.collection('entitlements').where('pro', '==', true).limit(SCAN_LIMIT).get();
  let ended = 0;
  for (const d of snap.docs) {
    const data = d.data();
    if (data.source !== 'appstore' || entitlementPro(data, nowMs)) continue;
    await d.ref.update({ pro: false, state: entitlementState(data, nowMs), updatedAt: FieldValue.serverTimestamp() });
    ended += 1;
  }
  return { ended };
}

export async function runStoreUpkeep(db, opts = {}) {
  const reminders = await sendTrialReminders(db, opts);
  const refreshed = await refreshStorePro(db, opts);
  return { ...reminders, ...refreshed };
}
