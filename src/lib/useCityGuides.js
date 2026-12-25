import { useMemo } from 'react';
import { allCityGuides } from '../data/cityGuides';

// Every city's PDF guides for the app's screens (the trip's guide buttons,
// CityGuides.jsx, and the Itinerary tab's Guides section, GuidesHome.jsx).
// Built only from allCityGuides() in src/data/cityGuides.js, so guides
// published at runtime join them there and show up everywhere at once
// (owner, 2026-12-25).
//   all: [{ regionId, name, items: [{ title, url }] }], cities with a guide.
//   guidesFor(regionId): that city's guides ([] when it has none).
//   cityName(regionId): the city's name as its guides call it ('' when none).
export function useCityGuides() {
  return useMemo(() => {
    const all = allCityGuides();
    const byId = new Map(all.map((g) => [g.regionId, g]));
    return {
      all,
      guidesFor: (regionId) => byId.get(String(regionId))?.items || [],
      cityName: (regionId) => byId.get(String(regionId))?.name || '',
    };
  }, []);
}
