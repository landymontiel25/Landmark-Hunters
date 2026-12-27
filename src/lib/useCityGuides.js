import { useMemo } from 'react';
import { GLOBAL_GUIDE_NAME, isGlobalGuideId, mergeCityGuides } from '../data/cityGuides';
import { getRegion } from '../data/regions';
import { useLiveCityGuides } from './liveCityGuides';

// Every city's PDF guides for the app's screens (the trip's guide buttons,
// CityGuides.jsx, and the Itinerary tab's Guides section, GuidesHome.jsx):
// the static ones in src/data/cityGuides.js merged with the live guides
// published from the Test tab's PDF DROPPER (owner, 2026-12-25), from the
// one shared, cached listener in src/lib/liveCityGuides.js. A guide
// published or removed there shows up or goes everywhere at once, and a city
// that gains its first guide gets its own row in Guides.
//   all: [{ regionId, name, items: [{ title, url, guideId?, fileName? }] }], cities with a guide.
//   guidesFor(regionId): that city's guides ([] when it has none).
//   cityName(regionId): the city's name as its guides call it ('' when none).
const nameOf = (id) => (isGlobalGuideId(id) ? GLOBAL_GUIDE_NAME : getRegion(id)?.name || '');

export function useCityGuides() {
  const live = useLiveCityGuides();
  return useMemo(() => {
    const all = mergeCityGuides(live, { nameOf });
    const byId = new Map(all.map((g) => [g.regionId, g]));
    return {
      all,
      guidesFor: (regionId) => byId.get(String(regionId))?.items || [],
      cityName: (regionId) => byId.get(String(regionId))?.name || '',
    };
  }, [live]);
}
