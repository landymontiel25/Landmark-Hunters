// The city guide PDFs a traveler can download from Mapr chat, by city id
// (Park City's city guide and ski guide, plus any guide published from the
// Test tab's PDF DROPPER, guideListsFor below). The first time a
// traveler asks Mapr about a city that has guides, api/plan-ai.js answers in
// full and then adds the city's one recommendation (its `line`) as its own
// last paragraph, and the app shows a download button per PDF under that reply
// (src/components/MaprGuideDownloads.jsx). Once per city per traveler: the
// server keeps guideRecommended.<cityId> in users/{uid}/private/main, and a
// request with no account falls back to the list the app sends
// (guidesShown, kept in localStorage under lh.guidesShown).

import { CITY_GUIDES as GUIDE_LISTS, GLOBAL_GUIDE_NAME, isGlobalGuideId, mergeCityGuides } from '../../src/data/cityGuides.js';
import { getRegion } from '../../src/data/regions.js';
import { liveGuides } from './cityGuideText.js';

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

// The same lists with the live guides published from the Test tab's PDF
// DROPPER merged in (owner, 2026-12-25; src/data/cityGuides.js
// mergeCityGuides, the merge the app's Guides use), so a city that gains a
// guide gets Mapr's one-time line and download buttons too. Read through
// api/_lib/cityGuideText.js liveGuides (cached per instance, never slower
// than its short timeout). No db or Firestore trouble: the static lists.
export async function guideListsFor(db, opts) {
  try {
    const live = await liveGuides(db, opts);
    if (!live.length) return CITY_GUIDES;
    const merged = mergeCityGuides(live, { nameOf: (id) => (isGlobalGuideId(id) ? GLOBAL_GUIDE_NAME : getRegion(id)?.name || '') });
    return Object.fromEntries(merged.map((g) => [g.regionId, { name: g.name, line: lineFor(g), items: g.items.map((i) => ({ title: i.title, url: i.url, ...(i.fileName ? { fileName: i.fileName } : {}) })) }]));
  } catch {
    return CITY_GUIDES;
  }
}

// What the app says it can show: the download buttons. An older build would
// print "download below" with nothing below it, so it gets no line.
export const GUIDE_CAP = 'guideDownloads';

// The city with guides this chat is about, or null. `aboutParkCity` is
// plan-ai.js's own asksAboutParkCity answer, so the guide line follows the
// same signal that puts the guides in Mapr's prompt. Otherwise the first of
// the chat's cities (`focus`, at most 3) that has guides in `lists`
// (guideListsFor), the same cities whose published guides go in the prompt.
export const guideCityOf = ({ aboutParkCity, focus = [], lists = CITY_GUIDES }) => {
  if (aboutParkCity && lists['park-city']) return 'park-city';
  if (!Array.isArray(focus) || focus.length > 3) return null;
  return focus.find((id) => Object.hasOwn(lists, id)) || null;
};

// The client's own list (a request with no account): city ids only.
export const shownListOf = (body) =>
  (Array.isArray(body?.guidesShown) ? body.guidesShown : []).map((c) => String(c).slice(0, 40)).slice(0, 50);

// Takes the guide line for `city` if it hasn't gone to this traveler yet,
// and returns true when it's theirs to add. With an account, a transaction
// reads and sets guideRecommended.<city> in users/{uid}/private/main, so two
// chats at once can't both add it. With no account, or when Firestore can't
// be reached, the client's list decides.
export async function claimGuideLine({ db, uid, city, shown = [], lists = CITY_GUIDES }) {
  if (!Object.hasOwn(lists, String(city))) return false;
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
export function withoutGuideLines(reply, lists = CITY_GUIDES) {
  const r = String(reply || '');
  const lines = Object.values(lists).map((g) => g.line).filter((line) => r.includes(line));
  if (!lines.length) return r;
  return lines.reduce((t, line) => t.split(line).join(''), r).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// The answer, then the line as its own last paragraph.
export const withGuideLine = (reply, city, lists = CITY_GUIDES) => `${String(reply || '').trim()}\n\n${lists[city].line}`;

// What the response carries so the app shows the download buttons.
export const guideField = (city, lists = CITY_GUIDES) => ({ city, items: lists[city].items.map((g) => ({ ...g })) });
