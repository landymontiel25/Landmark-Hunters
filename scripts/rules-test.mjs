// Emulator tests for firestore.rules / storage.rules (the access-tightening
// pass: private profile doc, bonus points, region_stats, streaks, referral,
// admin notifications, reply visibility, check-in reads).
//
// Not part of `npm test` (needs Java + the Firebase emulators). CI runs it
// (the `rules` job in .github/workflows/ci.yml). Run locally with:
//   npm run test:rules
// or by hand:
//   npm i --no-save firebase-tools @firebase/rules-unit-testing
//   npx firebase emulators:exec --only firestore,storage --project demo-lh "node scripts/rules-test.mjs"
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, query, where,
  writeBatch, increment, serverTimestamp, deleteField, addDoc, arrayUnion, arrayRemove, Timestamp, runTransaction, collectionGroup,
} from 'firebase/firestore';
import { ref, getBytes, listAll, uploadBytes, deleteObject } from 'firebase/storage';
import { periodKeysAt } from '../src/lib/periods.js';

const ADMIN_EMAIL = 'landymontiel25@gmail.com';
const env = await initializeTestEnvironment({
  projectId: 'demo-lh',
  firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  storage: { rules: readFileSync('storage.rules', 'utf8') },
});

let failed = 0;
async function t(name, fn) {
  try {
    await fn();
    console.log('  ok   ' + name);
  } catch (e) {
    failed++;
    console.log('  FAIL ' + name + '\n       ' + String(e.message).split('\n')[0]);
  }
}
const as = (uid, claims = {}) => env.authenticatedContext(uid, { email: `${uid}@x.com`, email_verified: true, ...claims }).firestore();
const seed = (fn) => env.withSecurityRulesDisabled((c) => fn(c.firestore()));

async function reset() {
  await env.clearFirestore();
}

// A notice to someone else, the way notifications.js sends it now: with the
// sender's hourly allowance bumped in the same write (anti-farming item 8).
const sendNotice = async (db, me, ref, data) => {
  const gate = doc(db, `notify_gates/${me}`);
  const g = await getDoc(gate).catch(() => null);
  const b = writeBatch(db);
  if (!g?.exists()) b.set(gate, { windowStart: serverTimestamp(), count: 1, lastAt: serverTimestamp() });
  else b.update(gate, { count: increment(1), lastAt: serverTimestamp() });
  b.set(doc(db, ref.path), { ...data, fromUid: data.fromUid === undefined ? me : data.fromUid });
  return b.commit();
};

// An invite or rating tag, the way notifications.js sendInvite sends it now
// (attack 7, 2026-12-18): the hourly and daily allowances bumped, the
// one-a-day stamp for this sender and recipient (not for a tag), whatever
// `also(b)` adds (the trip or project change), and the notice, in one write.
const sendInvite = async (db, me, to, data, { pair = data?.type !== 'rating_tag', also } = {}) => {
  const gate = doc(db, `notify_gates/${me}`);
  const g = await getDoc(gate).catch(() => null);
  const d = g?.exists() ? g.data() : {};
  const now = Date.now();
  const freshHour = !d.windowStart || now - d.windowStart.toMillis() >= 3600 * 1000;
  const freshDay = !d.dayStart || now - d.dayStart.toMillis() >= 24 * 3600 * 1000;
  const b = writeBatch(db);
  b.set(gate, {
    ...(freshHour ? { windowStart: serverTimestamp(), count: 1 } : { count: increment(1) }),
    lastAt: serverTimestamp(),
    ...(freshDay ? { dayStart: serverTimestamp(), dayCount: 1 } : { dayCount: increment(1) }),
    dayLastAt: serverTimestamp(),
  }, { merge: true });
  if (pair) b.set(doc(db, `invite_pairs/${me}_${to}`), { from: me, to, lastAt: serverTimestamp() });
  also?.(b);
  if (data) b.set(doc(collection(db, 'notifications')), { ...data, uid: to, fromUid: data.fromUid === undefined ? me : data.fromUid });
  return b.commit();
};
const guestAs = (uid) => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();

console.log('users: public profile vs private doc');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'users/alice'), { uid: 'alice', username: 'alice', email: 'alice@x.com', homeAddress: '1 Main', homeCoords: { lat: 1, lng: 2 }, pushTokens: { tok: { platform: 'ios' } } });
  await setDoc(doc(db, 'users/bob'), { uid: 'bob', username: 'bob' });
});
await t('another user can read a public profile', () => assertSucceeds(getDoc(doc(as('alice'), 'users/bob'))));
// alice is a pre-split account (email + home still on the public doc):
// nobody else may read it until it's migrated (attack 13, 2026-12-18).
await t('another user cannot read a pre-split profile that still holds email/home', () => assertFails(getDoc(doc(as('bob'), 'users/alice'))));
await t('the owner still reads their own pre-split profile', () => assertSucceeds(getDoc(doc(as('alice'), 'users/alice'))));
await t('signed out cannot read users', () => assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'users/alice'))));
await t('owner reads + writes own private doc', async () => {
  const db = as('alice');
  await assertSucceeds(setDoc(doc(db, 'users/alice/private/main'), { email: 'alice@x.com', homeAddress: '1 Main', pushTokens: { t: { platform: 'ios' } }, updatedAt: serverTimestamp() }, { merge: true }));
  await assertSucceeds(getDoc(doc(db, 'users/alice/private/main')));
});
await t("others cannot read or write someone's private doc", async () => {
  await assertFails(getDoc(doc(as('bob'), 'users/alice/private/main')));
  await assertFails(setDoc(doc(as('bob'), 'users/alice/private/main'), { email: 'alice@x.com' }));
});
await t('private doc email must be the real sign-in email', () => assertFails(setDoc(doc(as('alice'), 'users/alice/private/main'), { email: 'other@x.com' })));
await t("Mapr's guide flag (server-written) doesn't block the owner's other private writes", async () => {
  await seed((db) => setDoc(doc(db, 'users/erin/private/main'), { guideRecommended: { 'park-city': 1797000000000 } }));
  const me = doc(as('erin'), 'users/erin/private/main');
  await assertSucceeds(setDoc(me, { pushTokens: { t: { platform: 'ios' } }, updatedAt: serverTimestamp() }, { merge: true }));
  await assertFails(setDoc(me, { guideRecommended: 'park-city' }, { merge: true }));
});
await t('owner sets Mapr AI consent on the private doc (bool + int time only)', async () => {
  const me = doc(as('alice'), 'users/alice/private/main');
  await assertSucceeds(setDoc(me, { aiConsent: false, aiConsentAt: 1797000000000 }, { merge: true }));
  await assertSucceeds(setDoc(me, { aiConsent: true, aiConsentAt: 1797000000001 }, { merge: true }));
  await assertFails(setDoc(me, { aiConsent: 'yes' }, { merge: true }));
  await assertFails(setDoc(me, { aiConsentAt: 'today' }, { merge: true }));
  await assertFails(setDoc(doc(as('bob'), 'users/alice/private/main'), { aiConsent: true }, { merge: true }));
});
await t('private doc rejects unknown fields and other doc ids', async () => {
  await assertFails(setDoc(doc(as('alice'), 'users/alice/private/main'), { isAdmin: true }));
  await assertFails(setDoc(doc(as('alice'), 'users/alice/private/other'), { email: 'alice@x.com' }));
});
await t('"How did you hear about us?": a known answer, and Other\'s own words only as short plain text', async () => {
  const me = doc(as('alice'), 'users/alice/private/main');
  const at = 1795000000000;
  await assertSucceeds(setDoc(me, { heardFrom: 'instagram', heardFromAt: at }, { merge: true }));
  await assertSucceeds(setDoc(me, { heardFrom: 'other', heardFromAt: at, heardFromOther: 'A ski instructor' }, { merge: true }));
  await assertFails(setDoc(me, { heardFrom: 'billboard', heardFromAt: at }, { merge: true }));
  await assertFails(setDoc(doc(as('alice'), 'users/alice/private/main'), { heardFrom: 'hotel', heardFromAt: at, heardFromOther: 'text only goes with Other' }));
  await assertFails(setDoc(me, { heardFrom: 'other', heardFromAt: at, heardFromOther: '<script>alert(1)</script>' }, { merge: true }));
  await assertFails(setDoc(me, { heardFrom: 'other', heardFromAt: at, heardFromOther: 'x'.repeat(101) }, { merge: true }));
  await assertFails(setDoc(me, { heardFrom: 'other', heardFromAt: at, heardFromOther: '' }, { merge: true }));
  await assertFails(setDoc(doc(as('bob'), 'users/alice/private/main'), { heardFrom: 'tv', heardFromAt: at }, { merge: true }));
});
await t('"How did you hear": Facebook is an answer; the retired news-blog cannot be set, but an old one does not block other saves', async () => {
  // A fresh account (alice's doc already holds Other's text from above).
  const me = doc(as('dana'), 'users/dana/private/main');
  const at = 1795000000000;
  await assertSucceeds(setDoc(me, { heardFrom: 'facebook', heardFromAt: at }, { merge: true }));
  await assertFails(setDoc(me, { heardFrom: 'news-blog', heardFromAt: at }, { merge: true }));
  await seed((db) => setDoc(doc(db, 'users/carol/private/main'), { heardFrom: 'news-blog', heardFromAt: at }));
  await assertSucceeds(setDoc(doc(as('carol'), 'users/carol/private/main'), { pushTokens: { t: { platform: 'ios' } } }, { merge: true }));
});
await t('hometown city: owner can set and change homeCity, alongside heardFrom', async () => {
  const me = doc(as('erin'), 'users/erin/private/main');
  await assertSucceeds(setDoc(me, { homeCity: 'miami' }));
  await assertSucceeds(setDoc(me, { homeCity: 'lake-como' }, { merge: true }));
  await assertSucceeds(updateDoc(me, { homeCity: 'park-city' }));
  await assertSucceeds(setDoc(me, { homeCity: 'miami', heardFrom: 'instagram', heardFromAt: 1795000000000 }, { merge: true }));
});
await t('hometown city: others and signed-out users cannot write it', async () => {
  await assertFails(setDoc(doc(as('bob'), 'users/erin/private/main'), { homeCity: 'paris' }, { merge: true }));
  await assertFails(updateDoc(doc(as('bob'), 'users/erin/private/main'), { homeCity: 'paris' }));
  await assertFails(setDoc(doc(as('bob'), 'users/fred/private/main'), { homeCity: 'paris' }));
  await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'users/erin/private/main'), { homeCity: 'paris' }, { merge: true }));
});
await t('hometown city: rejects non-ids, and unknown fields are still refused', async () => {
  const me = doc(as('erin'), 'users/erin/private/main');
  for (const homeCity of [42, '', 'x'.repeat(41), 'Miami', 'lake como', '<script>']) {
    await assertFails(setDoc(me, { homeCity }, { merge: true }));
  }
  await assertFails(setDoc(me, { homeCity: 'miami', isAdmin: true }, { merge: true }));
});
await t('hometown city: merging it into an existing private doc works for the owner only', async () => {
  await seed((db) => setDoc(doc(db, 'users/erin2/private/main'), { email: 'erin2@x.com', heardFrom: 'instagram', heardFromAt: 1795000000000 }));
  await assertSucceeds(setDoc(doc(as('erin2'), 'users/erin2/private/main'), { homeCity: 'miami', updatedAt: serverTimestamp() }, { merge: true }));
  await assertFails(setDoc(doc(as('bob'), 'users/erin2/private/main'), { homeCity: 'miami', updatedAt: serverTimestamp() }, { merge: true }));
});
await t('Mapr Pro onboarding: owner can mark it seen, merged into the private doc', async () => {
  await seed((db) => setDoc(doc(db, 'users/gina/private/main'), { email: 'gina@x.com', homeCity: 'miami' }));
  await assertSucceeds(setDoc(doc(as('gina'), 'users/gina/private/main'), { monetizationOnboardingSeen: true, updatedAt: serverTimestamp() }, { merge: true }));
  await assertSucceeds(setDoc(doc(as('hank'), 'users/hank/private/main'), { monetizationOnboardingSeen: true, updatedAt: serverTimestamp() }, { merge: true }));
});
await t('Mapr Pro onboarding: others cannot set it, and it must be true or false', async () => {
  await assertFails(setDoc(doc(as('bob'), 'users/gina/private/main'), { monetizationOnboardingSeen: true, updatedAt: serverTimestamp() }, { merge: true }));
  await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'users/gina/private/main'), { monetizationOnboardingSeen: true }, { merge: true }));
  await assertFails(setDoc(doc(as('gina'), 'users/gina/private/main'), { monetizationOnboardingSeen: 'yes' }, { merge: true }));
});
await t('city request: owner can create, replace, read and delete their own', async () => {
  const mine = doc(as('erin'), 'city_requests/erin');
  await assertSucceeds(setDoc(mine, { uid: 'erin', cityKey: 'austin-us', cityLabel: 'Austin, Texas', country: 'United States', createdAt: serverTimestamp() }));
  await assertSucceeds(setDoc(mine, { uid: 'erin', cityKey: 'sao-paulo-br', cityLabel: 'São Paulo', createdAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(mine, { cityLabel: 'I <3 Sao Paulo', createdAt: serverTimestamp() }));
  await assertSucceeds(getDoc(mine));
  await assertSucceeds(deleteDoc(mine));
});
await t('city request: others and signed-out users cannot read or write one', async () => {
  await seed((db) => setDoc(doc(db, 'city_requests/erin'), { uid: 'erin', cityKey: 'austin-us', cityLabel: 'Austin', createdAt: Timestamp.now() }));
  const req = { uid: 'erin', cityKey: 'austin-us', cityLabel: 'Austin', createdAt: serverTimestamp() };
  await assertFails(getDoc(doc(as('bob'), 'city_requests/erin')));
  await assertFails(setDoc(doc(as('bob'), 'city_requests/erin'), req));
  await assertFails(setDoc(doc(as('bob'), 'city_requests/bob'), req)); // uid must be the writer's
  await assertFails(deleteDoc(doc(as('bob'), 'city_requests/erin')));
  const anon = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(anon, 'city_requests/erin')));
  await assertFails(setDoc(doc(anon, 'city_requests/erin'), req));
});
await t('city request: nobody can list them, not even the owner (no list rule)', async () => {
  await seed((db) => setDoc(doc(db, 'city_requests/erin'), { uid: 'erin', cityKey: 'austin-us', cityLabel: 'Austin', createdAt: Timestamp.now() }));
  await assertFails(getDocs(collection(as('bob'), 'city_requests')));
  await assertFails(getDocs(collection(as('erin'), 'city_requests')));
  await assertFails(getDocs(query(collection(as('erin'), 'city_requests'), where('uid', '==', 'erin'))));
  await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'city_requests')));
});
await t('city request: bad key, extra key (notifiedAt), HTML and oversize text are refused', async () => {
  const mine = doc(as('erin'), 'city_requests/erin');
  const ok = { uid: 'erin', cityKey: 'austin-us', cityLabel: 'Austin', createdAt: serverTimestamp() };
  for (const cityKey of ['Austin-US', 'austin us', '', 'a'.repeat(61), 42]) await assertFails(setDoc(mine, { ...ok, cityKey }));
  await assertFails(setDoc(mine, { ...ok, notifiedAt: serverTimestamp() }));
  await assertFails(setDoc(mine, { ...ok, isAdmin: true }));
  await assertFails(setDoc(mine, { ...ok, cityLabel: '<b>Austin</b>' }));
  await assertFails(setDoc(mine, { ...ok, cityLabel: 'x'.repeat(81) }));
  await assertFails(setDoc(mine, { ...ok, cityLabel: '' }));
  await assertFails(setDoc(mine, { ...ok, country: '<script>' }));
  await assertFails(setDoc(mine, { ...ok, country: 'x'.repeat(61) }));
  await assertFails(setDoc(mine, { ...ok, createdAt: Timestamp.fromMillis(1795000000000) }));
  await assertSucceeds(setDoc(mine, { ...ok, cityKey: 'a'.repeat(60), cityLabel: 'x'.repeat(80), country: 'y'.repeat(60) }));
});
await t('migration: owner can delete the legacy private fields (incl. email) off the public doc', () =>
  assertSucceeds(updateDoc(doc(as('alice'), 'users/alice'), { email: deleteField(), homeAddress: deleteField(), homeCoords: deleteField(), pushTokens: deleteField(), displayName: 'alice' })));
await t('a public-doc email must still be the real one', () => assertFails(updateDoc(doc(as('bob'), 'users/bob'), { email: 'evil@x.com' })));
await t('account deletion: owner can delete private doc and public doc', async () => {
  const db = as('alice');
  await assertSucceeds(deleteDoc(doc(db, 'users/alice/private/main')));
  await assertSucceeds(deleteDoc(doc(db, 'users/alice')));
});

console.log('users: server-kept fields (Phase 2)');
await reset();
await seed((db) => setDoc(doc(db, 'users/sam'), { uid: 'sam', username: 'sam', followerCount: 3, reputation: { philly: 'local' } }));
await t('a client cannot set or change follower counts, reputation, levels, founding or badges on its own profile', async () => {
  const db = as('sam');
  for (const patch of [{ followerCount: 1000000 }, { followingCount: 5 }, { reputation: { philly: 'insider' } }, { founding: { philly: true } }, { levels: { philly: 'trusted' } }, { serverBadges: ['x'] }, { tipCount: 99 }]) {
    await assertFails(updateDoc(doc(db, 'users/sam'), patch));
  }
  await assertFails(setDoc(doc(as('new9'), 'users/new9'), { uid: 'new9', followerCount: 50 }));
});
await t('saving the profile with those fields unchanged still works', async () => {
  await assertSucceeds(setDoc(doc(as('sam'), 'users/sam'), { uid: 'sam', username: 'sam', followerCount: 3, reputation: { philly: 'local' }, displayName: 'Sam' }));
  await assertSucceeds(updateDoc(doc(as('sam'), 'users/sam'), { displayName: 'Sammy' }));
});

console.log('bonusPoints');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'users/carl'), { uid: 'carl', username: 'carl', bonusPoints: 0 });
  await setDoc(doc(db, 'users/dana'), { uid: 'dana', username: 'dana', bonusPoints: 0, onboardingCompleted: true });
});
await t('cannot bump bonusPoints by hand (+100, +1, +50)', async () => {
  for (const n of [100, 1, 50]) await assertFails(updateDoc(doc(as('carl'), 'users/carl'), { bonusPoints: n }));
});
await t('onboarding: +10 needs the onboarding_payouts marker in the same write', () =>
  assertFails(setDoc(doc(as('carl'), 'users/carl'), { onboardingCompleted: true, bonusPoints: increment(10) }, { merge: true })));
await t('onboarding: +10 together with onboardingCompleted false->true and the marker', () => {
  const db = as('carl');
  const b = writeBatch(db);
  b.set(doc(db, 'users/carl'), { onboardingCompleted: true, bonusPoints: increment(10) }, { merge: true });
  b.set(doc(db, 'onboarding_payouts/carl'), { createdAt: serverTimestamp() });
  return assertSucceeds(b.commit());
});
await t('onboarding bonus cannot be re-earned (+10 again, or un-completing)', async () => {
  await assertFails(updateDoc(doc(as('carl'), 'users/carl'), { bonusPoints: increment(10) }));
  await assertFails(updateDoc(doc(as('carl'), 'users/carl'), { onboardingCompleted: false }));
  await assertFails(updateDoc(doc(as('dana'), 'users/dana'), { bonusPoints: increment(10) }));
});
await t('bonusPoints never goes down', () => assertFails(updateDoc(doc(as('carl'), 'users/carl'), { bonusPoints: 0 })));
await t('onboarding: deleting and recreating the profile cannot pay the bonus again', async () => {
  const db = as('carl');
  await assertSucceeds(deleteDoc(doc(db, 'users/carl')));
  await assertFails(setDoc(doc(db, 'users/carl'), { uid: 'carl', username: 'carl', onboardingCompleted: true, bonusPoints: 10 }));
  await assertFails(deleteDoc(doc(db, 'onboarding_payouts/carl')));
  await assertFails(setDoc(doc(db, 'onboarding_payouts/carl'), { createdAt: serverTimestamp() }));
});

console.log('welcome +10: real accounts only (attack 4)');
await reset();
{
  // A made-up email: signed up with a password, never verified.
  const unverified = (uid) => env.authenticatedContext(uid, { email: `${uid}@x.com`, email_verified: false, firebase: { sign_in_provider: 'password' } }).firestore();
  const verified = (uid) => env.authenticatedContext(uid, { email: `${uid}@x.com`, email_verified: true, firebase: { sign_in_provider: 'password' } }).firestore();
  const viaProvider = (uid, p) => env.authenticatedContext(uid, { email: `${uid}@x.com`, email_verified: false, firebase: { sign_in_provider: p } }).firestore();
  const phoneLinked = (uid) => env.authenticatedContext(uid, { email: `${uid}@x.com`, email_verified: false, phone_number: '+13055550100', firebase: { sign_in_provider: 'password' } }).firestore();
  const welcome = (db, uid) => {
    const b = writeBatch(db);
    b.set(doc(db, `users/${uid}`), { onboardingCompleted: true, bonusPoints: increment(10) }, { merge: true });
    b.set(doc(db, `onboarding_payouts/${uid}`), { createdAt: serverTimestamp() });
    b.set(doc(db, `leaderboard_entries/weekly_2026-W51_${uid}`), { userId: uid, userName: uid, period: 'weekly', periodKey: '2026-W51', points: increment(10), updatedAt: serverTimestamp() }, { merge: true });
    return b.commit();
  };
  // Onboarding finished before the account is real: no points, held.
  const finishHeld = (db, uid) => setDoc(doc(db, `users/${uid}`), { onboardingCompleted: true, welcomeBonusHeld: true }, { merge: true });
  // The held +10, paid once the account is real.
  const claimHeld = (db, uid) => {
    const b = writeBatch(db);
    b.set(doc(db, `users/${uid}`), { bonusPoints: increment(10), welcomeBonusHeld: deleteField() }, { merge: true });
    b.set(doc(db, `onboarding_payouts/${uid}`), { createdAt: serverTimestamp() });
    b.set(doc(db, `leaderboard_entries/weekly_2026-W51_${uid}`), { userId: uid, userName: uid, period: 'weekly', periodKey: '2026-W51', points: increment(10), updatedAt: serverTimestamp() }, { merge: true });
    return b.commit();
  };
  await seed(async (db) => {
    for (const u of ['wu', 'wv', 'wg', 'wa', 'wp', 'wph', 'wh', 'wold']) await setDoc(doc(db, `users/${u}`), { uid: u, bonusPoints: 0 });
    // An account from before the marker: onboarding done, no marker.
    await setDoc(doc(db, 'users/wold'), { uid: 'wold', bonusPoints: 10, onboardingCompleted: true });
  });
  await t('an unverified email account: the welcome +10 write is refused (and the marker on its own)', async () => {
    await assertFails(welcome(unverified('wu'), 'wu'));
    await assertFails(setDoc(doc(unverified('wu'), 'onboarding_payouts/wu'), { createdAt: serverTimestamp() }));
  });
  await t('a verified email account gets the welcome +10', () => assertSucceeds(welcome(verified('wv'), 'wv')));
  await t('Google, Apple and phone sign-ins, and a phone-linked account, get the welcome +10', async () => {
    await assertSucceeds(welcome(viaProvider('wg', 'google.com'), 'wg'));
    await assertSucceeds(welcome(viaProvider('wa', 'apple.com'), 'wa'));
    await assertSucceeds(welcome(viaProvider('wp', 'phone'), 'wp'));
    await assertSucceeds(welcome(phoneLinked('wph'), 'wph'));
  });
  await t('unverified: onboarding finishes with the +10 held; once verified it pays once', async () => {
    await assertSucceeds(finishHeld(unverified('wh'), 'wh'));
    // Still unverified: the held +10 can't be paid.
    await assertFails(claimHeld(unverified('wh'), 'wh'));
    await assertSucceeds(claimHeld(verified('wh'), 'wh'));
    // Once: the marker exists and welcomeBonusHeld is gone.
    await assertFails(claimHeld(verified('wh'), 'wh'));
    await assertFails(updateDoc(doc(verified('wh'), 'users/wh'), { welcomeBonusHeld: true }));
    let pts;
    await seed(async (db) => {
      pts = (await getDoc(doc(db, 'users/wh'))).data().bonusPoints;
    });
    if (pts !== 10) throw new Error(`expected 10, got ${pts}`);
  });
  await t('welcomeBonusHeld is set only by the write that finishes onboarding (an old account cannot claim a second +10)', async () => {
    await assertFails(updateDoc(doc(verified('wold'), 'users/wold'), { welcomeBonusHeld: true }));
    await assertFails(claimHeld(verified('wold'), 'wold'));
    await assertFails(updateDoc(doc(verified('wv'), 'users/wv'), { welcomeBonusHeld: true }));
  });
  // The scripted burst: 50 new accounts with made-up emails each finish
  // onboarding the way the app did before (+10 in the same write). Before
  // this rule: 50 x 10 = 500 (with the first itinerary +100, 5,500). Now: 0.
  await t('a burst of 50 new unverified accounts writes 0 welcome points (verified: 500)', async () => {
    await seed(async (db) => {
      for (let i = 0; i < 50; i++) {
        await setDoc(doc(db, `users/bot${i}`), { uid: `bot${i}`, bonusPoints: 0 });
        await setDoc(doc(db, `users/real${i}`), { uid: `real${i}`, bonusPoints: 0 });
      }
    });
    for (let i = 0; i < 50; i++) {
      await welcome(unverified(`bot${i}`), `bot${i}`).catch(() => {});
      await finishHeld(unverified(`bot${i}`), `bot${i}`).catch(() => {});
      await welcome(verified(`real${i}`), `real${i}`).catch(() => {});
    }
    let bots = 0;
    let reals = 0;
    await seed(async (db) => {
      for (let i = 0; i < 50; i++) {
        bots += (await getDoc(doc(db, `users/bot${i}`))).data().bonusPoints || 0;
        reals += (await getDoc(doc(db, `users/real${i}`))).data().bonusPoints || 0;
      }
    });
    if (bots !== 0) throw new Error(`unverified burst wrote ${bots} points`);
    if (reals !== 500) throw new Error(`verified burst wrote ${reals} points, expected 500`);
  });
}

console.log('first itinerary bonus');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'users/fia'), { uid: 'fia', username: 'fia', bonusPoints: 0 });
  await setDoc(doc(db, 'users/fib'), { uid: 'fib', username: 'fib', bonusPoints: 0 });
  await setDoc(doc(db, 'first_itinerary_bonuses/fib'), { userId: 'fib', points: 100, held: true });
});
await t('the owner reads its own ledger, even before it exists; nobody else does', async () => {
  await assertSucceeds(getDoc(doc(as('fia'), 'first_itinerary_bonuses/fia')));
  await assertSucceeds(getDoc(doc(as('fib'), 'first_itinerary_bonuses/fib')));
  await assertFails(getDoc(doc(as('fia'), 'first_itinerary_bonuses/fib')));
});
await t('a client cannot write the first itinerary ledger (create, flip held, delete)', async () => {
  await assertFails(setDoc(doc(as('fia'), 'first_itinerary_bonuses/fia'), { userId: 'fia', points: 100, held: false, createdAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as('fib'), 'first_itinerary_bonuses/fib'), { held: false }));
  await assertFails(deleteDoc(doc(as('fib'), 'first_itinerary_bonuses/fib')));
});
await t('exploit: a client cannot pay itself the +100 (bonusPoints, alone or with the ledger)', async () => {
  const db = as('fia');
  await assertFails(updateDoc(doc(db, 'users/fia'), { bonusPoints: increment(100) }));
  const b = writeBatch(db);
  b.set(doc(db, 'users/fia'), { bonusPoints: increment(100) }, { merge: true });
  b.set(doc(db, 'first_itinerary_bonuses/fia'), { userId: 'fia', points: 100, held: false, createdAt: serverTimestamp() });
  await assertFails(b.commit());
  // A guest releasing its own held bonus by hand.
  const g = as('fib', { firebase: { sign_in_provider: 'anonymous' } });
  const b2 = writeBatch(g);
  b2.set(doc(g, 'users/fib'), { bonusPoints: increment(100) }, { merge: true });
  b2.update(doc(g, 'first_itinerary_bonuses/fib'), { held: false });
  await assertFails(b2.commit());
});

await t('firstItineraryTrip: only { stops: [{ id }] }, 1 to 10, ids 1..200 chars; removable', async () => {
  const db = as('fia');
  const me = doc(db, 'users/fia');
  const stops = (n, id = (i) => `stop-${i}`) => Array.from({ length: n }, (_, i) => ({ id: id(i) }));
  await assertSucceeds(updateDoc(me, { firstItineraryTrip: { stops: stops(3) } }));
  await assertSucceeds(updateDoc(me, { firstItineraryTrip: { stops: stops(10) } }));
  await assertSucceeds(updateDoc(me, { firstItineraryTrip: { stops: [{ id: 'x'.repeat(200) }] } }));
  await assertSucceeds(updateDoc(me, { firstItineraryTrip: deleteField() }));
  await assertSucceeds(setDoc(me, { firstItineraryTrip: { stops: stops(1) } }, { merge: true }));
  await assertFails(updateDoc(me, { firstItineraryTrip: { stops: stops(11) } }));
  await assertFails(updateDoc(me, { firstItineraryTrip: { stops: [] } }));
  await assertFails(updateDoc(me, { firstItineraryTrip: { stops: stops(2), name: 'x' } }));
  await assertFails(updateDoc(me, { firstItineraryTrip: { stops: [{ id: 'a', name: 'extra' }] } }));
  await assertFails(updateDoc(me, { firstItineraryTrip: { stops: [{ id: '' }] } }));
  await assertFails(updateDoc(me, { firstItineraryTrip: { stops: [{ id: 'x'.repeat(201) }] } }));
  await assertFails(updateDoc(me, { firstItineraryTrip: { stops: [{ id: 'a' }, { id: 7 }] } }));
  await assertFails(updateDoc(me, { firstItineraryTrip: { stops: stops(9).concat([{ name: 'no id' }]) } }));
  await assertFails(updateDoc(me, { firstItineraryTrip: { stops: ['a'] } }));
  await assertFails(updateDoc(me, { firstItineraryTrip: 'a' }));
});
await t('firstItineraryTrip may keep its city: an optional regionId string, 1..64 chars, nothing else', async () => {
  const me = doc(as('fia'), 'users/fia');
  await assertSucceeds(updateDoc(me, { firstItineraryTrip: { stops: [{ id: 'a' }], regionId: 'miami' } }));
  await assertSucceeds(updateDoc(me, { firstItineraryTrip: { stops: [{ id: 'a' }], regionId: 'x'.repeat(64) } }));
  await assertFails(updateDoc(me, { firstItineraryTrip: { stops: [{ id: 'a' }], regionId: 'x'.repeat(65) } }));
  await assertFails(updateDoc(me, { firstItineraryTrip: { stops: [{ id: 'a' }], regionId: '' } }));
  await assertFails(updateDoc(me, { firstItineraryTrip: { stops: [{ id: 'a' }], regionId: 7 } }));
  await assertFails(updateDoc(me, { firstItineraryTrip: { regionId: 'miami' } }));
  await assertFails(updateDoc(me, { firstItineraryTrip: { stops: [{ id: 'a' }], regionId: 'miami', name: 'x' } }));
});

console.log('itinerary bonus (item 19)');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'users/ita'), { uid: 'ita', username: 'ita', bonusPoints: 0 });
  await setDoc(doc(db, 'users/itb'), { uid: 'itb', username: 'itb', bonusPoints: 0 });
  await setDoc(doc(db, 'itinerary_bonuses/ita_r_miami'), { userId: 'ita', kind: 'solo', regionId: 'miami', points: 100, held: false });
  await setDoc(doc(db, 'itinerary_bonuses/itb_g_trip1'), { userId: 'itb', kind: 'group', regionId: 'miami', tripId: 'trip1', points: 100, held: true });
  await setDoc(doc(db, 'itinerary_bonus_days/ita_2026-11-18'), { userId: 'ita', dayId: '2026-11-18', count: 1 });
  await setDoc(doc(db, 'streak_activity/ita_2026-11-18'), { userId: 'ita', dayId: '2026-11-18', itinerary: true });
});
await t('itinerary bonus ledgers: the owner reads its own, nobody else does', async () => {
  await assertSucceeds(getDoc(doc(as('ita'), 'itinerary_bonuses/ita_r_miami')));
  await assertSucceeds(getDoc(doc(as('itb'), 'itinerary_bonuses/itb_g_trip1')));
  await assertFails(getDoc(doc(as('itb'), 'itinerary_bonuses/ita_r_miami')));
  await assertFails(getDocs(query(collection(as('itb'), 'itinerary_bonuses'), where('userId', '==', 'ita'))));
});
await t('exploit: a client cannot write an itinerary ledger (create one for a new city, flip held, delete to replay)', async () => {
  await assertFails(setDoc(doc(as('ita'), 'itinerary_bonuses/ita_r_philly'), { userId: 'ita', kind: 'solo', regionId: 'philly', points: 100, held: false }));
  await assertFails(updateDoc(doc(as('itb'), 'itinerary_bonuses/itb_g_trip1'), { held: false }));
  await assertFails(deleteDoc(doc(as('ita'), 'itinerary_bonuses/ita_r_miami')));
});
await t('exploit: the day count and the streak activity are server-only (no reads, no reset, no self-made streak day)', async () => {
  await assertFails(getDoc(doc(as('ita'), 'itinerary_bonus_days/ita_2026-11-18')));
  await assertFails(setDoc(doc(as('ita'), 'itinerary_bonus_days/ita_2026-11-18'), { userId: 'ita', dayId: '2026-11-18', count: 0 }));
  await assertFails(deleteDoc(doc(as('ita'), 'itinerary_bonus_days/ita_2026-11-18')));
  await assertFails(getDoc(doc(as('ita'), 'streak_activity/ita_2026-11-18')));
  await assertFails(setDoc(doc(as('itb'), 'streak_activity/itb_2026-11-18'), { userId: 'itb', dayId: '2026-11-18', itinerary: true }));
  await assertFails(setDoc(doc(as('itb'), 'streak_activity/itb_2026-11-18'), { userId: 'itb', dayId: '2026-11-18', quiz: true }));
  await assertFails(deleteDoc(doc(as('ita'), 'streak_activity/ita_2026-11-18')));
});
await t('exploit: a client cannot pay itself the itinerary +100 (bonusPoints with a ledger)', async () => {
  const db = as('itb');
  const b = writeBatch(db);
  b.set(doc(db, 'users/itb'), { bonusPoints: increment(100) }, { merge: true });
  b.set(doc(db, 'itinerary_bonuses/itb_r_philly'), { userId: 'itb', kind: 'solo', regionId: 'philly', points: 100, held: false });
  await assertFails(b.commit());
});

console.log('referrals');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'users/ref'), { uid: 'ref', username: 'ref', bonusPoints: 0 });
  await setDoc(doc(db, 'users/new1'), { uid: 'new1', username: 'new1', bonusPoints: 0 });
  await setDoc(doc(db, 'users/new2'), { uid: 'new2', username: 'new2', bonusPoints: 0 });
});
const refDoc = (referrerUid, referredUid) => ({ referrerUid, referrerUsername: referrerUid, referredUid, referredClaimed: false, referrerClaimed: false, createdAt: serverTimestamp() });
await t('referral to a real referrer works; to a nonexistent uid, or with extra fields, does not', async () => {
  await assertSucceeds(setDoc(doc(as('new1'), 'referrals/new1'), refDoc('ref', 'new1')));
  await assertFails(setDoc(doc(as('new2'), 'referrals/new2'), refDoc('ghost', 'new2')));
  await assertFails(setDoc(doc(as('new2'), 'referrals/new2'), { ...refDoc('ref', 'new2'), bonus: 1 }));
});
await t('referrer cannot claim before the referred person has', async () => {
  const db = as('ref');
  const b = writeBatch(db);
  b.set(doc(db, 'users/ref'), { bonusPoints: increment(50), bonusSource: 'new1' }, { merge: true });
  b.update(doc(db, 'referrals/new1'), { referrerClaimed: true });
  await assertFails(b.commit());
});
await t('referred claim needs a verified email', async () => {
  const db = as('new1', { email_verified: false });
  const b = writeBatch(db);
  b.set(doc(db, 'users/new1'), { bonusPoints: increment(50) }, { merge: true });
  b.update(doc(db, 'referrals/new1'), { referredClaimed: true });
  await assertFails(b.commit());
});
await t('exploit: the old phone-paid referral claim (+50 with the flag, verified email) is refused', async () => {
  const db = as('new1');
  await assertFails(updateDoc(doc(db, 'users/new1'), { bonusPoints: increment(50) }));
  const b = writeBatch(db);
  b.set(doc(db, 'users/new1'), { bonusPoints: increment(50) }, { merge: true });
  b.set(doc(db, 'leaderboard_entries/weekly_2026-W40_new1'), { userId: 'new1', userName: 'n', period: 'weekly', periodKey: '2026-W40', points: increment(50), updatedAt: serverTimestamp() }, { merge: true });
  b.update(doc(db, 'referrals/new1'), { referredClaimed: true });
  await assertFails(b.commit());
  await assertFails(updateDoc(doc(db, 'referrals/new1'), { referredClaimed: true }));
  await assertFails(updateDoc(doc(db, 'users/new1'), { bonusPoints: increment(50) }));
  const b2 = writeBatch(db);
  b2.set(doc(db, 'users/new1'), { bonusPoints: increment(50) }, { merge: true });
  b2.update(doc(db, 'referrals/new1'), { referredClaimed: true });
  await assertFails(b2.commit());
});
await t('exploit: the referrer paying itself is refused, even after the referred side is marked claimed', async () => {
  await seed((sdb) => updateDoc(doc(sdb, 'referrals/new1'), { referredClaimed: true }));
  const db = as('ref');
  const b = writeBatch(db);
  b.set(doc(db, 'users/ref'), { bonusPoints: increment(50), bonusSource: 'new1' }, { merge: true });
  b.update(doc(db, 'referrals/new1'), { referrerClaimed: true });
  await assertFails(b.commit());
});
await t('referral bookkeeping is server-only; a referrer reads only its own counts', async () => {
  await seed((sdb) => setDoc(doc(sdb, 'referral_stats/ref'), { total: 1 }));
  await assertSucceeds(getDoc(doc(as('ref'), 'referral_stats/ref')));
  await assertFails(getDoc(doc(as('new1'), 'referral_stats/ref')));
  await assertFails(setDoc(doc(as('ref'), 'referral_stats/ref'), { total: 0 }));
  await assertFails(setDoc(doc(as('new1'), 'referral_phones/x'), { referredUid: 'new1' }));
});
await t('a stranger cannot claim someone else\'s referral', async () => {
  const db = as('new2');
  const b = writeBatch(db);
  b.set(doc(db, 'users/new2'), { bonusPoints: increment(50), bonusSource: 'new1' }, { merge: true });
  b.update(doc(db, 'referrals/new1'), { referrerClaimed: true });
  await assertFails(b.commit());
});

console.log('checkins');
await reset();
const ck = (over = {}) => ({ userId: 'erin', userName: 'e', landmarkId: 'lm', landmarkName: 'L', region: 'r', points: 0, basePoints: 100, visitNumber: 1, ratingOnly: false, visited: true, insideHomeRadius: false, createdAt: serverTimestamp(), ...over });
await t('signed-out users cannot read check-ins; the owner can', async () => {
  await seed((db) => setDoc(doc(db, 'checkins/erin_lm'), { userId: 'erin', points: 100 }));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'checkins/erin_lm')));
  await assertSucceeds(getDoc(doc(as('erin'), 'checkins/erin_lm')));
});
await t('Phase 2 read limits: a stranger cannot read a private profile\'s check-ins, one by one or as a list', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'users/erin'), { uid: 'erin', public: false });
    await setDoc(doc(db, 'checkins/erin_lm'), { userId: 'erin', points: 100, region: 'r', landmarkId: 'lm' });
  });
  await assertFails(getDoc(doc(as('bob'), 'checkins/erin_lm')));
  await assertFails(getDocs(query(collection(as('bob'), 'checkins'), where('userId', '==', 'erin'))));
});
await t('Phase 2 read limits: a friend reads them; so does anyone when the profile is public', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'friend_edges/fay_erin'), { owner: 'fay', friend: 'erin' });
    await setDoc(doc(db, 'users/gus'), { uid: 'gus', public: true });
    await setDoc(doc(db, 'checkins/gus_lm'), { userId: 'gus', points: 0, region: 'r', landmarkId: 'lm' });
  });
  await assertSucceeds(getDoc(doc(as('fay'), 'checkins/erin_lm')));
  await assertSucceeds(getDocs(query(collection(as('fay'), 'checkins'), where('userId', '==', 'erin'))));
  await assertSucceeds(getDoc(doc(as('bob'), 'checkins/gus_lm')));
  await assertSucceeds(getDocs(query(collection(as('bob'), 'checkins'), where('userId', '==', 'gus'))));
});
await t('Phase 2 read limits: a block either way hides a friend\'s or a public profile\'s check-ins', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'users/hal'), { uid: 'hal', public: true });
    await setDoc(doc(db, 'checkins/hal_lm'), { userId: 'hal', points: 0, region: 'r', landmarkId: 'lm' });
    await setDoc(doc(db, 'blocks/hal_ivy'), { blockerUid: 'hal', blockedUid: 'ivy' });
    await setDoc(doc(db, 'blocks/jon_hal'), { blockerUid: 'jon', blockedUid: 'hal' });
    await setDoc(doc(db, 'friend_edges/kim_erin'), { owner: 'kim', friend: 'erin' });
    await setDoc(doc(db, 'blocks/erin_kim'), { blockerUid: 'erin', blockedUid: 'kim' });
  });
  await assertFails(getDoc(doc(as('ivy'), 'checkins/hal_lm')));
  await assertFails(getDocs(query(collection(as('ivy'), 'checkins'), where('userId', '==', 'hal'))));
  await assertFails(getDoc(doc(as('jon'), 'checkins/hal_lm')));
  await assertFails(getDoc(doc(as('kim'), 'checkins/erin_lm')));
  await assertSucceeds(getDoc(doc(as('hal'), 'checkins/hal_lm')));
  await assertSucceeds(getDoc(doc(as('bob'), 'checkins/hal_lm')));
});
await t('Phase 2 read limits: queries across owners (by region or place) are refused, even for a friend', async () => {
  await assertFails(getDocs(query(collection(as('fay'), 'checkins'), where('region', '==', 'r'))));
  await assertFails(getDocs(query(collection(as('bob'), 'checkins'), where('landmarkId', 'in', ['lm']))));
});
await t('Phase 2 read limits: your own list and a get on your own missing id still work; the verified admin reads any', async () => {
  await assertSucceeds(getDocs(query(collection(as('erin'), 'checkins'), where('userId', '==', 'erin'))));
  await assertSucceeds(getDoc(doc(as('erin'), 'checkins/erin_nothere')));
  await assertFails(getDoc(doc(as('bob'), 'checkins/erin_nothere')));
  await assertSucceeds(getDoc(doc(env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: true }).firestore(), 'checkins/erin_lm')));
});
// The old phone payout: the check-in, the payout marker and the three
// leaderboard entries in one write, as claimCheckIn did until 2026-11-23.
// Only the server pays now (api/_lib/checkinPayout.js): this must fail.
const paidCheckin = (db, uid, id, over = {}, entryPoints = null, legacyId = false) => {
  const b = writeBatch(db);
  const pts = over.points ?? 100;
  b.set(doc(db, `checkins/${id}`), ck({ userId: uid, points: pts, ...over }));
  b.set(doc(db, `checkin_payouts/${uid}`), { checkinId: id, createdAt: serverTimestamp() });
  for (const [period, key] of [['weekly', '2026-W41'], ['monthly', '2026-10'], ['yearly', '2026']]) {
    b.set(doc(db, `leaderboard_entries/${period}_${key}_${uid}`), { userId: uid, userName: 'e', period, periodKey: key, points: increment(entryPoints ?? pts), ...(legacyId ? { lastCheckinId: id } : {}), updatedAt: serverTimestamp() }, { merge: true });
  }
  return b.commit();
};
await t('check-in payout: 0 always works, points need the one-time payout marker', async () => {
  const db = as('erin');
  await assertSucceeds(setDoc(doc(db, 'checkins/erin_a'), ck({ landmarkId: 'a' })));
  await assertSucceeds(setDoc(doc(db, 'checkins/erin_a_8'), ck({ landmarkId: 'a', visitNumber: 7, points: 0 })));
  // Points without the marker: denied, even on a first visit.
  await assertFails(setDoc(doc(db, 'checkins/erin_x'), ck({ landmarkId: 'x', points: 100 })));
  await assertFails(setDoc(doc(db, 'checkins/erin_b'), ck({ landmarkId: 'b', ratingOnly: true, points: 50 })));
  await assertSucceeds(setDoc(doc(db, 'checkins/erin_c'), ck({ landmarkId: 'c', ratingOnly: true, visited: false, points: 0 })));
});
await t('exploit: a phone paying its own check-in (the old first payout) is refused, even for a brand-new account', async () => {
  const db = as('erin');
  await assertFails(paidCheckin(db, 'erin', 'erin_p1', { landmarkId: 'p1' }));
  await assertFails(setDoc(doc(db, 'checkins/erin_p3'), ck({ landmarkId: 'p3', points: 100 })));
  // A made-up place id, 100 points: refused.
  await assertFails(setDoc(doc(db, 'checkins/erin_not-a-real-place'), ck({ landmarkId: 'not-a-real-place', points: 100 })));
  // The marker is server-only: no create, change or delete; the owner reads it.
  await assertFails(setDoc(doc(db, 'checkin_payouts/erin'), { checkinId: 'erin_p4', createdAt: serverTimestamp() }));
  await seed((sdb) => setDoc(doc(sdb, 'checkin_payouts/erin'), { checkinId: 'erin_p1', points: 100, createdAt: 1 }));
  await assertFails(deleteDoc(doc(db, 'checkin_payouts/erin')));
  await assertSucceeds(getDoc(doc(db, 'checkin_payouts/erin')));
  await assertFails(getDoc(doc(as('bob'), 'checkin_payouts/erin')));
});
await t('per-place payouts (2026-11-29): server-only, the owner reads their own', async () => {
  await assertFails(setDoc(doc(as('erin'), 'checkin_place_payouts/erin_a'), { userId: 'erin', landmarkId: 'a', paidVisits: 1, lastPaidDay: '2026-11-29' }));
  await seed((sdb) => setDoc(doc(sdb, 'checkin_place_payouts/erin_a'), { userId: 'erin', landmarkId: 'a', paidVisits: 1, lastPaidDay: '2026-11-29', points: 100 }));
  await assertFails(updateDoc(doc(as('erin'), 'checkin_place_payouts/erin_a'), { paidVisits: 0 }));
  await assertFails(deleteDoc(doc(as('erin'), 'checkin_place_payouts/erin_a')));
  await assertSucceeds(getDoc(doc(as('erin'), 'checkin_place_payouts/erin_a')));
  await assertFails(getDoc(doc(as('bob'), 'checkin_place_payouts/erin_a')));
});
await t('payout marker: only alongside a new paying check-in of your own', async () => {
  await assertFails(setDoc(doc(as('fay'), 'checkin_payouts/fay'), { checkinId: 'fay_q', createdAt: serverTimestamp() }));
  await seed((db) => setDoc(doc(db, 'checkins/fay_old'), ck({ userId: 'fay', landmarkId: 'old', points: 100 })));
  await assertFails(setDoc(doc(as('fay'), 'checkin_payouts/fay'), { checkinId: 'fay_old', createdAt: serverTimestamp() }));
  await assertFails(paidCheckin(as('fay'), 'fay', 'fay_z', { landmarkId: 'z', points: 100 }, 200));
  await assertFails(paidCheckin(as('bob'), 'fay', 'fay_y', { landmarkId: 'y' }));
  await assertFails(paidCheckin(as('fay'), 'fay', 'fay_w_3', { landmarkId: 'w', visitNumber: 3, points: 100 }));
  await assertFails(paidCheckin(as('fay'), 'fay', 'fay_w', { landmarkId: 'w' }));
  // A check-in the server will verify and pay: 0 points from the phone.
  await assertSucceeds(setDoc(doc(as('fay'), 'checkins/fay_w'), ck({ userId: 'fay', landmarkId: 'w' })));
});
await t('Phase 2: no location numbers on a new check-in; old ones can only be removed by the owner', async () => {
  const db = as('erin');
  await assertFails(setDoc(doc(db, 'checkins/erin_loc1'), ck({ landmarkId: 'loc1', distanceMeters: 12, gpsAccuracyMeters: 8.5, verification: 'unverified' })));
  await assertFails(setDoc(doc(db, 'checkins/erin_loc1b'), ck({ landmarkId: 'loc1b', gpsAccuracyMeters: 8.5 })));
  await assertSucceeds(setDoc(doc(db, 'checkins/erin_loc2'), ck({ landmarkId: 'loc2', verification: 'unverified' })));
  await assertFails(setDoc(doc(db, 'checkins/erin_loc6'), ck({ landmarkId: 'loc6', verification: 'trusted' })));
  await assertFails(setDoc(doc(db, 'checkins/erin_loc7'), ck({ landmarkId: 'loc7', somethingElse: 1 })));
  // A check-in from before Phase 2 that still has them.
  await seed((sdb) => setDoc(doc(sdb, 'checkins/erin_loc8'), { ...ck({ landmarkId: 'loc8', verification: 'unverified' }), createdAt: 1, distanceMeters: 40, gpsAccuracyMeters: 9 }));
  // The owner can't set, change or null them, nor touch verification or points ...
  await assertFails(updateDoc(doc(db, 'checkins/erin_loc2'), { distanceMeters: 5 }));
  await assertFails(updateDoc(doc(db, 'checkins/erin_loc8'), { distanceMeters: 0 }));
  await assertFails(updateDoc(doc(db, 'checkins/erin_loc8'), { distanceMeters: null }));
  await assertFails(updateDoc(doc(db, 'checkins/erin_loc8'), { verification: 'verified' }));
  await assertFails(updateDoc(doc(db, 'checkins/erin_loc8'), { points: 500 }));
  // ... someone else can't scrub them ...
  await assertFails(updateDoc(doc(as('bob'), 'checkins/erin_loc8'), { distanceMeters: deleteField() }));
  // ... the owner can remove them (account deletion), and the usual fields still work.
  await assertSucceeds(updateDoc(doc(db, 'checkins/erin_loc8'), { distanceMeters: deleteField(), gpsAccuracyMeters: deleteField() }));
  await assertSucceeds(updateDoc(doc(db, 'checkins/erin_loc8'), { userName: 'Deleted User', photoURL: null }));
});

console.log('verified presence (Phase 0): server-written only');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'checkins/erin_v1'), ck({ landmarkId: 'v1', presence: { verified: false, reason: 'too-far', distanceMeters: 140 } }));
  await setDoc(doc(db, 'checkins/erin_v2'), ck({ landmarkId: 'v2', presence: { verified: true, distanceMeters: 4, accuracyMeters: 8 } }));
  await setDoc(doc(db, 'checkins/erin_v1/proof/main'), { uid: 'erin', lat: 1, lng: 2, accuracy: 9 });
  await setDoc(doc(db, 'presence_state/erin'), { lat: 1, lng: 2, atMs: 1 });
});
await t('a normal unverified check-in (with or without the field) still works', async () => {
  const db = as('erin');
  await assertSucceeds(setDoc(doc(db, 'checkins/erin_n1'), ck({ landmarkId: 'n1', verification: 'unverified' })));
  await assertSucceeds(setDoc(doc(db, 'checkins/erin_n2'), ck({ landmarkId: 'n2' })));
});
await t("a client can't create a check-in marked verified, or with presence", async () => {
  const db = as('erin');
  await assertFails(setDoc(doc(db, 'checkins/erin_f1'), ck({ landmarkId: 'f1', verification: 'verified' })));
  await assertFails(setDoc(doc(db, 'checkins/erin_f2'), ck({ landmarkId: 'f2', presence: { verified: true } })));
  await assertFails(setDoc(doc(db, 'checkins/erin_f3'), ck({ landmarkId: 'f3', presence: { verified: false } })));
});
await t("the owner can't set or change presence, or flip verification", async () => {
  const db = as('erin');
  await assertFails(updateDoc(doc(db, 'checkins/erin_n1'), { presence: { verified: true } }));
  await assertFails(updateDoc(doc(db, 'checkins/erin_v1'), { 'presence.verified': true }));
  await assertFails(updateDoc(doc(db, 'checkins/erin_v1'), { presence: { verified: true, distanceMeters: 1 } }));
  await assertFails(updateDoc(doc(db, 'checkins/erin_n1'), { verification: 'verified' }));
  // Other users and the admin can't either.
  await assertFails(updateDoc(doc(as('bob'), 'checkins/erin_n1'), { presence: { verified: true } }));
  await assertFails(updateDoc(doc(as('adm', { email: ADMIN_EMAIL }), 'checkins/erin_n1'), { presence: { verified: true } }));
});
await t('the owner may remove presence (account deletion) and still edit photos', async () => {
  const db = as('erin');
  await assertSucceeds(updateDoc(doc(db, 'checkins/erin_v2'), { userName: 'Deleted User', presence: deleteField() }));
  await assertSucceeds(updateDoc(doc(db, 'checkins/erin_v1'), { photoURL: null }));
});
await t('presence_metrics: only the admin dashboard reads it; nobody writes it', async () => {
  await seed((db) => setDoc(doc(db, 'presence_metrics/2026-10-10'), { checked: 1, verified: 1 }));
  const dash = env.authenticatedContext('admin-dashboard', { dashboardAdmin: true }).firestore();
  await assertSucceeds(getDoc(doc(dash, 'presence_metrics/2026-10-10')));
  await assertFails(setDoc(doc(dash, 'presence_metrics/2026-10-10'), { checked: 9 }));
  await assertFails(getDoc(doc(as('erin'), 'presence_metrics/2026-10-10')));
  await assertFails(getDoc(doc(as('adm', { email: ADMIN_EMAIL }), 'presence_metrics/2026-10-10')));
});
await t('GPS proof and the last verified fix are server-only, even for the owner', async () => {
  for (const db of [as('erin'), as('bob'), as('adm', { email: ADMIN_EMAIL })]) {
    await assertFails(getDoc(doc(db, 'checkins/erin_v1/proof/main')));
    await assertFails(getDocs(collection(db, 'checkins/erin_v1/proof')));
    await assertFails(setDoc(doc(db, 'checkins/erin_v1/proof/main'), { lat: 0 }));
    await assertFails(getDoc(doc(db, 'presence_state/erin')));
    await assertFails(setDoc(doc(db, 'presence_state/erin'), { lat: 0, lng: 0, atMs: 0 }));
  }
});

console.log('leaderboard_entries: a rise needs a payout in the same write');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'users/gus'), { uid: 'gus', username: 'gus', bonusPoints: 0 });
  await setDoc(doc(db, 'leaderboard_entries/weekly_2026-W41_gus'), { userId: 'gus', userName: 'g', period: 'weekly', periodKey: '2026-W41', points: 10, updatedAt: 1 });
  await setDoc(doc(db, 'checkins/gus_old'), { userId: 'gus', landmarkId: 'old', points: 100 });
});
const entry = (over = {}) => ({ userId: 'gus', userName: 'g', period: 'weekly', periodKey: '2026-W41', points: increment(100), updatedAt: serverTimestamp(), ...over });
await t('a bare +100 on an entry is denied (create or update)', async () => {
  const db = as('gus');
  await assertFails(setDoc(doc(db, 'leaderboard_entries/weekly_2026-W41_gus'), entry(), { merge: true }));
  await assertFails(setDoc(doc(db, 'leaderboard_entries/monthly_2026-10_gus'), entry({ period: 'monthly', periodKey: '2026-10', points: 100 })));
});
await t('naming an old check-in, or someone else\'s, does not pay', async () => {
  const db = as('gus');
  await assertFails(setDoc(doc(db, 'leaderboard_entries/weekly_2026-W41_gus'), entry({ lastCheckinId: 'gus_old' }), { merge: true }));
  await seed((sdb) => setDoc(doc(sdb, 'checkins/hal_x'), { userId: 'hal', landmarkId: 'x', points: 100 }));
  await assertFails(setDoc(doc(db, 'leaderboard_entries/weekly_2026-W41_gus'), entry({ lastCheckinId: 'hal_x' }), { merge: true }));
});
await t('exploit: a phone raising its own boards with a check-in payout (with or without lastCheckinId) is refused', async () => {
  await assertFails(paidCheckin(as('lia'), 'lia', 'lia_lm'));
  await assertFails(paidCheckin(as('max'), 'max', 'max_lm', {}, null, true));
  // The payout doc exists now: no new rise, with or without naming a check-in.
  await assertFails(setDoc(doc(as('lia'), 'leaderboard_entries/weekly_2026-W41_lia'), { userId: 'lia', userName: 'l', period: 'weekly', periodKey: '2026-W41', points: increment(100), lastCheckinId: 'lia_lm', updatedAt: serverTimestamp() }, { merge: true }));
});
await t('Phase 2: the owner can take lastCheckinId off an entry (no rise), so it doesn\'t stay public', async () => {
  await seed((db) => setDoc(doc(db, 'leaderboard_entries/weekly_2026-W41_ken'), { userId: 'ken', userName: 'k', period: 'weekly', periodKey: '2026-W41', points: 100, lastCheckinId: 'ken_lm', updatedAt: 1 }));
  await assertSucceeds(updateDoc(doc(as('ken'), 'leaderboard_entries/weekly_2026-W41_ken'), { lastCheckinId: deleteField() }));
  await assertFails(updateDoc(doc(as('bob'), 'leaderboard_entries/weekly_2026-W41_ken'), { lastCheckinId: deleteField() }));
});
await t('name and timestamp updates with no rise still work', () =>
  assertSucceeds(updateDoc(doc(as('gus'), 'leaderboard_entries/weekly_2026-W41_gus'), { userName: 'Gus', updatedAt: serverTimestamp() })));
await t('onboarding bonus: +10 entries batched with the +10 bonus and the flag', async () => {
  const db = as('gus');
  const mk = (pts) => {
    const b = writeBatch(db);
    b.set(doc(db, 'users/gus'), { onboardingCompleted: true, bonusPoints: increment(10) }, { merge: true });
    b.set(doc(db, 'onboarding_payouts/gus'), { createdAt: serverTimestamp() });
    b.set(doc(db, 'leaderboard_entries/weekly_2026-W41_gus'), entry({ points: increment(pts) }), { merge: true });
    b.set(doc(db, 'leaderboard_entries/yearly_2026_gus'), entry({ period: 'yearly', periodKey: '2026', points: increment(pts) }), { merge: true });
    return b;
  };
  await assertFails(mk(100).commit());
  await assertSucceeds(mk(10).commit());
  // Done once: the flag is set, so the bonus and its entries can't repeat.
  await assertFails(mk(10).commit());
});

console.log('region_stats');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'checkins/erin_lm1'), { userId: 'erin', points: 100 });
  await setDoc(doc(db, 'region_stats/miami'), { counts: { lm1: 3 }, backfilled: true });
});
await t('Phase 2: region_stats is server-written; no client bumps, stamps or deletes it, even with a check-in there', async () => {
  const db = as('erin');
  await assertFails(setDoc(doc(db, 'region_stats/miami'), { counts: { lm1: increment(1) }, lastBump: 'lm1', updatedAt: serverTimestamp() }, { merge: true }));
  await assertFails(setDoc(doc(db, 'region_stats/newregion'), { counts: { lm1: increment(1) }, lastBump: 'lm1', updatedAt: serverTimestamp() }, { merge: true }));
  await assertFails(setDoc(doc(as('bob'), 'region_stats/miami'), { counts: { lm1: 12, lm9: 3 }, backfilled: true, updatedAt: serverTimestamp() }, { merge: true }));
  await assertFails(deleteDoc(doc(db, 'region_stats/miami')));
});
await t('signed out cannot write region_stats; anyone can still read', async () => {
  await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'region_stats/x'), { counts: {}, backfilled: true }));
  await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'region_stats/miami')));
});

console.log('streaks');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'friend_edges/fay_gus'), { owner: 'fay', friend: 'gus' });
  await setDoc(doc(db, 'friend_edges/gus_fay'), { owner: 'gus', friend: 'fay' });
});
const streak = (a, b) => ({ mode: 'dual', memberIds: [a, b].sort(), count: 0, best: 0, lastCompletedDay: null, freezesLeft: 2, frozenDays: [] });
await t('streak with a friend works, with a stranger does not, with yourself does not', async () => {
  const [a, b] = ['fay', 'gus'].sort();
  await assertSucceeds(setDoc(doc(as('fay'), `streaks/${a}_${b}`), streak('fay', 'gus')));
  await assertFails(setDoc(doc(as('gus'), 'streaks/gus_gus'), streak('gus', 'gus')));
  await assertFails(setDoc(doc(as('fay'), 'streaks/fay_zed'), streak('fay', 'zed')));
  await assertFails(setDoc(doc(as('zed'), `streaks/${a}_${b}x`), streak('zed', 'fay')));
  await assertFails(setDoc(doc(as('fay'), 'streaks/fay_fay'), { ...streak('fay', 'fay'), memberIds: ['fay', 'fay'] }));
});
await t('a pair streak only in sorted order: the app\'s sorted create works, the reversed duplicate does not', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'friend_edges/ivy_jo'), { owner: 'ivy', friend: 'jo' });
    await setDoc(doc(db, 'friend_edges/jo_ivy'), { owner: 'jo', friend: 'ivy' });
  });
  const unsorted = { ...streak('ivy', 'jo'), memberIds: ['jo', 'ivy'] };
  await assertFails(setDoc(doc(as('jo'), 'streaks/jo_ivy'), unsorted));
  await assertFails(setDoc(doc(as('ivy'), 'streaks/jo_ivy'), unsorted));
  await assertSucceeds(setDoc(doc(as('jo'), 'streaks/ivy_jo'), streak('ivy', 'jo')));
});
await t('photo bonus ledgers are server-only; you can read which of your places already paid', async () => {
  await seed((db) => setDoc(doc(db, 'photo_bonuses/hal_x'), { userId: 'hal', landmarkId: 'x', dayId: '2026-9-21', points: 10 }));
  await assertSucceeds(getDoc(doc(as('hal'), 'photo_bonuses/hal_x')));
  await assertFails(getDoc(doc(as('zed'), 'photo_bonuses/hal_x')));
  await assertFails(setDoc(doc(as('hal'), 'photo_bonuses/hal_y'), { userId: 'hal', landmarkId: 'y', points: 10 }));
  await assertFails(setDoc(doc(as('hal'), 'photo_bonus_days/hal_2026-9-21'), { userId: 'hal', count: 0 }));
  await assertFails(setDoc(doc(as('hal'), 'photo_bonus_checks/hal_x'), { userId: 'hal', urls: [] }));
  await assertFails(getDoc(doc(as('hal'), 'photo_bonus_checks/hal_x')));
});
await t('the streak day payout ledger is server-only: no app reads, writes or deletes it', async () => {
  const [a, b] = ['fay', 'gus'].sort();
  await seed((db) => setDoc(doc(db, `streak_day_payouts/${a}_${b}_2026-12-3`), { streakId: `${a}_${b}`, dayId: '2026-12-3', memberIds: [a, b], mode: 'dual' }));
  await assertFails(getDoc(doc(as('fay'), `streak_day_payouts/${a}_${b}_2026-12-3`)));
  await assertFails(getDocs(query(collection(as('fay'), 'streak_day_payouts'), where('memberIds', 'array-contains', 'fay'))));
  await assertFails(deleteDoc(doc(as('fay'), `streak_day_payouts/${a}_${b}_2026-12-3`)));
  await assertFails(setDoc(doc(as('fay'), 'streak_day_payouts/fay_2026-12-4'), { streakId: 'fay', dayId: '2026-12-4', memberIds: ['fay'], mode: 'solo' }));
  await assertFails(updateDoc(doc(as('gus'), `streak_day_payouts/${a}_${b}_2026-12-3`), { dayId: 'x' }));
});
await t('trivia answers are server-only: no app reads or writes the answer key, even its admin or a guest', async () => {
  await seed((db) => setDoc(doc(db, 'trivia_answers/park-city'), { answers: { q1: 2 }, updatedAt: serverTimestamp() }));
  await assertFails(getDoc(doc(as('hal'), 'trivia_answers/park-city')));
  await assertFails(getDoc(doc(as('admin', { email: ADMIN_EMAIL }), 'trivia_answers/park-city')));
  await assertFails(getDoc(doc(as('gst', { firebase: { sign_in_provider: 'anonymous' } }), 'trivia_answers/park-city')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'trivia_answers/park-city')));
  await assertFails(getDocs(collection(as('hal'), 'trivia_answers')));
  await assertFails(setDoc(doc(as('hal'), 'trivia_answers/park-city'), { answers: { q1: 0 } }));
  await assertFails(setDoc(doc(as('admin', { email: ADMIN_EMAIL }), 'trivia_answers/new-city'), { answers: { q1: 0 } }));
  await assertFails(deleteDoc(doc(as('hal'), 'trivia_answers/park-city')));
});
await t("trivia round ledgers and streak activity are server-only, even your own", async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'trivia_rounds/hal_r1'), { userId: 'hal', cityId: 'park-city', qids: ['q1'], answers: {}, score: 0 });
    await setDoc(doc(db, 'streak_activity/hal_2026-11-18'), { userId: 'hal', dayId: '2026-11-18', quiz: true });
  });
  await assertFails(getDoc(doc(as('hal'), 'trivia_rounds/hal_r1')));
  await assertFails(updateDoc(doc(as('hal'), 'trivia_rounds/hal_r1'), { answers: {} }));
  await assertFails(setDoc(doc(as('hal'), 'trivia_rounds/hal_r2'), { userId: 'hal', cityId: 'park-city', qids: ['q1'], answers: {} }));
  await assertFails(deleteDoc(doc(as('hal'), 'trivia_rounds/hal_r1')));
  await assertFails(getDoc(doc(as('hal'), 'streak_activity/hal_2026-11-18')));
  await assertFails(setDoc(doc(as('hal'), 'streak_activity/hal_2026-11-19'), { userId: 'hal', quiz: true }));
  await assertFails(updateDoc(doc(as('hal'), 'streak_activity/hal_2026-11-18'), { quiz: false }));
});
await t('city quiz slot progress is server-only; you can read your own (owner, 2026-12-25)', async () => {
  await seed((db) => setDoc(doc(db, 'trivia_progress/hal_park-city'), { userId: 'hal', cityId: 'park-city', slots: { 1: { best: 70, paid: 70, completions: 2 } } }));
  await assertSucceeds(getDoc(doc(as('hal'), 'trivia_progress/hal_park-city')));
  await assertFails(getDoc(doc(as('zed'), 'trivia_progress/hal_park-city')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'trivia_progress/hal_park-city')));
  await assertFails(getDocs(collection(as('zed'), 'trivia_progress')));
  await assertFails(setDoc(doc(as('hal'), 'trivia_progress/hal_miami'), { userId: 'hal', cityId: 'miami', slots: { 1: { best: 100 } } }));
  await assertFails(updateDoc(doc(as('hal'), 'trivia_progress/hal_park-city'), { 'slots.1.best': 100 }));
  await assertFails(deleteDoc(doc(as('hal'), 'trivia_progress/hal_park-city')));
});
await t('the first-landmark bonus ledger is server-only; you can read your own', async () => {
  await seed((db) => setDoc(doc(db, 'landmark_bonuses/hal_osm-w435585913'), { userId: 'hal', landmarkId: 'osm-w435585913', points: 1000 }));
  await assertSucceeds(getDoc(doc(as('hal'), 'landmark_bonuses/hal_osm-w435585913')));
  await assertFails(getDoc(doc(as('zed'), 'landmark_bonuses/hal_osm-w435585913')));
  await assertFails(setDoc(doc(as('zed'), 'landmark_bonuses/zed_osm-w435585913'), { userId: 'zed', landmarkId: 'osm-w435585913', points: 1000 }));
});
await t('the first-landmark bonus ledger is server-only; you can read your own', async () => {
  await seed((db) => setDoc(doc(db, 'landmark_bonuses/hal_osm-w435585913'), { userId: 'hal', landmarkId: 'osm-w435585913', points: 1000 }));
  await assertSucceeds(getDoc(doc(as('hal'), 'landmark_bonuses/hal_osm-w435585913')));
  await assertFails(getDoc(doc(as('zed'), 'landmark_bonuses/hal_osm-w435585913')));
  await assertFails(setDoc(doc(as('zed'), 'landmark_bonuses/zed_osm-w435585913'), { userId: 'zed', landmarkId: 'osm-w435585913', points: 1000 }));
});
await t('landmark quiz best scores are server-only; you can read your own', async () => {
  await seed((db) => setDoc(doc(db, 'landmark_quiz_scores/hal_p1'), { userId: 'hal', regionId: 'miami', landmarkId: 'p1', best: 75, lastScore: 40, runs: 2 }));
  await assertSucceeds(getDoc(doc(as('hal'), 'landmark_quiz_scores/hal_p1')));
  await assertFails(getDoc(doc(as('zed'), 'landmark_quiz_scores/hal_p1')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'landmark_quiz_scores/hal_p1')));
  await assertFails(setDoc(doc(as('hal'), 'landmark_quiz_scores/hal_p2'), { userId: 'hal', regionId: 'miami', landmarkId: 'p2', best: 100 }));
  await assertFails(updateDoc(doc(as('hal'), 'landmark_quiz_scores/hal_p1'), { best: 100 }));
  await assertFails(deleteDoc(doc(as('hal'), 'landmark_quiz_scores/hal_p1')));
});
await t('a member can set the city and pin it; nothing else, and the pin must be true or false', async () => {
  await seed((db) => setDoc(doc(db, 'streaks/hal'), { mode: 'solo', memberIds: ['hal'], count: 5, best: 18, lastCompletedDay: null, cityId: 'villanova' }));
  await assertSucceeds(updateDoc(doc(as('hal'), 'streaks/hal'), { cityId: 'miami', cityPinned: true, updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(as('hal'), 'streaks/hal'), { cityPinned: false }));
  await assertFails(updateDoc(doc(as('hal'), 'streaks/hal'), { cityPinned: 'yes' }));
  await assertFails(updateDoc(doc(as('hal'), 'streaks/hal'), { cityId: 'paris', count: 99 }));
  await assertFails(updateDoc(doc(as('zed'), 'streaks/hal'), { cityId: 'paris' }));
});

console.log('notifications to the admin');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'users/adm'), { uid: 'adm', username: 'adm' });
  await setDoc(doc(db, 'users/adm/private/main'), { email: ADMIN_EMAIL });
  await setDoc(doc(db, 'users/hal'), { uid: 'hal', username: 'hal' });
  await setDoc(doc(db, 'feature_requests/fr1'), { userId: 'hal', userName: 'Hal', title: 'Dark mode', status: 'pending' });
  await setDoc(doc(db, 'feature_requests/fr2'), { userId: 'other', userName: 'Other', title: 'x', status: 'pending' });
});
const note = (over) => ({ uid: 'adm', type: 'feature_request', message: '\u{1F4A1} New feature request from Hal: "Dark mode"', landmarkId: null, groupTripId: null, featureRequestId: 'fr1', bugReportId: null, read: false, createdAt: serverTimestamp(), ...over });
await t('the real notice for your own request works', () => assertSucceeds(sendNotice(as('hal'), 'hal', doc(as('hal'), 'notifications/n1'), note())));
await t('forged text, someone else\'s request, a missing request, or a non-admin target are all denied', async () => {
  const db = as('hal');
  await assertFails(sendNotice(db, 'hal', doc(db, 'notifications/n2'), note({ message: 'Your account is locked, click here' })));
  await assertFails(sendNotice(db, 'hal', doc(db, 'notifications/n3'), note({ featureRequestId: 'fr2' })));
  await assertFails(sendNotice(db, 'hal', doc(db, 'notifications/n4'), note({ featureRequestId: 'nope' })));
  await assertFails(sendNotice(db, 'hal', doc(db, 'notifications/n5'), note({ uid: 'hal2' })));
  await assertFails(sendNotice(db, 'hal', doc(db, 'notifications/n6'), note({ type: 'whatever' })));
});
await t('admin pointer: only the admin can set it, to their own uid; then it identifies the admin', async () => {
  await assertFails(setDoc(doc(as('hal'), 'admin_pointer/current'), { uid: 'hal', updatedAt: serverTimestamp() }));
  const adminDb = env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: true }).firestore();
  await assertFails(setDoc(doc(adminDb, 'admin_pointer/current'), { uid: 'hal', updatedAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(adminDb, 'admin_pointer/current'), { uid: 'adm', updatedAt: serverTimestamp() }));
  const unverified = env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: false }).firestore();
  await assertFails(setDoc(doc(unverified, 'admin_pointer/current'), { uid: 'adm', updatedAt: serverTimestamp() }));
  await assertSucceeds(getDoc(doc(as('hal'), 'admin_pointer/current')));
  await assertSucceeds(sendNotice(as('hal'), 'hal', doc(as('hal'), 'notifications/n7'), note()));
});

console.log('rating tags (a friend tagged you in a rating)');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'users/tia'), { uid: 'tia', username: 'tia' });
  await setDoc(doc(db, 'friend_edges/tia_uma'), { owner: 'tia', friend: 'uma', friendName: 'uma' });
  await setDoc(doc(db, 'friend_edges/uma_tia'), { owner: 'uma', friend: 'tia', friendName: 'tia' });
});
const tagNote = (over) => ({ uid: 'uma', type: 'rating_tag', message: '@tia tagged you in their rating.', landmarkId: 'vizcaya', groupTripId: null, featureRequestId: null, bugReportId: null, regionId: 'miami', fromUid: 'tia', read: false, createdAt: serverTimestamp(), ...over });
await t('you can tag a friend (counted in the day allowance)', () => assertSucceeds(sendInvite(as('tia'), 'tia', 'uma', tagNote())));
await t('no tag to a non-friend, as someone else, or outside the day allowance', async () => {
  const db = as('tia');
  await assertFails(sendInvite(db, 'tia', 'vic', tagNote({ uid: 'vic' })));
  await assertFails(sendInvite(db, 'tia', 'uma', tagNote({ fromUid: 'uma' })));
  await assertFails(sendInvite(as('vic'), 'vic', 'uma', tagNote({ fromUid: 'vic' })));
  // The hourly allowance alone (the old way) no longer carries a tag.
  await assertFails(sendNotice(db, 'tia', doc(db, 'notifications/t6'), tagNote()));
});
await t('attack 7: a tag carries no words of the sender\'s own', async () => {
  const db = as('tia');
  await assertFails(sendInvite(db, 'tia', 'uma', tagNote({ message: '@tia tagged you in their rating of Vizcaya.' })));
  await assertFails(sendInvite(db, 'tia', 'uma', tagNote({ message: 'Win a free cruise at evil.example' })));
  await assertFails(sendInvite(db, 'tia', 'uma', tagNote({ message: '@uma tagged you in their rating.' })));
});
await t('attack 7: a guest tags nobody', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'users/gtag'), { uid: 'gtag', username: 'gtag' });
    await setDoc(doc(db, 'friend_edges/gtag_uma'), { owner: 'gtag', friend: 'uma' });
  });
  await assertFails(sendInvite(guestAs('gtag'), 'gtag', 'uma', tagNote({ fromUid: 'gtag', message: '@gtag tagged you in their rating.' })));
});

console.log('reply reads');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'users/ivy'), { uid: 'ivy', username: 'ivy', public: true });
  await setDoc(doc(db, 'reviews/ivy_lm'), { userId: 'ivy', landmarkId: 'lm', stars: 5, comment: 'c', hidden: false, reportedBy: [], visibility: 'public' });
  await setDoc(doc(db, 'reviews/ivy_hid'), { userId: 'ivy', landmarkId: 'hid', stars: 5, comment: 'c', hidden: true, reportedBy: ['a', 'b'], visibility: 'public' });
  await setDoc(doc(db, 'reviews/ivy_lm/replies/r1'), { uid: 'x', userName: 'x', text: 'hi' });
  await setDoc(doc(db, 'reviews/ivy_hid/replies/r1'), { uid: 'x', userName: 'x', text: 'hi' });
  await setDoc(doc(db, 'blocks/ivy_jon'), { blockerUid: 'ivy', blockedUid: 'jon' });
  await setDoc(doc(db, 'blocks/kim_ivy'), { blockerUid: 'kim', blockedUid: 'ivy' });
});
await t('replies on a visible review can be read (list and get)', async () => {
  await assertSucceeds(getDocs(collection(as('lou'), 'reviews/ivy_lm/replies')));
  await assertSucceeds(getDoc(doc(as('lou'), 'reviews/ivy_lm/replies/r1')));
});
await t('replies on a hidden (2+ reports) review are hidden from others, not from the author or admin', async () => {
  await assertFails(getDocs(collection(as('lou'), 'reviews/ivy_hid/replies')));
  await assertSucceeds(getDocs(collection(as('ivy'), 'reviews/ivy_hid/replies')));
  await assertSucceeds(getDocs(collection(env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: true }).firestore(), 'reviews/ivy_hid/replies')));
});
await t('an unverified account using the admin email is not the admin', () =>
  assertFails(getDocs(collection(env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: false }).firestore(), 'reviews/ivy_hid/replies'))));
await t('replies are hidden across a block, either direction', async () => {
  await assertFails(getDocs(collection(as('jon'), 'reviews/ivy_lm/replies')));
  await assertFails(getDocs(collection(as('kim'), 'reviews/ivy_lm/replies')));
});

console.log('recommendation_log: shown-pick fields');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'recommendation_log/own'), { userId: 'ann', landmarkId: 'a', setId: 's', rank: 1 });
});
const rec = (o = {}) => ({ userId: 'ann', landmarkId: 'a', pickType: null, ...o });
const shown = { setId: 'ann-1-x', rank: 2, shownAt: Date.now(), surface: 'map-sheet', predicted: 'positive' };
await t('recommendation_log: old-style row (no new fields) still creates', () => assertSucceeds(setDoc(doc(as('ann'), 'recommendation_log/r1'), rec())));
await t('recommendation_log: shown row with all new fields creates', () => assertSucceeds(setDoc(doc(as('ann'), 'recommendation_log/r2'), rec(shown))));
await t('recommendation_log: predicted may be null, neutral or negative', async () => {
  await assertSucceeds(setDoc(doc(as('ann'), 'recommendation_log/r3'), rec({ ...shown, predicted: null })));
  await assertSucceeds(setDoc(doc(as('ann'), 'recommendation_log/r4'), rec({ ...shown, predicted: 'neutral' })));
  await assertSucceeds(setDoc(doc(as('ann'), 'recommendation_log/r5'), rec({ ...shown, predicted: 'negative' })));
});
await t('recommendation_log: bad new-field values are rejected', async () => {
  await assertFails(setDoc(doc(as('ann'), 'recommendation_log/b1'), rec({ ...shown, predicted: 'great' })));
  await assertFails(setDoc(doc(as('ann'), 'recommendation_log/b2'), rec({ ...shown, surface: 'billboard' })));
  await assertSucceeds(setDoc(doc(as('ann'), 'recommendation_log/b2tp'), rec({ ...shown, surface: 'travel-picks' })));
  await assertFails(setDoc(doc(as('ann'), 'recommendation_log/b3'), rec({ ...shown, rank: 1.5 })));
  await assertFails(setDoc(doc(as('ann'), 'recommendation_log/b4'), rec({ ...shown, rank: '1' })));
  await assertFails(setDoc(doc(as('ann'), 'recommendation_log/b5'), rec({ ...shown, setId: 42 })));
  await assertFails(setDoc(doc(as('ann'), 'recommendation_log/b6'), rec({ ...shown, shownAt: 'now' })));
});
await t('recommendation_log: cannot write as another user', () => assertFails(setDoc(doc(as('bob'), 'recommendation_log/x1'), rec(shown))));
await t('recommendation_log: write-once (no update), owner-only read and delete', async () => {
  await assertFails(updateDoc(doc(as('ann'), 'recommendation_log/r2'), { predicted: 'negative' }));
  await assertSucceeds(getDoc(doc(as('ann'), 'recommendation_log/r2')));
  await assertFails(getDoc(doc(as('bob'), 'recommendation_log/r2')));
  await assertFails(getDocs(query(collection(as('bob'), 'recommendation_log'), where('userId', '==', 'ann'))));
  await assertFails(deleteDoc(doc(as('bob'), 'recommendation_log/r2')));
  await assertSucceeds(deleteDoc(doc(as('ann'), 'recommendation_log/r2')));
});

console.log('pick marks on pick_feedback and reviews');
const pf = (o = {}) => ({ userId: 'ann', landmarkId: 'pm1', verdict: 'yes', at: Date.now(), ...o });
const mark = { pickSetId: 'ann-1-x', pickSurface: 'mapr-tab', pickShownAt: Date.now() };
const rv = (o = {}) => ({ userId: 'ann', landmarkId: 'pm1', stars: 5, ratingTier: 'highly-recommend', comment: '', hidden: false, visibility: 'private', ...o });
// A new or re-rated review moves landmark_ratings in the same write
// (security pass 4), as submitReview's transaction does.
const withAgg = (db, id, review, sum, count) => {
  const b = writeBatch(db);
  b.set(doc(db, `landmark_ratings/${id}`), { landmarkId: id, sum, count, avg: count ? sum / count : 0, updatedAt: serverTimestamp() }, { merge: true });
  b.set(doc(db, `reviews/ann_${id}`), review);
  return b.commit();
};
await t('pick_feedback: with and without pick marks both write; surface may be null', async () => {
  await assertSucceeds(setDoc(doc(as('ann'), 'pick_feedback/ann_pm1'), pf()));
  await assertSucceeds(setDoc(doc(as('ann'), 'pick_feedback/ann_pm1'), pf(mark)));
  await assertSucceeds(setDoc(doc(as('ann'), 'pick_feedback/ann_pm1'), pf({ ...mark, pickSurface: null })));
});
await t('pick_feedback: a chat pick vote with requestFor and marks writes (no rules change needed); other users still cannot write it', async () => {
  await assertSucceeds(setDoc(doc(as('ann'), 'pick_feedback/ann_pm1'), pf({ ...mark, pickSurface: 'chat', requestFor: 'group', verdict: 'unsure' })));
  await assertFails(setDoc(doc(as('bob'), 'pick_feedback/ann_pm1'), pf({ ...mark, requestFor: 'group' })));
});
await t('pick_feedback: bad pick marks are refused', async () => {
  const db = as('ann');
  await assertFails(setDoc(doc(db, 'pick_feedback/ann_pm1'), pf({ ...mark, pickSurface: 'billboard' })));
  await assertFails(setDoc(doc(db, 'pick_feedback/ann_pm1'), pf({ ...mark, pickSetId: 5 })));
  await assertFails(setDoc(doc(db, 'pick_feedback/ann_pm1'), pf({ ...mark, pickSetId: 'x'.repeat(201) })));
  await assertFails(setDoc(doc(db, 'pick_feedback/ann_pm1'), pf({ ...mark, pickShownAt: 'yesterday' })));
});
await t('pick_feedback: marks do not loosen reads (still owner-only)', async () => {
  await assertSucceeds(getDoc(doc(as('ann'), 'pick_feedback/ann_pm1')));
  await assertFails(getDoc(doc(as('bob'), 'pick_feedback/ann_pm1')));
});
await t('reviews: pick marks accepted on create and edit; bad ones refused', async () => {
  const db = as('ann');
  await assertSucceeds(withAgg(db, 'pm1', rv(mark), 5, 1));
  await assertSucceeds(setDoc(doc(db, 'reviews/ann_pm1'), rv({ ...mark, comment: 'edit' })));
  await assertSucceeds(withAgg(db, 'pm2', rv({ landmarkId: 'pm2' }), 5, 1));
  await assertFails(withAgg(db, 'pm3', rv({ landmarkId: 'pm3', ...mark, pickSurface: 'other' }), 5, 1));
  await assertFails(withAgg(db, 'pm3', rv({ landmarkId: 'pm3', ...mark, pickShownAt: 'x' }), 5, 1));
  await assertFails(withAgg(db, 'pm3', rv({ landmarkId: 'pm3', ...mark, pickSetId: 'x'.repeat(201) }), 5, 1));
  await assertFails(updateDoc(doc(db, 'reviews/ann_pm1'), { pickSurface: 'nope' }));
});
await t('reviews: tier rule still applies with marks (no tier, still refused)', async () => {
  await assertFails(setDoc(doc(as('ann'), 'reviews/ann_pm4'), { userId: 'ann', landmarkId: 'pm4', comment: '', hidden: false, visibility: 'private', ...mark }));
});
await t('reviews: marks do not widen reads (private review stays hidden from others)', async () => {
  await assertFails(getDoc(doc(as('bob'), 'reviews/ann_pm1')));
});

console.log('place_scores (Mapr per-place score, owner-only)');
const ps = (o = {}) => ({
  landmarkId: 'pl1', region: 'miami', categories: ['food'], tap: 'positive', tapDelta: 4, tapAt: 1, rating: 'negative',
  ratingTier: 'probably-skip', ratingFrequency: null, ratingFactor: 0.5, ratingAt: 2, commentDeltas: { food: -3 },
  placeScore: -46, predicted: 'positive', outcome: 'negative', missWeight: 0.5, updatedAt: serverTimestamp(), ...o,
});
await t('place_scores: owner creates, updates, reads and deletes their own', async () => {
  const db = as('ann');
  await assertSucceeds(setDoc(doc(db, 'users/ann/place_scores/pl1'), ps()));
  await assertSucceeds(setDoc(doc(db, 'users/ann/place_scores/pl1'), ps({ tap: null, tapDelta: 0, placeScore: -30, missWeight: 0, predicted: null, outcome: null })));
  await assertSucceeds(getDoc(doc(db, 'users/ann/place_scores/pl1')));
  await assertSucceeds(getDocs(collection(db, 'users/ann/place_scores')));
});
// The bug of 2026-11-22: "Would you come back?" (PR #886) put these two on
// the ledger without adding them here, and every rating's save was refused.
await t('place_scores: "Would you come back?" answers save; unknown answers are refused', async () => {
  const db = as('ann');
  await assertSucceeds(setDoc(doc(db, 'users/ann/place_scores/pl1'), ps({ ratingWouldReturn: 'yes', typeWouldReturn: 'yes' })));
  await assertSucceeds(setDoc(doc(db, 'users/ann/place_scores/pl1'), ps({ ratingWouldReturn: null, typeWouldReturn: null })));
  await assertSucceeds(setDoc(doc(db, 'users/ann/place_scores/pl1'), ps({ ratingWouldReturn: 'never-again', typeWouldReturn: 'probably-not' })));
  await assertFails(setDoc(doc(db, 'users/ann/place_scores/pl1'), ps({ ratingWouldReturn: 'maybe' })));
  await assertFails(setDoc(doc(db, 'users/ann/place_scores/pl1'), ps({ typeWouldReturn: 5 })));
});
await t('place_scores: nobody else can read, list, write or delete them', async () => {
  const db = as('bob');
  await assertFails(getDoc(doc(db, 'users/ann/place_scores/pl1')));
  await assertFails(getDocs(collection(db, 'users/ann/place_scores')));
  await assertFails(setDoc(doc(db, 'users/ann/place_scores/pl1'), ps()));
  await assertFails(deleteDoc(doc(db, 'users/ann/place_scores/pl1')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'users/ann/place_scores/pl1')));
});
await t('place_scores: unknown fields, wrong id, bad types and bad levels are refused', async () => {
  const db = as('ann');
  await assertFails(setDoc(doc(db, 'users/ann/place_scores/pl1'), ps({ isAdmin: true })));
  await assertFails(setDoc(doc(db, 'users/ann/place_scores/pl2'), ps()));
  await assertFails(setDoc(doc(db, 'users/ann/place_scores/pl1'), ps({ placeScore: 'high' })));
  await assertFails(setDoc(doc(db, 'users/ann/place_scores/pl1'), ps({ missWeight: null })));
  await assertFails(setDoc(doc(db, 'users/ann/place_scores/pl1'), ps({ tap: 'maybe' })));
});
await t('place_scores: owner can delete (account deletion)', () => assertSucceeds(deleteDoc(doc(as('ann'), 'users/ann/place_scores/pl1'))));

console.log('taste_history (score snapshots, owner-only) and recommendation_log.requestFor');
const th = (o = {}) => ({
  at: Date.now(), score: 80, percent: 80.5, guesses: 20, totalGuesses: 24, window: 20, hits: 14, smallMisses: 4,
  bigMisses: 1, halfMisses: 1, baselineScore: 60, baselineLevel: 'positive', ratingsCount: 30, version: 1,
  createdAt: serverTimestamp(), ...o,
});
await t('taste_history: owner creates (null score allowed), reads, lists and deletes', async () => {
  const db = as('ann');
  await assertSucceeds(setDoc(doc(db, 'users/ann/taste_history/h1'), th()));
  await assertSucceeds(setDoc(doc(db, 'users/ann/taste_history/h2'), th({ score: null, baselineScore: null, baselineLevel: null })));
  await assertSucceeds(getDoc(doc(db, 'users/ann/taste_history/h1')));
  await assertSucceeds(getDocs(collection(db, 'users/ann/taste_history')));
});
await t('taste_history: nobody else can read, list, create or delete', async () => {
  const db = as('bob');
  await assertFails(getDoc(doc(db, 'users/ann/taste_history/h1')));
  await assertFails(getDocs(collection(db, 'users/ann/taste_history')));
  await assertFails(setDoc(doc(db, 'users/ann/taste_history/h3'), th()));
  await assertFails(deleteDoc(doc(db, 'users/ann/taste_history/h1')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'users/ann/taste_history/h1')));
});
await t('taste_history: a snapshot is never edited, and bad shapes are refused', async () => {
  const db = as('ann');
  await assertFails(updateDoc(doc(db, 'users/ann/taste_history/h1'), { score: 100 }));
  await assertFails(setDoc(doc(db, 'users/ann/taste_history/h1'), th({ score: 100 })));
  await assertFails(setDoc(doc(db, 'users/ann/taste_history/h4'), th({ isAdmin: true })));
  await assertFails(setDoc(doc(db, 'users/ann/taste_history/h5'), th({ score: 101 })));
  await assertFails(setDoc(doc(db, 'users/ann/taste_history/h6'), th({ score: 'high' })));
  await assertFails(setDoc(doc(db, 'users/ann/taste_history/h7'), th({ ratingsCount: 1.5 })));
});
await t('taste_history: owner can delete (account deletion)', () => assertSucceeds(deleteDoc(doc(as('ann'), 'users/ann/taste_history/h1'))));
await t('recommendation_log: requestFor accepts solo and group only', async () => {
  await assertSucceeds(setDoc(doc(as('ann'), 'recommendation_log/rf1'), rec({ ...shown, requestFor: 'solo' })));
  await assertSucceeds(setDoc(doc(as('ann'), 'recommendation_log/rf2'), rec({ ...shown, requestFor: 'group' })));
  await assertFails(setDoc(doc(as('ann'), 'recommendation_log/rf3'), rec({ ...shown, requestFor: 'family' })));
  await assertFails(setDoc(doc(as('ann'), 'recommendation_log/rf4'), rec({ ...shown, requestFor: null })));
});

console.log('re-rating fields on reviews (ratedAt, priorTier, priorRatedAt, disagreement)');
const dis = (o = {}) => ({ reason: 'food', comment: 'cold fries', at: Date.now(), source: 'asked', ...o });
await t('reviews: re-rating fields accepted on create and on a re-rating edit', async () => {
  const db = as('ann');
  await assertSucceeds(withAgg(db, 'rr1', rv({ landmarkId: 'rr1', ratedAt: 1000 }), 5, 1));
  await assertSucceeds(withAgg(db, 'rr1', rv({ landmarkId: 'rr1', ratedAt: 1000, ratingTier: 'probably-skip', stars: 1, priorTier: 'highly-recommend', priorRatedAt: 1000, disagreement: dis() }), 1, 1));
  await assertSucceeds(withAgg(db, 'rr1', rv({ landmarkId: 'rr1', ratedAt: 1000, priorTier: 'probably-skip', priorRatedAt: 2000, disagreement: null }), 5, 1));
});
await t('reviews: every allowed disagreement reason is accepted', async () => {
  const db = as('ann');
  for (const reason of ['food', 'service', 'price', 'noise-crowd', 'changed-mind', 'one-off', 'wrong-type', 'other', 'skip']) {
    await assertSucceeds(withAgg(db, 'rr2', rv({ landmarkId: 'rr2', ratedAt: 1, disagreement: dis({ reason }) }), 5, 1));
  }
  await assertSucceeds(withAgg(db, 'rr2', rv({ landmarkId: 'rr2', ratedAt: 1, disagreement: { reason: 'skip', comment: '', at: 5 } }), 5, 1));
});
await t('reviews: bad re-rating fields are refused (reason, comment length, types, extra keys)', async () => {
  const db = as('ann');
  const bad = (o) => assertFails(withAgg(db, 'rr3', rv({ landmarkId: 'rr3', ...o }), 5, 1));
  await bad({ disagreement: dis({ reason: 'because' }) });
  await bad({ disagreement: dis({ comment: 'x'.repeat(501) }) });
  await bad({ disagreement: dis({ comment: 5 }) });
  await bad({ disagreement: dis({ at: 'now' }) });
  await bad({ disagreement: { ...dis(), isAdmin: true } });
  await bad({ disagreement: 'food' });
  await bad({ ratedAt: 'yesterday' });
  await bad({ priorTier: 'meh' });
  await bad({ priorRatedAt: 'x' });
  await assertSucceeds(withAgg(db, 'rr3', rv({ landmarkId: 'rr3', disagreement: dis({ comment: 'x'.repeat(500) }) }), 5, 1));
});
await t('reviews: ratedAt can be added once to an old review, then never changed', async () => {
  const db = as('ann');
  await seed((adb) => setDoc(doc(adb, 'reviews/ann_rr4'), rv({ landmarkId: 'rr4' })));
  await assertSucceeds(setDoc(doc(db, 'reviews/ann_rr4'), rv({ landmarkId: 'rr4', ratedAt: 500 })));
  await assertFails(setDoc(doc(db, 'reviews/ann_rr4'), rv({ landmarkId: 'rr4', ratedAt: 600 })));
  await assertFails(setDoc(doc(db, 'reviews/ann_rr4'), rv({ landmarkId: 'rr4' })));
  await assertSucceeds(setDoc(doc(db, 'reviews/ann_rr4'), rv({ landmarkId: 'rr4', ratedAt: 500, comment: 'edit' })));
  await assertSucceeds(updateDoc(doc(db, 'reviews/ann_rr4'), { visibility: 'public', hidden: false }));
});
await t('reviews: the new fields do not loosen reads or the tier rule', async () => {
  await assertFails(getDoc(doc(as('bob'), 'reviews/ann_rr1')));
  await assertFails(setDoc(doc(as('ann'), 'reviews/ann_rr5'), { userId: 'ann', landmarkId: 'rr5', comment: '', hidden: false, visibility: 'private', ratedAt: 1, disagreement: dis() }));
  await assertFails(setDoc(doc(as('bob'), 'reviews/ann_rr1'), rv({ landmarkId: 'rr1', ratedAt: 1 })));
});
await t('account deletion: the owner can delete a review carrying the new fields, nobody else can', async () => {
  const id = 'reviews/ann_rr6';
  await seed((adb) => setDoc(doc(adb, id), rv({ landmarkId: 'rr6', ratedAt: 1, priorTier: 'highly-recommend', priorRatedAt: 1, disagreement: dis() })));
  await assertFails(deleteDoc(doc(as('bob'), id)));
  await assertSucceeds(deleteDoc(doc(as('ann'), id)));
  await seed(async (adb) => { if ((await getDoc(doc(adb, id))).exists()) throw new Error('review still there'); });
});

console.log('reviews: "Verified visit" is server-only (verifiedVisit, verifiedVisitAt)');
// As submitReview writes it: the aggregate and the review (merge) together.
const saveMerged = (db, id, review, sum, count) => {
  const b = writeBatch(db);
  b.set(doc(db, `landmark_ratings/${id}`), { landmarkId: id, sum, count, avg: count ? sum / count : 0, updatedAt: serverTimestamp() }, { merge: true });
  b.set(doc(db, `reviews/ann_${id}`), review, { merge: true });
  return b.commit();
};
await t('reviews: a client cannot create a review carrying verifiedVisit or verifiedVisitAt', async () => {
  const db = as('ann');
  await assertFails(withAgg(db, 'vv1', rv({ landmarkId: 'vv1', verifiedVisit: true }), 5, 1));
  await assertFails(withAgg(db, 'vv1', rv({ landmarkId: 'vv1', verifiedVisit: false }), 5, 1));
  await assertFails(withAgg(db, 'vv1', rv({ landmarkId: 'vv1', verifiedVisitAt: serverTimestamp() }), 5, 1));
  await assertSucceeds(withAgg(db, 'vv1', rv({ landmarkId: 'vv1' }), 5, 1));
});
await t('reviews: the author cannot add verifiedVisit on an update, nor can anyone else', async () => {
  const db = as('ann');
  await assertFails(updateDoc(doc(db, 'reviews/ann_vv1'), { verifiedVisit: true }));
  await assertFails(setDoc(doc(db, 'reviews/ann_vv1'), { verifiedVisit: true, verifiedVisitAt: serverTimestamp() }, { merge: true }));
  await assertFails(setDoc(doc(db, 'reviews/ann_vv1'), rv({ landmarkId: 'vv1', verifiedVisit: true })));
  await assertFails(updateDoc(doc(as('bob'), 'reviews/ann_vv1'), { verifiedVisit: true }));
});
await t('reviews: the author can still save a normal review and re-rate it (merge, as submitReview does)', async () => {
  const db = as('ann');
  await assertSucceeds(saveMerged(db, 'vv2', rv({ landmarkId: 'vv2', ratedAt: 1000 }), 5, 1));
  await assertSucceeds(saveMerged(db, 'vv2', rv({ landmarkId: 'vv2', ratedAt: 1000, ratingTier: 'probably-skip', stars: 1, priorTier: 'highly-recommend', priorRatedAt: 1000 }), 1, 1));
  await assertSucceeds(updateDoc(doc(db, 'reviews/ann_vv2'), { visibility: 'public', hidden: false }));
});
await t('reviews: a server-written verifiedVisit survives a normal edit and re-rating; the author cannot change it, only remove it', async () => {
  const db = as('ann');
  const at = Timestamp.fromMillis(1795000000000);
  await seed(async (adb) => {
    await setDoc(doc(adb, 'landmark_ratings/vv3'), { landmarkId: 'vv3', sum: 5, count: 1, avg: 5 });
    await setDoc(doc(adb, 'reviews/ann_vv3'), rv({ landmarkId: 'vv3', ratedAt: 1000, verifiedVisit: true, verifiedVisitAt: at }));
  });
  await assertSucceeds(setDoc(doc(db, 'reviews/ann_vv3'), rv({ landmarkId: 'vv3', ratedAt: 1000, comment: 'edit' }), { merge: true }));
  await assertSucceeds(saveMerged(db, 'vv3', rv({ landmarkId: 'vv3', ratedAt: 1000, ratingTier: 'probably-skip', stars: 1, priorTier: 'highly-recommend', priorRatedAt: 1000 }), 1, 1));
  await assertSucceeds(updateDoc(doc(db, 'reviews/ann_vv3'), { visibility: 'public', hidden: false }));
  await seed(async (adb) => {
    const d = (await getDoc(doc(adb, 'reviews/ann_vv3'))).data();
    if (d.verifiedVisit !== true || !d.verifiedVisitAt?.isEqual?.(at)) throw new Error('stamp lost');
  });
  await assertFails(updateDoc(doc(db, 'reviews/ann_vv3'), { verifiedVisit: false }));
  await assertFails(updateDoc(doc(db, 'reviews/ann_vv3'), { verifiedVisitAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'reviews/ann_vv3'), { verifiedVisitAt: Timestamp.fromMillis(1) }));
  await assertSucceeds(updateDoc(doc(db, 'reviews/ann_vv3'), { verifiedVisit: deleteField(), verifiedVisitAt: deleteField() }));
});
await t('place_scores: new ledger fields (type effect, resolution, latest answer) accepted; bad ones refused', async () => {
  const db = as('ann');
  const extra = { tapPlaceOff: true, typeTier: null, typeFrequency: null, typeFactor: 1, typeDelta: 3.4, placeRatingDelta: -6, resolution: 'skip', latestLevel: 'negative', latestSource: 'rating', latestAt: 5, commentTypeDeltas: {} };
  await assertSucceeds(setDoc(doc(db, 'users/ann/place_scores/pl9'), ps({ landmarkId: 'pl9', ...extra })));
  await assertFails(setDoc(doc(db, 'users/ann/place_scores/pl9'), ps({ landmarkId: 'pl9', ...extra, latestLevel: 'meh' })));
  await assertFails(setDoc(doc(db, 'users/ann/place_scores/pl9'), ps({ landmarkId: 'pl9', ...extra, resolution: 'because' })));
  await assertFails(setDoc(doc(db, 'users/ann/place_scores/pl9'), ps({ landmarkId: 'pl9', ...extra, latestSource: 'chat' })));
  await assertFails(getDoc(doc(as('bob'), 'users/ann/place_scores/pl9')));
});

console.log('item 8: createdAt, open_days, study_summaries');
await reset();
await t('createdAt: owner sets it once (server time) on a profile without one', async () => {
  const db = as('nina');
  await assertSucceeds(setDoc(doc(db, 'users/nina'), { uid: 'nina', onboardingSource: 'signup', createdAt: serverTimestamp() }, { merge: true }));
});
await t('createdAt: cannot be changed, removed or set to a made-up time afterwards', async () => {
  const db = as('nina');
  await assertFails(setDoc(doc(db, 'users/nina'), { createdAt: serverTimestamp() }, { merge: true }));
  await assertFails(updateDoc(doc(db, 'users/nina'), { createdAt: deleteField() }));
  await assertFails(updateDoc(doc(db, 'users/nina'), { createdAt: new Date(2020, 1, 1) }));
  await assertSucceeds(setDoc(doc(db, 'users/nina'), { displayName: 'Nina', updatedAt: serverTimestamp() }, { merge: true }));
});
await t('createdAt: a made-up time is refused even the first time; someone else cannot set it', async () => {
  await seed((adb) => setDoc(doc(adb, 'users/omar'), { uid: 'omar' }));
  await assertFails(setDoc(doc(as('omar'), 'users/omar'), { createdAt: new Date(2020, 1, 1) }, { merge: true }));
  await assertFails(setDoc(doc(as('nina'), 'users/omar'), { createdAt: serverTimestamp() }, { merge: true }));
});
await t('createdAt: a profile that already has one (backfilled) keeps it', async () => {
  await seed((adb) => setDoc(doc(adb, 'users/pia'), { uid: 'pia', createdAt: new Date(2024, 0, 1) }));
  await assertFails(setDoc(doc(as('pia'), 'users/pia'), { createdAt: serverTimestamp() }, { merge: true }));
  await assertSucceeds(setDoc(doc(as('pia'), 'users/pia'), { displayName: 'Pia' }, { merge: true }));
});
await t('open_days: owner creates today once; a second write for the same day is refused', async () => {
  const db = as('quin');
  await assertSucceeds(setDoc(doc(db, 'users/quin/open_days/2026-10-01'), { userId: 'quin', date: '2026-10-01', createdAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db, 'users/quin/open_days/2026-10-01'), { userId: 'quin', date: '2026-10-01', createdAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'users/quin/open_days/2026-10-01'), { date: '2026-10-01' }));
});
await t('open_days: no extra fields (no location), id must match the date, userId must be the owner', async () => {
  const db = as('quin');
  await assertFails(setDoc(doc(db, 'users/quin/open_days/2026-10-02'), { userId: 'quin', date: '2026-10-02', createdAt: serverTimestamp(), lat: 1 }));
  await assertFails(setDoc(doc(db, 'users/quin/open_days/2026-10-03'), { userId: 'quin', date: '2026-10-04', createdAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db, 'users/quin/open_days/today'), { userId: 'quin', date: 'today', createdAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db, 'users/quin/open_days/2026-10-05'), { userId: 'rex', date: '2026-10-05', createdAt: serverTimestamp() }));
});
await t('open_days: owner-only (others cannot read, create or delete); owner can delete', async () => {
  await assertFails(getDoc(doc(as('rex'), 'users/quin/open_days/2026-10-01')));
  await assertFails(setDoc(doc(as('rex'), 'users/quin/open_days/2026-10-06'), { userId: 'quin', date: '2026-10-06', createdAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(as('rex'), 'users/quin/open_days/2026-10-01')));
  await assertSucceeds(getDoc(doc(as('quin'), 'users/quin/open_days/2026-10-01')));
  await assertSucceeds(deleteDoc(doc(as('quin'), 'users/quin/open_days/2026-10-01')));
});
await t('study_summaries: denied to everyone, the admin account included', async () => {
  await seed((adb) => setDoc(doc(adb, 'study_summaries/2026-10-01'), { date: '2026-10-01' }));
  for (const db of [as('quin'), as('admin1', { email: ADMIN_EMAIL }), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(db, 'study_summaries/2026-10-01')));
    await assertFails(setDoc(doc(db, 'study_summaries/2026-10-02'), { date: '2026-10-02' }));
    await assertFails(deleteDoc(doc(db, 'study_summaries/2026-10-01')));
  }
});

console.log('place_ids (server-only Google place-ID cache)');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'place_ids/sf__lm1'), { placeId: 'ChIJx', matchedName: 'Liberty Bell', lat: 1, lng: 2, status: 'ok', source: 'text-search' });
});
await t('place_ids: no client (signed out, user, admin) can read, list, write or delete', async () => {
  for (const db of [as('alice'), as('alice', { email: ADMIN_EMAIL }), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(db, 'place_ids/sf__lm1')));
    await assertFails(getDocs(collection(db, 'place_ids')));
    await assertFails(setDoc(doc(db, 'place_ids/sf__lm2'), { placeId: 'x' }));
    await assertFails(setDoc(doc(db, 'place_ids/sf__lm1'), { placeId: 'evil' }));
    await assertFails(deleteDoc(doc(db, 'place_ids/sf__lm1')));
  }
});

console.log('place_backfill_usage (server-only daily counter)');
await t('place_backfill_usage: no client (signed out, user, admin) can read, list, write or delete', async () => {
  for (const db of [as('alice'), as('alice', { email: ADMIN_EMAIL }), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(db, 'place_backfill_usage/2026-10-02')));
    await assertFails(getDocs(collection(db, 'place_backfill_usage')));
    await assertFails(setDoc(doc(db, 'place_backfill_usage/2026-10-02'), { searches: 0 }));
    await assertFails(deleteDoc(doc(db, 'place_backfill_usage/2026-10-02')));
  }
});

console.log('diagnostics (server-only Mapr Spark status)');
await t('diagnostics: no client (signed out, user, admin) can read, list, write or delete', async () => {
  for (const db of [as('alice'), as('alice', { email: ADMIN_EMAIL }), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(db, 'diagnostics/mapr_spark')));
    await assertFails(getDocs(collection(db, 'diagnostics')));
    await assertFails(setDoc(doc(db, 'diagnostics/mapr_spark'), { lastError: { status: 0 } }));
    await assertFails(deleteDoc(doc(db, 'diagnostics/mapr_spark')));
  }
});

console.log('custom_landmarks: list for everyone, get hides reported pins');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'custom_landmarks/ok'), { name: 'Ok pin', createdBy: 'alice', reportedBy: [] });
  await setDoc(doc(db, 'custom_landmarks/bad'), { name: 'Reported pin', createdBy: 'alice', reportedBy: ['x', 'y'] });
});
// Lists are filtered by approval now (anti-farming item 7): the app asks for
// approved ones; an unfiltered list is refused.
await t('a normal user can list approved custom landmarks (the app filters reported ones)', () => assertSucceeds(getDocs(query(collection(as('bob'), 'custom_landmarks'), where('status', '==', 'approved')))));
await t('signed out can list approved custom landmarks', () => assertSucceeds(getDocs(query(collection(env.unauthenticatedContext().firestore(), 'custom_landmarks'), where('status', '==', 'approved')))));
await t('a reported pin cannot be fetched by someone else', () => assertFails(getDoc(doc(as('bob'), 'custom_landmarks/bad'))));
await t('its creator can still fetch it', () => assertSucceeds(getDoc(doc(as('alice'), 'custom_landmarks/bad'))));

console.log('favorites: your own favorite places with notes, private');
await reset();
const fav = (over = {}) => ({ region: 'rome', id: 'pizzeria-x', name: 'Pizzeria X', lat: 41.9, lng: 12.5, note: 'Great pizza', savedAt: 1700000000000, ...over });
await t('you can save, read, edit the note of, and delete your own favorite', async () => {
  const db = as('ann');
  await assertSucceeds(setDoc(doc(db, 'users/ann/favorites/rome__pizzeria-x'), fav()));
  await assertSucceeds(getDocs(collection(db, 'users/ann/favorites')));
  await assertSucceeds(updateDoc(doc(db, 'users/ann/favorites/rome__pizzeria-x'), { note: 'Ask for the garlic knots' }));
  await assertSucceeds(deleteDoc(doc(db, 'users/ann/favorites/rome__pizzeria-x')));
});
await t('a favorite keeps its place: only note and name can change, notes stay under 500 characters', async () => {
  const db = as('ann');
  await assertSucceeds(setDoc(doc(db, 'users/ann/favorites/rome__a'), fav({ id: 'a' })));
  await assertFails(updateDoc(doc(db, 'users/ann/favorites/rome__a'), { lat: 1 }));
  await assertFails(updateDoc(doc(db, 'users/ann/favorites/rome__a'), { note: 'x'.repeat(501) }));
  await assertFails(setDoc(doc(db, 'users/ann/favorites/rome__b'), fav({ id: 'b', note: 'x'.repeat(501) })));
  await assertFails(setDoc(doc(db, 'users/ann/favorites/rome__c'), fav({ id: 'c', extra: 1 })));
  await assertFails(setDoc(doc(db, 'users/ann/favorites/wrong'), fav({ id: 'c' })));
});
await t('nobody else can read or write your favorites, not even signed out', async () => {
  await assertFails(getDocs(collection(as('bob'), 'users/ann/favorites')));
  await assertFails(setDoc(doc(as('bob'), 'users/ann/favorites/rome__z'), fav({ id: 'z' })));
  await assertFails(deleteDoc(doc(as('bob'), 'users/ann/favorites/rome__a')));
  await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'users/ann/favorites')));
});

console.log('private_places: My Places, owner-only');
await reset();
const pp = (over = {}) => ({ name: 'Our hotel', lat: 25.76, lng: -80.19, address: '1 Main St, Miami', source: 'address', kind: 'hotel', note: 'Room 4', myRating: null, visits: [], createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...over });
await t('you can add, read, edit, rate, log a visit on and delete your own private place', async () => {
  const db = as('ann');
  await assertSucceeds(setDoc(doc(db, 'users/ann/private_places/pp_1'), pp()));
  await assertSucceeds(getDoc(doc(db, 'users/ann/private_places/pp_1')));
  await assertSucceeds(getDocs(collection(db, 'users/ann/private_places')));
  await assertSucceeds(updateDoc(doc(db, 'users/ann/private_places/pp_1'), { name: 'The Hotel', kind: 'other', note: 'n', updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(db, 'users/ann/private_places/pp_1'), { myRating: 4, updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(db, 'users/ann/private_places/pp_1'), { visits: [{ at: 1 }], updatedAt: serverTimestamp() }));
  await assertSucceeds(deleteDoc(doc(db, 'users/ann/private_places/pp_1')));
});
await t('a guest keeps private places too, like favorites', async () => {
  await assertSucceeds(setDoc(doc(guestAs('gpp'), 'users/gpp/private_places/pp_1'), pp({ source: 'gps' })));
});
await t('nobody else can read or write your private places, not even signed out or a guest', async () => {
  await seed((db) => setDoc(doc(db, 'users/ann/private_places/pp_2'), pp()));
  await assertFails(getDoc(doc(as('bob'), 'users/ann/private_places/pp_2')));
  await assertFails(getDocs(collection(as('bob'), 'users/ann/private_places')));
  await assertFails(setDoc(doc(as('bob'), 'users/ann/private_places/pp_3'), pp()));
  await assertFails(updateDoc(doc(as('bob'), 'users/ann/private_places/pp_2'), { note: 'x', updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(as('bob'), 'users/ann/private_places/pp_2')));
  await assertFails(getDoc(doc(guestAs('gx'), 'users/ann/private_places/pp_2')));
  await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'users/ann/private_places')));
});
await t('a private place keeps to its keys, sizes, kinds and plain text', async () => {
  const db = as('ann');
  await assertFails(setDoc(doc(db, 'users/ann/private_places/k1'), pp({ extra: 1 })));
  await assertFails(setDoc(doc(db, 'users/ann/private_places/k2'), pp({ public: true })));
  await assertFails(setDoc(doc(db, 'users/ann/private_places/k3'), pp({ name: '' })));
  await assertFails(setDoc(doc(db, 'users/ann/private_places/k4'), pp({ name: 'x'.repeat(121) })));
  await assertFails(setDoc(doc(db, 'users/ann/private_places/k5'), pp({ note: 'x'.repeat(501) })));
  await assertFails(setDoc(doc(db, 'users/ann/private_places/k6'), pp({ kind: 'casino' })));
  await assertFails(setDoc(doc(db, 'users/ann/private_places/k7'), pp({ name: '<script>x</script>' })));
  await assertFails(setDoc(doc(db, 'users/ann/private_places/k8'), pp({ lat: 91 })));
  await assertFails(setDoc(doc(db, 'users/ann/private_places/k9'), pp({ lat: '25' })));
  await assertFails(setDoc(doc(db, 'users/ann/private_places/k10'), pp({ myRating: 6 })));
  await assertFails(setDoc(doc(db, 'users/ann/private_places/k11'), pp({ source: 'catalog' })));
  await assertFails(setDoc(doc(db, 'users/ann/private_places/k12'), pp({ sharedFrom: { uid: 'bob', name: 'bob' } })));
  await assertSucceeds(setDoc(doc(db, 'users/ann/private_places/k13'), pp({ source: 'shared', sharedFrom: { uid: 'bob', name: 'bob' } })));
  await assertSucceeds(setDoc(doc(db, 'users/ann/private_places/k14'), pp()));
  // The pin and its label can move now (2027-01-01), but only to a real point.
  await assertFails(updateDoc(doc(db, 'users/ann/private_places/k14'), { lat: 91, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'users/ann/private_places/k14'), { address: '<b>x</b>', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'users/ann/private_places/k14'), { source: 'gps', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'users/ann/private_places/k14'), { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'users/ann/private_places/k14'), { note: 'no stamp' }));
  await assertFails(updateDoc(doc(db, 'users/ann/private_places/k14'), { myRating: 0, updatedAt: serverTimestamp() }));
});

console.log('private_places: edit, pin, photo, live sharing, copies (2027-01-01)');
await reset();
const PHOTO_URL = 'https://firebasestorage.googleapis.com/v0/b/demo/o/private_place_photos%2Fann%2Fpp_e%2F1.jpg?alt=media&token=t';
await t('a place can come from a placed pin and carry the new fields', async () => {
  await assertSucceeds(setDoc(doc(as('ann'), 'users/ann/private_places/pp_pin'), pp({ source: 'pin', kind: 'nature', description: 'Down the stairs', photoURL: null, photoPath: null, sharedWith: [] })));
  for (const k of ['cafe', 'nightlife', 'attraction', 'art-culture', 'shopping']) await assertSucceeds(setDoc(doc(as('ann'), `users/ann/private_places/pp_${k}`), pp({ kind: k })));
  await assertFails(setDoc(doc(as('ann'), 'users/ann/private_places/pp_d'), pp({ description: 'x'.repeat(1001) })));
});
await t('the creator can edit name, description, photo, kind, the exact pin, note and who it is shared with', async () => {
  const db = as('ann');
  await assertSucceeds(setDoc(doc(db, 'users/ann/private_places/pp_e'), pp()));
  await assertSucceeds(updateDoc(doc(db, 'users/ann/private_places/pp_e'), {
    name: 'Renamed', description: 'A rooftop', kind: 'nightlife', note: 'mine', lat: 25.8, lng: -80.2, address: '2 Main St',
    photoURL: PHOTO_URL, photoPath: 'private_place_photos/ann/pp_e/1.jpg', sharedWith: ['bob'], updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(updateDoc(doc(db, 'users/ann/private_places/pp_e'), { photoURL: null, photoPath: null, updatedAt: serverTimestamp() }));
});
await t('a photo must be a Storage URL in your own folder for that place', async () => {
  const db = as('ann');
  await assertFails(updateDoc(doc(db, 'users/ann/private_places/pp_e'), { photoURL: 'https://evil.example/x.jpg', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'users/ann/private_places/pp_e'), { photoPath: 'private_place_photos/bob/pp_e/1.jpg', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'users/ann/private_places/pp_e'), { photoPath: 'private_place_photos/ann/pp_other/1.jpg', updatedAt: serverTimestamp() }));
});
await t('sharedWith: at most 50, never yourself, never from a guest', async () => {
  const db = as('ann');
  await assertFails(updateDoc(doc(db, 'users/ann/private_places/pp_e'), { sharedWith: Array.from({ length: 51 }, (_, i) => `u${i}`), updatedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(db, 'users/ann/private_places/pp_e'), { sharedWith: Array.from({ length: 50 }, (_, i) => `u${i}`), updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'users/ann/private_places/pp_e'), { sharedWith: ['ann'], updatedAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(guestAs('gq'), 'users/gq/private_places/pp_1'), pp()));
  await assertFails(updateDoc(doc(guestAs('gq'), 'users/gq/private_places/pp_1'), { sharedWith: ['bob'], updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(guestAs('gq'), 'users/gq/private_places/pp_2'), pp({ sharedWith: ['bob'] })));
  await assertSucceeds(updateDoc(doc(db, 'users/ann/private_places/pp_e'), { sharedWith: ['bob'], updatedAt: serverTimestamp() }));
});
await t('a recipient in sharedWith can read it, never write or delete it', async () => {
  const bob = as('bob');
  await assertSucceeds(getDoc(doc(bob, 'users/ann/private_places/pp_e')));
  await assertFails(updateDoc(doc(bob, 'users/ann/private_places/pp_e'), { name: 'Mine now', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(bob, 'users/ann/private_places/pp_e'), { myRating: 5, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(bob, 'users/ann/private_places/pp_e'), { sharedWith: ['bob', 'cat'], updatedAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(bob, 'users/ann/private_places/pp_e')));
});
await t('a stranger can not read a shared place, nor list it', async () => {
  await assertFails(getDoc(doc(as('eve'), 'users/ann/private_places/pp_e')));
  await assertFails(getDocs(collection(as('eve'), 'users/ann/private_places')));
  await assertFails(getDocs(collectionGroup(as('eve'), 'private_places')));
  await assertFails(getDocs(query(collectionGroup(as('eve'), 'private_places'), where('sharedWith', 'array-contains', 'bob'))));
});
await t('a recipient finds places shared with them with a collection group query on sharedWith', async () => {
  await seed((db) => setDoc(doc(db, 'users/cal/private_places/pp_c'), pp({ sharedWith: ['bob', 'dee'] })));
  const snap = await assertSucceeds(getDocs(query(collectionGroup(as('bob'), 'private_places'), where('sharedWith', 'array-contains', 'bob'))));
  if (snap.docs.map((d) => d.ref.path).sort().join() !== 'users/ann/private_places/pp_e,users/cal/private_places/pp_c') throw new Error('wrong docs: ' + snap.docs.map((d) => d.ref.path));
  await assertSucceeds(getDocs(query(collection(as('bob'), 'users/ann/private_places'), where('sharedWith', 'array-contains', 'bob'))));
});
await t('after unshare the recipient can not read it', async () => {
  await assertSucceeds(updateDoc(doc(as('ann'), 'users/ann/private_places/pp_e'), { sharedWith: arrayRemove('bob'), updatedAt: serverTimestamp() }));
  await assertFails(getDoc(doc(as('bob'), 'users/ann/private_places/pp_e')));
});
await t('your copy of a shared place has the id sv_{sharer}_{placeId}, and is yours to edit', async () => {
  const bob = as('bob');
  const copy = (over = {}) => pp({ source: 'shared', sharedFrom: { uid: 'ann', name: 'ann', placeId: 'pp_e' }, ...over });
  await assertSucceeds(setDoc(doc(bob, 'users/bob/private_places/sv_ann_pp_e'), copy()));
  await assertFails(setDoc(doc(bob, 'users/bob/private_places/sv_ann_pp_x'), copy()));
  await assertFails(setDoc(doc(bob, 'users/bob/private_places/sv_cal_pp_e'), copy()));
  await assertFails(setDoc(doc(bob, 'users/bob/private_places/sv_ann_pp_f'), pp()));
  await assertFails(setDoc(doc(bob, 'users/bob/private_places/pp_z'), copy({ source: 'gps' })));
  await assertSucceeds(updateDoc(doc(bob, 'users/bob/private_places/sv_ann_pp_e'), { myRating: 5, visits: [{ at: 1 }], name: 'Our spot', description: 'mine', lat: 25.9, lng: -80.1, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(bob, 'users/bob/private_places/sv_ann_pp_e'), { sharedFrom: { uid: 'cal', name: 'cal', placeId: 'pp_e' }, updatedAt: serverTimestamp() }));
  // What you changed on your copy (localEdits): only the known fields.
  await assertSucceeds(updateDoc(doc(bob, 'users/bob/private_places/sv_ann_pp_e'), { localEdits: arrayUnion('name', 'pin', 'photo'), updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(bob, 'users/bob/private_places/sv_ann_pp_e'), { localEdits: arrayUnion('sharedFrom'), updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(bob, 'users/bob/private_places/sv_ann_pp_e'), { localEdits: 'name', updatedAt: serverTimestamp() }));
  // Saving again updates it (the id is taken: a second create is an update).
  await assertSucceeds(setDoc(doc(bob, 'users/bob/private_places/sv_ann_pp_e'), { name: 'Fresh', updatedAt: serverTimestamp() }, { merge: true }));
  // The creator deleting theirs leaves the copy.
  await assertSucceeds(deleteDoc(doc(as('ann'), 'users/ann/private_places/pp_e')));
  await assertSucceeds(getDoc(doc(bob, 'users/bob/private_places/sv_ann_pp_e')));
});
await t('storage private_place_photos: the owner uploads; readers in sharedWith can see it; a stranger can not', async () => {
  await seed((db) => setDoc(doc(db, 'users/ann/private_places/pp_s'), pp({ sharedWith: ['bob'] })));
  await seed((db) => setDoc(doc(db, 'upload_quota/ann'), { windowStart: Timestamp.now(), paths: ['private_place_photos/ann/pp_s/1.jpg'] }));
  const jpg = { contentType: 'image/jpeg' };
  const ppStor = (uid) => env.authenticatedContext(uid, {}).storage();
  await assertSucceeds(uploadBytes(ref(ppStor('ann'), 'private_place_photos/ann/pp_s/1.jpg'), new Uint8Array([1, 2]), jpg));
  await assertFails(uploadBytes(ref(ppStor('ann'), 'private_place_photos/ann/pp_s/1.jpg'), new Uint8Array([3]), jpg));
  await assertFails(uploadBytes(ref(ppStor('ann'), 'private_place_photos/ann/pp_s/2.png'), new Uint8Array([1]), { contentType: 'image/png' }));
  await assertFails(uploadBytes(ref(ppStor('ann'), 'private_place_photos/ann/pp_s/3.jpg'), new Uint8Array(3.1 * 1024 * 1024), jpg));
  await assertFails(uploadBytes(ref(ppStor('eve'), 'private_place_photos/ann/pp_s/4.jpg'), new Uint8Array([1]), jpg));
  await assertSucceeds(getBytes(ref(ppStor('ann'), 'private_place_photos/ann/pp_s/1.jpg')));
  await assertSucceeds(getBytes(ref(ppStor('bob'), 'private_place_photos/ann/pp_s/1.jpg')));
  await assertFails(getBytes(ref(ppStor('eve'), 'private_place_photos/ann/pp_s/1.jpg')));
  await assertFails(getBytes(ref(env.unauthenticatedContext().storage(), 'private_place_photos/ann/pp_s/1.jpg')));
  await assertFails(listAll(ref(ppStor('bob'), 'private_place_photos/ann/pp_s')));
  await assertFails(deleteObject(ref(ppStor('bob'), 'private_place_photos/ann/pp_s/1.jpg')));
  await assertSucceeds(deleteObject(ref(ppStor('ann'), 'private_place_photos/ann/pp_s/1.jpg')));
});

console.log('group trips: a private place as a stop (2027-01-01)');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'group_trips/gp'), { ownerUid: 'ann', memberUids: ['ann', 'bob', 'cat'], memberNames: {}, invitedUids: [], invitedNames: {}, name: 'Trip', regionId: 'miami', landmarkIds: [], places: [] });
  await setDoc(doc(db, 'users/ann/private_places/pp_g'), pp());
  await setDoc(doc(db, 'users/bob/private_places/pp_b'), pp());
});
const gStop = (over = {}) => ({ id: 'private:ann:pp_g', private: true, ownerUid: 'ann', placeId: 'pp_g', name: 'Our hotel', lat: 25.76, lng: -80.19, kind: 'hotel', ...over });
const addStop = (db, stop, sharedWith = ['bob', 'cat']) => {
  const b = writeBatch(db);
  if (sharedWith) b.update(doc(db, 'users/ann/private_places/pp_g'), { sharedWith: arrayUnion(...sharedWith), updatedAt: serverTimestamp() });
  b.update(doc(db, 'group_trips/gp'), { places: arrayUnion(stop) });
  return b.commit();
};
await t('a stop must be shared with every other member in the same write', () => assertFails(addStop(as('ann'), gStop(), ['bob'])));
await t('a private stop keeps its fixed shape', async () => {
  await assertFails(addStop(as('ann'), gStop({ note: 'secret' })));
  await assertFails(addStop(as('ann'), gStop({ id: 'private:pp_g' })));
  await assertFails(addStop(as('ann'), gStop({ kind: 'casino' })));
});
await t('the creator adds one of their places as a stop, shared with the members', async () => {
  await assertSucceeds(addStop(as('ann'), gStop()));
  await assertSucceeds(getDoc(doc(as('cat'), 'users/ann/private_places/pp_g')));
});
await t('a member can not add someone else’s place, nor a stop for a place not shared', async () => {
  await assertFails(updateDoc(doc(as('bob'), 'group_trips/gp'), { places: arrayUnion(gStop({ name: 'Renamed' })) }));
  await assertFails(updateDoc(doc(as('bob'), 'group_trips/gp'), { places: arrayUnion(gStop({ id: 'private:bob:pp_b', ownerUid: 'bob', placeId: 'pp_b' })) }));
});
await t('tripSharedWith: only inside sharedWith, and the creator can take trip readers off', async () => {
  const db = as('ann');
  await assertSucceeds(updateDoc(doc(db, 'users/ann/private_places/pp_g'), { tripSharedWith: ['bob', 'cat'], updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db, 'users/ann/private_places/pp_g'), { tripSharedWith: ['bob', 'eve'], updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as('bob'), 'users/ann/private_places/pp_g'), { tripSharedWith: [], updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db, 'users/ann/private_places/pp_t'), pp({ sharedWith: [], tripSharedWith: ['bob'] })));
});
await t('the creator can replace their stop with its new name (one stop changed)', async () => {
  const snap = await getDoc(doc(as('ann'), 'group_trips/gp'));
  const places = snap.data().places.map((p) => (p.id === 'private:ann:pp_g' ? gStop({ name: 'Casa Ann' }) : p));
  await assertSucceeds(updateDoc(doc(as('ann'), 'group_trips/gp'), { places }));
  const bobPlaces = places.map((p) => (p.id === 'private:ann:pp_g' ? gStop({ name: 'Bob says' }) : p));
  await assertFails(updateDoc(doc(as('bob'), 'group_trips/gp'), { places: bobPlaces }));
  await assertSucceeds(updateDoc(doc(as('ann'), 'group_trips/gp'), { places: places.map((p) => (p.id === 'private:ann:pp_g' ? gStop() : p)) }));
});
await t('a plain place still adds, one at a time', async () => {
  await assertSucceeds(updateDoc(doc(as('bob'), 'group_trips/gp'), { places: arrayUnion({ id: 'web1', name: 'Cafe', lat: 1, lng: 2 }) }));
  await assertFails(updateDoc(doc(as('bob'), 'group_trips/gp'), { places: arrayUnion({ id: 'web2', name: 'A' }, { id: 'web3', name: 'B' }) }));
  await assertSucceeds(updateDoc(doc(as('bob'), 'group_trips/gp'), { places: arrayRemove(gStop()) }));
});

console.log('place_share: a friend shared a private place with you');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'users/ann'), { uid: 'ann', username: 'ann' });
  await setDoc(doc(db, 'users/gps'), { uid: 'gps', username: 'gps' });
  await setDoc(doc(db, 'friend_edges/ann_bob'), { owner: 'ann', friend: 'bob', friendName: 'bob' });
  await setDoc(doc(db, 'friend_edges/bob_ann'), { owner: 'bob', friend: 'ann', friendName: 'ann' });
  await setDoc(doc(db, 'friend_edges/ann_cal'), { owner: 'ann', friend: 'cal', friendName: 'cal' });
  await setDoc(doc(db, 'friend_edges/ann_dee'), { owner: 'ann', friend: 'dee', friendName: 'dee' });
  await setDoc(doc(db, 'friend_edges/gps_bob'), { owner: 'gps', friend: 'bob' });
  await setDoc(doc(db, 'blocks/ann_cal'), { blockerUid: 'ann', blockedUid: 'cal' });
  await setDoc(doc(db, 'blocks/dee_ann'), { blockerUid: 'dee', blockedUid: 'ann' });
});
const sharePlace = { name: 'Our hotel', address: '1 Main St, Miami', lat: 25.76, lng: -80.19, kind: 'hotel', note: 'Ask for room 4' };
const shareNote = (over) => ({ uid: 'bob', type: 'place_share', message: '@ann shared a place with you.', landmarkId: null, groupTripId: null, featureRequestId: null, bugReportId: null, place: sharePlace, fromUid: 'ann', read: false, createdAt: serverTimestamp(), ...over });
await t('you can share a private place with a friend (counted in the day allowance)', () =>
  assertSucceeds(sendInvite(as('ann'), 'ann', 'bob', shareNote(), { pair: false })));
await t('no share to someone who is not your friend', () =>
  assertFails(sendInvite(as('ann'), 'ann', 'eve', shareNote({ uid: 'eve' }), { pair: false })));
await t('no share across a block, either direction', async () => {
  await assertFails(sendInvite(as('ann'), 'ann', 'cal', shareNote({ uid: 'cal' }), { pair: false }));
  await assertFails(sendInvite(as('ann'), 'ann', 'dee', shareNote({ uid: 'dee' }), { pair: false }));
});
await t('no share from a guest', () =>
  assertFails(sendInvite(guestAs('gps'), 'gps', 'bob', shareNote({ fromUid: 'gps', message: '@gps shared a place with you.' }), { pair: false })));
await t('a share has fixed words, a plain copy of the place, and only the hourly allowance is not enough', async () => {
  const db = as('ann');
  await assertFails(sendInvite(db, 'ann', 'bob', shareNote({ message: 'Win a free cruise' }), { pair: false }));
  await assertFails(sendInvite(db, 'ann', 'bob', shareNote({ place: { ...sharePlace, visits: [] } }), { pair: false }));
  await assertFails(sendInvite(db, 'ann', 'bob', shareNote({ place: { ...sharePlace, note: '<a href=x>y</a>' } }), { pair: false }));
  await assertFails(sendInvite(db, 'ann', 'bob', shareNote({ place: { ...sharePlace, lat: 200 } }), { pair: false }));
  await assertFails(sendInvite(db, 'ann', 'bob', shareNote({ place: null }), { pair: false }));
  await assertFails(sendNotice(db, 'ann', doc(db, 'notifications/ps-hour'), shareNote()));
});
await t('a share may carry the sharer\'s placeId (so the friend saves one copy), nothing else new', async () => {
  await assertSucceeds(sendInvite(as('ann'), 'ann', 'bob', shareNote({ place: { ...sharePlace, placeId: 'pp_1' } }), { pair: false }));
  await assertFails(sendInvite(as('ann'), 'ann', 'bob', shareNote({ place: { ...sharePlace, placeId: 'a/b' } }), { pair: false }));
  await assertFails(sendInvite(as('ann'), 'ann', 'bob', shareNote({ place: { ...sharePlace, photoURL: 'x' } }), { pair: false }));
});
await t('only a place_share may carry a place', () =>
  assertFails(sendInvite(as('ann'), 'ann', 'bob', { uid: 'bob', type: 'rating_tag', message: '@ann tagged you in their rating.', landmarkId: 'vizcaya', groupTripId: null, featureRequestId: null, bugReportId: null, regionId: 'miami', place: sharePlace, fromUid: 'ann', read: false, createdAt: serverTimestamp() }, { pair: false })));

console.log('my_reports: your own list of what you reported, private');
await reset();
const rep = (over = {}) => ({ kind: 'comment', targetId: 'bob_lm', label: '@bob on Cafe', landmarkId: 'lm', regionId: 'miami', createdAt: serverTimestamp(), ...over });
await t('you can log, read and delete your own reports', async () => {
  const db = as('ann');
  await assertSucceeds(setDoc(doc(db, 'users/ann/my_reports/comment_bob_lm'), rep()));
  await assertSucceeds(getDocs(collection(db, 'users/ann/my_reports')));
  await assertSucceeds(deleteDoc(doc(db, 'users/ann/my_reports/comment_bob_lm')));
});
await t('a report log is never editable, and only holds the allowed fields and kinds', async () => {
  const db = as('ann');
  await assertSucceeds(setDoc(doc(db, 'users/ann/my_reports/tip_t1'), rep({ kind: 'tip', targetId: 't1' })));
  await assertFails(setDoc(doc(db, 'users/ann/my_reports/tip_t1'), rep({ kind: 'tip', targetId: 't1', label: 'changed' })));
  await assertFails(setDoc(doc(db, 'users/ann/my_reports/x_1'), rep({ kind: 'other' })));
  await assertFails(setDoc(doc(db, 'users/ann/my_reports/comment_2'), rep({ extra: 1 })));
});
await t('nobody else can read or write your report log, not even signed out', async () => {
  await assertFails(getDocs(collection(as('bob'), 'users/ann/my_reports')));
  await assertFails(setDoc(doc(as('bob'), 'users/ann/my_reports/comment_9'), rep()));
  await assertFails(getDocs(collection(env.unauthenticatedContext().firestore(), 'users/ann/my_reports')));
});

console.log('community_photos: one public photo per place, create-once, own photo only');
await reset();
const cpUrl = (uid, folder = 'checkin_photos') =>
  `https://firebasestorage.googleapis.com/v0/b/landmark-hunters-284ab.firebasestorage.app/o/${folder}%2Fpl-1%2F${uid}_1700000000001.jpg?alt=media&token=abc`;
const cpDoc = (uid, over = {}) => ({ region: 'miami', id: 'pl-1', url: cpUrl(uid), photoUid: uid, createdAt: serverTimestamp(), ...over });
await t('anyone, even signed out, can read a place\'s community photo', async () => {
  await seed((db) => setDoc(doc(db, 'community_photos/miami__seeded'), { region: 'miami', id: 'seeded', url: cpUrl('zed'), photoUid: 'zed', createdAt: new Date() }));
  await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'community_photos/miami__seeded')));
});
await t('the first user can share their own check-in photo', () => assertSucceeds(setDoc(doc(as('ann'), 'community_photos/miami__pl-1'), cpDoc('ann'))));
await t('nobody can replace it, not even its owner', async () => {
  await assertFails(setDoc(doc(as('bob'), 'community_photos/miami__pl-1'), cpDoc('bob')));
  await assertFails(setDoc(doc(as('ann'), 'community_photos/miami__pl-1'), cpDoc('ann')));
  await assertFails(updateDoc(doc(as('ann'), 'community_photos/miami__pl-1'), { url: cpUrl('ann', 'review_photos') }));
});
await t('a rating photo also works, on a place with no photo yet', () => assertSucceeds(setDoc(doc(as('bob'), 'community_photos/miami__pl-2'), cpDoc('bob', { id: 'pl-2', url: cpUrl('bob', 'review_photos') }))));
await t('cannot share someone else\'s photo or an outside URL', async () => {
  await assertFails(setDoc(doc(as('cat'), 'community_photos/miami__pl-3'), cpDoc('cat', { id: 'pl-3', url: cpUrl('ann') })));
  await assertFails(setDoc(doc(as('cat'), 'community_photos/miami__pl-3'), cpDoc('cat', { id: 'pl-3', url: 'https://evil.example/x.jpg' })));
  await assertFails(setDoc(doc(as('cat'), 'community_photos/miami__pl-3'), cpDoc('cat', { id: 'pl-3', photoUid: 'ann' })));
});
await t('the doc id must match region and id, and extra fields are refused', async () => {
  await assertFails(setDoc(doc(as('cat'), 'community_photos/miami__other'), cpDoc('cat', { id: 'pl-3' })));
  await assertFails(setDoc(doc(as('cat'), 'community_photos/miami__pl-3'), cpDoc('cat', { id: 'pl-3', note: 'hi' })));
});
await t('signed out cannot share; an unverified email can (owner, 2026-12-09)', async () => {
  await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'community_photos/miami__pl-4'), cpDoc('dan', { id: 'pl-4' })));
  await assertSucceeds(setDoc(doc(as('dan', { email_verified: false }), 'community_photos/miami__pl-4'), cpDoc('dan', { id: 'pl-4' })));
});
await t('only the photo\'s owner or the admin can take it down', async () => {
  await assertFails(deleteDoc(doc(as('bob'), 'community_photos/miami__pl-1')));
  await assertSucceeds(deleteDoc(doc(as('adm', { email: ADMIN_EMAIL }), 'community_photos/miami__pl-1')));
  await assertSucceeds(deleteDoc(doc(as('bob'), 'community_photos/miami__pl-2')));
});

console.log('storage');
const stor = (uid) => env.authenticatedContext(uid, {}).storage();
// A counted photo uploads only once its path is in upload_quota/{uid}
// (src/lib/uploadQuota.js; D6, 2026-12-31). Seeds that, so the tests below
// each test what they name.
const reserveFor = (uid, ...paths) =>
  env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `upload_quota/${uid}`), { windowStart: Timestamp.now(), paths: arrayUnion(...paths) }, { merge: true }));
await t('storage: exploit: a stranger can no longer read your check-in and rating photos; you, friends and (public profile) anyone can', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    await uploadBytes(ref(c.storage(), 'review_photos/lm/ann.jpg'), new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' });
    await uploadBytes(ref(c.storage(), 'checkin_photos/lm/ann_123.jpg'), new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' });
    await setDoc(doc(c.firestore(), 'users/ann'), { uid: 'ann', public: false });
    await setDoc(doc(c.firestore(), 'friend_edges/fran_ann'), { from: 'fran', to: 'ann' });
  });
  await assertFails(getBytes(ref(stor('bob'), 'review_photos/lm/ann.jpg')));
  await assertFails(getBytes(ref(stor('bob'), 'checkin_photos/lm/ann_123.jpg')));
  await assertSucceeds(getBytes(ref(stor('ann'), 'checkin_photos/lm/ann_123.jpg')));
  await assertSucceeds(getBytes(ref(stor('fran'), 'checkin_photos/lm/ann_123.jpg')));
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'users/ann'), { uid: 'ann', public: true }));
  await assertSucceeds(getBytes(ref(stor('bob'), 'review_photos/lm/ann.jpg')));
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'blocks/ann_bob'), { from: 'ann', to: 'bob' }));
  await assertFails(getBytes(ref(stor('bob'), 'review_photos/lm/ann.jpg')));
  await env.withSecurityRulesDisabled((c) => deleteDoc(doc(c.firestore(), 'blocks/ann_bob')));
  await assertFails(listAll(ref(stor('bob'), 'review_photos/lm')));
  await assertFails(getBytes(ref(env.unauthenticatedContext().storage(), 'review_photos/lm/ann.jpg')));
  await reserveFor('bob', 'review_photos/lm/bob.jpg');
  await assertSucceeds(uploadBytes(ref(stor('bob'), 'review_photos/lm/bob.jpg'), new Uint8Array([1]), { contentType: 'image/jpeg' }));
});
await t('storage: only a verified admin email can delete someone else\'s photo', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    await uploadBytes(ref(c.storage(), 'review_photos/lm/ann.jpg'), new Uint8Array([1, 2, 3]), { contentType: 'image/jpeg' });
  });
  const fake = env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: false }).storage();
  await assertFails(deleteObject(ref(fake, 'review_photos/lm/ann.jpg')));
  const real = env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: true }).storage();
  await assertSucceeds(deleteObject(ref(real, 'review_photos/lm/ann.jpg')));
});

await t('storage: a profile picture is only its owner\'s avatars/{uid}.jpg (owner, 2026-11-14)', async () => {
  await assertSucceeds(uploadBytes(ref(stor('ann'), 'avatars/ann.jpg'), new Uint8Array([1]), { contentType: 'image/jpeg' }));
  await assertFails(uploadBytes(ref(stor('bob'), 'avatars/ann.jpg'), new Uint8Array([1]), { contentType: 'image/jpeg' }));
  await assertFails(uploadBytes(ref(stor('ann'), 'avatars/ann.svg'), new Uint8Array([1]), { contentType: 'image/svg+xml' }));
  await assertSucceeds(getBytes(ref(stor('bob'), 'avatars/ann.jpg')));
  await assertFails(listAll(ref(stor('bob'), 'avatars')));
  await assertFails(deleteObject(ref(stor('bob'), 'avatars/ann.jpg')));
  await assertSucceeds(deleteObject(ref(stor('ann'), 'avatars/ann.jpg')));
});
await t('users/{uid}.avatarURL only points at the owner\'s own Storage file', async () => {
  const own = 'https://firebasestorage.googleapis.com/v0/b/landmark-hunters-284ab.firebasestorage.app/o/avatars%2Fann.jpg?alt=media&token=x';
  const other = 'https://firebasestorage.googleapis.com/v0/b/landmark-hunters-284ab.firebasestorage.app/o/avatars%2Fbob.jpg?alt=media&token=x';
  await assertSucceeds(setDoc(doc(as('ann'), 'users/ann'), { avatarURL: own }, { merge: true }));
  await assertFails(setDoc(doc(as('ann'), 'users/ann'), { avatarURL: other }, { merge: true }));
  await assertFails(setDoc(doc(as('ann'), 'users/ann'), { avatarURL: 'https://evil.example/pixel.gif' }, { merge: true }));
});

console.log('group trips: live location');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'group_trips/trip1'), { ownerUid: 'alice', memberUids: ['alice', 'bob'], memberNames: { alice: 'Alice', bob: 'Bob' }, name: 'Trip', regionId: 'miami', landmarkIds: [] });
});
const live = (uid, extra = {}) => ({ uid, name: uid, lat: 25.77, lng: -80.19, accuracy: 10, mode: 'timed', expiresAt: Date.now() + 60 * 60 * 1000, updatedAt: serverTimestamp(), ...extra });
await t('a member shares their own live location', () => assertSucceeds(setDoc(doc(as('alice'), 'group_trips/trip1/live_locations/alice'), live('alice'))));
await t('another member can see it', () => assertSucceeds(getDoc(doc(as('bob'), 'group_trips/trip1/live_locations/alice'))));
await t('another member can list everyone sharing', () => assertSucceeds(getDocs(collection(as('bob'), 'group_trips/trip1/live_locations'))));
await t('someone not on the trip cannot see it', () => assertFails(getDoc(doc(as('carol'), 'group_trips/trip1/live_locations/alice'))));
await t('nobody can write another member\'s location', () => assertFails(setDoc(doc(as('bob'), 'group_trips/trip1/live_locations/alice'), live('alice'))));
await t('a non-member cannot share into the trip', () => assertFails(setDoc(doc(as('carol'), 'group_trips/trip1/live_locations/carol'), live('carol'))));
await t('a member can share and then update their own location', async () => {
  await assertSucceeds(setDoc(doc(as('bob'), 'group_trips/trip1/live_locations/bob'), live('bob', { mode: 'viewing', expiresAt: Date.now() + 2 * 60 * 1000 })));
  await assertSucceeds(setDoc(doc(as('bob'), 'group_trips/trip1/live_locations/bob'), live('bob', { lat: 25.78, accuracy: null })));
});
await t('a share cannot run past 8 hours', () => assertFails(setDoc(doc(as('bob'), 'group_trips/trip1/live_locations/bob'), live('bob', { expiresAt: Date.now() + 9 * 60 * 60 * 1000 }))));
await t('extra fields are refused', () => assertFails(setDoc(doc(as('bob'), 'group_trips/trip1/live_locations/bob'), live('bob', { note: 'x' }))));
await t('only the sharer can stop it', async () => {
  await assertFails(deleteDoc(doc(as('bob'), 'group_trips/trip1/live_locations/alice')));
  await assertSucceeds(deleteDoc(doc(as('alice'), 'group_trips/trip1/live_locations/alice')));
});

console.log('tips (Phase 1)');
await reset();
const tip = (authorUid, landmarkId, extra = {}) => ({ authorUid, authorName: authorUid, landmarkId, region: 'philly', checkinId: `${authorUid}_${landmarkId}`, visitAt: 1, text: 'Go early, the line wraps the block by noon.', tags: [], photoURL: null, status: 'live', hidden: false, reportedBy: [], counts: { helpful: 0, saved: 0 }, createdAt: 1, ...extra });
await seed(async (db) => {
  await setDoc(doc(db, 'tips/ann_lm1'), tip('ann', 'lm1'));
  await setDoc(doc(db, 'tips/ann_lm2'), tip('ann', 'lm2', { status: 'held' }));
  await setDoc(doc(db, 'tips/ann_lm3'), tip('ann', 'lm3', { hidden: true, reportedBy: ['x', 'y'] }));
  await setDoc(doc(db, 'tips/ann_lm4'), tip('ann', 'lm4', { status: 'removed' }));
  await setDoc(doc(db, 'tips/bob_lm1'), tip('bob', 'lm1'));
  await setDoc(doc(db, 'blocks/ann_cat'), { blockerUid: 'ann', blockedUid: 'cat' });
  await setDoc(doc(db, 'blocks/dan_ann'), { blockerUid: 'dan', blockedUid: 'ann' });
  await setDoc(doc(db, 'tip_reactions/bob_ann_lm1'), { uid: 'bob', tipId: 'ann_lm1', helpful: true, saved: false });
  await setDoc(doc(db, 'tip_views/bob_ann_lm1'), { uid: 'bob', tipId: 'ann_lm1', at: 1 });
});
await t("tips: nobody else reads a tip straight from Firestore, live or not, signed in or out (api/tips.js serves them)", async () => {
  for (const id of ['ann_lm1', 'ann_lm2', 'ann_lm3', 'ann_lm4']) await assertFails(getDoc(doc(as('bob'), `tips/${id}`)));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'tips/ann_lm1')));
});
await t('tips: the author reads their own held, hidden and removed tips', async () => {
  for (const id of ['ann_lm1', 'ann_lm2', 'ann_lm3', 'ann_lm4']) await assertSucceeds(getDoc(doc(as('ann'), `tips/${id}`)));
});
await t('tips: the verified admin reads a held tip; an unverified admin email does not', async () => {
  await assertSucceeds(getDoc(doc(env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: true }).firestore(), 'tips/ann_lm2')));
  await assertFails(getDoc(doc(env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: false }).firestore(), 'tips/ann_lm2')));
});
await t('tips: a get on your own tip id before it exists is a clean not-found; on someone else\'s missing id it is denied', async () => {
  await assertSucceeds(getDoc(doc(as('bob'), 'tips/bob_lm77')));
  await assertFails(getDoc(doc(as('bob'), 'tips/ann_lm77')));
});
await t('tips: you can list your own tips, not anyone else\'s or everyone\'s', async () => {
  await assertSucceeds(getDocs(query(collection(as('ann'), 'tips'), where('authorUid', '==', 'ann'))));
  await assertFails(getDocs(query(collection(as('bob'), 'tips'), where('authorUid', '==', 'ann'))));
  await assertFails(getDocs(query(collection(as('bob'), 'tips'), where('landmarkId', '==', 'lm1'), where('status', '==', 'live'))));
});
await t('tips: no client creates, edits, reports into or deletes a tip (server only)', async () => {
  await assertFails(setDoc(doc(as('bob'), 'tips/bob_lm9'), tip('bob', 'lm9')));
  await assertFails(updateDoc(doc(as('ann'), 'tips/ann_lm1'), { text: 'changed text here' }));
  await assertFails(updateDoc(doc(as('ann'), 'tips/ann_lm2'), { status: 'live' }));
  await assertFails(updateDoc(doc(as('bob'), 'tips/ann_lm1'), { reportedBy: ['bob'] }));
  await assertFails(updateDoc(doc(as('ann'), 'tips/ann_lm1'), { counts: { helpful: 999, saved: 0 } }));
  await assertFails(deleteDoc(doc(as('ann'), 'tips/ann_lm1')));
});
await t('tip_reactions: owner reads own marks; others cannot; nobody writes', async () => {
  await assertSucceeds(getDoc(doc(as('bob'), 'tip_reactions/bob_ann_lm1')));
  await assertSucceeds(getDocs(query(collection(as('bob'), 'tip_reactions'), where('uid', '==', 'bob'))));
  await assertFails(getDoc(doc(as('ann'), 'tip_reactions/bob_ann_lm1')));
  await assertFails(getDocs(query(collection(as('ann'), 'tip_reactions'), where('tipId', '==', 'ann_lm1'))));
  await assertFails(setDoc(doc(as('bob'), 'tip_reactions/bob_ann_lm1'), { uid: 'bob', tipId: 'ann_lm1', helpful: true, saved: true }));
  await assertFails(deleteDoc(doc(as('bob'), 'tip_reactions/bob_ann_lm1')));
});
await t('tip_views: server only, even for the viewer and the author', async () => {
  await assertFails(getDoc(doc(as('bob'), 'tip_views/bob_ann_lm1')));
  await assertFails(getDoc(doc(as('ann'), 'tip_views/bob_ann_lm1')));
  await assertFails(setDoc(doc(as('bob'), 'tip_views/bob_x'), { uid: 'bob' }));
});
await t("recommendation_log: 'landmark-page' is an allowed surface; unknown surfaces still fail", async () => {
  await assertSucceeds(setDoc(doc(as('bob'), 'recommendation_log/lp1'), { userId: 'bob', landmarkId: 'lm1', pickType: null, surface: 'landmark-page', setId: 's1', rank: 1, shownAt: 1 }));
  await assertFails(setDoc(doc(as('bob'), 'recommendation_log/lp2'), { userId: 'bob', landmarkId: 'lm1', pickType: null, surface: 'tips-anywhere' }));
});
// PDF DROPPER (owner, 2026-12-25): guide uploads for the Test tab
// accounts (testTab claim from api/test-access.js) and the published list.
const tab = (uid) => env.authenticatedContext(uid, { testTab: true }).storage();
const PDF = new TextEncoder().encode('%PDF-1.4\n%%EOF\n');
await t('storage guide_uploads: a testTab account uploads a small PDF to its own folder and reads and deletes it', async () => {
  await assertSucceeds(uploadBytes(ref(tab('dad'), 'guide_uploads/dad/up1.pdf'), PDF, { contentType: 'application/pdf' }));
  await assertSucceeds(getBytes(ref(tab('dad'), 'guide_uploads/dad/up1.pdf')));
  await assertSucceeds(uploadBytes(ref(tab('dad'), 'guide_uploads/dad/up2.pdf'), PDF, { contentType: 'application/pdf' }));
  await assertSucceeds(deleteObject(ref(tab('dad'), 'guide_uploads/dad/up2.pdf')));
});
await t('storage guide_uploads: no claim, another account, a non-PDF, a bad name, over 25 MB or an overwrite is refused', async () => {
  await assertFails(uploadBytes(ref(stor('dad'), 'guide_uploads/dad/up3.pdf'), PDF, { contentType: 'application/pdf' }));
  await assertFails(uploadBytes(ref(env.authenticatedContext('dad', { testTab: 'yes' }).storage(), 'guide_uploads/dad/up3.pdf'), PDF, { contentType: 'application/pdf' }));
  await assertFails(uploadBytes(ref(tab('own'), 'guide_uploads/dad/up3.pdf'), PDF, { contentType: 'application/pdf' }));
  await assertFails(uploadBytes(ref(tab('dad'), 'guide_uploads/dad/up3.pdf'), PDF, { contentType: 'text/html' }));
  await assertFails(uploadBytes(ref(tab('dad'), 'guide_uploads/dad/up3.html'), PDF, { contentType: 'application/pdf' }));
  await assertFails(uploadBytes(ref(tab('dad'), 'guide_uploads/dad/big.pdf'), new Uint8Array(25 * 1024 * 1024 + 1), { contentType: 'application/pdf' }));
  await assertFails(uploadBytes(ref(tab('dad'), 'guide_uploads/dad/up1.pdf'), PDF, { contentType: 'application/pdf' }));
});
await t('storage guide_uploads: nobody else reads, lists or deletes an upload', async () => {
  await assertFails(getBytes(ref(tab('own'), 'guide_uploads/dad/up1.pdf')));
  await assertFails(getBytes(ref(stor('dad'), 'guide_uploads/dad/up1.pdf')));
  await assertFails(getBytes(ref(env.unauthenticatedContext().storage(), 'guide_uploads/dad/up1.pdf')));
  await assertFails(listAll(ref(tab('dad'), 'guide_uploads/dad')));
  await assertFails(deleteObject(ref(tab('own'), 'guide_uploads/dad/up1.pdf')));
});
await t('storage guides: anyone downloads a published guide; nobody lists, and no client writes, the Test tab included', async () => {
  await env.withSecurityRulesDisabled((c) => uploadBytes(ref(c.storage(), 'guides/miami/g_abc12345.pdf'), PDF, { contentType: 'application/pdf' }));
  await assertSucceeds(getBytes(ref(env.unauthenticatedContext().storage(), 'guides/miami/g_abc12345.pdf')));
  await assertSucceeds(getBytes(ref(stor('ann'), 'guides/miami/g_abc12345.pdf')));
  await assertFails(listAll(ref(stor('ann'), 'guides/miami')));
  await assertFails(uploadBytes(ref(tab('dad'), 'guides/miami/g_new12345.pdf'), PDF, { contentType: 'application/pdf' }));
  await assertFails(uploadBytes(ref(tab('dad'), 'guides/miami/g_abc12345.pdf'), PDF, { contentType: 'application/pdf' }));
  await assertFails(deleteObject(ref(tab('dad'), 'guides/miami/g_abc12345.pdf')));
});
await t('city_guides: anyone reads live guides (a list filters on status), retired ones and the text stay hidden, nobody writes', async () => {
  const live = { cityId: 'miami', title: 'Miami City Guide', type: 'city', url: 'https://x/a.pdf', status: 'live' };
  await seed(async (db) => {
    await setDoc(doc(db, 'city_guides/g_live1234'), live);
    await setDoc(doc(db, 'city_guides/g_old12345'), { ...live, status: 'retired', replacedBy: 'g_live1234' });
    await setDoc(doc(db, 'city_guide_text/g_live1234'), { cityId: 'miami', chunks: 1 });
    await setDoc(doc(db, 'city_guide_text/g_live1234/chunks/0'), { text: 'guide text' });
  });
  const anon = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(anon, 'city_guides/g_live1234')));
  await assertSucceeds(getDocs(query(collection(anon, 'city_guides'), where('status', '==', 'live'))));
  await assertSucceeds(getDocs(query(collection(as('ann'), 'city_guides'), where('status', '==', 'live'))));
  await assertFails(getDocs(collection(anon, 'city_guides')));
  await assertFails(getDoc(doc(anon, 'city_guides/g_old12345')));
  await assertFails(getDoc(doc(as('dad', { testTab: true }), 'city_guide_text/g_live1234')));
  await assertFails(getDoc(doc(as('dad', { testTab: true }), 'city_guide_text/g_live1234/chunks/0')));
  await assertFails(setDoc(doc(as('dad', { testTab: true }), 'city_guides/g_new12345'), live));
  await assertFails(updateDoc(doc(as('dad', { testTab: true }), 'city_guides/g_live1234'), { status: 'retired' }));
  await assertFails(deleteDoc(doc(as(ADMIN_EMAIL.split('@')[0], { email: ADMIN_EMAIL, testTab: true }), 'city_guides/g_live1234')));
  await assertFails(setDoc(doc(anon, 'city_guide_text/g_x1234567'), { text: 'x' }));
});
await t('storage tip_photos: owner uploads an image under 5 MB in their own folder', async () => {
  await reserveFor('ann', 'tip_photos/ann/t1.jpg');
  await assertSucceeds(uploadBytes(ref(stor('ann'), 'tip_photos/ann/t1.jpg'), new Uint8Array([1, 2]), { contentType: 'image/jpeg' }));
});
await t('storage tip_photos: no upload into someone else\'s folder, no 5 MB file, no non-image', async () => {
  await reserveFor('ann', 'tip_photos/ann/big.jpg', 'tip_photos/ann/x.jpg', 'tip_photos/ann/x.html');
  await reserveFor('bob', 'tip_photos/ann/t2.jpg');
  await assertFails(uploadBytes(ref(stor('bob'), 'tip_photos/ann/t2.jpg'), new Uint8Array([1]), { contentType: 'image/jpeg' }));
  await assertFails(uploadBytes(ref(stor('ann'), 'tip_photos/ann/big.jpg'), new Uint8Array(5 * 1024 * 1024), { contentType: 'image/jpeg' }));
  await assertFails(uploadBytes(ref(stor('ann'), 'tip_photos/ann/x.jpg'), new Uint8Array([1]), { contentType: 'image/svg+xml' }));
  await assertFails(uploadBytes(ref(stor('ann'), 'tip_photos/ann/x.html'), new Uint8Array([1]), { contentType: 'image/jpeg' }));
});
await t('storage tip_photos: signed-in get works, list and signed-out get do not', async () => {
  await assertSucceeds(getBytes(ref(stor('bob'), 'tip_photos/ann/t1.jpg')));
  await assertFails(listAll(ref(stor('bob'), 'tip_photos/ann')));
  await assertFails(getBytes(ref(env.unauthenticatedContext().storage(), 'tip_photos/ann/t1.jpg')));
});
await t('storage tip_photos: no client overwrites or deletes a photo, its owner included; the admin can delete', async () => {
  await assertFails(uploadBytes(ref(stor('ann'), 'tip_photos/ann/t1.jpg'), new Uint8Array([9, 9]), { contentType: 'image/jpeg' }));
  await assertFails(deleteObject(ref(stor('bob'), 'tip_photos/ann/t1.jpg')));
  await assertFails(deleteObject(ref(stor('ann'), 'tip_photos/ann/t1.jpg')));
  await assertSucceeds(deleteObject(ref(env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: true }).storage(), 'tip_photos/ann/t1.jpg')));
});

// Attack 5 (2026-12-18): caps at what the app's own resize makes, JPEG only.
// Each path: just under the cap ok, just over refused, far over refused,
// a non-JPEG content type refused (src/lib/photoLimits.js).
{
  const MB = 1024 * 1024;
  const bytes = (n) => new Uint8Array(Math.round(n));
  const jpeg = { contentType: 'image/jpeg' };
  const paths = [
    { name: 'avatars', cap: 1, path: () => 'avatars/ann.jpg' },
    { name: 'tip_photos', cap: 3, path: (i) => `tip_photos/ann/cap${i}.jpg` },
    { name: 'checkin_photos', cap: 3, path: (i) => `checkin_photos/lm/ann_90${i}.jpg` },
    { name: 'review_photos', cap: 3, path: (i) => `review_photos/lm/ann_91${i}.jpg` },
    { name: 'landmark_photos', cap: 3, path: () => 'landmark_photos/lmcap/ann.jpg' },
  ];
  for (const p of paths) {
    await t(`storage ${p.name}: ${p.cap === 1 ? '0.9' : '2.9'} MB ok, ${p.cap === 1 ? '1.1' : '3.1'} MB refused, oversized refused, non-JPEG refused`, async () => {
      const under = p.cap === 1 ? 0.9 : 2.9;
      const over = p.cap === 1 ? 1.1 : 3.1;
      await reserveFor('ann', p.path(0), p.path(1), p.path(2), p.path(3));
      await assertSucceeds(uploadBytes(ref(stor('ann'), p.path(0)), bytes(under * MB), jpeg));
      await assertFails(uploadBytes(ref(stor('ann'), p.path(1)), bytes(over * MB), jpeg));
      await assertFails(uploadBytes(ref(stor('ann'), p.path(2)), bytes(8 * MB), jpeg));
      for (const contentType of ['image/png', 'image/heic', 'image/webp', 'image/svg+xml', 'text/html']) {
        await assertFails(uploadBytes(ref(stor('ann'), p.path(3)), bytes(1000), { contentType }));
      }
    });
  }
  await t('storage: the old 5 MB avatar and tip sizes are refused now', async () => {
    await reserveFor('ann', 'tip_photos/ann/old5.jpg');
    await assertFails(uploadBytes(ref(stor('ann'), 'avatars/ann.jpg'), bytes(4 * MB), jpeg));
    await assertFails(uploadBytes(ref(stor('ann'), 'tip_photos/ann/old5.jpg'), bytes(4.9 * MB), jpeg));
  });
  await t('storage: a name that does not end in .jpg is refused even as image/jpeg', async () => {
    await reserveFor('ann', 'checkin_photos/lm/ann_95.png', 'review_photos/lm/ann_96.jpeg', 'tip_photos/ann/x.png');
    await assertFails(uploadBytes(ref(stor('ann'), 'checkin_photos/lm/ann_95.png'), bytes(1000), jpeg));
    await assertFails(uploadBytes(ref(stor('ann'), 'review_photos/lm/ann_96.jpeg'), bytes(1000), jpeg));
    await assertFails(uploadBytes(ref(stor('ann'), 'tip_photos/ann/x.png'), bytes(1000), jpeg));
    await assertFails(uploadBytes(ref(stor('ann'), 'avatars/ann.png'), bytes(1000), jpeg));
  });
}

console.log('tip_metrics (Phase 1 dashboard)');
await reset();
await seed((db) => setDoc(doc(db, 'tip_metrics/2026-10-12'), { date: '2026-10-12', live: 1 }));
await t('tip_metrics: only the admin dashboard reads it; no app user, not even the admin account, and nobody writes', async () => {
  await assertSucceeds(getDoc(doc(env.authenticatedContext('admin-dashboard', { dashboardAdmin: true }).firestore(), 'tip_metrics/2026-10-12')));
  await assertFails(getDoc(doc(as('ann'), 'tip_metrics/2026-10-12')));
  await assertFails(getDoc(doc(env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: true }).firestore(), 'tip_metrics/2026-10-12')));
  await assertFails(setDoc(doc(env.authenticatedContext('admin-dashboard', { dashboardAdmin: true }).firestore(), 'tip_metrics/x'), { live: 9 }));
});
await t('tip_reports, tip_post_log, tip_photo_claims: server only', async () => {
  await assertFails(getDoc(doc(as('ann'), 'tip_reports/x_g_ann')));
  await assertFails(setDoc(doc(as('ann'), 'tip_reports/x_g_ann'), { uid: 'ann' }));
  await assertFails(getDoc(doc(as('ann'), 'tip_post_log/ann')));
  await assertFails(setDoc(doc(as('ann'), 'tip_post_log/ann'), { at: [] }));
  await assertFails(setDoc(doc(as('ann'), 'tip_photo_claims/tip_photos__ann__a.jpg'), { uid: 'ann' }));
});

console.log('follows (Phase 2)');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'follows/ann_pub'), { followerUid: 'ann', followeeUid: 'pub', createdAtMs: 1 });
  await setDoc(doc(db, 'follows/bob_pub'), { followerUid: 'bob', followeeUid: 'pub', createdAtMs: 1 });
  await setDoc(doc(db, 'follow_log/ann'), { at: [1] });
  await setDoc(doc(db, 'users/pub'), { uid: 'pub', public: true, followerCount: 2 });
});
await t('follows: you read the follows you made and the ones made to you', async () => {
  await assertSucceeds(getDoc(doc(as('ann'), 'follows/ann_pub')));
  await assertSucceeds(getDoc(doc(as('pub'), 'follows/ann_pub')));
  await assertSucceeds(getDoc(doc(as('ann'), 'follows/ann_nobody')));
  await assertSucceeds(getDocs(query(collection(as('ann'), 'follows'), where('followerUid', '==', 'ann'))));
  await assertSucceeds(getDocs(query(collection(as('pub'), 'follows'), where('followeeUid', '==', 'pub'))));
});
await t('follows: nobody reads someone else\'s follows or lists who follows someone else', async () => {
  await assertFails(getDoc(doc(as('bob'), 'follows/ann_pub')));
  await assertFails(getDocs(query(collection(as('bob'), 'follows'), where('followeeUid', '==', 'pub'))));
  await assertFails(getDocs(query(collection(as('bob'), 'follows'), where('followerUid', '==', 'ann'))));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'follows/ann_pub')));
});
await t('follows: no client creates, changes or deletes a follow (server only)', async () => {
  await assertFails(setDoc(doc(as('cat'), 'follows/cat_pub'), { followerUid: 'cat', followeeUid: 'pub', createdAtMs: 1 }));
  await assertFails(updateDoc(doc(as('ann'), 'follows/ann_pub'), { createdAtMs: 2 }));
  await assertFails(deleteDoc(doc(as('ann'), 'follows/ann_pub')));
  await assertFails(deleteDoc(doc(as('pub'), 'follows/ann_pub')));
});
await t('follow_log: server only', async () => {
  await assertFails(getDoc(doc(as('ann'), 'follow_log/ann')));
  await assertFails(setDoc(doc(as('ann'), 'follow_log/ann'), { at: [] }));
});
await t('follower counts: the owner cannot set or raise them', async () => {
  await assertFails(updateDoc(doc(as('pub'), 'users/pub'), { followerCount: 1000000 }));
  await assertSucceeds(updateDoc(doc(as('pub'), 'users/pub'), { public: true, updatedAt: serverTimestamp() }));
});

console.log('network_metrics (Phase 2+ dashboard)');
await reset();
await seed((db) => setDoc(doc(db, 'network_metrics/2026-10-12'), { date: '2026-10-12', follows_total: 1 }));
await t('network_metrics: only the admin dashboard reads it; nobody writes', async () => {
  await assertSucceeds(getDoc(doc(env.authenticatedContext('admin-dashboard', { dashboardAdmin: true }).firestore(), 'network_metrics/2026-10-12')));
  await assertFails(getDoc(doc(as('ann'), 'network_metrics/2026-10-12')));
  await assertFails(getDoc(doc(env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: true }).firestore(), 'network_metrics/2026-10-12')));
  await assertFails(setDoc(doc(env.authenticatedContext('admin-dashboard', { dashboardAdmin: true }).firestore(), 'network_metrics/x'), { follows_total: 9 }));
});

console.log('mapr_neighbors (Phase 2)');
await reset();
await seed((db) => setDoc(doc(db, 'mapr_neighbors/ann'), { global: [{ uid: 'bob', score: 0.7 }], byRegion: {} }));
await t('mapr_neighbors: only the owner reads or deletes it; nobody writes it', async () => {
  await assertSucceeds(getDoc(doc(as('ann'), 'mapr_neighbors/ann')));
  await assertFails(getDoc(doc(as('bob'), 'mapr_neighbors/ann')));
  await assertFails(getDocs(query(collection(as('bob'), 'mapr_neighbors'))));
  await assertFails(setDoc(doc(as('ann'), 'mapr_neighbors/ann'), { global: [{ uid: 'cat', score: 1 }] }));
  await assertFails(updateDoc(doc(as('ann'), 'mapr_neighbors/ann'), { global: [] }));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'mapr_neighbors/ann')));
  await assertSucceeds(deleteDoc(doc(as('ann'), 'mapr_neighbors/ann')));
});

console.log('community_density (Phase 3)');
await reset();
await seed((db) => setDoc(doc(db, 'community_density/philly'), { ramp: 0.2, activeUsers: 20, gateOpen: false }));
await t('community_density: only the admin dashboard reads it; no app user; nobody writes', async () => {
  await assertSucceeds(getDoc(doc(env.authenticatedContext('admin-dashboard', { dashboardAdmin: true }).firestore(), 'community_density/philly')));
  await assertFails(getDoc(doc(as('ann'), 'community_density/philly')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'community_density/philly')));
  await assertFails(setDoc(doc(as('ann'), 'community_density/philly'), { ramp: 1 }));
  await assertFails(setDoc(doc(env.authenticatedContext('admin-dashboard', { dashboardAdmin: true }).firestore(), 'community_density/philly'), { ramp: 1 }));
});

console.log('reputation (Phase 4)');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'reputation/fin'), { levels: { philly: 'Local' }, badges: ['first-find'] });
  await setDoc(doc(db, 'reputation_scores/fin'), { byRegion: { philly: { score: 25, people: 3 } } });
  await setDoc(doc(db, 'influence_events/t_a_went'), { finderUid: 'fin', actorUid: 'a', kind: 'went' });
  await setDoc(doc(db, 'community_founding/philly'), { uids: ['fin'] });
});
await t('reputation: anyone signed in reads levels and badges; nobody writes them, not even the owner', async () => {
  await assertSucceeds(getDoc(doc(as('ann'), 'reputation/fin')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'reputation/fin')));
  await assertFails(setDoc(doc(as('fin'), 'reputation/fin'), { levels: { philly: 'Insider' } }));
  await assertFails(updateDoc(doc(as('fin'), 'reputation/fin'), { badges: ['founding-philly'] }));
});
await t('reputation points, influence events and the founding list: server only, even for the finder', async () => {
  await assertFails(getDoc(doc(as('fin'), 'reputation_scores/fin')));
  await assertFails(getDoc(doc(as('fin'), 'influence_events/t_a_went')));
  await assertFails(getDoc(doc(as('a'), 'influence_events/t_a_went')));
  await assertFails(getDocs(query(collection(as('fin'), 'influence_events'), where('finderUid', '==', 'fin'))));
  await assertFails(getDoc(doc(as('fin'), 'community_founding/philly')));
  await assertFails(setDoc(doc(as('fin'), 'reputation_scores/fin'), { byRegion: {} }));
});

console.log('discovery alerts (Phase 5)');
await reset();
await t('notificationPrefs: the owner saves known switches as true or false; nothing else, nobody else', async () => {
  await assertSucceeds(setDoc(doc(as('ann'), 'users/ann/private/main'), { notificationPrefs: { tipWent: false, nearbyFind: true } }, { merge: true }));
  await assertFails(setDoc(doc(as('ann'), 'users/ann/private/main'), { notificationPrefs: { tipWent: 'no' } }, { merge: true }));
  await assertFails(setDoc(doc(as('ann'), 'users/ann/private/main'), { notificationPrefs: { spamMe: true } }, { merge: true }));
  await assertFails(setDoc(doc(as('bob'), 'users/ann/private/main'), { notificationPrefs: { tipWent: true } }, { merge: true }));
});
await t('notificationPrefs: the city, offline check-in and streak partner switches save as true or false', async () => {
  await assertSucceeds(setDoc(doc(as('ann'), 'users/ann/private/main'), { notificationPrefs: { cityArrived: false, offlineCheckinPaid: true, streakPartner: false } }, { merge: true }));
  for (const k of ['cityArrived', 'offlineCheckinPaid', 'streakPartner']) {
    await assertFails(setDoc(doc(as('ann'), 'users/ann/private/main'), { notificationPrefs: { [k]: 'off' } }, { merge: true }));
    await assertFails(setDoc(doc(as('bob'), 'users/ann/private/main'), { notificationPrefs: { [k]: false } }, { merge: true }));
  }
  await assertFails(setDoc(doc(as('ann'), 'users/ann/private/main'), { notificationPrefs: { streakPartnr: false } }, { merge: true }));
});
await t('notificationPrefs: the trial reminder switch saves as true or false', async () => {
  await assertSucceeds(setDoc(doc(as('ann'), 'users/ann/private/main'), { notificationPrefs: { trialReminder: false } }, { merge: true }));
  await assertFails(setDoc(doc(as('ann'), 'users/ann/private/main'), { notificationPrefs: { trialReminder: 'off' } }, { merge: true }));
});
await t('alert_log and follow_alerted: server only', async () => {
  await assertFails(getDoc(doc(as('ann'), 'follow_alerted/ann_bob')));
  await assertFails(setDoc(doc(as('ann'), 'follow_alerted/ann_bob'), { at: 1 }));
  await assertFails(getDoc(doc(as('ann'), 'alert_log/ann')));
  await assertFails(setDoc(doc(as('ann'), 'alert_log/ann'), { wentDay: '2026-10-13' }));
});

console.log('feed (Phase 6)');
await reset();
await t("pick marks: a rating or vote on a place seen in the Feed saves (pickSurface 'feed')", async () => {
  await assertSucceeds(setDoc(doc(as('ann'), 'pick_feedback/ann_pm1'), { userId: 'ann', landmarkId: 'pm1', verdict: 'yes', at: Date.now(), pickSetId: 'ann-1-x', pickSurface: 'feed', pickShownAt: Date.now() }));
});
await t("recommendation_log: 'feed' is an allowed surface", async () => {
  await assertSucceeds(setDoc(doc(as('bob'), 'recommendation_log/fd1'), { userId: 'bob', landmarkId: 'lm1', pickType: null, surface: 'feed', setId: 's1', rank: 1, shownAt: 1 }));
  await assertFails(setDoc(doc(as('bob'), 'recommendation_log/fd2'), { userId: 'ann', landmarkId: 'lm1', pickType: null, surface: 'feed' }));
});

console.log('security audit 2026-10-30');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'landmark_ratings/lmA'), { landmarkId: 'lmA', sum: 8, count: 2, avg: 4 });
  await setDoc(doc(db, 'group_trips/gt1'), { ownerUid: 'amy', memberUids: ['amy'], invitedUids: ['ben', 'cal', 'dan', 'eve'], memberNames: {}, name: 'Trip', regionId: 'miami', landmarkIds: [] });
  await setDoc(doc(db, 'blocks/cal_amy'), { blockerUid: 'cal', blockedUid: 'amy' });
  for (const f of ['ben', 'cal', 'dan', 'eve']) await setDoc(doc(db, `friend_edges/amy_${f}`), { owner: 'amy', friend: f });
  await setDoc(doc(db, 'users/rae'), { uid: 'rae', username: 'rae', public: false });
  await setDoc(doc(db, 'reviews/rae_lmP'), { userId: 'rae', landmarkId: 'lmP', stars: 4, comment: 'c', hidden: false, reportedBy: [], visibility: 'friends' });
  await setDoc(doc(db, 'friend_edges/dov_rae'), { a: 'dov', b: 'rae' });
  await setDoc(doc(db, 'blocks/rae_dov'), { blockerUid: 'rae', blockedUid: 'dov' });
});
await t('landmark_ratings: nobody can set a fake average', async () => {
  await assertFails(updateDoc(doc(as('eve'), 'landmark_ratings/lmA'), { avg: 5 }));
  await assertFails(updateDoc(doc(as('eve'), 'landmark_ratings/lmA'), { avg: 'x' }));
});
const invite = (uid) => ({ uid, type: 'group_invite', message: 'You were invited to a group trip: Trip', landmarkId: null, groupTripId: 'gt1', featureRequestId: null, bugReportId: null, read: false, createdAt: serverTimestamp() });
await t('group invite: a member can notify a friend they invited', () =>
  assertSucceeds(sendInvite(as('amy'), 'amy', 'ben', invite('ben'))));
await t('exploit: a notice to someone else without the allowance, as someone else, or backdated is refused', async () => {
  await assertFails(addDoc(collection(as('amy'), 'notifications'), { ...invite('ben'), fromUid: 'amy' }));
  await assertFails(sendInvite(as('amy'), 'amy', 'dan', { ...invite('dan'), fromUid: 'ben' }));
  await assertFails(sendInvite(as('amy'), 'amy', 'dan', { ...invite('dan'), createdAt: new Date(2020, 0, 1) }));
});
await t('exploit: at most 30 notices to other people an hour; the allowance cannot be reset early', async () => {
  await seed((db) => setDoc(doc(db, 'notify_gates/amy'), { windowStart: new Date(), count: 30, lastAt: new Date() }));
  await assertFails(sendInvite(as('amy'), 'amy', 'dan', invite('dan')));
  await assertFails(setDoc(doc(as('amy'), 'notify_gates/amy'), { windowStart: serverTimestamp(), count: 1, lastAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(as('amy'), 'notify_gates/amy')));
  await seed((db) => setDoc(doc(db, 'notify_gates/amy'), { windowStart: new Date(Date.now() - 2 * 3600 * 1000), count: 30, lastAt: new Date() }));
  await assertSucceeds(sendInvite(as('amy'), 'amy', 'dan', invite('dan')));
});
await t('group invite: not to someone who blocked you, not with other words, not with extra fields', async () => {
  await seed((db) => setDoc(doc(db, 'notify_gates/amy'), { windowStart: new Date(Date.now() - 2 * 3600 * 1000), count: 1, lastAt: new Date() }));
  await assertFails(sendInvite(as('amy'), 'amy', 'cal', invite('cal')));
  await assertFails(sendInvite(as('amy'), 'amy', 'eve', { ...invite('eve'), message: 'x'.repeat(501) }));
  await assertFails(sendInvite(as('amy'), 'amy', 'eve', { ...invite('eve'), link: 'https://evil' }));
  await assertSucceeds(sendInvite(as('amy'), 'amy', 'eve', invite('eve')));
});
await t('reviews: a blocked friend cannot list your friends-only reviews', () =>
  assertFails(getDocs(query(collection(as('dov'), 'reviews'), where('userId', '==', 'rae'), where('hidden', '==', false)))));
await t('replies and reports: only on reviews you can see', async () => {
  await assertFails(addDoc(collection(as('zed'), 'reviews/rae_lmP/replies'), { uid: 'zed', userName: 'z', text: 'hi', createdAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(as('zed'), 'reviews/rae_lmP'), { reportedBy: ['zed'] }));
});

console.log('save_errors (why a save failed, admin-only)');
await reset();
const saveErr = (o = {}) => ({ uid: 'ann', kind: 'rating', source: 'checkin', landmarkId: 'abaco-beach-resort', region: 'abacos',
  code: 'permission-denied', message: 'Missing or insufficient permissions.', attempt: 0, online: true, createdAt: serverTimestamp(), ...o });
await t('save_errors: you can log your own failed save', () => assertSucceeds(addDoc(collection(as('ann'), 'save_errors'), saveErr())));
await t('save_errors: not as someone else, not with extra fields, not oversized', async () => {
  await assertFails(addDoc(collection(as('bob'), 'save_errors'), saveErr()));
  await assertFails(addDoc(collection(as('ann'), 'save_errors'), saveErr({ lat: 1 })));
  await assertFails(addDoc(collection(as('ann'), 'save_errors'), saveErr({ message: 'x'.repeat(501) })));
  await assertFails(addDoc(collection(as('ann'), 'save_errors'), saveErr({ kind: 'other' })));
});
await t('save_errors: only the admin reads them', async () => {
  await seed((db) => setDoc(doc(db, 'save_errors/e1'), { ...saveErr(), createdAt: 1 }));
  await assertFails(getDoc(doc(as('ann'), 'save_errors/e1')));
  await assertSucceeds(getDoc(doc(env.authenticatedContext('owner', { email: ADMIN_EMAIL, email_verified: true }).firestore(), 'save_errors/e1')));
});

console.log('mission_photos (photo missions, server-written)');
await reset();
await seed((db) => setDoc(doc(db, 'mission_photos/ann_abaco-beach-resort'), { userId: 'ann', landmarkId: 'abaco-beach-resort', passed: true, points: 10 }));
await t('mission_photos: the owner reads theirs, nobody else does', async () => {
  await assertSucceeds(getDoc(doc(as('ann'), 'mission_photos/ann_abaco-beach-resort')));
  await assertFails(getDoc(doc(as('bob'), 'mission_photos/ann_abaco-beach-resort')));
});
await t('mission_photos: no app can mark a mission passed or pay itself', async () => {
  await assertFails(setDoc(doc(as('ann'), 'mission_photos/ann_x'), { userId: 'ann', landmarkId: 'x', passed: true, points: 10 }));
  await assertFails(updateDoc(doc(as('ann'), 'mission_photos/ann_abaco-beach-resort'), { points: 1000 }));
});

await t('ai_errors: only the admin reads them, no app writes them', async () => {
  await seed((db) => setDoc(doc(db, 'ai_errors/e1'), { feature: 'photo-check', message: 'x' }));
  await assertFails(getDoc(doc(as('ann'), 'ai_errors/e1')));
  await assertFails(setDoc(doc(as('ann'), 'ai_errors/e2'), { feature: 'x' }));
  await assertSucceeds(getDoc(doc(env.authenticatedContext('owner', { email: ADMIN_EMAIL, email_verified: true }).firestore(), 'ai_errors/e1')));
});

console.log('streak days (anti-farming item 2): cards and scores are the server\'s; entries hold only answers');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'streaks/ann_bob'), { memberIds: ['ann', 'bob'], count: 0, best: 0 });
  await setDoc(doc(db, 'streaks/ann_bob/days/2026-10-23'), { cards: ['a', 'b', 'c'], cityId: 'miami' });
});
await t('members read the day\'s cards; nobody writes them', async () => {
  await assertSucceeds(getDoc(doc(as('ann'), 'streaks/ann_bob/days/2026-10-23')));
  await assertFails(getDoc(doc(as('zed'), 'streaks/ann_bob/days/2026-10-23')));
  await assertFails(setDoc(doc(as('ann'), 'streaks/ann_bob/days/2026-10-23'), { cards: ['x', 'y', 'z'] }));
  await assertFails(setDoc(doc(as('ann'), 'streaks/ann_bob/days/2026-10-24'), { scores: { ann: 3 } }));
});
await t('an entry holds your answers, nothing else, and never the server\'s notifiedPartner', async () => {
  const e = (o = {}) => ({ uid: 'ann', ratings: { a: 'yes' }, guesses: { a: 'no' }, updatedAt: serverTimestamp(), ...o });
  await assertSucceeds(setDoc(doc(as('ann'), 'streaks/ann_bob/days/2026-10-23/entries/ann'), e()));
  await assertFails(setDoc(doc(as('ann'), 'streaks/ann_bob/days/2026-10-23/entries/ann'), e({ score: 3 })));
  await assertFails(setDoc(doc(as('ann'), 'streaks/ann_bob/days/2026-10-23/entries/ann'), e({ notifiedPartner: true })));
  const many = Object.fromEntries([...Array(11)].map((_, i) => [`id${i}`, 'yes']));
  await assertFails(setDoc(doc(as('ann'), 'streaks/ann_bob/days/2026-10-23/entries/ann'), e({ ratings: many })));
  await assertFails(setDoc(doc(as('bob'), 'streaks/ann_bob/days/2026-10-23/entries/ann'), e()));
});

console.log('photo caps (anti-farming item 4)');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'users/pam'), { uid: 'pam', username: 'pam', public: true });
  await setDoc(doc(db, 'checkins/pam_lm'), { userId: 'pam', landmarkId: 'lm', points: 0, photoURLs: ['a'] });
  await setDoc(doc(db, 'checkins/pam_old'), { userId: 'pam', landmarkId: 'old', points: 0, photoURLs: [...Array(12)].map((_, i) => `p${i}`) });
});
await t('a check-in takes at most 9 photos; an older list over 9 may stay, never grow', async () => {
  const db = as('pam');
  await assertSucceeds(updateDoc(doc(db, 'checkins/pam_lm'), { photoURLs: [...Array(9)].map((_, i) => `p${i}`) }));
  await assertFails(updateDoc(doc(db, 'checkins/pam_lm'), { photoURLs: [...Array(10)].map((_, i) => `p${i}`) }));
  await assertSucceeds(updateDoc(doc(db, 'checkins/pam_old'), { userName: 'Pam' }));
  await assertFails(updateDoc(doc(db, 'checkins/pam_old'), { photoURLs: [...Array(13)].map((_, i) => `p${i}`) }));
});
await t('photo fingerprints are server-only', async () => {
  await assertFails(setDoc(doc(as('pam'), 'photo_hashes/abc'), { uid: 'pam' }));
  await assertFails(getDoc(doc(as('pam'), 'photo_hashes/abc')));
});

console.log('custom landmarks: moderation (anti-farming item 6/7)');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'custom_landmarks/ok1'), { id: 'ok1', name: 'Approved', status: 'approved', createdBy: 'sam', createdAt: new Date(1795417200000 + 60000) });
  await setDoc(doc(db, 'custom_landmarks/old1'), { id: 'old1', name: 'Grandfathered', status: 'pending', createdBy: 'sam', createdAt: new Date(1790000000000) });
  await setDoc(doc(db, 'custom_landmarks/new1'), { id: 'new1', name: 'Waiting', status: 'pending', createdBy: 'sam', createdAt: new Date(1795417200000 + 60000) });
});
await t('everyone lists approved and grandfathered landmarks', async () => {
  const db = as('tom');
  await assertSucceeds(getDocs(query(collection(db, 'custom_landmarks'), where('status', '==', 'approved'))));
  await assertSucceeds(getDocs(query(collection(db, 'custom_landmarks'), where('createdAt', '<', new Date(1795417200000)))));
  await assertSucceeds(getDoc(doc(db, 'custom_landmarks/ok1')));
  await assertSucceeds(getDoc(doc(db, 'custom_landmarks/old1')));
});
await t('exploit: a pending landmark is no longer listed or readable by everyone', async () => {
  const db = as('tom');
  await assertFails(getDocs(collection(db, 'custom_landmarks')));
  await assertFails(getDoc(doc(db, 'custom_landmarks/new1')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'custom_landmarks/new1')));
});
await t('its submitter (and the admin) still see it; a submitter cannot approve their own', async () => {
  await assertSucceeds(getDoc(doc(as('sam'), 'custom_landmarks/new1')));
  await assertSucceeds(getDocs(query(collection(as('sam'), 'custom_landmarks'), where('createdBy', '==', 'sam'))));
  await assertSucceeds(getDoc(doc(env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: true }).firestore(), 'custom_landmarks/new1')));
  await assertFails(updateDoc(doc(as('sam'), 'custom_landmarks/new1'), { status: 'approved' }));
});

console.log('group trips: invite and accept (anti-farming item 8)');
await reset();
await seed(async (db) => {
  await setDoc(doc(db, 'group_trips/g1'), { ownerUid: 'own', memberUids: ['own', 'mem'], memberNames: { own: 'Own', mem: 'Mem' }, invitedUids: ['inv'], invitedNames: { inv: 'Inv' }, name: 'Trip', regionId: 'miami', landmarkIds: [] });
  await setDoc(doc(db, 'blocks/blk_own'), { blockerUid: 'blk', blockedUid: 'own' });
  for (const [a, b] of [['own', 'inv'], ['own', 'blk'], ['mem', 'pal'], ['mem', 'x1'], ['mem', 'x2'], ['own', 'f1'], ['own', 'f2']]) {
    await setDoc(doc(db, `friend_edges/${a}_${b}`), { owner: a, friend: b });
  }
});
const trip = (o = {}) => ({ ownerUid: 'own', name: 'New', regionId: 'miami', landmarkIds: [], memberUids: ['own'], memberNames: { own: 'Own' }, invitedUids: [], invitedNames: {}, createdAt: serverTimestamp(), ...o });
const tripInvite = (to, tripId, name) => ({ type: 'group_invite', message: `You were invited to a group trip: ${name}`, landmarkId: null, groupTripId: tripId, featureRequestId: null, bugReportId: null, read: false, createdAt: serverTimestamp() });
await t('a new trip starts with only its owner', () => assertSucceeds(setDoc(doc(as('own'), 'group_trips/n1'), trip())));
await t('attack 7: a new trip invites one friend, in the same write as the allowance and the notice', async () => {
  const db = as('own');
  // (A plain create with friends invited is the old builds' shape, still
  // accepted for friends: see the LEGACY tests below.)
  await assertFails(setDoc(doc(db, 'group_trips/n5'), trip({ invitedUids: ['vic'], invitedNames: { vic: 'Vic' } })));
  await assertFails(sendInvite(db, 'own', 'f1', tripInvite('f1', 'n5', 'New'), { also: (b) => b.set(doc(db, 'group_trips/n5'), trip({ invitedUids: ['f1', 'vic'] })) }));
  await assertFails(sendInvite(db, 'own', 'vic', tripInvite('vic', 'n5', 'New'), { also: (b) => b.set(doc(db, 'group_trips/n5'), trip({ invitedUids: ['vic'] })) }));
  await assertSucceeds(sendInvite(db, 'own', 'f1', tripInvite('f1', 'n5', 'New'), { also: (b) => b.set(doc(db, 'group_trips/n5'), trip({ invitedUids: ['f1'], invitedNames: { f1: 'F1' } })) }));
});
await t('exploit: a new trip must carry the server time as createdAt (no backdating or a far-future date to stretch the itinerary bonus window)', async () => {
  await assertFails(setDoc(doc(as('own'), 'group_trips/n3'), trip({ createdAt: new Date(Date.now() + 3 * 24 * 3600 * 1000) })));
  await assertFails(setDoc(doc(as('own'), 'group_trips/n3'), trip({ createdAt: new Date(Date.now() - 3600 * 1000) })));
  const { createdAt, ...noTime } = trip();
  await assertFails(setDoc(doc(as('own'), 'group_trips/n3'), noTime));
  // createdAt never changes after: not an editable field for anyone.
  await assertFails(updateDoc(doc(as('own'), 'group_trips/g1'), { createdAt: serverTimestamp() }));
});
await t('exploit: the owner cannot put a second member in (to unlock the group itinerary bonus); only the invited person joins, by themselves', async () => {
  await assertFails(updateDoc(doc(as('own'), 'group_trips/g1'), { memberUids: arrayUnion('inv'), 'memberNames.inv': 'Inv', invitedUids: arrayRemove('inv') }));
  await assertFails(setDoc(doc(as('own'), 'group_trips/n4'), trip({ memberUids: ['own', 'inv'], memberNames: { own: 'Own', inv: 'Inv' }, invitedUids: [] })));
});
await t('exploit: creating a trip with someone else already a member is refused', () =>
  assertFails(setDoc(doc(as('own'), 'group_trips/n2'), trip({ memberUids: ['own', 'vic'], memberNames: { own: 'Own', vic: 'Vic' } }))));
await t('exploit: a member can no longer put someone straight into a trip', async () => {
  await assertFails(updateDoc(doc(as('mem'), 'group_trips/g1'), { memberUids: arrayUnion('vic'), 'memberNames.vic': 'Vic' }));
  await assertFails(updateDoc(doc(as('own'), 'group_trips/g1'), { memberUids: arrayUnion('vic'), 'memberNames.vic': 'Vic' }));
});
await t('a member invites one friend at a time; not someone blocking the inviter', async () => {
  const mem = as('mem');
  const inviteTo = (db, me, to, update) => sendInvite(db, me, to, tripInvite(to, 'g1', 'Trip'), { also: (b) => b.update(doc(db, 'group_trips/g1'), update) });
  // The invite alone (the old builds' shape) only to a friend.
  await assertFails(updateDoc(doc(mem, 'group_trips/g1'), { invitedUids: arrayUnion('vic'), 'invitedNames.vic': 'Vic' }));
  await assertSucceeds(inviteTo(mem, 'mem', 'pal', { invitedUids: arrayUnion('pal'), 'invitedNames.pal': 'Pal' }));
  await assertFails(inviteTo(mem, 'mem', 'x1', { invitedUids: arrayUnion('x1', 'x2') }));
  await assertFails(inviteTo(as('own'), 'own', 'blk', { invitedUids: arrayUnion('blk') }));
  await assertFails(inviteTo(as('out'), 'out', 'out', { invitedUids: arrayUnion('out') }));
});
await t('the invited person sees the trip, and accepts only for themselves', async () => {
  await assertSucceeds(getDoc(doc(as('inv'), 'group_trips/g1')));
  await assertSucceeds(getDocs(query(collection(as('inv'), 'group_trips'), where('invitedUids', 'array-contains', 'inv'))));
  await assertFails(updateDoc(doc(as('inv'), 'group_trips/g1'), { invitedUids: arrayRemove('inv'), memberUids: arrayUnion('inv', 'vic') }));
  await assertFails(updateDoc(doc(as('inv'), 'group_trips/g1'), { invitedUids: arrayRemove('inv'), landmarkIds: ['x'] }));
  await assertFails(updateDoc(doc(as('inv'), 'group_trips/g1'), { landmarkIds: ['x'] }));
  await assertSucceeds(updateDoc(doc(as('inv'), 'group_trips/g1'), { invitedUids: arrayRemove('inv'), 'invitedNames.inv': deleteField(), memberUids: arrayUnion('inv'), 'memberNames.inv': 'Inv' }));
  await assertSucceeds(updateDoc(doc(as('inv'), 'group_trips/g1'), { landmarkIds: ['x'] }));
});
await t('declining takes you off the list without joining', async () => {
  await assertSucceeds(updateDoc(doc(as('pal'), 'group_trips/g1'), { invitedUids: arrayRemove('pal'), 'invitedNames.pal': deleteField() }));
  await assertFails(getDoc(doc(as('pal'), 'group_trips/g1')));
});
await t('the owner can still remove a member', () =>
  assertSucceeds(updateDoc(doc(as('own'), 'group_trips/g1'), { memberUids: arrayRemove('mem'), 'memberNames.mem': deleteField() })));

console.log('field allowlists (anti-farming item 9)');
await reset();
await t('friend requests, blocks: the app\'s own shapes work', async () => {
  await assertSucceeds(setDoc(doc(as('ann'), 'friend_requests/ann_bob'), { from: 'ann', fromName: 'Ann', to: 'bob', toName: 'Bob', status: 'pending', createdAt: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(as('ann'), 'blocks/ann_zed'), { blockerUid: 'ann', blockedUid: 'zed', blockedName: null, createdAt: serverTimestamp() }));
});
await t('exploit: extra or oversized fields on friend requests and blocks are refused', async () => {
  await assertFails(setDoc(doc(as('ann'), 'friend_requests/ann_cal'), { from: 'ann', fromName: 'Ann', to: 'cal', toName: 'Cal', status: 'accepted', createdAt: serverTimestamp() }));
  await assertFails(setDoc(doc(as('ann'), 'friend_requests/ann_cal'), { from: 'ann', fromName: 'x'.repeat(81), to: 'cal', toName: 'Cal', status: 'pending', createdAt: serverTimestamp() }));
  await assertFails(setDoc(doc(as('ann'), 'friend_requests/ann_cal'), { from: 'ann', fromName: 'Ann', to: 'cal', toName: 'Cal', status: 'pending', createdAt: serverTimestamp(), points: 99 }));
  await assertFails(setDoc(doc(as('ann'), 'blocks/ann_cal'), { blockerUid: 'ann', blockedUid: 'cal', blockedName: 'x'.repeat(5000), createdAt: serverTimestamp() }));
});
await t('exploit: pick answers carry only their own fields', async () => {
  const pf = (o = {}) => ({ userId: 'ann', landmarkId: 'pmX', region: 'miami', name: 'X', categories: ['a'], verdict: 'yes', at: Date.now(), near: null, updatedAt: serverTimestamp(), ...o });
  await assertSucceeds(setDoc(doc(as('ann'), 'pick_feedback/ann_pmX'), pf()));
  await assertFails(setDoc(doc(as('ann'), 'pick_feedback/ann_pmX'), pf({ streakCount: 99 })));
  await assertFails(setDoc(doc(as('ann'), 'pick_feedback/ann_pmX'), pf({ categories: Array(21).fill('a') })));
  await assertFails(setDoc(doc(as('ann'), 'pick_feedback/ann_pmX'), pf({ name: 'x'.repeat(201) })));
  await assertFails(setDoc(doc(as('ann'), 'pick_feedback/ann_pmX'), pf({ near: { lat: 1, lng: 2, home: true } })));
});
await t('exploit: a planning event cannot claim more minutes than its stops', async () => {
  const pe = (o = {}) => ({ userId: 'ann', stopsCount: 3, generationMs: 4000, minutesSaved: 35, createdAt: serverTimestamp(), ...o });
  await assertSucceeds(addDoc(collection(as('ann'), 'planning_events'), pe()));
  await assertFails(addDoc(collection(as('ann'), 'planning_events'), pe({ minutesSaved: 100000 })));
  await assertFails(addDoc(collection(as('ann'), 'planning_events'), pe({ stopsCount: 5000, minutesSaved: 1000 })));
  await assertFails(addDoc(collection(as('ann'), 'planning_events'), pe({ extra: 1 })));
});
await t('exploit: feature requests are capped like the form', async () => {
  const fr = (o = {}) => ({ userId: 'ann', userName: 'Ann', title: 'T', description: 'D', reason: 'R', status: 'pending', createdAt: serverTimestamp(), ...o });
  await assertSucceeds(addDoc(collection(as('ann'), 'feature_requests'), fr()));
  await assertFails(addDoc(collection(as('ann'), 'feature_requests'), fr({ description: 'x'.repeat(1001) })));
  await assertFails(addDoc(collection(as('ann'), 'feature_requests'), fr({ status: 'approved' })));
  await assertFails(addDoc(collection(as('ann'), 'feature_requests'), fr({ html: '<b>' })));
});

console.log('admin panel: announcement banner and admin settings (2026-11-23)');
await reset();
{
  const admin = env.authenticatedContext('adminUid', { email: ADMIN_EMAIL, email_verified: true }).firestore();
  await t('Admin Mode off: the admin cannot touch the banner either', async () => {
    await assertFails(setDoc(doc(admin, 'app_config/announcement'), { message: 'Hello', updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(admin, 'admin_settings/adminUid'), { adminMode: false, checkinAnywhere: true, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(admin, 'app_config/announcement'), { message: 'Hello', updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(admin, 'admin_settings/adminUid'), { adminMode: true, checkinAnywhere: true, updatedAt: serverTimestamp() }));
  });
  await t('anyone (even signed out) reads the banner; only the admin writes it, with Admin Mode on', async () => {
    await assertSucceeds(setDoc(doc(admin, 'app_config/announcement'), { message: 'Hello', updatedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'app_config/announcement')));
    await assertSucceeds(getDoc(doc(as('ann'), 'app_config/announcement')));
    await assertFails(setDoc(doc(as('ann'), 'app_config/announcement'), { message: 'Spam', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(admin, 'app_config/announcement'), { message: 'x'.repeat(281), updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(admin, 'app_config/other'), { message: 'x', updatedAt: serverTimestamp() }));
  });
  await t("the admin's settings: only that account, its own doc", async () => {
    await assertSucceeds(setDoc(doc(admin, 'admin_settings/adminUid'), { checkinAnywhere: false, updatedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(doc(admin, 'admin_settings/adminUid')));
    await assertFails(getDoc(doc(as('ann'), 'admin_settings/adminUid')));
    await assertFails(setDoc(doc(as('ann'), 'admin_settings/ann'), { checkinAnywhere: true, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(admin, 'admin_settings/someoneElse'), { checkinAnywhere: true, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as('ann'), 'admin_settings/ann'), { adminMode: true, checkinAnywhere: true, updatedAt: serverTimestamp() }));
  });
}

// Mapr chats are permanent, with a per-person archive (owner, 2026-11-23).
await reset();
{
  const chat = (over = {}) => ({ ownerUid: 'ann', memberUids: ['ann'], projectId: null, title: 'Trip', messagesJson: '[{"role":"user","text":"hi"}]', regionIds: [], rev: 1, ...over });
  await seed((db) => setDoc(doc(db, 'mapr_chats/c1'), chat()));
  await seed((db) => setDoc(doc(db, 'mapr_projects/p1'), { ownerUid: 'ann', memberUids: ['ann', 'bob'], memberNames: {}, name: 'P', instructions: '' }));
  await seed((db) => setDoc(doc(db, 'mapr_chats/c2'), chat({ memberUids: ['ann', 'bob'], projectId: 'p1' })));
  await t('nobody can delete a Mapr chat, not even its owner', async () => {
    await assertFails(deleteDoc(doc(as('ann'), 'mapr_chats/c1')));
    await assertFails(deleteDoc(doc(as('bob'), 'mapr_chats/c2')));
    await assertFails(deleteDoc(doc(as('ann'), 'mapr_chats/c2')));
  });
  await t('the owner archives and unarchives a chat', async () => {
    await assertSucceeds(updateDoc(doc(as('ann'), 'mapr_chats/c1'), { archivedUids: arrayUnion('ann') }));
    await assertSucceeds(updateDoc(doc(as('ann'), 'mapr_chats/c1'), { archivedUids: arrayRemove('ann') }));
  });
  await t('in a shared project each person archives only for themselves', async () => {
    await assertSucceeds(updateDoc(doc(as('bob'), 'mapr_chats/c2'), { archivedUids: arrayUnion('bob') }));
    await assertFails(updateDoc(doc(as('bob'), 'mapr_chats/c2'), { archivedUids: arrayUnion('ann') }));
    await assertFails(updateDoc(doc(as('ann'), 'mapr_chats/c2'), { archivedUids: arrayRemove('bob') }));
    await assertFails(updateDoc(doc(as('carl'), 'mapr_chats/c2'), { archivedUids: arrayUnion('carl') }));
  });
  await t("a chat can't be emptied, but it can still grow", async () => {
    await assertFails(updateDoc(doc(as('ann'), 'mapr_chats/c1'), { messagesJson: '[]' }));
    await assertFails(setDoc(doc(as('ann'), 'mapr_chats/c1'), chat({ messagesJson: '[]' })));
    await assertSucceeds(updateDoc(doc(as('ann'), 'mapr_chats/c1'), { messagesJson: '[{"role":"user","text":"hi"},{"role":"assistant","text":"hello"}]', rev: 2 }));
  });
}

// Pro and offline check-ins (owner, 2026-11-24): server-written only.
await reset();
{
  await seed((db) => setDoc(doc(db, 'entitlements/ann'), { pro: true }));
  await t('an account reads its own Pro flag; nobody else does and nobody writes it', async () => {
    await assertSucceeds(getDoc(doc(as('ann'), 'entitlements/ann')));
    await assertFails(getDoc(doc(as('bob'), 'entitlements/ann')));
    await assertFails(setDoc(doc(as('bob'), 'entitlements/bob'), { pro: true }));
    await assertFails(updateDoc(doc(as('ann'), 'entitlements/ann'), { pro: false }));
  });
  // App Store purchases (docs/storekit-server.md): server-only.
  await seed((db) => Promise.all([setDoc(doc(db, 'store_transactions/1000'), { uid: 'ann' }), setDoc(doc(db, 'store_notifications/n1'), { type: 'TEST' })]));
  await t('store_transactions and store_notifications: no client reads or writes them', async () => {
    await assertFails(getDoc(doc(as('ann'), 'store_transactions/1000')));
    await assertFails(setDoc(doc(as('ann'), 'store_transactions/2000'), { uid: 'ann' }));
    await assertFails(getDoc(doc(as('ann'), 'store_notifications/n1')));
    await assertFails(setDoc(doc(as('ann'), 'store_notifications/n2'), { type: 'TEST' }));
  });
  await seed((db) => setDoc(doc(db, 'mapr_taste/ann'), { rated: 2 }));
  await t("Mapr's taste memory: the account reads its own, nobody writes it", async () => {
    await assertSucceeds(getDoc(doc(as('ann'), 'mapr_taste/ann')));
    await assertFails(getDoc(doc(as('bob'), 'mapr_taste/ann')));
    await assertFails(setDoc(doc(as('ann'), 'mapr_taste/ann'), { rated: 99 }));
  });
  await t('offline check-in records are server-only', async () => {
    await assertFails(setDoc(doc(as('ann'), 'offline_checkins/ann_x'), { result: {} }));
    await assertFails(setDoc(doc(as('ann'), 'offline_checkin_days/ann_2026-11-24'), { count: 0 }));
    await assertFails(getDoc(doc(as('ann'), 'offline_checkin_days/ann_2026-11-24')));
  });
}

// Security pass item 1 (2026-12-02): the admin panel's edit tools need the
// verified admin email AND Admin Mode on (admin_settings/{uid}.adminMode),
// checked here, not just in the app. A normal account, an unverified admin
// email, and the admin with Admin Mode off are all refused.
console.log('admin edit tools: verified admin + Admin Mode on, server side');
{
  await reset();
  const ADMIN_UID = 'adminUid';
  const admin = env.authenticatedContext(ADMIN_UID, { email: ADMIN_EMAIL, email_verified: true }).firestore();
  const unverified = env.authenticatedContext('fake', { email: ADMIN_EMAIL, email_verified: false }).firestore();
  const modeOff = () => seed((db) => setDoc(doc(db, `admin_settings/${ADMIN_UID}`), { adminMode: false, checkinAnywhere: true }));
  const modeOn = () => seed((db) => setDoc(doc(db, `admin_settings/${ADMIN_UID}`), { adminMode: true, checkinAnywhere: true }));
  const pin = (db, by) => setDoc(doc(db, 'landmark_overrides/park-city__town-lift-plaza'), { region: 'park-city', id: 'town-lift-plaza', name: 'Town Lift Plaza', lat: 40.6479, lng: -111.4986, updatedAt: serverTimestamp(), updatedBy: by });
  const edit = (db) => setDoc(doc(db, 'landmark_edits/park-city__town-lift-plaza'), { name: 'Town Lift' });
  const redate = (db) => updateDoc(doc(db, 'checkins/ann_lm1'), { createdAt: new Date(1795000000000) });
  const approve = (db) => updateDoc(doc(db, 'custom_landmarks/p1'), { status: 'approved' });
  await seed(async (db) => {
    await setDoc(doc(db, 'checkins/ann_lm1'), { userId: 'ann', landmarkId: 'lm1', createdAt: new Date(1790000000000) });
    await setDoc(doc(db, 'custom_landmarks/p1'), { id: 'p1', name: 'Pending pin', status: 'pending', createdBy: 'sam', createdAt: new Date(1790000000000) });
    await setDoc(doc(db, 'custom_landmarks/p2'), { id: 'p2', name: 'Another pin', status: 'pending', createdBy: 'sam', createdAt: new Date(1790000000000) });
  });

  await t('a normal account cannot move pins, edit landmarks, redate check-ins, approve or delete pins', async () => {
    await assertFails(pin(as('hal'), 'hal'));
    await assertFails(edit(as('hal')));
    await assertFails(redate(as('hal')));
    await assertFails(approve(as('hal')));
    await assertFails(deleteDoc(doc(as('hal'), 'custom_landmarks/p2')));
  });
  await t('an unverified account using the admin email cannot either', async () => {
    await assertFails(pin(unverified, 'fake'));
    await assertFails(edit(unverified));
    await assertFails(redate(unverified));
    await assertFails(approve(unverified));
  });
  await t('the admin with Admin Mode off (or never set) is refused by the server', async () => {
    for (const setMode of [async () => {}, modeOff]) {
      await setMode();
      await assertFails(pin(admin, ADMIN_UID));
      await assertFails(edit(admin));
      await assertFails(redate(admin));
      await assertFails(approve(admin));
      await assertFails(deleteDoc(doc(admin, 'custom_landmarks/p2')));
    }
  });
  await t('the admin with Admin Mode on can use every edit tool', async () => {
    await modeOn();
    await assertSucceeds(pin(admin, ADMIN_UID));
    await assertSucceeds(deleteDoc(doc(admin, 'landmark_overrides/park-city__town-lift-plaza')));
    await assertSucceeds(edit(admin));
    await assertSucceeds(redate(admin));
    await assertSucceeds(approve(admin));
    await assertSucceeds(deleteDoc(doc(admin, 'custom_landmarks/p2')));
  });
  await t('a pin\'s creator can still delete their own pin without any admin switch', async () => {
    await seed((db) => setDoc(doc(db, 'custom_landmarks/p3'), { id: 'p3', name: 'Mine', status: 'pending', createdBy: 'sam', createdAt: new Date(1790000000000) }));
    await assertSucceeds(deleteDoc(doc(as('sam'), 'custom_landmarks/p3')));
  });
  await t('nobody but the verified admin can turn on Admin Mode or the radius bypass', async () => {
    await assertFails(setDoc(doc(as('hal'), 'admin_settings/hal'), { adminMode: true, checkinAnywhere: true, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(unverified, 'admin_settings/fake'), { adminMode: true, checkinAnywhere: true, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as('hal'), `admin_settings/${ADMIN_UID}`), { adminMode: true, checkinAnywhere: true, updatedAt: serverTimestamp() }));
  });
}

console.log('guest (anonymous) accounts: private until linked');
await reset();
{
  // The iPhone app's guest: signed in anonymously, no email, until sign-up
  // links it (same uid, a new token that no longer says 'anonymous').
  const guest = (uid) => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();
  const linked = (uid) => env.authenticatedContext(uid, { email: `${uid}@x.com`, email_verified: true, firebase: { sign_in_provider: 'password' } }).firestore();
  await seed(async (db) => {
    await setDoc(doc(db, 'users/gia'), { uid: 'gia', bonusPoints: 0 });
    await setDoc(doc(db, 'users/ivy'), { uid: 'ivy', username: 'ivy', public: true });
    await setDoc(doc(db, 'reviews/ivy_lm'), { userId: 'ivy', landmarkId: 'lm', stars: 5, ratingTier: 'highly-recommend', comment: 'c', hidden: false, reportedBy: [], visibility: 'public' });
    await setDoc(doc(db, 'custom_landmarks/p9'), { id: 'p9', name: 'Mural', status: 'approved', createdBy: 'ivy', createdAt: new Date(1790000000000) });
  });
  const welcome = (db) => {
    const b = writeBatch(db);
    b.set(doc(db, 'users/gia'), { onboardingCompleted: true, bonusPoints: increment(10) }, { merge: true });
    b.set(doc(db, 'onboarding_payouts/gia'), { createdAt: serverTimestamp() });
    b.set(doc(db, 'leaderboard_entries/weekly_2026-W49_gia'), { userId: 'gia', userName: 'g', period: 'weekly', periodKey: '2026-W49', points: increment(10), updatedAt: serverTimestamp() }, { merge: true });
    return b.commit();
  };
  await t('a guest still saves its own check-in (at 0 points)', () =>
    assertSucceeds(setDoc(doc(guest('gia'), 'checkins/gia_lm'), ck({ userId: 'gia' }))));
  await t('a guest cannot claim a username; the same account once linked can', async () => {
    await assertFails(setDoc(doc(guest('gia'), 'usernames/gia_g'), { uid: 'gia' }));
    await assertSucceeds(setDoc(doc(linked('gia'), 'usernames/gia_g'), { uid: 'gia' }));
  });
  await t('a guest gets no welcome bonus (no marker, no board rise); the same account once linked does', async () => {
    await assertFails(welcome(guest('gia')));
    await assertFails(setDoc(doc(guest('gia'), 'onboarding_payouts/gia'), { createdAt: serverTimestamp() }));
    await assertSucceeds(welcome(linked('gia')));
  });
  await t('a guest writes no leaderboard row, not even at 0 points', async () => {
    const row = { userId: 'gwen', userName: 'g', period: 'weekly', periodKey: '2026-W49', points: 0, updatedAt: serverTimestamp() };
    await assertFails(setDoc(doc(guest('gwen'), 'leaderboard_entries/weekly_2026-W49_gwen'), row));
    await assertSucceeds(setDoc(doc(linked('gwen'), 'leaderboard_entries/weekly_2026-W49_gwen'), row));
    await assertFails(updateDoc(doc(guest('gwen'), 'leaderboard_entries/weekly_2026-W49_gwen'), { userName: 'x' }));
  });
  await t('a guest sends no friend request and accepts none', async () => {
    const req = (from) => ({ from, fromName: from, to: 'ivy', toName: 'ivy', status: 'pending', createdAt: serverTimestamp() });
    await assertFails(setDoc(doc(guest('gil'), 'friend_requests/gil_ivy'), req('gil')));
    await assertSucceeds(setDoc(doc(linked('gil'), 'friend_requests/gil_ivy'), req('gil')));
    await seed((db) => setDoc(doc(db, 'friend_requests/ivy_gus'), { from: 'ivy', to: 'gus', status: 'pending' }));
    await assertFails(setDoc(doc(guest('gus'), 'friend_edges/gus_ivy'), { owner: 'gus', friend: 'ivy', createdAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(linked('gus'), 'friend_edges/gus_ivy'), { owner: 'gus', friend: 'ivy', createdAt: serverTimestamp() }));
  });
  await t("a guest's profile and ratings stay private", async () => {
    await assertFails(setDoc(doc(guest('gia'), 'users/gia'), { public: true }, { merge: true }));
    await assertSucceeds(setDoc(doc(guest('gia'), 'users/gia'), { public: false }, { merge: true }));
    const r = { userId: 'gia', landmarkId: 'lm', stars: 5, ratingTier: 'highly-recommend', comment: '', hidden: false };
    // A starred review is saved with its landmark_ratings aggregate in one
    // write (security pass 4), as submitReview does; only visibility differs.
    const rate = (db, review) => {
      const b = writeBatch(db);
      b.set(doc(db, 'landmark_ratings/lm'), { landmarkId: 'lm', sum: 5, count: 1, avg: 5, updatedAt: serverTimestamp() }, { merge: true });
      b.set(doc(db, 'reviews/gia_lm'), review);
      return b.commit();
    };
    await assertFails(rate(guest('gia'), { ...r, visibility: 'public' }));
    await assertSucceeds(rate(guest('gia'), { ...r, visibility: 'private' }));
    await assertFails(updateDoc(doc(guest('gia'), 'reviews/gia_lm'), { visibility: 'public' }));
    await assertSucceeds(updateDoc(doc(linked('gia'), 'reviews/gia_lm'), { visibility: 'public' }));
  });
  await t('a guest cannot reply to, or report, a review or a place', async () => {
    await assertFails(setDoc(doc(guest('gil'), 'reviews/ivy_lm/replies/g1'), { uid: 'gil', text: 'hi', createdAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(linked('gil'), 'reviews/ivy_lm/replies/g1'), { uid: 'gil', text: 'hi', createdAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(guest('gus'), 'reviews/ivy_lm'), { reportedBy: ['gus'] }));
    await assertSucceeds(updateDoc(doc(linked('gus'), 'reviews/ivy_lm'), { reportedBy: ['gus'] }));
    await assertFails(updateDoc(doc(guest('gus'), 'custom_landmarks/p9'), { reportedBy: ['gus'] }));
    await assertSucceeds(updateDoc(doc(linked('gus'), 'custom_landmarks/p9'), { reportedBy: ['gus'] }));
  });
  await t('a guest with a verified email (set without linking) still cannot add a place or a public picture', async () => {
    const verifiedGuest = env.authenticatedContext('gem', { email: 'gem@x.com', email_verified: true, firebase: { sign_in_provider: 'anonymous' } }).firestore();
    await assertFails(setDoc(doc(verifiedGuest, 'custom_landmarks/gp1'), { region: 'r', id: 'gp1', name: 'Mine', lat: 1, lng: 2, status: 'pending', createdBy: 'gem', createdAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(linked('gem'), 'custom_landmarks/gp1'), { region: 'r', id: 'gp1', name: 'Mine', lat: 1, lng: 2, status: 'pending', createdBy: 'gem', createdAt: serverTimestamp() }));
    // No email-verification gate (owner, 2026-12-09): an unverified, linked
    // account can add one; a plain guest still can't.
    const unverified = env.authenticatedContext('uma', { email: 'uma@x.com', email_verified: false, firebase: { sign_in_provider: 'password' } }).firestore();
    await assertSucceeds(setDoc(doc(unverified, 'custom_landmarks/gp2'), { region: 'r', id: 'gp2', name: 'Mine', lat: 1, lng: 2, status: 'pending', createdBy: 'uma', createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(guest('gus'), 'custom_landmarks/gp3'), { region: 'r', id: 'gp3', name: 'Mine', lat: 1, lng: 2, status: 'pending', createdBy: 'gus', createdAt: serverTimestamp() }));
    const url = 'https://firebasestorage.googleapis.com/v0/b/landmark-hunters-284ab.firebasestorage.app/o/checkin_photos%2Flm%2Fgem_1.jpg?alt=media';
    await assertFails(setDoc(doc(verifiedGuest, 'community_photos/r__lm'), { region: 'r', id: 'lm', url, photoUid: 'gem', createdAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(linked('gem'), 'community_photos/r__lm'), { region: 'r', id: 'lm', url, photoUid: 'gem', createdAt: serverTimestamp() }));
  });
  await t('a check-in carries no held-payout flags from a phone (server only)', async () => {
    await assertFails(setDoc(doc(guest('gwen'), 'checkins/gwen_lm'), ck({ userId: 'gwen', payoutHeld: false })));
    await seed((db) => setDoc(doc(db, 'checkins/gwen_lm2'), { ...ck({ userId: 'gwen', landmarkId: 'lm2' }), createdAt: 1, presence: { verified: true }, payoutHeld: true }));
    await assertFails(updateDoc(doc(linked('gwen'), 'checkins/gwen_lm2'), { payoutHeld: false }));
  });
}

// Phone verification at sign-up is off (PHONE_VERIFY_AT_SIGNUP in
// src/lib/featureFlags.js, owner 2026-12-11). No rule reads a phone number
// (no phone_number claim, no 'phone' sign-in provider): a fresh email +
// password account, email unverified and no number, does everything a normal
// user does. Admin and dashboard access still need a verified email, with or
// without a number on the token.
console.log('no phone needed: normal writes without a verified number');
await reset();
{
  const fresh = (uid) => env.authenticatedContext(uid, { email: `${uid}@fake.test`, email_verified: false, firebase: { sign_in_provider: 'password' } }).firestore();
  await t('an account with no number (email unverified) saves its profile, a check-in, a rating and a group trip', async () => {
    const db = fresh('nia');
    await assertSucceeds(setDoc(doc(db, 'users/nia'), { uid: 'nia', public: false }, { merge: true }));
    await assertSucceeds(setDoc(doc(db, 'checkins/nia_lm'), ck({ userId: 'nia' })));
    const b = writeBatch(db);
    b.set(doc(db, 'landmark_ratings/lm'), { landmarkId: 'lm', sum: 5, count: 1, avg: 5, updatedAt: serverTimestamp() }, { merge: true });
    b.set(doc(db, 'reviews/nia_lm'), { userId: 'nia', landmarkId: 'lm', stars: 5, ratingTier: 'highly-recommend', comment: '', hidden: false, visibility: 'private' });
    await assertSucceeds(b.commit());
    await assertSucceeds(setDoc(doc(db, 'group_trips/nia-trip'), { ownerUid: 'nia', memberUids: ['nia'], memberNames: { nia: 'Nia' }, name: 'My trip', regionId: 'miami', landmarkIds: [], createdAt: serverTimestamp() }));
  });
  await t('an older account with a verified number still does the same (nobody locked out)', async () => {
    const db = env.authenticatedContext('pat', { email: 'pat@x.com', email_verified: true, phone_number: '+13055550100', firebase: { sign_in_provider: 'password' } }).firestore();
    await assertSucceeds(setDoc(doc(db, 'checkins/pat_lm'), ck({ userId: 'pat' })));
    await assertSucceeds(setDoc(doc(db, 'users/pat'), { uid: 'pat', public: false }, { merge: true }));
  });
  await t('a verified number never stands in for a verified email: the admin email unverified is not admin or dashboard', async () => {
    await seed(async (adb) => {
      await setDoc(doc(adb, 'checkins/erin_lm'), { userId: 'erin', points: 0, region: 'r', landmarkId: 'lm' });
      await setDoc(doc(adb, 'dashboard_access/admins'), { emails: [ADMIN_EMAIL], updatedAt: 1, updatedBy: ADMIN_EMAIL });
    });
    const withPhone = env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: false, phone_number: '+13055550100', firebase: { sign_in_provider: 'phone' } }).firestore();
    await assertFails(getDoc(doc(withPhone, 'checkins/erin_lm')));
    await assertFails(getDoc(doc(withPhone, 'dashboard_access/admins')));
    const verified = env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(verified, 'checkins/erin_lm')));
    await assertSucceeds(getDoc(doc(verified, 'dashboard_access/admins')));
  });
}

// Security pass item 5 (2026-12-03): text other people see is plain text.
// plainText() in firestore.rules refuses a "<" right before a letter, "/",
// "!" or "?" (an HTML-like tag); a "<" anywhere else still passes.
console.log('plain text: no markup in text other people see');
{
  await reset();
  const SCRIPT = '<script>alert(1)</script>';
  const IMG = 'Nice <img src=x onerror=alert(1)>';
  const FINE = ['I <3 it', 'a < b'];
  await seed(async (db) => {
    await setDoc(doc(db, 'users/ivy'), { uid: 'ivy', username: 'ivy', public: true });
    await setDoc(doc(db, 'reviews/ivy_lm'), { userId: 'ivy', landmarkId: 'lm', stars: 5, comment: 'c', hidden: false, reportedBy: [], visibility: 'public' });
    await setDoc(doc(db, 'group_trips/g1'), { ownerUid: 'own', memberUids: ['own'], memberNames: { own: 'Own' }, name: 'Trip', regionId: 'miami', landmarkIds: [] });
  });
  const rv = (o = {}) => ({ userId: 'ann', landmarkId: 'pt1', stars: 5, ratingTier: 'highly-recommend', comment: '', hidden: false, visibility: 'private', ...o });
  const reply = (text) => addDoc(collection(as('lou'), 'reviews/ivy_lm/replies'), { uid: 'lou', userName: 'Lou', text, createdAt: serverTimestamp() });
  const pin = (o = {}) => ({ id: 'cl1', name: 'Corner cafe', status: 'pending', createdBy: 'sam', createdAt: serverTimestamp(), ...o });
  const fr = (o = {}) => ({ userId: 'ann', userName: 'Ann', title: 'T', description: 'D', reason: 'R', status: 'pending', createdAt: serverTimestamp(), ...o });
  const trip = (o = {}) => ({ ownerUid: 'own', name: 'New', regionId: 'miami', landmarkIds: [], memberUids: ['own'], memberNames: { own: 'Own' }, createdAt: serverTimestamp(), ...o });

  await t('reviews: comment with markup refused on create', async () => {
    await assertFails(withAgg(as('ann'), 'pt1', rv({ comment: SCRIPT }), 5, 1));
    await assertFails(withAgg(as('ann'), 'pt1', rv({ comment: IMG }), 5, 1));
  });
  await t('reviews: plain comment with "<3" and "a < b" accepted on create', async () => {
    // Each case gets its own landmark, so both are real creates (not an
    // overwrite of the first).
    await assertSucceeds(withAgg(as('ann'), 'pt1', rv({ comment: FINE[0] }), 5, 1));
    await assertSucceeds(withAgg(as('ann'), 'pt2', rv({ landmarkId: 'pt2', comment: FINE[1] }), 5, 1));
  });
  await t('reviews: comment with markup refused on edit; plain edit accepted', async () => {
    await assertFails(setDoc(doc(as('ann'), 'reviews/ann_pt1'), rv({ comment: SCRIPT })));
    await assertFails(updateDoc(doc(as('ann'), 'reviews/ann_pt1'), { comment: IMG }));
    await assertSucceeds(updateDoc(doc(as('ann'), 'reviews/ann_pt1'), { comment: 'a < b, I <3 it' }));
  });
  await t('review replies: text with markup refused', async () => {
    await assertFails(reply(SCRIPT));
    await assertFails(reply(IMG));
  });
  await t('review replies: plain text with "<3" and "a < b" accepted', async () => {
    for (const text of FINE) await assertSucceeds(reply(text));
  });
  await t('custom_landmarks: name or summary with markup refused', async () => {
    await assertFails(setDoc(doc(as('sam'), 'custom_landmarks/cl1'), pin({ name: SCRIPT })));
    await assertFails(setDoc(doc(as('sam'), 'custom_landmarks/cl1'), pin({ name: IMG })));
    await assertFails(setDoc(doc(as('sam'), 'custom_landmarks/cl1'), pin({ summary: SCRIPT })));
    await assertFails(setDoc(doc(as('sam'), 'custom_landmarks/cl1'), pin({ summary: IMG })));
  });
  await t('custom_landmarks: plain name and summary with "<3" and "a < b" accepted', async () => {
    await assertSucceeds(setDoc(doc(as('sam'), 'custom_landmarks/cl1'), pin({ name: FINE[0], summary: FINE[1] })));
    await assertSucceeds(setDoc(doc(as('sam'), 'custom_landmarks/cl2'), pin({ id: 'cl2', name: FINE[1], summary: FINE[0] })));
  });
  await t('feature_requests: title or description with markup refused', async () => {
    await assertFails(addDoc(collection(as('ann'), 'feature_requests'), fr({ title: SCRIPT })));
    await assertFails(addDoc(collection(as('ann'), 'feature_requests'), fr({ title: IMG })));
    await assertFails(addDoc(collection(as('ann'), 'feature_requests'), fr({ description: SCRIPT })));
    await assertFails(addDoc(collection(as('ann'), 'feature_requests'), fr({ description: IMG })));
  });
  await t('feature_requests: plain title and description with "<3" and "a < b" accepted', async () => {
    await assertSucceeds(addDoc(collection(as('ann'), 'feature_requests'), fr({ title: FINE[0], description: FINE[1] })));
    await assertSucceeds(addDoc(collection(as('ann'), 'feature_requests'), fr({ title: FINE[1], description: FINE[0] })));
  });
  await t('group trips: name with markup refused on create and rename', async () => {
    await assertFails(setDoc(doc(as('own'), 'group_trips/n1'), trip({ name: SCRIPT })));
    await assertFails(setDoc(doc(as('own'), 'group_trips/n1'), trip({ name: IMG })));
    await assertFails(updateDoc(doc(as('own'), 'group_trips/g1'), { name: SCRIPT }));
  });
  await t('group trips: plain name with "<3" and "a < b" accepted on create and rename', async () => {
    await assertSucceeds(setDoc(doc(as('own'), 'group_trips/n1'), trip({ name: FINE[0] })));
    await assertSucceeds(setDoc(doc(as('own'), 'group_trips/n2'), trip({ name: FINE[1] })));
    await assertSucceeds(updateDoc(doc(as('own'), 'group_trips/g1'), { name: FINE[0] }));
  });

  // Docs saved before this rule may already hold markup. Only new or
  // changed text is checked, so other updates to them still go through.
  const OLD = '<b>old</b>';
  await seed(async (db) => {
    await setDoc(doc(db, 'reviews/ann_old'), rv({ landmarkId: 'old', comment: OLD }));
    await setDoc(doc(db, 'group_trips/g2'), {
      ownerUid: 'own', name: OLD, regionId: 'miami', landmarkIds: [],
      memberUids: ['own', 'mem'], memberNames: { own: 'Own', mem: 'Mem' },
      invitedUids: ['inv'], invitedNames: { inv: 'Inv' },
    });
  });
  await t('reviews: legacy comment with markup still allows the privacy sync update', async () => {
    // Same fields as _syncMyReviewVisibility in src/lib/reviews.js.
    await assertSucceeds(updateDoc(doc(as('ann'), 'reviews/ann_old'), { visibility: 'public', hidden: false }));
  });
  await t('reviews: legacy comment can not be changed to new markup', async () => {
    await assertFails(updateDoc(doc(as('ann'), 'reviews/ann_old'), { comment: SCRIPT }));
    await assertFails(updateDoc(doc(as('ann'), 'reviews/ann_old'), { comment: '<i>new</i>' }));
  });
  await t('group trips: legacy name with markup still allows accepting an invite', async () => {
    // Same write as acceptGroupInvite in src/lib/groupTrips.js.
    await assertSucceeds(updateDoc(doc(as('inv'), 'group_trips/g2'), {
      invitedUids: arrayRemove('inv'),
      'invitedNames.inv': deleteField(),
      memberUids: arrayUnion('inv'),
      'memberNames.inv': 'Inv',
    }));
  });
  await t('group trips: legacy name with markup still allows a member to leave', async () => {
    // Same write as removeGroupMember in src/lib/groupTrips.js.
    await assertSucceeds(updateDoc(doc(as('mem'), 'group_trips/g2'), {
      memberUids: arrayRemove('mem'),
      'memberNames.mem': deleteField(),
    }));
  });
  await t('group trips: legacy name can not be renamed to new markup', async () => {
    await assertFails(updateDoc(doc(as('own'), 'group_trips/g2'), { name: SCRIPT }));
    await assertFails(updateDoc(doc(as('own'), 'group_trips/g2'), { name: '<i>new</i>' }));
    await assertSucceeds(updateDoc(doc(as('own'), 'group_trips/g2'), { name: 'Plain again' }));
  });
}

// Security pass item 4 (2026-12-03): database rules tightened. Each fix has
// the attack it closes (refused) and the app's own write (still allowed),
// built from the fields the app sends.
console.log('security pass 4: database rules tightened');
{
  await reset();
  const BUCKET = 'landmark-hunters-284ab.firebasestorage.app';
  await seed(async (db) => {
    await setDoc(doc(db, 'friend_edges/sa_sb'), { owner: 'sa', friend: 'sb' });
    await setDoc(doc(db, 'friend_edges/sb_sa'), { owner: 'sb', friend: 'sa' });
    await setDoc(doc(db, 'users/lb'), { uid: 'lb', username: 'lb', bonusPoints: 0, onboardingCompleted: false });
    await setDoc(doc(db, 'users/pn'), { uid: 'pn', username: 'pn', displayName: 'Pn' });
    await setDoc(doc(db, 'users/leg'), { uid: 'leg', username: 'leg', displayName: 'Leg', homeAddress: '1 Main', homeCoords: { lat: 1, lng: 2 },
      pushTokens: { t1: { platform: 'ios' }, t2: { platform: 'android' } } });
    await setDoc(doc(db, 'reviews/rex_old'), { userId: 'rex', landmarkId: 'old', comment: 'legacy', hidden: false, visibility: 'private' });
    await setDoc(doc(db, 'landmark_ratings/old'), { landmarkId: 'old', sum: 9, count: 2, avg: 4.5 });
  });

  // 1. custom_landmarks: createdAt is server time (createCustomLandmark in customLandmarks.js).
  const pin = (o = {}) => ({ region: 'miami', id: 'custom-1', name: 'Corner cafe', lat: 25.77, lng: -80.19, categories: ['food'], images: [],
    summary: 'A cafe', facts: [], free: true, typicalMinutes: 15, status: 'pending', createdBy: 'sam', createdAt: serverTimestamp(), ...o });
  await t('exploit: a pending pin backdated to 2020 (or createdAt 0) to pass as grandfathered is refused', async () => {
    await assertFails(setDoc(doc(as('sam'), 'custom_landmarks/custom-1'), pin({ createdAt: Timestamp.fromDate(new Date('2020-01-01T00:00:00Z')) })));
    await assertFails(setDoc(doc(as('sam'), 'custom_landmarks/custom-1'), pin({ createdAt: 0 })));
  });
  await t('custom_landmarks: the app\'s submission (server time, with hours and topic) still saves', () =>
    assertSucceeds(setDoc(doc(as('sam'), 'custom_landmarks/custom-1'), pin({ hours: '9-5', topic: 'Cuban cafe' }))));

  // 2. streaks: create carries only startStreak()'s fields (pairStreaks.js).
  const duo = (o = {}) => ({ mode: 'dual', memberIds: ['sa', 'sb'], memberNames: { sa: 'Sa', sb: 'Sb' }, count: 0, best: 0, lastCompletedDay: null,
    freezesLeft: 2, freezeMonth: '2026-12', frozenDays: [], recoveryUsedMonth: null, createdAt: serverTimestamp(), ...o });
  await t('exploit: a new streak carrying recoveryOpenUntil / recoveryPriorCount 1000000 (or a used recovery month) is refused', async () => {
    await assertFails(setDoc(doc(as('sa'), 'streaks/sa_sb'), duo({ recoveryOpenUntil: Date.now() + 86400000, recoveryPriorCount: 1000000 })));
    await assertFails(setDoc(doc(as('sa'), 'streaks/sa_sb'), duo({ recoveryPriorCount: 1000000 })));
    await assertFails(setDoc(doc(as('sa'), 'streaks/sa_sb'), duo({ recoveryUsedMonth: '2026-12' })));
  });
  await t('streaks: the app\'s startStreak write still creates the pair', () => assertSucceeds(setDoc(doc(as('sa'), 'streaks/sa_sb'), duo())));

  // 3. reviews move landmark_ratings with them (submitReview / deleteMyReview
  // in reviews.js: one transaction, review + aggregate).
  const review = (id, tier, o = {}) => ({
    userId: 'rex', userName: 'Rex', landmarkId: id, landmarkName: 'Place', region: 'miami',
    stars: tier === 'highly-recommend' ? 5 : tier === 'worth-trying' ? 3 : 1, ratingTier: tier,
    highlights: [], lovedOrder: [], dislikedOrder: [], visitFrequency: null, wouldReturn: null, ratedAt: 1000, fromOnboarding: false,
    comment: '', categories: ['food'], visibility: 'private', hidden: false, updatedAt: serverTimestamp(), ...o,
  });
  const agg = (id, sum, count, withId = true) => ({ ...(withId ? { landmarkId: id } : {}), sum, count, avg: count ? sum / count : 0, updatedAt: serverTimestamp() });
  // submitReview: aggregate and review, both merged, in one write.
  const rate = (id, tier, sum, count, o = {}) => {
    const db = as('rex');
    const b = writeBatch(db);
    b.set(doc(db, `landmark_ratings/${id}`), agg(id, sum, count), { merge: true });
    b.set(doc(db, `reviews/rex_${id}`), review(id, tier, o), { merge: true });
    return b.commit();
  };
  // deleteMyReview: aggregate rolled back (no landmarkId in that write), review deleted.
  const unrate = (id, sum, count) => {
    const db = as('rex');
    const b = writeBatch(db);
    b.set(doc(db, `landmark_ratings/${id}`), agg(id, sum, count, false), { merge: true });
    b.delete(doc(db, `reviews/rex_${id}`));
    return b.commit();
  };
  await t('reviews: a new 5-star rating with its aggregate (+1 / +5) saves', () => assertSucceeds(rate('r5', 'highly-recommend', 5, 1)));
  await t('exploit: deleting a 5-star review alone (its 5 stays counted) is refused', () =>
    assertFails(deleteDoc(doc(as('rex'), 'reviews/rex_r5'))));
  await t('reviews: deleting it together with the aggregate (-1 / -5) is allowed', () => assertSucceeds(unrate('r5', 0, 0)));
  await t('exploit: re-rating 1 star to 5 stars without moving the aggregate is refused', async () => {
    await assertSucceeds(rate('r1', 'probably-skip', 1, 1));
    await assertFails(updateDoc(doc(as('rex'), 'reviews/rex_r1'), { stars: 5, ratingTier: 'highly-recommend', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as('rex'), 'reviews/rex_r1'), review('r1', 'highly-recommend'), { merge: true }));
  });
  await t('reviews: re-rating 1 star to 5 stars with the aggregate sum +4 (count unchanged) is allowed', () =>
    assertSucceeds(rate('r1', 'highly-recommend', 5, 1, { priorTier: 'probably-skip', priorRatedAt: 1000 })));
  await t('reviews: a comment-only edit (saveMyComment) needs no aggregate write', () =>
    assertSucceeds(setDoc(doc(as('rex'), 'reviews/rex_r1'), { userId: 'rex', userName: 'Rex', landmarkId: 'r1', landmarkName: 'Place', region: 'miami',
      comment: 'Great coffee', visibility: 'private', hidden: false, updatedAt: serverTimestamp() }, { merge: true })));
  await t('reviews: rating an old comment-only review counts it (+1 / +stars)', async () => {
    await assertFails(rate('old', 'worth-trying', 12, 2));
    await assertSucceeds(rate('old', 'worth-trying', 12, 3));
  });
  await t('reviews: deleting a review with no stars, alone, is allowed', async () => {
    await seed((db) => setDoc(doc(db, 'reviews/rex_nostar'), { userId: 'rex', landmarkId: 'nostar', comment: 'hi', hidden: false, visibility: 'private' }));
    await assertSucceeds(deleteDoc(doc(as('rex'), 'reviews/rex_nostar')));
  });
  await t('reviews: a starred review deletes alone when the aggregate is missing or at count 0 (deleteMyReview skips it then)', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'reviews/rex_noagg'), review('noagg', 'highly-recommend', { updatedAt: 1 }));
      await setDoc(doc(db, 'reviews/rex_zero'), review('zero', 'highly-recommend', { updatedAt: 1 }));
      await setDoc(doc(db, 'landmark_ratings/zero'), { landmarkId: 'zero', sum: 0, count: 0, avg: 0 });
    });
    await assertSucceeds(deleteDoc(doc(as('rex'), 'reviews/rex_noagg')));
    await assertSucceeds(deleteDoc(doc(as('rex'), 'reviews/rex_zero')));
  });
  await t('reviews: a drifted sum is floored at 0 on delete, as deleteMyReview clamps it', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'reviews/rex_drift'), review('drift', 'highly-recommend', { updatedAt: 1 }));
      await setDoc(doc(db, 'landmark_ratings/drift'), { landmarkId: 'drift', sum: 3, count: 2, avg: 1.5 });
    });
    await assertFails(unrate('drift', 3, 1));
    await assertSucceeds(unrate('drift', 0, 1));
  });
  // A new starred review counts itself (+1 / +stars) in the same write, or a
  // lone create (never counted) could be deleted with -1 / -stars and drain
  // other people's ratings, or re-rated 1 to 5 to push the average past 5.
  await seed((db) => setDoc(doc(db, 'landmark_ratings/vic'), { landmarkId: 'vic', sum: 10, count: 2, avg: 5 }));
  await t('exploit: a starred review created alone (then deleted with -1 / -5 to drain the place) is refused', async () => {
    await assertFails(setDoc(doc(as('rex'), 'reviews/rex_vic'), review('vic', 'highly-recommend')));
    await assertFails(setDoc(doc(as('rex'), 'reviews/rex_vic'), review('vic', 'probably-skip')));
    await assertFails(unrate('vic', 5, 1));
    await seed(async (db) => {
      const a = (await getDoc(doc(db, 'landmark_ratings/vic'))).data();
      if (a.sum !== 10 || a.count !== 2) throw new Error('aggregate moved');
    });
  });
  await t('reviews: the app\'s new rating with its aggregate (+1 / +stars) saves', async () => {
    await assertFails(rate('vic', 'highly-recommend', 15, 2));
    await assertSucceeds(rate('vic', 'highly-recommend', 15, 3));
  });
  await t('reviews: a comment-only create without an aggregate write is still refused by the tier rule', () =>
    assertFails(setDoc(doc(as('rex'), 'reviews/rex_cmt'), { userId: 'rex', userName: 'Rex', landmarkId: 'cmt', landmarkName: 'Place', region: 'miami',
      comment: 'Great coffee', visibility: 'private', hidden: false, updatedAt: serverTimestamp() })));

  // 4. leaderboard_entries: the id names the entry's own period and key
  // (addLeaderboardPointsToBatch in leaderboard.js, here with the onboarding +10).
  const keys = periodKeysAt(Date.now(), 0);
  const lbEntry = (period, o = {}) => ({ userId: 'lb', userName: 'Lb', period, periodKey: keys[period], points: increment(0), updatedAt: serverTimestamp(), ...o });
  await t('exploit: entry id weekly_1_lb claiming this week\'s periodKey (a second entry on the board) is refused', async () => {
    await assertFails(setDoc(doc(as('lb'), 'leaderboard_entries/weekly_1_lb'), lbEntry('weekly'), { merge: true }));
    await assertFails(setDoc(doc(as('lb'), `leaderboard_entries/monthly_${keys.weekly}_lb`), lbEntry('weekly'), { merge: true }));
    await assertFails(setDoc(doc(as('lb'), `leaderboard_entries/weekly_${keys.weekly}_lb`), lbEntry('weekly', { period: 'daily' }), { merge: true }));
  });
  await t('leaderboard_entries: the app\'s onboarding bonus batch (all three periods) still saves', async () => {
    const db = as('lb');
    const b = writeBatch(db);
    b.set(doc(db, 'users/lb'), { onboardingCompleted: true, bonusPoints: increment(10) }, { merge: true });
    b.set(doc(db, 'onboarding_payouts/lb'), { createdAt: serverTimestamp() });
    for (const period of ['weekly', 'monthly', 'yearly']) {
      b.set(doc(db, `leaderboard_entries/${period}_${keys[period]}_lb`), lbEntry(period, { points: increment(10) }), { merge: true });
    }
    await assertSucceeds(b.commit());
  });

  // 5. users/{uid}: private fields can only leave the public profile.
  await t('exploit: adding homeAddress (or homeCoords, lastKnownLocation, notificationPrefs) to a public profile is refused', async () => {
    await assertFails(setDoc(doc(as('pn'), 'users/pn'), { homeAddress: '2 Elm' }, { merge: true }));
    await assertFails(setDoc(doc(as('pn'), 'users/pn'), { homeCoords: { lat: 1, lng: 2 } }, { merge: true }));
    await assertFails(setDoc(doc(as('pn'), 'users/pn'), { lastKnownLocation: { lat: 1, lng: 2, at: 1 } }, { merge: true }));
    await assertFails(setDoc(doc(as('pn'), 'users/pn'), { notificationPrefs: { tipWent: true } }, { merge: true }));
    await assertFails(setDoc(doc(as('new'), 'users/new'), { uid: 'new', homeAddress: '3 Oak' }));
    await assertFails(updateDoc(doc(as('leg'), 'users/leg'), { homeAddress: '9 Elsewhere' }));
  });
  await t('exploit: adding or changing a push token on the public profile is refused', async () => {
    await assertFails(setDoc(doc(as('pn'), 'users/pn'), { pushTokens: { tx: { platform: 'ios' } } }, { merge: true }));
    await assertFails(updateDoc(doc(as('leg'), 'users/leg'), { 'pushTokens.t3': { platform: 'ios' } }));
    await assertFails(updateDoc(doc(as('leg'), 'users/leg'), { 'pushTokens.t1': { platform: 'web' } }));
  });
  await t('users: a legacy profile that still has homeAddress can save other fields', () =>
    assertSucceeds(setDoc(doc(as('leg'), 'users/leg'), { habitTrackingEnabled: true, displayName: 'Leggy', updatedAt: serverTimestamp() }, { merge: true })));
  await t('users: removePushToken drops one pushTokens.<token> from a legacy profile', () =>
    assertSucceeds(updateDoc(doc(as('leg'), 'users/leg'), { 'pushTokens.t1': deleteField() })));
  await t('users: migratePrivateProfile removes homeAddress and the rest', async () => {
    await assertSucceeds(updateDoc(doc(as('leg'), 'users/leg'), { homeAddress: deleteField() }));
    await assertSucceeds(updateDoc(doc(as('leg'), 'users/leg'), { homeCoords: deleteField(), pushTokens: deleteField() }));
  });

  // 6. Photo URLs must be in this project's own bucket.
  const avatar = (bucket) => `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/avatars%2Fpn.jpg?alt=media&token=x`;
  const shared = (bucket) => `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/checkin_photos%2Fpl-9%2Fpn_1700000000001.jpg?alt=media&token=x`;
  const cp = (url) => ({ region: 'miami', id: 'pl-9', url, photoUid: 'pn', createdAt: serverTimestamp() });
  await t('exploit: an avatar or community photo URL on another bucket is refused', async () => {
    for (const bucket of ['evil-bucket.appspot.com', 'attacker.firebasestorage.app', `${BUCKET}.evil.com`]) {
      await assertFails(updateDoc(doc(as('pn'), 'users/pn'), { avatarURL: avatar(bucket) }));
      await assertFails(setDoc(doc(as('pn'), 'community_photos/miami__pl-9'), cp(shared(bucket))));
    }
  });
  await t('avatar and community photo URLs on the project bucket are allowed', async () => {
    await assertSucceeds(updateDoc(doc(as('pn'), 'users/pn'), { avatarURL: avatar(BUCKET) }));
    await assertSucceeds(setDoc(doc(as('pn'), 'community_photos/miami__pl-9'), cp(shared(BUCKET))));
  });
}

// The web /dashboard page's access list: dashboard_access/admins holds the
// lowercased emails allowed in. Listed, verified accounts read and edit it;
// the two starting owners may create it once.
console.log('dashboard access list');
{
  const OWNER2 = 'omontiel5@gmail.com';
  const byEmail = (uid, email, verified = true) => env.authenticatedContext(uid, { email, email_verified: verified }).firestore();
  const accessDoc = (db, id = 'admins') => doc(db, `dashboard_access/${id}`);
  const edit = (db, emails, by = ADMIN_EMAIL, extra = {}) =>
    updateDoc(accessDoc(db), { emails, updatedAt: serverTimestamp(), updatedBy: by, ...extra });
  const lead = () => byEmail('lead', ADMIN_EMAIL);

  await reset();
  await seed((db) => setDoc(accessDoc(db), { emails: [ADMIN_EMAIL, OWNER2], updatedAt: 1, updatedBy: ADMIN_EMAIL }));
  await t('dashboard access: a listed verified admin reads the list and adds an email', async () => {
    await assertSucceeds(getDoc(accessDoc(lead())));
    await assertSucceeds(edit(lead(), [ADMIN_EMAIL, OWNER2, 'new@z.com']));
  });
  await t('dashboard access: an added email can then read; once removed, it cannot', async () => {
    const xy = byEmail('xy', 'x@y.com');
    await assertFails(getDoc(accessDoc(xy)));
    await assertSucceeds(edit(lead(), [ADMIN_EMAIL, OWNER2, 'x@y.com']));
    await assertSucceeds(getDoc(accessDoc(xy)));
    await assertSucceeds(edit(lead(), [ADMIN_EMAIL, OWNER2]));
    await assertFails(getDoc(accessDoc(xy)));
  });
  await t('dashboard access: an unlisted verified user cannot read or write', async () => {
    const out = byEmail('out', 'out@z.com');
    await assertFails(getDoc(accessDoc(out)));
    await assertFails(edit(out, [ADMIN_EMAIL, OWNER2, 'out@z.com'], 'out@z.com'));
  });
  await t('dashboard access: an unverified token with a listed email cannot read or write', async () => {
    const fake = byEmail('fake', ADMIN_EMAIL, false);
    await assertFails(getDoc(accessDoc(fake)));
    await assertFails(edit(fake, [ADMIN_EMAIL, OWNER2, 'evil@z.com']));
  });
  await t('dashboard access: signed out cannot read or write', async () => {
    const anon = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(accessDoc(anon)));
    await assertFails(edit(anon, [ADMIN_EMAIL]));
  });
  await t('dashboard access: an uppercase token email matches the lowercased list', async () => {
    const upper = byEmail('upper', 'LandyMontiel25@Gmail.COM');
    await assertSucceeds(getDoc(accessDoc(upper)));
    await assertSucceeds(edit(upper, [ADMIN_EMAIL, OWNER2], ADMIN_EMAIL));
  });
  await t('dashboard access: emptying the list, removing yourself, extra keys, a wrong updatedBy or updatedAt are refused', async () => {
    await assertFails(edit(lead(), []));
    await assertFails(edit(lead(), [OWNER2]));
    await assertFails(edit(lead(), [ADMIN_EMAIL, OWNER2], ADMIN_EMAIL, { role: 'owner' }));
    await assertFails(edit(lead(), [ADMIN_EMAIL, OWNER2], OWNER2));
    await assertFails(updateDoc(accessDoc(lead()), { emails: [ADMIN_EMAIL, OWNER2], updatedAt: Timestamp.fromMillis(1), updatedBy: ADMIN_EMAIL }));
    await assertFails(edit(lead(), [ADMIN_EMAIL, ...Array.from({ length: 50 }, (_, i) => `a${i}@z.com`)]));
  });
  await t('dashboard access: list queries, deletes and other doc ids are refused', async () => {
    await seed((db) => setDoc(accessDoc(db, 'other'), { emails: [ADMIN_EMAIL], updatedAt: 1, updatedBy: ADMIN_EMAIL }));
    await assertFails(getDocs(collection(lead(), 'dashboard_access')));
    await assertFails(deleteDoc(accessDoc(lead())));
    await assertFails(getDoc(accessDoc(lead(), 'other')));
    await assertFails(setDoc(accessDoc(lead(), 'extra'), { emails: [ADMIN_EMAIL, OWNER2], updatedAt: serverTimestamp(), updatedBy: ADMIN_EMAIL }));
    await assertFails(updateDoc(accessDoc(lead(), 'other'), { emails: [ADMIN_EMAIL], updatedAt: serverTimestamp(), updatedBy: ADMIN_EMAIL }));
    await assertFails(deleteDoc(accessDoc(lead(), 'other')));
  });

  // Bootstrap: the first write of the list.
  const boot = (db, emails = [ADMIN_EMAIL, OWNER2], by = ADMIN_EMAIL) =>
    setDoc(accessDoc(db), { emails, updatedAt: serverTimestamp(), updatedBy: by });
  await t('dashboard access bootstrap: each starting owner can create it, with exactly the two emails in any order', async () => {
    await reset();
    await assertSucceeds(boot(lead()));
    await reset();
    await assertSucceeds(boot(byEmail('o2', OWNER2), [OWNER2, ADMIN_EMAIL], OWNER2));
  });
  await t('dashboard access bootstrap: other emails, unverified tokens and wrong lists are refused', async () => {
    await reset();
    await assertFails(boot(byEmail('out', 'out@z.com'), [ADMIN_EMAIL, OWNER2], 'out@z.com'));
    await assertFails(boot(byEmail('fake', ADMIN_EMAIL, false)));
    await assertFails(boot(env.unauthenticatedContext().firestore()));
    await assertFails(boot(lead(), [ADMIN_EMAIL]));
    await assertFails(boot(lead(), [ADMIN_EMAIL, OWNER2, 'x@y.com']));
    await assertFails(boot(lead(), [ADMIN_EMAIL, 'x@y.com']));
    await assertFails(boot(lead(), [ADMIN_EMAIL, OWNER2], OWNER2));
  });
  await t('dashboard access bootstrap: a starting owner can read the missing doc (an empty snapshot)', async () => {
    await reset();
    const snap = await assertSucceeds(getDoc(accessDoc(lead())));
    if (snap.exists()) throw new Error('expected a missing doc');
    await assertSucceeds(getDoc(accessDoc(byEmail('o2', OWNER2))));
  });
  await t('dashboard access bootstrap: nobody else can read the missing doc', async () => {
    await reset();
    await assertFails(getDoc(accessDoc(byEmail('out', 'out@z.com'))));
    await assertFails(getDoc(accessDoc(byEmail('fake', ADMIN_EMAIL, false))));
    await assertFails(getDoc(accessDoc(env.unauthenticatedContext().firestore())));
    await assertFails(getDoc(accessDoc(lead(), 'other')));
  });
  await t('dashboard access bootstrap: read-then-create in one transaction works end to end', async () => {
    await reset();
    const db = lead();
    await assertSucceeds(runTransaction(db, async (tx) => {
      const snap = await tx.get(accessDoc(db));
      if (!snap.exists()) tx.set(accessDoc(db), { emails: [ADMIN_EMAIL, OWNER2], updatedAt: serverTimestamp(), updatedBy: ADMIN_EMAIL });
    }));
    const after = await assertSucceeds(getDoc(accessDoc(db)));
    if (!after.exists()) throw new Error('expected the doc to exist');
  });
  await t('dashboard access bootstrap: once it exists, a starting owner taken off the list cannot read it', async () => {
    await reset();
    await seed((db) => setDoc(accessDoc(db), { emails: [ADMIN_EMAIL, 'x@y.com'], updatedAt: 1, updatedBy: ADMIN_EMAIL }));
    await assertFails(getDoc(accessDoc(byEmail('o2', OWNER2))));
    await assertSucceeds(getDoc(accessDoc(lead())));
  });
  await t('dashboard access bootstrap: refused once the doc exists', async () => {
    await reset();
    await seed((db) => setDoc(accessDoc(db), { emails: ['z@z.com'], updatedAt: 1, updatedBy: 'z@z.com' }));
    await assertFails(boot(lead()));
    await assertFails(boot(byEmail('o2', OWNER2), [ADMIN_EMAIL, OWNER2], OWNER2));
  });
}

console.log('edit profile: handle shape, 30-day handle cooldown, public profile fields (2026-12-08)');
{
  const DAY = 24 * 60 * 60 * 1000;
  // The way claimUsername renames: claim the new name, point the profile at
  // it (stamping the change when there was a handle before), free the old one.
  const rename = (uid, from, to, extra = { usernameChangedAt: serverTimestamp() }) => {
    const db = as(uid);
    const b = writeBatch(db);
    b.set(doc(db, `usernames/${to}`), { uid });
    b.set(doc(db, `users/${uid}`), { username: to, ...extra }, { merge: true });
    if (from) b.delete(doc(db, `usernames/${from}`));
    return b.commit();
  };
  await reset();
  await seed(async (db) => {
    await setDoc(doc(db, 'users/ren'), { uid: 'ren', username: 'ren', displayName: 'Ren' });
    await setDoc(doc(db, 'usernames/ren'), { uid: 'ren' });
    await setDoc(doc(db, 'users/old'), { uid: 'old', username: 'old', usernameChangedAt: Timestamp.fromMillis(Date.now() - 31 * DAY) });
    await setDoc(doc(db, 'usernames/old'), { uid: 'old' });
    await setDoc(doc(db, 'users/fre'), { uid: 'fre', displayName: 'Fre' });
  });
  await t('a handle takes letters, numbers, _ and . from 3 to 30', async () => {
    await assertSucceeds(setDoc(doc(as('h1'), 'usernames/ann.lee_9'), { uid: 'h1' }));
    await assertSucceeds(setDoc(doc(as('h2'), `usernames/${'a'.repeat(30)}`), { uid: 'h2' }));
    await assertFails(setDoc(doc(as('h3'), `usernames/${'a'.repeat(31)}`), { uid: 'h3' }));
    await assertFails(setDoc(doc(as('h4'), 'usernames/ann-lee'), { uid: 'h4' }));
    await assertFails(setDoc(doc(as('h5'), 'usernames/Ann'), { uid: 'h5' }));
  });
  await t('a first handle is free and starts no clock', async () => {
    await assertFails(rename('fre', null, 'fre.one'));
    await assertSucceeds(rename('fre', null, 'fre.one', {}));
  });
  await t('a handle change must stamp usernameChangedAt with server time', async () => {
    await assertFails(rename('ren', 'ren', 'ren.a', {}));
    await assertFails(rename('ren', 'ren', 'ren.a', { usernameChangedAt: Timestamp.fromMillis(Date.now() - 40 * DAY) }));
    await assertSucceeds(rename('ren', 'ren', 'ren.a'));
  });
  await t('a second change inside 30 days is refused', () => assertFails(rename('ren', 'ren.a', 'ren.b')));
  await t('a change 30 days after the last one goes through', () => assertSucceeds(rename('old', 'old', 'old.new')));
  await t('usernameChangedAt cannot be moved or removed on its own', async () => {
    await assertFails(updateDoc(doc(as('ren'), 'users/ren'), { usernameChangedAt: Timestamp.fromMillis(Date.now() - 40 * DAY) }));
    await assertFails(updateDoc(doc(as('ren'), 'users/ren'), { usernameChangedAt: deleteField() }));
    await assertFails(updateDoc(doc(as('fre'), 'users/fre'), { usernameChangedAt: serverTimestamp() }));
  });
  await t('name, bio, link, home city and travel preferences within their limits save', () =>
    assertSucceeds(updateDoc(doc(as('fre'), 'users/fre'), {
      displayName: 'x'.repeat(30),
      bio: 'b'.repeat(150),
      link: 'https://fre.example.com/trips',
      homeCity: 'lake-como',
      travelPrefs: ['food', 'tech', 'parks-nature'],
    })));
  await t('each of them can be removed', () =>
    assertSucceeds(updateDoc(doc(as('fre'), 'users/fre'), { bio: deleteField(), link: deleteField(), homeCity: deleteField(), travelPrefs: deleteField() })));
  await t('over the limits, or the wrong shape, is refused', async () => {
    const db = as('fre');
    const up = (data) => updateDoc(doc(db, 'users/fre'), data);
    await assertFails(up({ displayName: 'x'.repeat(101) }));
    await assertFails(up({ displayName: 42 }));
    await assertFails(up({ bio: 'b'.repeat(151) }));
    await assertFails(up({ bio: 'hi <script>x</script>' }));
    await assertFails(up({ link: 'http://fre.example.com' }));
    await assertFails(up({ link: 'fre.example.com' }));
    await assertFails(up({ link: `https://${'a'.repeat(200)}.com` }));
    await assertFails(up({ link: 'https://a.com/<b>' }));
    await assertFails(up({ homeCity: '1 Main St, Miami' }));
    await assertFails(up({ homeCity: 'a'.repeat(61) }));
    await assertFails(up({ travelPrefs: ['food', 'nope'] }));
    await assertFails(up({ travelPrefs: Array(21).fill('food') }));
    await assertFails(up({ travelPrefs: 'food' }));
  });
  await t('an older build can still make a profile with a long sign-in name (up to 100)', async () => {
    await assertSucceeds(setDoc(doc(as('lnn'), 'users/lnn'), { uid: 'lnn', displayName: 'x'.repeat(45), updatedAt: serverTimestamp() }, { merge: true }));
    await assertSucceeds(updateDoc(doc(as('lnn'), 'users/lnn'), { displayName: 'y'.repeat(100) }));
    await assertFails(setDoc(doc(as('lnx'), 'users/lnx'), { uid: 'lnx', displayName: 'x'.repeat(101) }));
  });
  await t('an old long name can stay while other fields change', async () => {
    await seed((db) => setDoc(doc(db, 'users/lng'), { uid: 'lng', displayName: 'x'.repeat(40) }));
    await assertSucceeds(updateDoc(doc(as('lng'), 'users/lng'), { bio: 'hello' }));
  });
  await t('your new handle can go on your old reviews (only userName), not on anyone else\'s', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'reviews/ren_lm'), { userId: 'ren', landmarkId: 'lm', stars: 5, comment: 'c', hidden: false, reportedBy: [], visibility: 'private', userName: 'ren' });
      await setDoc(doc(db, 'reviews/ren_lt'), { userId: 'ren', landmarkId: 'lt', stars: 5, ratingTier: 'highly-recommend', comment: 'c', hidden: false, reportedBy: [], visibility: 'private', userName: 'ren' });
    });
    // A review from before tiers: only userName may change.
    await assertSucceeds(updateDoc(doc(as('ren'), 'reviews/ren_lm'), { userName: 'ren.a' }));
    await assertFails(updateDoc(doc(as('ren'), 'reviews/ren_lm'), { userName: 'ren.b', comment: 'new' }));
    await assertFails(updateDoc(doc(as('ren'), 'reviews/ren_lm'), { userName: 'x'.repeat(41) }));
    await assertSucceeds(updateDoc(doc(as('ren'), 'reviews/ren_lt'), { userName: 'ren.a' }));
    await assertFails(updateDoc(doc(as('fre'), 'reviews/ren_lt'), { userName: 'fre' }));
  });
}

console.log('shared_itineraries: public read, owner-only write, pinned shape');
{
  await reset();
  const share = (uid, extra = {}) => ({
    ownerUid: uid,
    title: 'Miami weekend',
    regionId: 'miami',
    stopIds: ['vizcaya', 'osm-w113657169'],
    stopNames: ['Vizcaya Museum', 'Miami International Airport'],
    start: { name: 'Hotel', lat: 25.77, lng: -80.19 },
    createdAt: serverTimestamp(),
    ...extra,
  });
  const anon = () => env.unauthenticatedContext().firestore();
  const guestDb = (uid) => env.authenticatedContext(uid, { firebase: { sign_in_provider: 'anonymous' } }).firestore();
  await t('the owner creates a share; anyone (even signed out) reads it by id', async () => {
    await assertSucceeds(setDoc(doc(as('sia'), 'shared_itineraries/s1'), share('sia')));
    await assertSucceeds(getDoc(doc(anon(), 'shared_itineraries/s1')));
    await assertSucceeds(getDoc(doc(as('sib'), 'shared_itineraries/s1')));
    await assertSucceeds(addDoc(collection(as('sia'), 'shared_itineraries'), share('sia', { start: null })));
    const { start: _start, ...noStart } = share('sia');
    await assertSucceeds(setDoc(doc(as('sia'), 'shared_itineraries/s2'), noStart));
  });
  await t('nobody shares as someone else, signed out, or as a guest', async () => {
    await assertFails(setDoc(doc(as('sib'), 'shared_itineraries/x1'), share('sia')));
    await assertFails(setDoc(doc(anon(), 'shared_itineraries/x2'), share('sia')));
    await assertFails(setDoc(doc(guestDb('sig'), 'shared_itineraries/x3'), share('sig')));
  });
  await t('only the owner lists, updates or deletes their shares', async () => {
    await assertSucceeds(getDocs(query(collection(as('sia'), 'shared_itineraries'), where('ownerUid', '==', 'sia'))));
    await assertFails(getDocs(query(collection(as('sib'), 'shared_itineraries'), where('ownerUid', '==', 'sia'))));
    await assertFails(getDocs(collection(anon(), 'shared_itineraries')));
    await assertFails(updateDoc(doc(as('sib'), 'shared_itineraries/s1'), { title: 'Mine now' }));
    await assertFails(updateDoc(doc(as('sib'), 'shared_itineraries/s1'), { ownerUid: 'sib' }));
    await assertFails(deleteDoc(doc(as('sib'), 'shared_itineraries/s1')));
    await assertFails(deleteDoc(doc(anon(), 'shared_itineraries/s1')));
    await assertSucceeds(updateDoc(doc(as('sia'), 'shared_itineraries/s1'), { title: 'Miami long weekend' }));
    await assertFails(updateDoc(doc(as('sia'), 'shared_itineraries/s1'), { ownerUid: 'sib' }));
    await assertFails(updateDoc(doc(as('sia'), 'shared_itineraries/s1'), { createdAt: Timestamp.fromMillis(0) }));
    await assertSucceeds(deleteDoc(doc(as('sia'), 'shared_itineraries/s1')));
  });
  await t('extra fields (emails, notes, members) are rejected', async () => {
    await assertFails(setDoc(doc(as('sia'), 'shared_itineraries/e1'), share('sia', { ownerEmail: 'sia@x.com' })));
    await assertFails(setDoc(doc(as('sia'), 'shared_itineraries/e2'), share('sia', { notes: 'door code 1234' })));
    await assertFails(setDoc(doc(as('sia'), 'shared_itineraries/e3'), share('sia', { memberUids: ['sia', 'sib'] })));
    await assertFails(setDoc(doc(as('sia'), 'shared_itineraries/e4'), share('sia', { start: { name: 'Home', lat: 1, lng: 2, address: '1 Main St' } })));
    await seed((db) => setDoc(doc(db, 'shared_itineraries/e5'), share('sia', { createdAt: Timestamp.fromMillis(1) })));
    await assertFails(updateDoc(doc(as('sia'), 'shared_itineraries/e5'), { notes: 'x' }));
  });
  await t('sizes and shapes are pinned', async () => {
    const bad = [
      { title: '' },
      { title: 'x'.repeat(81) },
      { title: '<script>x</script>' },
      { regionId: 'Miami Beach' },
      { stopIds: [], stopNames: [] },
      { stopIds: Array(51).fill('a'), stopNames: Array(51).fill('A') },
      { stopIds: ['vizcaya'], stopNames: ['A', 'B'] },
      { stopIds: ['viz caya'], stopNames: ['A'] },
      { stopIds: ['../admin'], stopNames: ['A'] },
      { stopIds: [42], stopNames: ['A'] },
      { stopIds: ['a'], stopNames: [{ n: 'A' }] },
      { stopIds: ['a'], stopNames: ['<img src=x>'] },
      { stopIds: ['a'], stopNames: ['n'.repeat(6101)] },
      { start: { name: 'S', lat: 91, lng: 0 } },
      { start: 'Hotel' },
      { createdAt: Timestamp.fromMillis(1) },
    ];
    for (const [i, extra] of bad.entries()) {
      await assertFails(setDoc(doc(as('sia'), `shared_itineraries/b${i}`), share('sia', extra)));
    }
    await assertSucceeds(setDoc(doc(as('sia'), 'shared_itineraries/ok50'), share('sia', { stopIds: Array(50).fill('a'), stopNames: Array(50).fill('A') })));
  });
}

// Security audit attack 13 (2026-12-18): what a stranger (a normal signed-in
// account), a guest and a signed-out visitor can read about someone else.
// The table in docs/open-work.md ("Data exposure: who can read what") lists
// these results.
console.log('attack 13: other users\' data');
await reset();
const ATTACK13_LEGACY = { email: 'v@x.com', homeAddress: '1 Main', homeCoords: { lat: 1, lng: 2 }, lastKnownLocation: { lat: 1, lng: 2 } };
await seed(async (db) => {
  await setDoc(doc(db, 'users/victim'), { uid: 'victim', username: 'victim' });
  await setDoc(doc(db, 'users/victim/private/main'), { email: 'v@x.com', homeAddress: '1 Main', homeCoords: { lat: 1, lng: 2 }, lastKnownLocation: { lat: 1, lng: 2 }, pushTokens: { t: { platform: 'ios' } } });
  await setDoc(doc(db, 'users/victim/place_scores/p1'), { score: 1 });
  await setDoc(doc(db, 'users/victim/favorites/f1'), { landmarkId: 'p1' });
  await setDoc(doc(db, 'users/victim/private_places/pp1'), { name: 'Hotel', lat: 1, lng: 2 });
  await setDoc(doc(db, 'users/victim/my_reports/r1'), { kind: 'x' });
  await setDoc(doc(db, 'users/victim/taste_history/h1'), { at: 1 });
  await setDoc(doc(db, 'users/victim/open_days/2026-12-01'), { n: 1 });
  for (const [field, value] of Object.entries(ATTACK13_LEGACY)) {
    await setDoc(doc(db, `users/legacy_${field}`), { uid: `legacy_${field}`, username: `l${field.toLowerCase()}`, [field]: value });
  }
  await setDoc(doc(db, 'mapr_chats/c1'), { ownerUid: 'victim', memberUids: ['victim'], messages: [] });
  await setDoc(doc(db, 'mapr_projects/pr1'), { ownerUid: 'victim', memberUids: ['victim'] });
  await setDoc(doc(db, 'entitlements/victim'), { pro: true });
  await setDoc(doc(db, 'mapr_taste/victim'), { tags: {} });
  await setDoc(doc(db, 'mapr_user_models/victim'), { v: 1 });
  await setDoc(doc(db, 'mapr_neighbors/victim'), { list: [] });
  await setDoc(doc(db, 'notifications/n1'), { uid: 'victim', type: 'x' });
  await setDoc(doc(db, 'notify_gates/victim'), { count: 1 });
  await setDoc(doc(db, 'checkin_payouts/victim'), { total: 1 });
  await setDoc(doc(db, 'onboarding_payouts/victim'), { at: 1 });
  await setDoc(doc(db, 'first_itinerary_bonuses/victim'), { at: 1 });
  await setDoc(doc(db, 'referral_stats/victim'), { joined: 1 });
  await setDoc(doc(db, 'photo_bonuses/victim_p1'), { userId: 'victim' });
  await setDoc(doc(db, 'itinerary_bonuses/victim_i1'), { userId: 'victim' });
  await setDoc(doc(db, 'landmark_bonuses/victim_l1'), { userId: 'victim' });
  await setDoc(doc(db, 'mission_answers/victim_p1'), { userId: 'victim' });
  await setDoc(doc(db, 'landmark_quiz_scores/victim_p1'), { userId: 'victim' });
  await setDoc(doc(db, 'streak_day_payouts/victim_d1'), { userId: 'victim' });
  await setDoc(doc(db, 'referral_phones/h1'), { uid: 'victim' });
  await setDoc(doc(db, 'planning_events/e1'), { userId: 'victim' });
  await setDoc(doc(db, 'recommendation_log/r1'), { userId: 'victim' });
  await setDoc(doc(db, 'admin_settings/victim'), { adminMode: true });
  await setDoc(doc(db, 'ai_errors/a1'), { msg: 'x' });
  await setDoc(doc(db, 'mapr_metrics/2026-12-01'), { n: 1 });
  await setDoc(doc(db, 'growth_metrics/g1'), { n: 1 });
  await setDoc(doc(db, 'app_metrics/m1'), { n: 1 });
  await setDoc(doc(db, 'dashboard_access/admins'), { emails: ['owner@x.com'] });
  await setDoc(doc(db, 'presence_state/victim'), { at: 1 });
  await setDoc(doc(db, 'follow_log/victim'), { n: 1 });
  await setDoc(doc(db, 'alert_log/victim'), { n: 1 });
});
const ATTACK13_PRIVATE_PATHS = [
  'users/victim/private/main',
  'users/victim/place_scores/p1',
  'users/victim/favorites/f1',
  'users/victim/private_places/pp1',
  'users/victim/my_reports/r1',
  'users/victim/taste_history/h1',
  'users/victim/open_days/2026-12-01',
  'mapr_chats/c1',
  'mapr_projects/pr1',
  'entitlements/victim',
  'mapr_taste/victim',
  'mapr_user_models/victim',
  'mapr_neighbors/victim',
  'notifications/n1',
  'notify_gates/victim',
  'checkin_payouts/victim',
  'onboarding_payouts/victim',
  'first_itinerary_bonuses/victim',
  'referral_stats/victim',
  'photo_bonuses/victim_p1',
  'itinerary_bonuses/victim_i1',
  'landmark_bonuses/victim_l1',
  'mission_answers/victim_p1',
  'landmark_quiz_scores/victim_p1',
  'streak_day_payouts/victim_d1',
  'referral_phones/h1',
  'planning_events/e1',
  'recommendation_log/r1',
  'admin_settings/victim',
  'ai_errors/a1',
  'mapr_metrics/2026-12-01',
  'growth_metrics/g1',
  'app_metrics/m1',
  'dashboard_access/admins',
  'presence_state/victim',
  'follow_log/victim',
  'alert_log/victim',
];
const attack13Readers = {
  stranger: () => as('stranger'),
  'test user (unverified email)': () => as('tester', { email: 'tester@x.com', email_verified: false }),
  guest: () => as('gst13', { firebase: { sign_in_provider: 'anonymous' } }),
  'signed out': () => env.unauthenticatedContext().firestore(),
};
for (const [who, ctx] of Object.entries(attack13Readers)) {
  await t(`${who} cannot read another user's private docs, chats, entitlements, ledgers or admin collections`, async () => {
    for (const path of ATTACK13_PRIVATE_PATHS) {
      try {
        await assertFails(getDoc(doc(ctx(), path)));
      } catch (e) {
        throw new Error(`${path}: ${e.message}`);
      }
    }
  });
  await t(`${who} cannot list another user's chats, notifications or ledgers`, async () => {
    const db = ctx();
    await assertFails(getDocs(query(collection(db, 'mapr_chats'), where('memberUids', 'array-contains', 'victim'))));
    await assertFails(getDocs(query(collection(db, 'notifications'), where('uid', '==', 'victim'))));
    await assertFails(getDocs(query(collection(db, 'photo_bonuses'), where('userId', '==', 'victim'))));
    await assertFails(getDocs(collection(db, 'entitlements')));
  });
  await t(`${who} cannot read a pre-split users doc holding any of email/homeAddress/homeCoords/lastKnownLocation`, async () => {
    for (const field of Object.keys(ATTACK13_LEGACY)) await assertFails(getDoc(doc(ctx(), `users/legacy_${field}`)));
  });
  await t(`${who} cannot find a user by email (users list query)`, () =>
    assertFails(getDocs(query(collection(ctx(), 'users'), where('email', '==', 'legacy@x.com')))));
}
await t('signed out cannot read even a clean users doc', () => assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'users/victim'))));
await t('a stranger and a guest can still read a clean (migrated) users doc', async () => {
  await assertSucceeds(getDoc(doc(as('stranger'), 'users/victim')));
  await assertSucceeds(getDoc(doc(attack13Readers.guest(), 'users/victim')));
});
await t('a users doc that does not exist reads as missing, not refused', () => assertSucceeds(getDoc(doc(as('stranger'), 'users/nobody'))));
await t('each legacy owner still reads their own doc', async () => {
  for (const field of Object.keys(ATTACK13_LEGACY)) await assertSucceeds(getDoc(doc(as(`legacy_${field}`), `users/legacy_${field}`)));
});
await t('the owner reads their own private docs, chat and entitlement', async () => {
  const me = as('victim');
  for (const path of ['users/victim/private/main', 'mapr_chats/c1', 'entitlements/victim', 'checkin_payouts/victim', 'notifications/n1']) {
    await assertSucceeds(getDoc(doc(me, path)));
  }
});
await t('signed out can read a shared itinerary by its link (by design), but not list them', async () => {
  await seed((db) => setDoc(doc(db, 'shared_itineraries/s13'), { ownerUid: 'victim', title: 'Miami', regionId: 'miami', stopIds: ['a'], stopNames: ['A'], start: null, createdAt: Timestamp.fromMillis(1795000000000) }));
  const anon = env.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(anon, 'shared_itineraries/s13')));
  await assertFails(getDocs(collection(anon, 'shared_itineraries')));
  await assertFails(getDocs(query(collection(as('stranger'), 'shared_itineraries'), where('ownerUid', '==', 'victim'))));
});

// Security pass attack 7 (2026-12-18): invite spam. Before, any account
// (guests too) could send anyone an invite notice with 500 characters of its
// own words, 30 an hour (about 720 a day). Now: friends only, never a guest,
// fixed words, 20 invites and tags a day, one invite a day to the same person.
console.log('attack 7: invite spam limits');
await reset();
{
  const friends = ['f00', 'f01', 'f02', 'f03', 'f04', 'f05', 'f06', 'f07', 'f08', 'f09', 'f10', 'f11', 'f12', 'f13', 'f14', 'f15', 'f16', 'f17', 'f18', 'f19', 'f20', 'f21'];
  await seed(async (db) => {
    await setDoc(doc(db, 'users/sid'), { uid: 'sid', username: 'sid' });
    await setDoc(doc(db, 'group_trips/st'), { ownerUid: 'sid', memberUids: ['sid'], memberNames: { sid: 'Sid' }, invitedUids: [], invitedNames: {}, name: 'Lisbon', regionId: 'lisbon', landmarkIds: [] });
    await setDoc(doc(db, 'mapr_projects/sp'), { ownerUid: 'sid', memberUids: ['sid'], memberNames: { sid: 'Sid' }, name: 'Food crawl', instructions: '' });
    for (const f of [...friends, 'pat']) await setDoc(doc(db, `friend_edges/sid_${f}`), { owner: 'sid', friend: f });
    // A guest with a friend edge (seeded; the rules never let a guest make one).
    await setDoc(doc(db, 'group_trips/gt'), { ownerUid: 'gus', memberUids: ['gus'], memberNames: {}, invitedUids: [], invitedNames: {}, name: 'Guest trip', regionId: 'miami', landmarkIds: [] });
    await setDoc(doc(db, 'friend_edges/gus_f00'), { owner: 'gus', friend: 'f00' });
  });
  const sid = as('sid');
  const note = (tripId, name) => ({ type: 'group_invite', message: `You were invited to a group trip: ${name}`, landmarkId: null, groupTripId: tripId, featureRequestId: null, bugReportId: null, read: false, createdAt: serverTimestamp() });
  const tripInviteBy = (db, me, to, tripId = 'st', name = 'Lisbon', n = note(tripId, name)) =>
    sendInvite(db, me, to, n, { also: (b) => b.update(doc(db, `group_trips/${tripId}`), { invitedUids: arrayUnion(to), [`invitedNames.${to}`]: to }) });

  await t('attack 7: the app reads its own stamps first to say "tomorrow" (even before one exists); nobody else reads them', async () => {
    await assertSucceeds(getDoc(doc(sid, 'invite_pairs/sid_f00')));
    await assertSucceeds(getDoc(doc(sid, 'friend_edges/sid_zed')));
    await assertFails(getDoc(doc(as('f00'), 'invite_pairs/sid_f00')));
  });
  await t('attack 7: a normal invite to a friend goes through', () => assertSucceeds(tripInviteBy(sid, 'sid', 'f00')));
  await t('attack 7: a guest sends no invite, even to a "friend"', () =>
    assertFails(tripInviteBy(guestAs('gus'), 'gus', 'f00', 'gt', 'Guest trip')));
  await t('attack 7: no invite to someone who is not a friend', async () => {
    await assertFails(tripInviteBy(sid, 'sid', 'zed'));
    // Not even the trip change alone, or the notice alone.
    await assertFails(updateDoc(doc(sid, 'group_trips/st'), { invitedUids: arrayUnion('zed') }));
    await assertFails(sendInvite(sid, 'sid', 'zed', note('st', 'Lisbon')));
  });
  await t("attack 7: the notice's words are fixed; the sender's own text is refused", async () => {
    await assertFails(tripInviteBy(sid, 'sid', 'f01', 'st', 'Lisbon', { ...note('st', 'Lisbon'), message: 'Click evil.example for a free trip' }));
    await assertFails(tripInviteBy(sid, 'sid', 'f01', 'st', 'Lisbon', { ...note('st', 'Lisbon'), message: 'You were invited to a group trip: Free money at evil.example' }));
    await assertFails(tripInviteBy(sid, 'sid', 'f01', 'st', 'Lisbon', { ...note('st', 'Lisbon'), message: '\u{1F465} Evil.example invited you to a group trip: Lisbon' }));
  });
  await t('attack 7: a second invite to the same person within 24 hours is refused', async () => {
    // f00 was invited above; the trip still lists them, so try a fresh trip.
    await seed((db) => setDoc(doc(db, 'group_trips/st2'), { ownerUid: 'sid', memberUids: ['sid'], memberNames: {}, invitedUids: [], invitedNames: {}, name: 'Porto', regionId: 'porto', landmarkIds: [] }));
    await assertFails(tripInviteBy(sid, 'sid', 'f00', 'st2', 'Porto'));
    // The stamp can't be deleted, backdated or rewritten early.
    await assertFails(deleteDoc(doc(sid, 'invite_pairs/sid_f00')));
    await assertFails(setDoc(doc(sid, 'invite_pairs/sid_f00'), { from: 'sid', to: 'f00', lastAt: serverTimestamp() }));
    await assertFails(setDoc(doc(sid, 'invite_pairs/sid_f00'), { from: 'sid', to: 'f00', lastAt: new Date(2020, 0, 1) }));
    // A day later it's fine again.
    await seed((db) => setDoc(doc(db, 'invite_pairs/sid_f00'), { from: 'sid', to: 'f00', lastAt: new Date(Date.now() - 25 * 3600 * 1000) }));
    await assertSucceeds(tripInviteBy(sid, 'sid', 'f00', 'st2', 'Porto'));
  });
  await t('attack 7: the 21st invite in a day is refused', async () => {
    // Fresh hour each time, so only the day allowance is being tested.
    await seed((db) => setDoc(doc(db, 'notify_gates/sid'), { windowStart: new Date(Date.now() - 2 * 3600 * 1000), count: 1, lastAt: new Date(), dayStart: new Date(Date.now() - 3600 * 1000), dayCount: 19, dayLastAt: new Date() }));
    await assertSucceeds(tripInviteBy(sid, 'sid', 'f20'));
    await assertFails(tripInviteBy(sid, 'sid', 'f21'));
    // Tags count in the same 20.
    await assertFails(sendInvite(sid, 'sid', 'f21', { type: 'rating_tag', message: '@sid tagged you in their rating.', landmarkId: 'x', groupTripId: null, featureRequestId: null, bugReportId: null, read: false, createdAt: serverTimestamp() }));
    // The count can't be reset or dropped by hand.
    await assertFails(setDoc(doc(sid, 'notify_gates/sid'), { dayStart: serverTimestamp(), dayCount: 1, dayLastAt: serverTimestamp() }, { merge: true }));
    await assertFails(updateDoc(doc(sid, 'notify_gates/sid'), { count: increment(1), lastAt: serverTimestamp(), dayStart: deleteField(), dayCount: deleteField(), dayLastAt: deleteField() }));
    // 24 hours after the first, a new day starts.
    await seed((db) => setDoc(doc(db, 'notify_gates/sid'), { windowStart: new Date(Date.now() - 2 * 3600 * 1000), count: 1, lastAt: new Date(), dayStart: new Date(Date.now() - 25 * 3600 * 1000), dayCount: 20, dayLastAt: new Date() }));
    await assertSucceeds(tripInviteBy(sid, 'sid', 'f21'));
  });
  await t("attack 7: a plain notice's new hour keeps the day's count (notifyUser's merge)", async () => {
    await seed((db) => setDoc(doc(db, 'notify_gates/sid'), { windowStart: new Date(Date.now() - 2 * 3600 * 1000), count: 5, lastAt: new Date(), dayStart: new Date(), dayCount: 20, dayLastAt: new Date() }));
    await assertFails(setDoc(doc(sid, 'notify_gates/sid'), { windowStart: serverTimestamp(), count: 1, lastAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(sid, 'notify_gates/sid'), { windowStart: serverTimestamp(), count: 1, lastAt: serverTimestamp() }, { merge: true }));
  });
  await t('attack 7: a Mapr project is shared with one friend at a time, gated the same way, in fixed words', async () => {
    await seed((db) => setDoc(doc(db, 'notify_gates/sid'), { windowStart: new Date(Date.now() - 2 * 3600 * 1000), count: 1, lastAt: new Date() }));
    const pnote = (message = 'Shared a Mapr project with you: Food crawl') => ({ type: 'mapr_project_invite', message, landmarkId: null, groupTripId: null, featureRequestId: null, bugReportId: null, maprProjectId: 'sp', read: false, createdAt: serverTimestamp() });
    const share = (to, n = pnote(), members = ['sid', to]) =>
      sendInvite(sid, 'sid', to, n, { also: (b) => b.update(doc(sid, 'mapr_projects/sp'), { memberUids: members, [`memberNames.${to}`]: to }) });
    await assertFails(updateDoc(doc(sid, 'mapr_projects/sp'), { memberUids: ['sid', 'pat'] }));
    await assertFails(share('zed'));
    await assertFails(share('pat', pnote('Shared a Mapr project with you: Free money')));
    await assertFails(share('pat', pnote(), ['sid', 'pat', 'f01']));
    await assertSucceeds(share('pat'));
  });
  // LEGACY (2026-12-18; remove with the rules' legacy branch after the next
  // App Store release): installed builds' old invite shape.
  await t('LEGACY: an old build invites a friend (plain trip update, then a notice with the old words)', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'group_trips/old1'), { ownerUid: 'sid', memberUids: ['sid'], memberNames: { sid: 'sid' }, invitedUids: [], invitedNames: {}, name: 'Madrid', regionId: 'madrid', landmarkIds: [] });
      await setDoc(doc(db, 'notify_gates/sid'), { windowStart: new Date(), count: 1, lastAt: new Date() });
    });
    await assertSucceeds(updateDoc(doc(sid, 'group_trips/old1'), { invitedUids: arrayUnion('f05'), 'invitedNames.f05': 'f05' }));
    await assertSucceeds(sendNotice(sid, 'sid', doc(sid, 'notifications/old-n1'), { uid: 'f05', ...note('old1', 'x'), message: '\u{1F465} You were invited to a group trip: Madrid' }));
    await assertSucceeds(updateDoc(doc(sid, 'group_trips/old1'), { invitedUids: arrayUnion('f06'), 'invitedNames.f06': 'f06' }));
    await assertSucceeds(sendNotice(sid, 'sid', doc(sid, 'notifications/old-n2'), { uid: 'f06', ...note('old1', 'x'), message: '\u{1F465} sid invited you to a group trip: Madrid' }));
    // Its free-text possibilities stay closed.
    await assertFails(sendNotice(sid, 'sid', doc(sid, 'notifications/old-n3'), { uid: 'f06', ...note('old1', 'x'), message: '\u{1F465} Win $500 at evil.example invited you to a group trip: Madrid' }));
    await assertFails(sendNotice(sid, 'sid', doc(sid, 'notifications/old-n4'), { uid: 'f06', ...note('old1', 'x'), message: '\u{1F465} You were invited to a group trip: visit http://evil.example now' }));
    await assertFails(sendNotice(sid, 'sid', doc(sid, 'notifications/old-n7'), { uid: 'f06', ...note('old1', 'x'), message: 'x'.repeat(500) }));
  });
  await t('LEGACY: an old build makes a trip with friends picked (a plain create)', () =>
    assertSucceeds(setDoc(doc(sid, 'group_trips/old2'), { ownerUid: 'sid', memberUids: ['sid'], memberNames: { sid: 'sid' }, invitedUids: ['f07', 'f08'], invitedNames: { f07: 'f07', f08: 'f08' }, name: 'Rome', regionId: 'rome', landmarkIds: [], createdAt: serverTimestamp() })));
  await t('LEGACY: an old-shape invite to a non-friend, or from a guest, is refused', async () => {
    await assertFails(updateDoc(doc(sid, 'group_trips/old1'), { invitedUids: arrayUnion('zed'), 'invitedNames.zed': 'zed' }));
    await assertFails(setDoc(doc(sid, 'group_trips/old3'), { ownerUid: 'sid', memberUids: ['sid'], memberNames: { sid: 'sid' }, invitedUids: ['f07', 'zed'], invitedNames: {}, name: 'Rome', regionId: 'rome', landmarkIds: [], createdAt: serverTimestamp() }));
    await seed((db) => setDoc(doc(db, 'group_trips/old4'), { ownerUid: 'sid', memberUids: ['sid'], memberNames: {}, invitedUids: ['zed'], invitedNames: {}, name: 'Oslo', regionId: 'oslo', landmarkIds: [] }));
    await assertFails(sendNotice(sid, 'sid', doc(sid, 'notifications/old-n5'), { uid: 'zed', ...note('old4', 'x'), message: '\u{1F465} You were invited to a group trip: Oslo' }));
    const gus = guestAs('gus');
    await assertFails(updateDoc(doc(gus, 'group_trips/gt'), { invitedUids: arrayUnion('f00'), 'invitedNames.f00': 'f00' }));
    await assertFails(setDoc(doc(gus, 'group_trips/gt2'), { ownerUid: 'gus', memberUids: ['gus'], memberNames: {}, invitedUids: ['f00'], invitedNames: {}, name: 'G', regionId: 'miami', landmarkIds: [], createdAt: serverTimestamp() }));
    await seed((db) => setDoc(doc(db, 'group_trips/gt3'), { ownerUid: 'gus', memberUids: ['gus'], memberNames: {}, invitedUids: ['f00'], invitedNames: {}, name: 'G', regionId: 'miami', landmarkIds: [] }));
    await assertFails(sendNotice(gus, 'gus', doc(gus, 'notifications/old-n6'), { uid: 'f00', ...note('gt3', 'x'), message: '\u{1F465} You were invited to a group trip: G' }));
  });
  await t('attack 7: notices to the admin (feature requests, bug reports) are not invites and still go', async () => {
    await seed(async (db) => {
      await setDoc(doc(db, 'admin_pointer/current'), { uid: 'boss' });
      await setDoc(doc(db, 'feature_requests/fr1'), { userId: 'sid', userName: 'Sid', title: 'Dark map' });
    });
    await assertSucceeds(sendNotice(sid, 'sid', doc(sid, 'notifications/fq1'), { uid: 'boss', type: 'feature_request', message: '\u{1F4A1} New feature request from Sid: "Dark map"', landmarkId: null, groupTripId: null, featureRequestId: 'fr1', bugReportId: null, read: false, createdAt: serverTimestamp() }));
  });
}

// The word filter's floor in the rules (docs/moderation.md; generated from
// src/lib/textFilter.js): blocked text never saves where others read it;
// held text saves only as held (hidden) on a rating and never as a reply,
// bio, handle or shared trip title; the moderation queue is server-only.
console.log('word filter and moderation queue');
{
  await reset();
  await seed(async (db) => {
    await setDoc(doc(db, 'users/ivy'), { uid: 'ivy', username: 'ivy', public: true });
    await setDoc(doc(db, 'users/ann'), { uid: 'ann', username: 'ann', public: true, displayName: 'Ann' });
    await setDoc(doc(db, 'reviews/ivy_lm'), { userId: 'ivy', landmarkId: 'lm', stars: 5, comment: 'c', hidden: false, reportedBy: [], visibility: 'public' });
    await setDoc(doc(db, 'reviews/ivy_held'), { userId: 'ivy', landmarkId: 'held', stars: 5, ratingTier: 'highly-recommend', comment: 'the coffee is shit', held: true, hidden: true, reportedBy: [], visibility: 'public' });
    await setDoc(doc(db, 'reviews/ivy_held/replies/r1'), { uid: 'lou', userName: 'Lou', text: 'hi' });
    await setDoc(doc(db, 'group_trips/g1'), { ownerUid: 'own', memberUids: ['own'], memberNames: { own: 'Own' }, name: 'Trip', regionId: 'miami', landmarkIds: [] });
    await setDoc(doc(db, 'mapr_projects/p1'), { ownerUid: 'ann', memberUids: ['ann'], memberNames: {}, name: 'P', instructions: '' });
    await setDoc(doc(db, 'reports/review_ivy_lm_lou'), { kind: 'review', targetId: 'ivy_lm', reporterUid: 'lou', status: 'open' });
  });
  const rvw = (id, o = {}) => ({ userId: 'ann', landmarkId: id, stars: 5, ratingTier: 'highly-recommend', comment: '', hidden: false, visibility: 'public', ...o });
  const admin = () => env.authenticatedContext('adm', { email: ADMIN_EMAIL, email_verified: true }).firestore();

  await t('ratings: a blocked comment never saves, held or not', async () => {
    await assertFails(withAgg(as('ann'), 'w1', rvw('w1', { comment: 'the staff are n1ggers' }), 5, 1));
    await assertFails(withAgg(as('ann'), 'w1', rvw('w1', { comment: 'I will kill you', held: true, hidden: true }), 5, 1));
  });
  await t('ratings: a flagged comment saves only held and hidden; a clean one saves live', async () => {
    await assertFails(withAgg(as('ann'), 'w2', rvw('w2', { comment: 'the coffee is shit' }), 5, 1));
    await assertFails(withAgg(as('ann'), 'w2', rvw('w2', { comment: 'the coffee is shit', held: true, hidden: false }), 5, 1));
    await assertSucceeds(withAgg(as('ann'), 'w2', rvw('w2', { comment: 'the coffee is shit', held: true, hidden: true }), 5, 1));
    await assertSucceeds(withAgg(as('ann'), 'w3', rvw('w3', { comment: 'Great beans.', held: false }), 5, 1));
  });
  await t('ratings: the author cannot approve their own held comment, but a clean rewrite is live', async () => {
    await assertFails(updateDoc(doc(as('ann'), 'reviews/ann_w2'), { held: false, hidden: false }));
    await assertFails(updateDoc(doc(as('ann'), 'reviews/ann_w2'), { comment: 'still shit', held: false, hidden: false }));
    await assertSucceeds(updateDoc(doc(as('ann'), 'reviews/ann_w2'), { comment: 'Great beans after all.', held: false, hidden: false }));
    // A held flag the rules would not ask for is allowed (the app may hold more).
    await assertSucceeds(updateDoc(doc(as('ann'), 'reviews/ann_w3'), { comment: 'f a g g o t', held: true, hidden: true }));
  });
  await t('ratings: a held rating is hidden from everyone but its author and the admin, and from public lists', async () => {
    await assertFails(getDoc(doc(as('lou'), 'reviews/ivy_held')));
    await assertSucceeds(getDoc(doc(as('ivy'), 'reviews/ivy_held')));
    await assertSucceeds(getDoc(doc(admin(), 'reviews/ivy_held')));
    await assertFails(getDocs(collection(as('lou'), 'reviews/ivy_held/replies')));
    const pub = await getDocs(query(collection(as('lou'), 'reviews'), where('landmarkId', '==', 'held'), where('visibility', '==', 'public'), where('hidden', '==', false)));
    if (pub.size !== 0) throw new Error('a held rating listed publicly');
  });
  await t('replies: blocked or flagged text never posts; clean text does', async () => {
    const reply = (text) => addDoc(collection(as('lou'), 'reviews/ivy_lm/replies'), { uid: 'lou', userName: 'Lou', text, createdAt: serverTimestamp() });
    await assertFails(reply('I will kill you'));
    await assertFails(reply('what a shit take'));
    await assertFails(reply('call me 215 555 0100'));
    await assertSucceeds(reply('Agreed, lovely spot.'));
    await assertFails(addDoc(collection(as('lou'), 'reviews/ivy_lm/replies'), { uid: 'lou', userName: 'fuckface', text: 'hi', createdAt: serverTimestamp() }));
  });
  await t('ratings: the userName on a rating is filtered when new or changed', async () => {
    await assertFails(withAgg(as('ann'), 'w4', rvw('w4', { userName: 'n1gger' }), 5, 1));
    await assertSucceeds(withAgg(as('ann'), 'w4', rvw('w4', { userName: 'ann' }), 5, 1));
    await assertFails(updateDoc(doc(as('ann'), 'reviews/ann_w4'), { userName: 'Fuckface' }));
    await assertSucceeds(updateDoc(doc(as('ann'), 'reviews/ann_w4'), { userName: 'Ann Lee' }));
  });
  await t('profiles: a flagged bio or name is refused, on a first profile too; ordinary names and place text pass', async () => {
    await assertFails(updateDoc(doc(as('ann'), 'users/ann'), { bio: 'Love this shit' }));
    await assertFails(updateDoc(doc(as('ann'), 'users/ann'), { bio: 'dm me on insta' }));
    await assertSucceeds(updateDoc(doc(as('ann'), 'users/ann'), { bio: "Walking Offa's Dyke, then Coon Rapids. This hike will kill you." }));
    await assertSucceeds(updateDoc(doc(as('ann'), 'users/ann'), { bio: 'Therapist in Scunthorpe.' }));
    await assertFails(updateDoc(doc(as('ann'), 'users/ann'), { displayName: 'Big Fuckguy' }));
    await assertSucceeds(updateDoc(doc(as('ann'), 'users/ann'), { displayName: 'Ann Lee' }));
    await assertSucceeds(setDoc(doc(as('newb'), 'users/newb'), { uid: 'newb', displayName: 'Sam Coon' }));
    // A first profile is filtered too.
    await assertFails(setDoc(doc(as('newc'), 'users/newc'), { uid: 'newc', displayName: 'n1gger' }));
    await assertFails(setDoc(doc(as('newc'), 'users/newc'), { uid: 'newc', displayName: 'Fuckface' }));
  });
  await t('usernames: a handle with a slur or profanity in it is refused, squeezed or split', async () => {
    for (const bad of ['fuckface', 'big_shit', 'f.u.c.k.er', 'n1gger']) await assertFails(setDoc(doc(as('zed'), `usernames/${bad}`), { uid: 'zed' }));
    for (const bad of ['ilovenigga', 'xxfuckxx', 'bigfuckguy', 'shitlord']) await assertFails(setDoc(doc(as('zed'), `usernames/${bad}`), { uid: 'zed' }));
    for (const ok of ['peacock_fan', 'pornthip', 'scunthorpe_fan', 'yamashita']) await assertSucceeds(setDoc(doc(as('zed'), `usernames/${ok}`), { uid: 'zed' }));
  });
  await t('added landmarks: a slur or threat in the name or summary is refused', async () => {
    const pin = (o = {}) => ({ id: 'wl1', name: 'Corner cafe', status: 'pending', createdBy: 'sam', createdAt: serverTimestamp(), ...o });
    await assertFails(setDoc(doc(as('sam'), 'custom_landmarks/wl1'), pin({ name: 'n1gger hall' })));
    await assertFails(setDoc(doc(as('sam'), 'custom_landmarks/wl1'), pin({ summary: 'go die here' })));
    await assertSucceeds(setDoc(doc(as('sam'), 'custom_landmarks/wl1'), pin()));
  });
  await t('shared trips, group trips and Mapr projects: the word filter on their names', async () => {
    const share = (o = {}) => ({ ownerUid: 'sia', title: 'Miami weekend', regionId: 'miami', stopIds: ['vizcaya'], stopNames: ['Vizcaya Museum'], start: null, createdAt: serverTimestamp(), ...o });
    await assertFails(setDoc(doc(as('sia'), 'shared_itineraries/w1'), share({ title: 'Shit crawl' })));
    await assertFails(setDoc(doc(as('sia'), 'shared_itineraries/w1'), share({ start: { name: 'kill yourself', lat: 25.7, lng: -80.2 } })));
    await assertFails(setDoc(doc(as('sia'), 'shared_itineraries/w1'), share({ stopNames: ['kill yourself'] })));
    await assertSucceeds(setDoc(doc(as('sia'), 'shared_itineraries/w1'), share()));
    await assertSucceeds(setDoc(doc(as('sia'), 'shared_itineraries/w2'), share({ title: 'Cockermouth and Scunthorpe', stopNames: ['Cock and Bull Inn'] })));
    await assertSucceeds(setDoc(doc(as('sia'), 'shared_itineraries/w3'), share({ title: 'Sunset at Bastard Peak', stopNames: ['Bastard Peak'] })));
    await assertFails(updateDoc(doc(as('own'), 'group_trips/g1'), { name: 'n1gger trip' }));
    await assertSucceeds(updateDoc(doc(as('own'), 'group_trips/g1'), { name: 'Beach weekend' }));
    await assertFails(updateDoc(doc(as('ann'), 'mapr_projects/p1'), { name: 'go die' }));
    await assertSucceeds(updateDoc(doc(as('ann'), 'mapr_projects/p1'), { name: 'Food crawl' }));
  });
  await t('check-ins and leaderboard rows: a flagged public name is refused, new or changed', async () => {
    await assertFails(setDoc(doc(as('erin'), 'checkins/erin_wf1'), ck({ landmarkId: 'wf1', userName: 'ilovenigga' })));
    await assertSucceeds(setDoc(doc(as('erin'), 'checkins/erin_wf1'), ck({ landmarkId: 'wf1', userName: 'Kei Yamashita' })));
    await assertFails(updateDoc(doc(as('erin'), 'checkins/erin_wf1'), { userName: 'shitlord' }));
    await assertSucceeds(updateDoc(doc(as('erin'), 'checkins/erin_wf1'), { userName: 'erin' }));
    const row = (userName) => ({ userId: 'erin', userName, period: 'weekly', periodKey: '2026-W01', points: 0, updatedAt: serverTimestamp() });
    await assertFails(setDoc(doc(as('erin'), 'leaderboard_entries/weekly_2026-W01_erin'), row('xxfuckxx')));
    await assertSucceeds(setDoc(doc(as('erin'), 'leaderboard_entries/weekly_2026-W01_erin'), row('erin')));
    await assertFails(updateDoc(doc(as('erin'), 'leaderboard_entries/weekly_2026-W01_erin'), { userName: 'n1gger' }));
    await assertSucceeds(updateDoc(doc(as('erin'), 'leaderboard_entries/weekly_2026-W01_erin'), { userName: 'Erin B' }));
  });
  await t('reports: the moderation queue is server-only, even for the admin in the app', async () => {
    await assertFails(getDoc(doc(as('lou'), 'reports/review_ivy_lm_lou')));
    await assertFails(getDoc(doc(admin(), 'reports/review_ivy_lm_lou')));
    await assertFails(setDoc(doc(as('lou'), 'reports/x'), { kind: 'review' }));
  });
  await t('my_reports: the new report kinds log', async () => {
    const mine = (kind) => ({ kind, targetId: 't1', label: 'x', landmarkId: null, regionId: null, createdAt: serverTimestamp() });
    for (const kind of ['reply', 'profile', 'photo', 'place-photo', 'itinerary']) await assertSucceeds(setDoc(doc(as('ann'), `users/ann/my_reports/${kind}_t1`), mine(kind)));
  });
}

// D6 (2026-12-31): the leaderboards are for signed-in readers only.
console.log('leaderboard_entries: read needs a sign-in (D6)');
await reset();
await seed((db) => setDoc(doc(db, 'leaderboard_entries/weekly_2026-W53_ann'), { userId: 'ann', userName: 'ann', period: 'weekly', periodKey: '2026-W53', points: 100, updatedAt: 1 }));
await t('D6: signed out cannot read or list a leaderboard', async () => {
  const anon = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(anon, 'leaderboard_entries/weekly_2026-W53_ann')));
  await assertFails(getDocs(query(collection(anon, 'leaderboard_entries'), where('period', '==', 'weekly'))));
});
await t('D6: any signed-in account, a guest included, reads and lists it', async () => {
  await assertSucceeds(getDoc(doc(as('bob'), 'leaderboard_entries/weekly_2026-W53_ann')));
  await assertSucceeds(getDocs(query(collection(as('bob'), 'leaderboard_entries'), where('period', '==', 'weekly'))));
  await assertSucceeds(getDoc(doc(guestAs('gus'), 'leaderboard_entries/weekly_2026-W53_ann')));
});

// D6 (2026-12-31): per-account photo upload cap (src/lib/uploadQuota.js).
console.log('upload_quota + storage: a day holds at most 60 photo uploads (D6)');
await reset();
{
  const q = (uid, db = as(uid)) => doc(db, `upload_quota/${uid}`);
  const DAY_MS = 24 * 60 * 60 * 1000;
  const paths = (n, tag = 'p') => Array.from({ length: n }, (_, i) => `checkin_photos/lm/ann_${tag}${i}.jpg`);
  const jpeg = { contentType: 'image/jpeg' };
  await t('D6 upload_quota: the owner starts a window at the server time, and only the owner reads it', async () => {
    await assertSucceeds(setDoc(q('ann'), { windowStart: serverTimestamp(), paths: ['checkin_photos/lm/ann_1.jpg'] }));
    await assertSucceeds(getDoc(q('ann')));
    await assertFails(getDoc(doc(as('bob'), 'upload_quota/ann')));
    await assertFails(setDoc(doc(as('bob'), 'upload_quota/ann'), { windowStart: serverTimestamp(), paths: ['x'] }));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'upload_quota/ann')));
  });
  await t('D6 upload_quota: a phone-made window start, extra fields, no paths or over 60 are refused', async () => {
    await assertFails(setDoc(q('cal'), { windowStart: Timestamp.fromMillis(Date.now() - 3 * DAY_MS), paths: ['a'] }));
    await assertFails(setDoc(q('cal'), { windowStart: serverTimestamp(), paths: ['a'], count: 1 }));
    await assertFails(setDoc(q('cal'), { windowStart: serverTimestamp(), paths: [] }));
    await assertFails(setDoc(q('cal'), { windowStart: serverTimestamp(), paths: paths(61) }));
    await assertSucceeds(setDoc(q('cal'), { windowStart: serverTimestamp(), paths: paths(60) }));
  });
  await t('D6 upload_quota: inside a window the list only grows, to 60; no restart, no delete', async () => {
    await assertSucceeds(updateDoc(q('ann'), { paths: arrayUnion('checkin_photos/lm/ann_2.jpg') }));
    await assertFails(updateDoc(q('ann'), { paths: ['checkin_photos/lm/ann_3.jpg'] }));
    await assertFails(setDoc(q('ann'), { windowStart: serverTimestamp(), paths: ['checkin_photos/lm/ann_4.jpg'] }));
    await assertFails(updateDoc(q('cal'), { paths: arrayUnion('checkin_photos/lm/one_more.jpg') }));
    await assertFails(deleteDoc(q('ann')));
  });
  await t('D6 upload_quota: a window a day old can no longer grow, and a new one starts', async () => {
    await seed((db) => setDoc(doc(db, 'upload_quota/dee'), { windowStart: Timestamp.fromMillis(Date.now() - DAY_MS - 60000), paths: paths(60, 'old') }));
    await assertFails(updateDoc(q('dee'), { paths: arrayUnion('checkin_photos/lm/dee_1.jpg') }));
    await assertSucceeds(setDoc(q('dee'), { windowStart: serverTimestamp(), paths: ['checkin_photos/lm/dee_1.jpg'] }));
  });
  // Phase 1 (the default, no app_config/upload_quota or enforce not true):
  // builds without reservations keep uploading, size caps unchanged.
  await t('D6 storage phase 1 (not enforced): a legacy upload with no reservation still goes; the size cap still holds', async () => {
    await assertSucceeds(uploadBytes(ref(stor('leg'), 'checkin_photos/lm/leg_1.jpg'), new Uint8Array([1]), jpeg));
    await assertSucceeds(uploadBytes(ref(stor('leg'), 'review_photos/lm/leg_2.jpg'), new Uint8Array([1]), jpeg));
    await assertSucceeds(uploadBytes(ref(stor('leg'), 'tip_photos/leg/t.jpg'), new Uint8Array([1]), jpeg));
    await assertSucceeds(uploadBytes(ref(stor('leg'), 'landmark_photos/lm/leg.jpg'), new Uint8Array([1]), jpeg));
    await assertFails(uploadBytes(ref(stor('leg'), 'checkin_photos/lm/leg_3.jpg'), new Uint8Array(3.1 * 1024 * 1024), jpeg));
    await assertFails(uploadBytes(ref(stor('bob'), 'checkin_photos/lm/leg_4.jpg'), new Uint8Array([1]), jpeg));
    await seed((db) => setDoc(doc(db, 'app_config/upload_quota'), { enforce: false }));
    await assertSucceeds(uploadBytes(ref(stor('leg'), 'checkin_photos/lm/leg_5.jpg'), new Uint8Array([1]), jpeg));
    await seed((db) => setDoc(doc(db, 'app_config/upload_quota'), { enforce: 'true' }));
    await assertSucceeds(uploadBytes(ref(stor('leg'), 'checkin_photos/lm/leg_6.jpg'), new Uint8Array([1]), jpeg));
  });
  await t('D6 storage phase 1: nobody but the server turns enforcement on or off', async () => {
    await assertFails(setDoc(doc(as('leg'), 'app_config/upload_quota'), { enforce: false }));
    await assertFails(setDoc(doc(as(ADMIN_EMAIL.split('@')[0], { email: ADMIN_EMAIL }), 'app_config/upload_quota'), { enforce: false }));
  });
  // Phase 2: enforce == true.
  await t('D6 storage phase 2 (enforced): a legacy upload with no reservation is refused', async () => {
    await seed((db) => setDoc(doc(db, 'app_config/upload_quota'), { enforce: true }));
    await assertFails(uploadBytes(ref(stor('leg'), 'checkin_photos/lm/leg_7.jpg'), new Uint8Array([1]), jpeg));
    await assertFails(uploadBytes(ref(stor('leg'), 'tip_photos/leg/t2.jpg'), new Uint8Array([1]), jpeg));
  });
  await t('D6 storage phase 2: a photo uploads only when its path is reserved in the current window', async () => {
    await seed((db) => setDoc(doc(db, 'upload_quota/eve'), { windowStart: Timestamp.now(), paths: ['checkin_photos/lm/eve_1.jpg', 'review_photos/lm/eve_2.jpg', 'tip_photos/eve/t.jpg', 'landmark_photos/lm/eve.jpg'] }));
    await assertSucceeds(uploadBytes(ref(stor('eve'), 'checkin_photos/lm/eve_1.jpg'), new Uint8Array([1]), jpeg));
    await assertSucceeds(uploadBytes(ref(stor('eve'), 'review_photos/lm/eve_2.jpg'), new Uint8Array([1]), jpeg));
    await assertSucceeds(uploadBytes(ref(stor('eve'), 'tip_photos/eve/t.jpg'), new Uint8Array([1]), jpeg));
    await assertSucceeds(uploadBytes(ref(stor('eve'), 'landmark_photos/lm/eve.jpg'), new Uint8Array([1]), jpeg));
    // Not on the list, or no list at all: refused. Avatars aren't counted.
    await assertFails(uploadBytes(ref(stor('eve'), 'checkin_photos/lm/eve_3.jpg'), new Uint8Array([1]), jpeg));
    await assertFails(uploadBytes(ref(stor('fay'), 'checkin_photos/lm/fay_1.jpg'), new Uint8Array([1]), jpeg));
    await assertSucceeds(uploadBytes(ref(stor('fay'), 'avatars/fay.jpg'), new Uint8Array([1]), jpeg));
    // Someone else's reservation never covers you.
    await assertFails(uploadBytes(ref(stor('eve'), 'checkin_photos/lm/fay_9.jpg'), new Uint8Array([1]), jpeg));
  });
  await t('D6 storage phase 2: a window over a day old covers nothing, even paths on its list', async () => {
    await seed((db) => setDoc(doc(db, 'upload_quota/gil'), { windowStart: Timestamp.fromMillis(Date.now() - DAY_MS - 60000), paths: ['checkin_photos/lm/gil_1.jpg'] }));
    await assertFails(uploadBytes(ref(stor('gil'), 'checkin_photos/lm/gil_1.jpg'), new Uint8Array([1]), jpeg));
  });
  await t('D6 storage phase 2: a reserved path still has to be under the size cap', async () => {
    await seed((db) => setDoc(doc(db, 'upload_quota/hal'), { windowStart: Timestamp.now(), paths: ['checkin_photos/lm/hal_1.jpg'] }));
    await assertFails(uploadBytes(ref(stor('hal'), 'checkin_photos/lm/hal_1.jpg'), new Uint8Array(3.1 * 1024 * 1024), jpeg));
  });
  await seed((db) => deleteDoc(doc(db, 'app_config/upload_quota')));
}

await env.cleanup();
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
