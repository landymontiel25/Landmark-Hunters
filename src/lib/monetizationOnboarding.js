import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { userHasPro } from './proStatus';
import { PRODUCT_IDS, loadProducts, storeAvailable } from './purchases';
import { PAYWALL_ON } from './featureFlags';

// The Mapr Pro screens shown once after onboarding (owner, 2026-12-09).
// "Seen" lives on the owner-only private doc (users/{uid}/private/main) as
// monetizationOnboardingSeen, so it follows the account across phones.
const privateRef = (uid) => doc(db, 'users', uid, 'private', 'main');

async function readSeen(uid) {
  const snap = await getDoc(privateRef(uid));
  return snap.exists() && snap.data()?.monetizationOnboardingSeen === true;
}

export async function hasSeenMonetizationOnboarding(uid) {
  if (!db || !uid) return false;
  try {
    return await readSeen(uid);
  } catch {
    return false;
  }
}

// updatedAt is a server timestamp, like the doc's other writers (friends.js, homeCity.js).
export async function markMonetizationOnboardingSeen(uid) {
  if (!db || !uid) return;
  try {
    await setDoc(privateRef(uid), { monetizationOnboardingSeen: true, updatedAt: serverTimestamp() }, { merge: true });
  } catch {
    /* offline: they may see it once more, which is fine */
  }
}

// The paywall switched off (featureFlags PAYWALL_ON), not signed in,
// nowhere to buy (anything but the iPhone app), already seen, already Pro,
// or anything failing (a "seen" read that fails included): don't show.
// Missing it once beats nagging.
export async function shouldShowMonetizationOnboarding(uid, { paywallOn = PAYWALL_ON } = {}) {
  if (!paywallOn || !db || !uid || !storeAvailable()) return false;
  try {
    if (await readSeen(uid)) return false;
    if (await userHasPro(uid)) return false;
    return true;
  } catch {
    return false;
  }
}

// What the real onboarding shows: { show, withTrial, products }. products
// is loadProducts' answer when it loaded (handed to the paywall so its words
// don't change under the user), else null so the paywall loads again. The
// trial screens show only when the store confirms the annual plan's free
// trial applies (trialEligible true, 2026-12-31): products that didn't load
// show only the plans, which say subscriptions aren't available and offer
// a retry (its button never buys without them).
export async function monetizationOnboardingOffer(uid, { loadProductsFn = loadProducts, paywallOn = PAYWALL_ON } = {}) {
  const none = { show: false, withTrial: false, products: null };
  if (!(await shouldShowMonetizationOnboarding(uid, { paywallOn }))) return none;
  let products;
  try {
    products = await loadProductsFn();
  } catch {
    products = null;
  }
  // Confirmed, with a trial length from the store to show.
  const annual = products?.ok === true ? products.products?.[PRODUCT_IDS.annual] : null;
  const confirmed = annual?.trialEligible === true && !!annual?.trialPeriod?.unit;
  return { show: true, withTrial: confirmed, products: products?.ok === true ? products : null };
}
