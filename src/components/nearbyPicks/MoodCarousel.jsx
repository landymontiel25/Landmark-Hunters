import { useMemo, useState } from 'react';
import { MOODS, MOOD_SORTS, TOP_MOOD, moodCandidates, moodPlaces } from '../../lib/nearbyPicks';
import { useTopRatings } from '../../lib/useTopRatings';
import { useListGoogleRatings } from '../../lib/useListGoogleRatings';

// How many places Highest rated looks up on Google (owner, 2026-11-08: 120
// per sort and mood used up the daily lookup cap). Hand-picked first.
export const SHEET_RATED_MAX = 20; // owner, 2026-11-10: was 40 (lookups cost money)
import { useReadyItems } from './useNearbyPicks';
import { useShownEffect } from './useShownEffect';
import PickCard, { PickRow } from './PickCard';
import DirectionsButton from '../DirectionsButton';

// Carousel (swipe sideways) or list (scroll a short box up and down). The
// choice is remembered on this device.
export const VIEW_KEY = 'lh.moodView';
const VIEWS = [
  { id: 'carousel', label: 'Carousel' },
  { id: 'list', label: 'List' },
];
function readView() {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'carousel';
  } catch {
    return 'carousel';
  }
}

// "Discover top landmarks": Top landmarks (every kind of place) or Places
// (swipe through moods, pick one), then swipe the places (or scroll them as
// a list), sorted closest or highest rated. `pool` is
// nearbyPicks.eligiblePlaces (already inside the distance filter).
// rank(places) is Mapr's ranking for the "For you" sort (MapPicksOverlay
// passes maprRank/surfaces.js rankPlaces); without it, For you is closest.
// onShown(places) is called with the places on screen (logged as picks).
export default function MoodCarousel({ pool, ratings, initialMood = null, initialSort = 'foryou', moods = MOODS, rank = null, onShown = null }) {
  // Two buttons: Top landmarks (the default: the best places near you, any
  // kind) and Places, which opens the moods (Something to eat, Art & culture...).
  const [section, setSection] = useState(initialMood ? 'places' : 'top');
  const [pickedMood, setMood] = useState(initialMood);
  const mood = section === 'top' ? TOP_MOOD.id : pickedMood;
  const [sort, setSort] = useState(initialMood ? initialSort : 'rated');
  const chooseSection = (id) => {
    if (id === section) return;
    setSection(id);
    // Top landmarks start on highest rated, moods on Mapr's order for you.
    setSort(id === 'top' ? 'rated' : initialSort);
  };
  const [view, setViewState] = useState(readView);
  const setView = (v) => {
    setViewState(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* private mode: the choice lasts until the page reloads */
    }
  };
  // Highest rated goes by Google's reviews (owner, 2026-11-08): look up the
  // first SHEET_RATED_MAX places' Google ratings (useTopRatings.js, memory
  // only). The places show at once and take Google's order once it is in.
  const rated = sort === 'rated' && !!mood;
  const ratedCands = useMemo(() => (rated ? moodCandidates({ moodId: mood, pool, moods, limit: SHEET_RATED_MAX }) : []), [rated, mood, pool, moods]);
  const top = useTopRatings(ratedCands, rated);
  const places = useMemo(() => {
    if (!mood) return [];
    if (sort === 'rated') return moodPlaces({ moodId: mood, pool: ratedCands, sort, ratings, google: top.google, limit: 12, moods });
    if (sort !== 'foryou' || !rank) return moodPlaces({ moodId: mood, pool, sort: 'closest', ratings, limit: 12, moods });
    return rank(moodPlaces({ moodId: mood, pool, sort: 'closest', ratings, limit: 60, moods })).slice(0, 12);
  }, [mood, pool, sort, ratings, moods, rank, ratedCands, top.google]);
  const ready = useReadyItems(places, 8);
  // Google's line on every place, whatever the sort, for the list at once
  // (Highest rated's answers are already in memory: no second call).
  const lineFor = useListGoogleRatings(ready);
  useShownEffect(onShown, ready);

  return (
    <section className="mpp-section">
      <h3 className="mpp-section-title">Discover popular landmarks</h3>
      <div className="mpp-sections" role="tablist" aria-label="What to discover">
        {[
          { id: 'top', label: `${TOP_MOOD.icon} ${TOP_MOOD.label}` },
          { id: 'places', label: '\u{1F4CD} Places' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={section === t.id}
            className={`mpp-chip ${section === t.id ? 'active' : ''}`}
            onClick={() => chooseSection(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {section === 'places' && (
        <div className="mpp-carousel mpp-moods" role="listbox" aria-label="Moods">
          {moods.map((m) => (
            <button
              key={m.id}
              type="button"
              role="option"
              aria-selected={pickedMood === m.id}
              className={`mpp-mood ${pickedMood === m.id ? 'active' : ''}`}
              onClick={() => setMood(pickedMood === m.id ? null : m.id)}
            >
              <span className="mpp-mood-icon">{m.icon}</span>
              {m.label}
            </button>
          ))}
        </div>
      )}
      {mood && (
        <>
          <div className="mpp-sort-row">
            <div className="mpp-sort" role="radiogroup" aria-label="Sort">
              {MOOD_SORTS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={sort === s.id}
                  className={`mpp-chip ${sort === s.id ? 'active' : ''}`}
                  onClick={() => setSort(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <div className="mpp-view-toggle" role="radiogroup" aria-label="View">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  role="radio"
                  aria-checked={view === v.id}
                  className={view === v.id ? 'active' : ''}
                  onClick={() => setView(v.id)}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
          {ready.length ? (
            view === 'list' ? (
              <ul className="mpp-rows mpp-mood-list" aria-label="Places">
                {ready.map((p) => (
                  <PickRow
                    key={`${p.region}/${p.id}`}
                    pick={p}
                    rating={lineFor(p)}
                    action={
                      <DirectionsButton place={p} name={p.name} lat={p.lat} lng={p.lng} className="btn btn-ghost btn-sm">
                        Directions
                      </DirectionsButton>
                    }
                  />
                ))}
              </ul>
            ) : (
              <div className="mpp-carousel">
                {ready.map((p) => (
                  <PickCard key={`${p.region}/${p.id}`} pick={p} rating={lineFor(p)} showTag={false} />
                ))}
              </div>
            )
          ) : (
            <p className="mpp-note">
              {places.length ? 'Loading places…' : section === 'top' ? 'No landmarks within your distance.' : 'Nothing for that mood within your distance.'}
            </p>
          )}
        </>
      )}
    </section>
  );
}
