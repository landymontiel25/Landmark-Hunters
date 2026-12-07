import { doc, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';

// Who can open /dashboard: one doc, dashboard_access/admins =
// { emails: [lowercase], updatedAt, updatedBy }. Every write sends the full
// new list. firestore.rules decides who can read and write it.
export const STARTING_EMAILS = ['landymontiel25@gmail.com', 'omontiel5@gmail.com'];
export const MAX_EMAILS = 50;

export class DashboardAccessError extends Error {
  constructor(code, message = code) {
    super(message);
    this.name = 'DashboardAccessError';
    this.code = code;
  }
}

const accessRef = () => doc(db, 'dashboard_access', 'admins');

export function normalizeEmail(email) {
  return String(email ?? '').trim().toLowerCase();
}

export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

const emailsOf = (snap) => (Array.isArray(snap.data()?.emails) ? snap.data().emails : []);

function wrap(err) {
  if (err instanceof DashboardAccessError) return err;
  if (err?.code === 'permission-denied') return new DashboardAccessError('permission-denied', err.message);
  return err;
}

// The list, or null when the doc doesn't exist yet.
export async function loadAccessList() {
  if (!db) throw new DashboardAccessError('unavailable');
  try {
    const snap = await getDoc(accessRef());
    return snap.exists() ? emailsOf(snap) : null;
  } catch (err) {
    throw wrap(err);
  }
}

const verifiedEmailOf = (user) => (user?.emailVerified ? normalizeEmail(user.email) : '');

// First visit: a starting admin creates the doc with exactly the two
// starting emails. Anyone else gets null and nothing is written. A doc that
// appeared in the meantime is left as it is.
export async function bootstrapIfMissing(user) {
  const me = verifiedEmailOf(user);
  if (!me || !STARTING_EMAILS.includes(me) || !db) return null;
  try {
    return await runTransaction(db, async (tx) => {
      const ref = accessRef();
      const snap = await tx.get(ref);
      if (snap.exists()) return emailsOf(snap);
      const emails = [...STARTING_EMAILS];
      tx.set(ref, { emails, updatedAt: serverTimestamp(), updatedBy: me });
      return emails;
    });
  } catch (err) {
    throw wrap(err);
  }
}

// Reads the current list, applies change(list) and writes the full result.
async function writeList(user, change) {
  const me = normalizeEmail(user?.email);
  if (!db) throw new DashboardAccessError('unavailable');
  try {
    return await runTransaction(db, async (tx) => {
      const ref = accessRef();
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new DashboardAccessError('missing');
      const emails = change(emailsOf(snap), me);
      tx.update(ref, { emails, updatedAt: serverTimestamp(), updatedBy: me });
      return emails;
    });
  } catch (err) {
    throw wrap(err);
  }
}

export function addEmail(email, user) {
  const e = normalizeEmail(email);
  if (!isValidEmail(e)) return Promise.reject(new DashboardAccessError('invalid-email'));
  return writeList(user, (list) => {
    if (list.includes(e)) throw new DashboardAccessError('duplicate');
    if (list.length >= MAX_EMAILS) throw new DashboardAccessError('too-many');
    return [...list, e];
  });
}

export function removeEmail(email, user) {
  const e = normalizeEmail(email);
  if (e && e === normalizeEmail(user?.email)) return Promise.reject(new DashboardAccessError('self-remove'));
  return writeList(user, (list) => {
    if (!list.includes(e)) throw new DashboardAccessError('not-listed');
    return list.filter((x) => x !== e);
  });
}
