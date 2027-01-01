import { useId, useMemo, useState } from 'react';
import { PICKABLE_REGIONS, getRegion } from '../data/regions';
import { foldGuideSearch as fold, guideCitySuggestions } from '../lib/guideCitySuggestions';
import { GLOBAL_GUIDE_ID, GLOBAL_GUIDE_NAME, isGlobalGuideId } from '../data/cityGuides';
import { useCityGuides } from '../lib/useCityGuides';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { submitFeatureRequest } from '../lib/featureRequests';
import { distanceMeters } from '../lib/geo';
import CityGuides from './CityGuides';
import './GuidesHome.css';

// "Guides" on the Itinerary tab (owner, 2026-12-25; format 2026-12-26):
// every PDF guide in one place, with or without a trip, above "Test your
// knowledge" and in its format (QuizHub.jsx): the heading, the meta line,
// then the same two-way switch. Guides' switch is "Global/World" | "Cities":
// Global/World holds the guides that are not for one city, Cities holds each
// city's guides. Cities is the side it opens on, like Test your knowledge
// opens on Landmarks.
// Search sits above the switch and works as the player types: each letter
// suggests the city names that match (a name that starts with the search
// first), and tapping a suggestion goes to that city on the Cities side.
// Enter goes to the top suggestion. In Cities the player can also choose
// the city from a dropdown, and that city's guides show below it (the same
// CityGuides download buttons a trip shows, so downloads, the share sheet
// and the busy and error states are the trip's, not a copy). A city with no
// guides yet says so in one line instead of showing dead buttons, then
// offers a next step (pre-launch sweep, 2026-12-31): the nearest city that
// has guides, and (signed in) "Request a guide for <city>".

// The city with guides closest to this one, by region center ('' if none).
export function nearestCityWithGuides(cityId, guideCityIds) {
  const from = getRegion(cityId)?.center;
  if (!from) return '';
  let best = '';
  let bestM = Infinity;
  for (const id of guideCityIds) {
    const c = getRegion(id)?.center;
    if (!c || id === cityId) continue;
    const m = distanceMeters(from.lat, from.lng, c.lat, c.lng);
    if (m < bestM) {
      bestM = m;
      best = id;
    }
  }
  return best;
}

const requestedKey = (uid, cityId) => `lh.guideRequested.${uid}.${cityId}`;
const wasRequested = (uid, cityId) => {
  try {
    return !!localStorage.getItem(requestedKey(uid, cityId));
  } catch {
    return false;
  }
};

// "No guides for <city> yet" and what to do instead. A request goes in as a
// feature request (feature_requests, the same queue and admin notice as
// Request a Feature), once per city per account on this device.
function NoCityGuides({ cityId, cityName, guideCityIds, onGoToCity }) {
  const { user, isGuest } = useAuth();
  const { myUsername } = useFriends();
  const uid = user?.uid;
  const canRequest = !!uid && !isGuest && !user?.isAnonymous;
  const [sent, setSent] = useState(() => (canRequest ? wasRequested(uid, cityId) : false));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const nearest = nearestCityWithGuides(cityId, guideCityIds);
  const nearestName = nearest ? getRegion(nearest)?.name || '' : '';

  const request = async () => {
    if (busy || sent) return;
    setBusy(true);
    setErr(null);
    try {
      await submitFeatureRequest({
        userId: uid,
        userName: myUsername || user?.displayName || 'Explorer',
        title: `Guide for ${cityName}`.slice(0, 80),
        description: `A PDF guide for ${cityName}.`,
        reason: 'Asked from Guides.',
      });
      try {
        localStorage.setItem(requestedKey(uid, cityId), String(Date.now()));
      } catch {
        /* private mode: it just offers the button again next time */
      }
      setSent(true);
    } catch {
      setErr("Couldn't send that. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="guides-home-none">
      <p className="guides-home-empty">No guides for {cityName} yet</p>
      {(nearestName || canRequest) && (
        <div className="guides-home-next">
          {nearestName && (
            <button type="button" className="guides-home-next-btn" onClick={() => onGoToCity(nearest)}>
              See guides for {nearestName}
            </button>
          )}
          {canRequest && !sent && (
            <button type="button" className="guides-home-next-btn" disabled={busy} aria-busy={busy || undefined} onClick={request}>
              {busy ? 'Sending…' : `Request a guide for ${cityName}`}
            </button>
          )}
        </div>
      )}
      <p className="guides-home-next-status" role="status">
        {sent ? `Requested a guide for ${cityName}. We read every request.` : err || ''}
      </p>
    </div>
  );
}

export default function GuidesHome({ className = '' }) {
  const { all } = useCityGuides();
  const [query, setQuery] = useState('');
  const [side, setSide] = useState('cities');
  const [pickedCityId, setPickedCityId] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const headingId = useId();
  const listId = useId();
  const selectId = useId();

  const cityGuides = useMemo(() => all.filter((g) => !isGlobalGuideId(g.regionId)), [all]);
  const globalGuides = useMemo(() => all.find((g) => isGlobalGuideId(g.regionId)) || null, [all]);
  const cities = useMemo(() => [...PICKABLE_REGIONS].sort((a, b) => a.name.localeCompare(b.name)), []);

  if (all.length === 0) return null;

  // The Cities dropdown: the city the player picked, else the first city
  // that has guides, so guides show below it on open.
  const cityId = pickedCityId && getRegion(pickedCityId) ? pickedCityId : cityGuides[0]?.regionId || cities[0]?.id || '';
  const cityHasGuides = cityGuides.some((g) => g.regionId === cityId);
  const cityName = getRegion(cityId)?.name || '';

  const suggestions = suggestionsOpen ? guideCitySuggestions(query) : [];
  const q = fold(query.trim());
  const noMatch = suggestionsOpen && q && suggestions.length === 0;

  const goToCity = (regionId) => {
    setSide('cities');
    setPickedCityId(regionId);
    setQuery('');
    setSuggestionsOpen(false);
  };

  return (
    <section className={`guides-home ${className}`.trim()} aria-labelledby={headingId}>
      <h2 id={headingId} className="guides-home-title">
        Guides
      </h2>
      <p className="guides-home-sub">Free PDF guides for your trip</p>
      <div className="guides-home-search-wrap">
        <input
          type="search"
          className="guides-home-search"
          role="combobox"
          aria-label="Search guides by city"
          aria-expanded={suggestions.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          placeholder="Search by city"
          autoComplete="off"
          enterKeyHint="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSuggestionsOpen(true);
          }}
          onFocus={() => setSuggestionsOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && suggestions[0]) {
              e.preventDefault();
              goToCity(suggestions[0].id);
            } else if (e.key === 'Escape') {
              setSuggestionsOpen(false);
            }
          }}
        />
        {suggestions.length > 0 && (
          <ul className="guides-home-suggestions" id={listId} role="listbox" aria-label="City suggestions">
            {suggestions.map((r) => (
              <li key={r.id} role="option" aria-selected={r.id === cityId && side === 'cities'}>
                <button type="button" className="guides-home-suggestion" onClick={() => goToCity(r.id)}>
                  <span className="guides-home-suggestion-name">{r.name}</span>
                  {(r.state || r.country) && (
                    <span className="guides-home-suggestion-where">{[r.state, r.country].filter(Boolean).join(', ')}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {noMatch && <p className="guides-home-empty">No guides for {query.trim()} yet</p>}
      <div className="tabs nl-seg guides-home-seg" role="tablist" aria-label="Guide type">
        {[
          { id: 'global', label: GLOBAL_GUIDE_NAME },
          { id: 'cities', label: 'Cities' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={side === t.id}
            className={`tab-btn ${side === t.id ? 'active' : ''}`}
            onClick={() => setSide(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {side === 'global' &&
        (globalGuides ? <CityGuides regionId={GLOBAL_GUIDE_ID} /> : <p className="guides-home-empty">No {GLOBAL_GUIDE_NAME} guides yet</p>)}
      {side === 'cities' && (
        <>
          <label className="guides-home-city-label" htmlFor={selectId}>
            City
          </label>
          <select id={selectId} className="guides-home-city-select" value={cityId} onChange={(e) => setPickedCityId(e.target.value)}>
            {cities.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          {cityHasGuides ? (
            <CityGuides key={cityId} regionId={cityId} />
          ) : (
            <NoCityGuides key={cityId} cityId={cityId} cityName={cityName} guideCityIds={cityGuides.map((g) => g.regionId)} onGoToCity={goToCity} />
          )}
        </>
      )}
    </section>
  );
}
