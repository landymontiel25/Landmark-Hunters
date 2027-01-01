// The PDF guides each city has, by region id (src/data/regions.js). The app
// shows them as download buttons under the city's trips on the Itinerary
// screen (src/components/CityGuides.jsx), and Mapr recommends them once per
// city in chat (api/_lib/cityGuides.js builds its list from this one, so the
// two never drift). Adding a city's guides is one entry here: its name and a
// { title, url } per PDF, the PDF itself in public/guides/.
import { CITY_GUIDE } from './landmarks.parkcity.town.js';
import { SKI_GUIDE } from './landmarks.parkcity.ski.js';

// Guides that are not for one city (owner, 2026-12-26): they ride the same
// cityId pipeline as city guides (published docs, downloads, Mapr's list)
// under this one scope id, and the Guides section shows them on its
// Global/World tab. It is not a region: no trip ever carries it, so it
// never shows under a trip.
export const GLOBAL_GUIDE_ID = 'global-world';
export const GLOBAL_GUIDE_NAME = 'Global/World';
export const isGlobalGuideId = (id) => String(id) === GLOBAL_GUIDE_ID;

export const CITY_GUIDES = {
  'park-city': {
    name: 'Park City',
    items: [
      { title: 'City Guide', url: CITY_GUIDE },
      { title: 'Ski Guide', url: SKI_GUIDE },
    ],
  },
};

// A city's guides ([] when it has none).
export const guidesFor = (regionId) => (Object.hasOwn(CITY_GUIDES, String(regionId)) ? CITY_GUIDES[regionId].items : []);

// The city's name as its guides call it ('' when it has none).
export const guideCityName = (regionId) => (Object.hasOwn(CITY_GUIDES, String(regionId)) ? CITY_GUIDES[regionId].name : '');

// Every city that has at least one guide, as [{ regionId, name, items }], in
// CITY_GUIDES order. The app reads guides through src/lib/useCityGuides.js,
// which builds only from this, so guides published later at runtime merge in
// here in one place (owner, 2026-12-25).
export const allCityGuides = () =>
  Object.entries(CITY_GUIDES)
    .map(([regionId, g]) => ({ regionId, name: g.name, items: (g.items || []).filter((i) => i?.title && i?.url) }))
    .filter((g) => g.items.length > 0);

// Published guides whose stored title is being corrected (owner, 2026-12-31),
// by guide id: the title (and the name its download saves as) the app and
// Mapr show even before scripts/guides-fixup.mjs writes it to the doc. Both
// readers apply it (src/lib/liveCityGuides.js guideFromDoc and
// api/_lib/cityGuideText.js), so search, the guide cards, downloads and Mapr
// all say the same. Once the script has run, the entry does nothing.
export const GUIDE_TITLE_FIXES = {
  g_e5f8172561bd0ed67d3d4139: { title: 'Most Photographed Landmarks', fileName: 'Most-Photographed-Landmarks.pdf' },
};

// A published guide ({ guideId, title, fileName, ... }) with its fix applied.
export const withGuideTitleFix = (g) => {
  const fix = g && Object.hasOwn(GUIDE_TITLE_FIXES, String(g.guideId)) ? GUIDE_TITLE_FIXES[g.guideId] : null;
  return fix ? { ...g, ...fix } : g;
};

const normTitle = (t) =>
  String(t || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// The static guides above plus the live ones published from the Test tab's
// PDF DROPPER (owner, 2026-12-25; docs/guides.md), as allCityGuides() does:
// [{ regionId, name, items: [{ title, url, guideId?, fileName?, type? }] }].
// `live` is [{ guideId, cityId, title, url, fileName, type }] (the app's
// src/lib/liveCityGuides.js, the server's api/_lib/cityGuideText.js), and
// `nameOf(cityId)` names a city that has no static guides (one that isn't
// an app city is left out). De-duplicated: the same URL shows once, and a
// published guide with the same title as a static one in its city takes its
// place (it is the newer one). Static cities keep their order; cities that
// only have published guides follow, by name. The app's Guides home and the
// trip buttons (useCityGuides) and Mapr's download list
// (api/_lib/cityGuides.js) all build from this.
export function mergeCityGuides(live = [], { nameOf = () => '' } = {}) {
  const cities = new Map(allCityGuides().map((g) => [g.regionId, { ...g, items: [...g.items] }]));
  const added = [];
  for (const l of Array.isArray(live) ? live : []) {
    if (!l || typeof l.cityId !== 'string' || !l.title || !l.url) continue;
    let city = cities.get(l.cityId);
    if (!city) {
      const name = isGlobalGuideId(l.cityId) ? GLOBAL_GUIDE_NAME : nameOf(l.cityId);
      if (!name) continue;
      city = { regionId: l.cityId, name, items: [] };
      cities.set(l.cityId, city);
      added.push(city);
    }
    if (city.items.some((i) => i.url === l.url)) continue;
    const t = normTitle(l.title);
    city.items = city.items.filter((i) => i.guideId || normTitle(i.title) !== t);
    city.items.push({ title: l.title, url: l.url, guideId: l.guideId, ...(l.fileName ? { fileName: l.fileName } : {}), ...(l.type ? { type: l.type } : {}) });
  }
  added.sort((a, b) => (isGlobalGuideId(b.regionId) ? 1 : 0) - (isGlobalGuideId(a.regionId) ? 1 : 0) || a.name.localeCompare(b.name));
  const order = [...Object.keys(CITY_GUIDES), ...added.map((c) => c.regionId)];
  return order.map((id) => cities.get(id)).filter((g) => g && g.items.length > 0);
}
