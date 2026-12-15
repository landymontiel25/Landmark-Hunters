import { alertOn } from '../../src/lib/alerts.js';

// A person's notification switches (users/{uid}/private/main
// .notificationPrefs; missing means on). Senders that write a row in the
// app's Notifications list check this first: off means no row and no push.
// The push itself is also checked in sendPushToUser (push.js) by its pref.
// A read that fails counts as no switches set (all on), like a missing doc.
export async function notificationPrefsOf(db, uid) {
  try {
    const s = await db.doc(`users/${uid}/private/main`).get();
    return s?.exists ? s.data()?.notificationPrefs || {} : {};
  } catch {
    return {};
  }
}

export async function notificationOn(db, uid, type) {
  return alertOn(await notificationPrefsOf(db, uid), type);
}
