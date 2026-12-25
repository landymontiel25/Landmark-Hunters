// The PDF guides each city has, by region id (src/data/regions.js). The app
// shows them as download buttons under the city's trips on the Itinerary
// screen (src/components/CityGuides.jsx), and Mapr recommends them once per
// city in chat (api/_lib/cityGuides.js builds its list from this one, so the
// two never drift). Adding a city's guides is one entry here: its name and a
// { title, url } per PDF, the PDF itself in public/guides/.
import { CITY_GUIDE } from './landmarks.parkcity.town.js';
import { SKI_GUIDE } from './landmarks.parkcity.ski.js';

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
