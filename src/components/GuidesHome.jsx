import { useId, useState } from 'react';
import { PICKABLE_REGIONS, getRegion, regionSearchText } from '../data/regions';
import { useCityGuides } from '../lib/useCityGuides';
import CityGuides from './CityGuides';
import './GuidesHome.css';

// "Guides" on the Itinerary tab (owner, 2026-12-25): every city's PDF guides
// in one place, with or without a trip there, above "Test your knowledge".
// A search by city at the top, then each city that has guides as its own
// CityGuides (its name and its download buttons), so the buttons, the share
// sheet or download and the busy and error states are the trip's, not a
// copy. A city without guides never gets a row (no dead buttons); a search
// that finds only such a city says so in one line.
const fold = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

const cityText = (regionId, name) => {
  const r = getRegion(regionId);
  return fold([name, r ? regionSearchText(r) : ''].join(' '));
};

export default function GuidesHome({ className = '' }) {
  const { all } = useCityGuides();
  const [query, setQuery] = useState('');
  const headingId = useId();

  if (all.length === 0) return null;

  const q = fold(query.trim());
  const shown = q ? all.filter((g) => cityText(g.regionId, g.name).includes(q)) : all;
  // A search that finds no city with guides: name the city it does find
  // (one whose name starts with the search first), or echo the search.
  let missing = '';
  if (q && shown.length === 0) {
    const hits = PICKABLE_REGIONS.filter((r) => fold(regionSearchText(r)).includes(q));
    const best = hits.find((r) => fold(r.name).startsWith(q)) || hits[0];
    missing = best ? best.name : query.trim();
  }

  return (
    <section className={`guides-home ${className}`.trim()} aria-labelledby={headingId}>
      <h2 id={headingId} className="guides-home-title">
        Guides
      </h2>
      <p className="guides-home-sub">Free PDF guides for your trip</p>
      <input
        type="search"
        className="guides-home-search"
        aria-label="Search guides by city"
        placeholder="Search by city"
        autoComplete="off"
        enterKeyHint="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {missing && <p className="guides-home-empty">No guides for {missing} yet</p>}
      {shown.map((g) => (
        <CityGuides key={g.regionId} regionId={g.regionId} />
      ))}
    </section>
  );
}
