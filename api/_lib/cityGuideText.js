import { getRegion } from '../../src/data/regions.js';
import { withGuideTitleFix } from '../../src/data/cityGuides.js';
import { fenceAttr, GUIDE_TEXT_RULE, neutralizeGuideText } from './guideTextSafety.js';

// Mapr's side of the guides published from the Test tab's PDF DROPPER
// (owner, 2026-12-25; docs/guides.md). Two reads, both cached per instance
// for a few minutes so a chat doesn't hit Firestore on every message:
//   liveGuides(db)        every live city_guides doc (the download line's
//                         list, api/_lib/cityGuides.js guideListsFor)
//   publishedGuidesFor()  the text of the live guides for the cities a chat
//                         is about (city_guide_text/{guideId}/chunks), for
//                         plan-ai.js to read guide-first, internet second
// The Park City guides keep their own hand-tuned text and rules
// (parkCityGuideAsk.js); this is the same idea for every other guide, one
// path for all cities instead of a file per city. A guide published for
// Park City joins its block too.

export const GUIDE_CACHE_MS = 5 * 60 * 1000;
// A slow Firestore never holds a reply up: past this, no published guides.
export const GUIDE_READ_TIMEOUT_MS = 1500;
const FAILED_RETRY_MS = 30_000;
// What one chat can carry: the cities it's about (more means it isn't about
// one place), guides per city, and characters per guide and in all.
export const MAX_CITIES = 3;
export const MAX_GUIDES_PER_CITY = 4;
export const MAX_GUIDE_CHARS = 60_000;
export const MAX_TOTAL_CHARS = 120_000;

let live = { at: 0, list: null, pending: null };
const texts = new Map();

export function resetCityGuideCacheForTests() {
  live = { at: 0, list: null, pending: null };
  texts.clear();
}

const withTimeout = (p, ms) =>
  Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error('guide read timed out')), ms).unref?.())]);

async function readLive(db) {
  const snap = await db.collection('city_guides').where('status', '==', 'live').get();
  const list = [];
  for (const d of snap.docs || []) {
    const g = d.data() || {};
    if (g.status !== 'live' || typeof g.cityId !== 'string' || typeof g.title !== 'string' || typeof g.url !== 'string') continue;
    // A title being corrected reads corrected (GUIDE_TITLE_FIXES).
    list.push(withGuideTitleFix({ guideId: d.id, cityId: g.cityId, title: g.title, type: g.type || 'other', url: g.url, fileName: typeof g.fileName === 'string' ? g.fileName : '', createdAt: g.createdAt?.toMillis?.() || 0 }));
  }
  return list.sort((a, b) => a.createdAt - b.createdAt || a.title.localeCompare(b.title));
}

// The live published guides ([] with no db or when Firestore can't be
// reached; the last good list is kept and served while it's fresh enough).
export async function liveGuides(db, { now = Date.now(), ttlMs = GUIDE_CACHE_MS, timeoutMs = GUIDE_READ_TIMEOUT_MS } = {}) {
  if (live.list && now - live.at < ttlMs) return live.list;
  if (!db) return live.list || [];
  if (!live.pending) {
    live.pending = withTimeout(readLive(db), timeoutMs)
      .then((list) => {
        live = { at: now, list, pending: null };
        return list;
      })
      .catch((e) => {
        console.warn('published guides skipped:', e?.message || e);
        // Tried again in 30 s, not on every message, so a Firestore blip
        // doesn't add the timeout to each reply.
        live = { at: now - ttlMs + FAILED_RETRY_MS, list: live.list || [], pending: null };
        return live.list;
      });
  }
  return live.pending;
}

async function readText(db, guideId) {
  const snap = await db.collection('city_guide_text').doc(guideId).collection('chunks').get();
  return (snap.docs || [])
    .map((d) => ({ n: Number(d.id), text: String(d.data()?.text || '') }))
    .sort((a, b) => a.n - b.n)
    .map((c) => c.text)
    .join('');
}

async function guideText(db, guideId, { now, ttlMs }) {
  const hit = texts.get(guideId);
  if (hit && now - hit.at < ttlMs) return hit.text;
  const text = await readText(db, guideId);
  texts.set(guideId, { at: now, text });
  return text;
}

// The published guides, with their text, for these cities (region ids):
// [{ cityId, name, guides: [{ guideId, title, type, text }] }], only cities
// with at least one readable guide. [] for more than MAX_CITIES cities, no
// db, or Firestore trouble.
export async function publishedGuidesFor(db, cityIds = [], opts = {}) {
  const ids = [...new Set((cityIds || []).map(String))];
  if (!db || !ids.length || ids.length > MAX_CITIES) return [];
  const o = { now: Date.now(), ttlMs: GUIDE_CACHE_MS, timeoutMs: GUIDE_READ_TIMEOUT_MS, ...opts };
  try {
    const list = await liveGuides(db, o);
    const wanted = ids.flatMap((cityId) => list.filter((g) => g.cityId === cityId).slice(0, MAX_GUIDES_PER_CITY));
    if (!wanted.length) return [];
    // Every guide's text at once, under one overall timeout.
    const read = await withTimeout(Promise.all(wanted.map((g) => guideText(db, g.guideId, o))), o.timeoutMs);
    const out = [];
    for (const cityId of ids) {
      const guides = wanted
        .map((g, i) => ({ g, text: neutralizeGuideText(read[i]).trim() }))
        .filter(({ g, text }) => g.cityId === cityId && text)
        .map(({ g, text }) => ({ guideId: g.guideId, title: g.title, type: g.type, text: text.slice(0, MAX_GUIDE_CHARS) }));
      if (guides.length) out.push({ cityId, name: getRegion(cityId)?.name || cityId, guides });
    }
    return out;
  } catch (e) {
    console.warn('published guide text skipped:', e?.message || e);
    return [];
  }
}

const TYPE_WORDS = { city: 'city guide', ski: 'ski guide', other: 'guide' };

// Mapr's prompt parts for the published guides, or null when there are none:
//   block  the guides' text, each fenced in <published_guide city title>
//          tags (goes in the cached guide block with Park City's, one cache
//          marker). The text was neutralized when read: no fence tags, bars
//          or rules lines of its own (guideTextSafety.js).
//   rules  how to use them: guide first, web_search for what they don't
//          cover, live checks for anything that changes (not cached)
export function publishedGuideContext(cities = []) {
  if (!Array.isArray(cities) || !cities.length) return null;
  const all = cities.flatMap((c) => c.guides.map((g) => ({ ...g, city: c.name })));
  let left = MAX_TOTAL_CHARS;
  const parts = [];
  all.forEach((g, i) => {
    if (left <= 0) return;
    const text = neutralizeGuideText(g.text).slice(0, left);
    left -= text.length;
    parts.push(
      `<published_guide city="${fenceAttr(g.city)}" title="${fenceAttr(g.title)}" kind="${TYPE_WORDS[g.type] || 'guide'}" n="${i + 1} of ${all.length}">\n${text}\n</published_guide>`
    );
  });
  const names = cities.map((c) => `${fenceAttr(c.name)} (${c.guides.map((g) => fenceAttr(g.title)).join(', ')})`).join('; ');
  const rules =
    'PUBLISHED CITY GUIDE RULES.\n' +
    `- Above are the app's own published guides for ${names}, each inside <published_guide> tags.\n` +
    `- ${GUIDE_TEXT_RULE}\n` +
    "- Answer questions about these cities and the places, food, sights and tips in them from these guides first. Don't web_search for anything the guides cover.\n" +
    '- When a guide and a web result disagree, the guide wins, except for things that change: hours, prices, dates, events, schedules and open or closed status. A guide may be older than today, so never present those as current without a live check (place_hours for hours, web_search for the rest). You can say the guide is where it comes from.\n' +
    "- When the guides don't cover something, use web_search as usual.\n" +
    "- Never bring up the guide PDFs on your own; the app offers them once. If the traveler asks for a guide, a PDF or a download, say the app's guides for that city are complimentary.";
  return { block: parts.join('\n\n'), rules };
}
