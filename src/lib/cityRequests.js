import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { CITY_COUNTRY_MAX, CITY_LABEL_MAX, isCityKey, isPlainText } from './cityArrival.js';

export { CITY_ARRIVED_MESSAGE, cityKeyFor } from './cityArrival.js';

// A hometown that isn't in Landmark Hunters yet (onboarding's hometown
// step, 2026-12-07): saved to city_requests/{uid}, one open request per
// person, so the nightly job (api/_lib/cityArrivals.js) can tell them with
// CITY_ARRIVED_MESSAGE once their city ships. Only the server sets
// notifiedAt; saving again replaces the doc, which opens a new request.

// Rejects (writing nothing) when there's no Firebase, no uid or a field the
// rules would refuse, so the caller only says "we'll tell you" after a real
// save.
export async function saveCityRequest(uid, { cityKey, cityLabel, country } = {}) {
  if (!db) throw new Error('No Firebase: city request not saved');
  if (!uid) throw new Error('Not signed in: city request not saved');
  if (!isCityKey(cityKey)) throw new Error(`Not a city key: ${String(cityKey)}`);
  const label = typeof cityLabel === 'string' ? cityLabel.trim() : '';
  if (!label || label.length > CITY_LABEL_MAX || !isPlainText(label)) throw new Error('Not a city name');
  const c = typeof country === 'string' ? country.trim() : country;
  if (c != null && c !== '' && (typeof c !== 'string' || c.length > CITY_COUNTRY_MAX || !isPlainText(c))) throw new Error('Not a country name');
  await setDoc(doc(db, 'city_requests', uid), { uid, cityKey, cityLabel: label, ...(c ? { country: c } : {}), createdAt: serverTimestamp() });
}
