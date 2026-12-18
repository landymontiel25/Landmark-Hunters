import { doc, setDoc, updateDoc, deleteDoc, deleteField, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { settleWrite } from './offlineWrite';
import { PICKABLE_REGIONS, getLandmark } from '../data/regions';
import { ensurePlacePacks } from './placePacks';
import { allSwipeCards, tagDeltasFromAnswers, placesIntro } from './onboardingCards';
import { TAG_CAP, TAG_FLOOR, decayFactor, GLOBAL_TASTE, hasGlobalTaste } from './tagScores';
import { ONBOARDING_VERSION, ONBOARDING_NOTICE_MESSAGE, onboardingNoticeId } from './onboardingVersion';

const cardsByWord = new Map(allSwipeCards().map((c) => [c.word, c]));
export const cardForWord = (word) => cardsByWord.get(word) || null;

// In memory: [{ card, answer }]. In Firestore: [{ word, answer }]. A list, not
// a { word: answer } map, because a merge write replaces a list whole (so Undo
// really removes an answer) while it merges maps key by key.
export const answersToPairs = (list) => list.map(({ card, answer }) => ({ word: card.word, answer }));
export const pairsToAnswers = (pairs) =>
  (Array.isArray(pairs) ? pairs : [])
    .map(({ word, answer }) => ({ card: cardForWord(word), answer }))
    .filter((a) => a.card && ['love', 'dislike', 'unsure'].includes(a.answer));

// The answers a screen starts from. What they did earlier in this same run
// wins, then what they answered the last time they did onboarding, then a
// "love it" for every card whose category they already saved as a preference,
// so returning users aren't asked what they've already told us.
export function prefillAnswers({ cardWords, progress, profile, savedInterests = [] }) {
  const inDeck = new Set(cardWords);
  const byWord = new Map();
  for (const a of pairsToAnswers(profile?.swipeAnswers)) if (inDeck.has(a.card.word)) byWord.set(a.card.word, a);
  for (const w of cardWords) {
    const card = cardForWord(w);
    if (card && !byWord.has(w) && savedInterests.includes(card.tag)) byWord.set(w, { card, answer: 'love' });
  }
  for (const a of pairsToAnswers(progress?.answers)) if (inDeck.has(a.card.word)) byWord.set(a.card.word, a);
  return cardWords.map((w) => byWord.get(w)).filter(Boolean);
}

// Marks an account as created through sign-up, which is what makes onboarding
// start on its own for it (see onboardingStatus). Written once, at creation.
// Also stamps createdAt (server time) -- the account's creation moment, which
// firestore.rules lets be written once and never changed. Accounts made before
// this existed are filled in by the admin backfill (api/admin-jobs.js, run from the admin dashboard).
export async function markNewSignup(uid) {
  if (!db || !uid) return;
  await setDoc(doc(db, 'users', uid), { onboardingSource: 'signup', createdAt: serverTimestamp() }, { merge: true });
}

// Where the person is in the flow, so closing the app resumes there. Answers
// are saved as they swipe. setDoc merge keeps the write safe even when it
// races the profile doc's own creation.
export async function saveOnboardingProgress(uid, patch) {
  if (!db || !uid) return;
  await setDoc(
    doc(db, 'users', uid),
    { onboardingProgress: { ...patch, version: ONBOARDING_VERSION, updatedAt: Date.now() } },
    { merge: true }
  );
}

// The flow ended: drop the saved progress, so nothing resumes. `complete`
// (the planner-first flow reached its end, 2026-12-06) records
// ONBOARDING_VERSION, which clears the notification and banner. A new
// account that ended without finishing stops counting as "new" (which would
// pull it back into the flow every time Profile opens) and becomes an
// account with onboarding still to do: notification and banner, no lock.
//
// keepBonusTrip: the trip whose first itinerary bonus the server hasn't
// answered for yet (api/first-itinerary-bonus.js checks a saved trip). Its
// stop ids (up to 10) are kept in firstItineraryTrip, so deleting the progress never
// loses an owed bonus; the next launch asks again and then drops it
// (lib/firstItineraryBonus.js retryPendingFirstItineraryBonus).
export async function endOnboardingFlow(uid, { complete, isNew, keepBonusTrip = null }) {
  if (!db || !uid) return;
  // At most 10 (firestore.rules firstItineraryTrip): one is all the server needs.
  const stops = Array.isArray(keepBonusTrip?.stops)
    ? keepBonusTrip.stops
        .filter((s) => typeof s?.id === 'string' && s.id.length >= 1 && s.id.length <= 200)
        .slice(0, 10)
        .map((s) => ({ id: s.id }))
    : [];
  const rid = keepBonusTrip?.regionId ?? keepBonusTrip?.stops?.find?.((s) => typeof s?.regionId === 'string')?.regionId;
  const city = typeof rid === 'string' && rid.length >= 1 && rid.length <= 64 ? rid : null;
  await setDoc(
    doc(db, 'users', uid),
    {
      onboardingProgress: deleteField(),
      // With its city (item 19): the server knows it without the place packs.
      ...(stops.length ? { firstItineraryTrip: { stops, ...(city ? { regionId: city } : {}) } } : {}),
      ...(complete ? { onboardingVersion: ONBOARDING_VERSION } : {}),
      ...(!complete && isNew ? { onboardingSource: 'signup-skipped' } : {}),
    },
    { merge: true }
  );
}

const clamp = (v) => Math.max(TAG_FLOOR, Math.min(TAG_CAP, v));

// Turns swipe answers into the per-region tagScores Mapr Picks already ranks
// by, so they count from the first picks request. Answers are stored on the
// account as a whole, not per city, so each pickable region gets the same
// seed. Redoing onboarding applies only the change from last time
// (previousDeltas), so a repeat never doubles up.
export function seedTagScores(profile, answers, now = Date.now(), cityRegions = PICKABLE_REGIONS.map((r) => r.id), places = []) {
  // The one overall taste (tagScores.GLOBAL_TASTE) gets the seed once, like
  // any city map; until an account has it, useGlobalTaste builds it with the
  // swipe answers included.
  const regions = hasGlobalTaste(profile) ? [...cityRegions, GLOBAL_TASTE] : cityRegions;
  const deltas = tagDeltasFromAnswers(answers, places);
  const previous = profile?.onboardingSwipeDeltas || {};
  // What the last save really added per region and tag. A score already near
  // the cap takes less than the full delta (+70 on a score of 80 adds 20), so
  // a redo must take out only that, not the full delta, or it wipes points
  // earned by ratings. Accounts saved before this field fall back to the delta.
  const prevApplied = profile?.onboardingSwipeApplied || {};
  const tags = new Set([...Object.keys(deltas), ...Object.keys(previous)]);
  const tagScores = {};
  const tagScoresAt = {};
  const applied = {};
  for (const region of regions) {
    for (const tag of tags) {
      const target = deltas[tag] || 0;
      if (target === (previous[tag] || 0)) continue;
      const before = Number(prevApplied?.[region]?.[tag]);
      const undo = Number.isFinite(before) ? before : previous[tag] || 0;
      const current = Number(profile?.tagScores?.[region]?.[tag]) || 0;
      const decayed = current * decayFactor(profile?.tagScoresAt?.[region]?.[tag], now);
      const base = decayed - undo;
      const next = clamp(base + target);
      (tagScores[region] ||= {})[tag] = next;
      (tagScoresAt[region] ||= {})[tag] = now;
      (applied[region] ||= {})[tag] = next - clamp(base);
    }
  }
  return { deltas, tagScores, tagScoresAt, applied };
}

// Same wording the Test tab feeds Mapr: the card words in prose. The free-text
// notes live in tasteIntro, saved by their own step, so only the words go here.
export function swipeSummary(answers, places = []) {
  const words = (a) => answers.filter((x) => x.answer === a).map((x) => x.card.word);
  const parts = [];
  if (words('love').length) parts.push(`Loves: ${words('love').join(', ')}.`);
  if (words('dislike').length) parts.push(`Doesn't like: ${words('dislike').join(', ')}.`);
  if (places.length) parts.push(placesIntro(places));
  // No trailing period: composeTasteIntro joins the pieces with ". ".
  return parts.join(' ').replace(/\.$/, '');
}

// The places saved by saveOnboardingPlaces, as catalog landmarks again.
export const placesFromProfile = (profile) =>
  (Array.isArray(profile?.onboardingPlaces) ? profile.onboardingPlaces : [])
    .map((p) => getLandmark(p.regionId, p.id))
    .filter(Boolean);

// The categories picked in onboarding's trip planner (2026-12-06), as
// "love it" answers: each one is +CATEGORY_DELTA on that kind of place, the
// same seed a loved swipe card gives. Stored on the account as
// onboardingCategories, so every later seed (cards, places) keeps them, and
// as "category:<id>" loves in swipeAnswers, which is what tells
// nearbyPicks.onboardingTasteSeeded that onboarding taught Mapr something.
// No card has such a word, so the card readers (pairsToAnswers, the kind
// affinity) skip them.
export const CATEGORY_WORD_PREFIX = 'category:';
export const categoryAnswers = (ids = []) =>
  [...new Set(ids)].filter(Boolean).map((tag) => ({ card: { word: `${CATEGORY_WORD_PREFIX}${tag}`, tag }, answer: 'love' }));
const savedCategories = (profile) => (Array.isArray(profile?.onboardingCategories) ? profile.onboardingCategories : []);
const categoryPairs = (ids) => answersToPairs(categoryAnswers(ids));

// Saves the planner's categories the moment "Start Your Visit" is tapped:
// the seed (with the swipes and places already on the account, so nothing
// they added is undone), onboardingCategories and the category loves.
// Offline with places not loaded, it saves the picks and the seed waits for
// the next save, like saveOnboardingResults.
export async function saveOnboardingCategories(uid, profile, categories = []) {
  if (!db || !uid) return;
  const cats = [...new Set(categories)].filter(Boolean);
  const answers = pairsToAnswers(profile?.swipeAnswers);
  const swipeAnswers = [...answersToPairs(answers), ...categoryPairs(cats)];
  const { places, complete } = await savedPlaces(profile);
  const seed = complete ? seedTagScores(profile, [...answers, ...categoryAnswers(cats)], Date.now(), undefined, places) : null;
  await settleWrite(setDoc(
    doc(db, 'users', uid),
    {
      onboardingCategories: cats,
      swipeAnswers,
      ...(seed ? { onboardingSwipeDeltas: seed.deltas } : {}),
      ...(seed && Object.keys(seed.tagScores).length ? { tagScores: seed.tagScores, tagScoresAt: seed.tagScoresAt, onboardingSwipeApplied: seed.applied } : {}),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  ));
}

// Saves the "up to 10 places you visit most" step the moment it is done, on
// its own, so Mapr reads it whether or not the cards get finished. Works from
// the swipes and onboarding categories already on the account, so the saves
// never undo each other.
export async function saveOnboardingPlaces(uid, profile, places) {
  if (!db || !uid) return;
  const answers = pairsToAnswers(profile?.swipeAnswers);
  const { deltas, tagScores, tagScoresAt, applied } = seedTagScores(profile, [...answers, ...categoryAnswers(savedCategories(profile))], Date.now(), undefined, places);
  await setDoc(
    doc(db, 'users', uid),
    {
      onboardingPlaces: places.map((l) => ({ regionId: l.regionId, id: l.id, name: l.name })),
      swipeSummary: swipeSummary(answers, places),
      onboardingSwipeDeltas: deltas,
      ...(Object.keys(tagScores).length ? { tagScores, tagScoresAt, onboardingSwipeApplied: applied } : {}),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

// Writes the swipes to the account: the raw answers, the summary Mapr reads
// and the tag-score seed, so Mapr uses whatever was answered even if the deck
// wasn't finished. Only `complete` records the version that clears the
// notification and banner. Progress stays until the whole flow is done.
//
// `places` is the "up to 10 places you visit most" step (landmarks with name and
// categories). When the caller passes none they default to the ones already
// saved on the account (saveOnboardingPlaces), so saving the swipes never drops
// them. They count toward the tag-score seed and the text Mapr reads,
// and are stored as { regionId, id, name } so the step can be pre-filled.
// The saved places as landmarks, waiting for the place packs (Miami, Philly,
// SF...) when some aren't in the catalog yet. `complete` is false when some
// can't be found because the packs failed to load (offline).
async function savedPlaces(profile) {
  const saved = Array.isArray(profile?.onboardingPlaces) ? profile.onboardingPlaces : [];
  let places = placesFromProfile(profile);
  let packsOk = true;
  if (places.length < saved.length) {
    packsOk = await ensurePlacePacks().catch(() => false);
    places = placesFromProfile(profile);
  }
  // With every pack loaded, a place still missing was taken out of the
  // catalog: go on without it rather than blocking the save forever.
  return { places, complete: places.length === saved.length || packsOk === true };
}

export async function saveOnboardingResults(uid, profile, answers, { complete, places: given } = {}) {
  if (!db || !uid) return;
  const resolved = given ? { places: given, complete: true } : await savedPlaces(profile);
  const { places } = resolved;
  // Some saved places couldn't load (offline): save the swipes only. The
  // summary, score seed and places stay as they were (building them from the
  // shorter list would take those places' points out), and the version waits
  // too, so the next save, with the places loaded, applies everything.
  // settleWrite: offline, a plain setDoc never settles and the notes step sat
  // on "Saving…" with Skip disabled. Queued, it syncs on reconnect.
  if (!resolved.complete) {
    await settleWrite(setDoc(doc(db, 'users', uid), { swipeAnswers: [...answersToPairs(answers), ...categoryPairs(savedCategories(profile))], updatedAt: serverTimestamp() }, { merge: true }));
    return;
  }
  const { deltas, tagScores, tagScoresAt, applied } = seedTagScores(profile, [...answers, ...categoryAnswers(savedCategories(profile))], Date.now(), undefined, places);
  await settleWrite(setDoc(
    doc(db, 'users', uid),
    {
      ...(complete ? { onboardingVersion: ONBOARDING_VERSION } : {}),
      swipeAnswers: [...answersToPairs(answers), ...categoryPairs(savedCategories(profile))],
      swipeSummary: swipeSummary(answers, places),
      ...(places.length ? { onboardingPlaces: places.map((l) => ({ regionId: l.regionId, id: l.id, name: l.name })) } : {}),
      onboardingSwipeDeltas: deltas,
      ...(Object.keys(tagScores).length ? { tagScores, tagScoresAt, onboardingSwipeApplied: applied } : {}),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  ));
}

// "Onboarding has been updated" for accounts that predate this version.
// The notification is created first and the profile marker second: if the
// notification write fails the marker stays unset and the next load retries.
export async function sendOnboardingNotice(uid) {
  if (!db || !uid) return;
  const noticeRef = doc(db, 'notifications', onboardingNoticeId(uid));
  try {
    await setDoc(noticeRef, {
      uid,
      type: 'onboarding_update',
      message: ONBOARDING_NOTICE_MESSAGE,
      landmarkId: null,
      groupTripId: null,
      featureRequestId: null,
      bugReportId: null,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // A retry after the marker write below failed finds its own notification
    // already there, and setDoc over an existing doc is an update --
    // firestore.rules only lets the owner flip `read`. Do just that.
    if (err?.code !== 'permission-denied') throw err;
    await updateDoc(noticeRef, { read: false });
  }
  await setDoc(doc(db, 'users', uid), { onboardingNoticeVersion: ONBOARDING_VERSION }, { merge: true });
}

// Puts the notification back to unread. Fails quietly if it doesn't exist
// (updateDoc rejects on a missing doc); the caller ignores that.
export async function resurfaceOnboardingNotice(uid) {
  if (!db || !uid) return;
  await updateDoc(doc(db, 'notifications', onboardingNoticeId(uid)), { read: false });
}

// Test-tab tool: puts an account back to "never did onboarding" so the update
// notification and banner can be tried again. Clears the version, sign-up
// marker, notice marker and saved progress, and deletes the notification.
// Earlier swipe answers stay, so the pre-fill can be tried too.
export async function resetOnboarding(uid) {
  if (!db || !uid) return;
  await setDoc(
    doc(db, 'users', uid),
    {
      onboardingVersion: deleteField(),
      onboardingSource: deleteField(),
      onboardingNoticeVersion: deleteField(),
      onboardingProgress: deleteField(),
    },
    { merge: true }
  );
  await deleteDoc(doc(db, 'notifications', onboardingNoticeId(uid))).catch(() => {});
}

// The admin panel's "Preview as a brand new user" (owner, 2026-11-23): the
// account goes back to never having onboarded, so Profile starts the flow
// from the top the way a new sign-up sees it. Only the onboarding fields
// change: points, check-ins, ratings and the account stay, and the one-time
// onboarding +10 can't be paid twice (onboardingCompleted stays true, and
// firestore.rules keeps it true).
export async function restartOnboardingAsNew(uid) {
  if (!db || !uid) return;
  await setDoc(
    doc(db, 'users', uid),
    { onboardingSource: 'signup', onboardingVersion: deleteField(), onboardingProgress: deleteField(), onboardingNoticeVersion: deleteField() },
    { merge: true }
  );
}
