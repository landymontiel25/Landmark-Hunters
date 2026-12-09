import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { userHasPro } from './proStatus';
import { PRODUCT_IDS, loadProducts, storeAvailable } from './purchases';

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

// Not signed in, nowhere to buy (anything but the iPhone app), already
// seen, already Pro, or anything failing (a "seen" read that fails
// included): don't show. Missing it once beats nagging.
export async function shouldShowMonetizationOnboarding(uid) {
  if (!db || !uid || !storeAvailable()) return false;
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
// trial screens go only when the store says the annual plan's free trial no
// longer applies; products that didn't load still show all three screens
// (the paywall then loads again, and its button never buys without them).
export async function monetizationOnboardingOffer(uid, { loadProductsFn = loadProducts } = {}) {
  const none = { show: false, withTrial: false, products: null };
  if (!(await shouldShowMonetizationOnboarding(uid))) return none;
  let products;
  try {
    products = await loadProductsFn();
  } catch {
    products = null;
  }
  const ineligible = products?.ok === true && products.products?.[PRODUCT_IDS.annual]?.trialEligible === false;
  return { show: true, withTrial: !ineligible, products: products?.ok === true ? products : null };
}
