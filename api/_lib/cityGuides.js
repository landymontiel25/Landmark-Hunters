// The city guide PDFs a traveler can download from Mapr chat, by city id
// (today only Park City: its city guide and its ski guide). The first time a
// traveler asks Mapr about a city that has guides, api/plan-ai.js answers in
// full and then adds the city's one recommendation (its `line`) as its own
// last paragraph, and the app shows a download button per PDF under that reply
// (src/components/MaprGuideDownloads.jsx). Once per city per traveler: the
// server keeps guideRecommended.<cityId> in users/{uid}/private/main, and a
// request with no account falls back to the list the app sends
// (guidesShown, kept in localStorage under lh.guidesShown).

import { CITY_GUIDES as GUIDE_LISTS } from '../../src/data/cityGuides.js';

// The guides themselves (name and { title, url } per PDF) come from
// src/data/cityGuides.js, the same list the Itinerary screen's download
// buttons read, so a city's guides are added in one place. Mapr's line is
// built from the city's name and titles (Park City's: "...complimentary Park
// City guides, the City Guide and the Ski Guide, which you may download
// below.").
const titlesText = (items) => {
  const t = items.map((g) => `the ${g.title}`);
  return t.length > 1 ? `${t.slice(0, -1).join(', ')} and ${t[t.length - 1]}` : t[0] || '';
};

const lineFor = ({ name, items }) =>
  items.length > 1
    ? `For a more detailed overview, we also offer complimentary ${name} guides, ${titlesText(items)}, which you may download below.`
    : `For a more detailed overview, we also offer a complimentary ${name} guide, ${titlesText(items)}, which you may download below.`;

export const CITY_GUIDES = Object.fromEntries(
  Object.entries(GUIDE_LISTS).map(([id, g]) => [id, { name: g.name, line: lineFor(g), items: g.items.map((i) => ({ ...i })) }]),
);

// What the app says it can show: the download buttons. An older build would
// print "download below" with nothing below it, so it gets no line.
export const GUIDE_CAP = 'guideDownloads';

// The city with guides this chat is about, or null. `aboutParkCity` is
// plan-ai.js's own asksAboutParkCity answer, so the guide line follows the
// same signal that puts the guides in Mapr's prompt.
export const guideCityOf = ({ aboutParkCity }) => (aboutParkCity ? 'park-city' : null);

// The client's own list (a request with no account): city ids only.
export const shownListOf = (body) =>
  (Array.isArray(body?.guidesShown) ? body.guidesShown : []).map((c) => String(c).slice(0, 40)).slice(0, 50);

// Takes the guide line for `city` if it hasn't gone to this traveler yet,
// and returns true when it's theirs to add. With an account, a transaction
// reads and sets guideRecommended.<city> in users/{uid}/private/main, so two
// chats at once can't both add it. With no account, or when Firestore can't
// be reached, the client's list decides.
export async function claimGuideLine({ db, uid, city, shown = [] }) {
  if (!CITY_GUIDES[city]) return false;
  if (uid && db) {
    try {
      const ref = db.collection('users').doc(uid).collection('private').doc('main');
      return await db.runTransaction(async (t) => {
        const snap = await t.get(ref);
        if (snap.exists && snap.data()?.guideRecommended?.[city]) return false;
        t.set(ref, { guideRecommended: { [city]: Date.now() } }, { merge: true });
        return true;
      });
    } catch (e) {
      console.warn('mapr guide flag skipped:', e?.message || e);
    }
  }
  return !shown.includes(city);
}

// Mapr's own copy of the line (copied from an earlier reply in the chat),
// taken out wherever it sits, so it's never said twice or said again later.
export function withoutGuideLines(reply) {
  const r = String(reply || '');
  const lines = Object.values(CITY_GUIDES).map((g) => g.line).filter((line) => r.includes(line));
  if (!lines.length) return r;
  return lines.reduce((t, line) => t.split(line).join(''), r).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// The answer, then the line as its own last paragraph.
export const withGuideLine = (reply, city) => `${String(reply || '').trim()}\n\n${CITY_GUIDES[city].line}`;

// What the response carries so the app shows the download buttons.
export const guideField = (city) => ({ city, items: CITY_GUIDES[city].items.map((g) => ({ ...g })) });
