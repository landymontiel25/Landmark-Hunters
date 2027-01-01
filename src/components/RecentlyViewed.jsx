import './RecentSearches.css';

// Recently viewed places (lib/recentlyViewed.js) under the Places search
// field while it's focused and empty, in the same quiet list as the recent
// searches above it. Tapping a row opens that place's page (onOpen(place));
// the x takes one off; Clear takes them all off. Plain buttons, so Tab and
// Enter work. cityName(regionId): the city's name, from the screen (it has
// the catalog already).
export default function RecentlyViewed({ items, onOpen, onRemove, onClear, cityName = () => '', inputRef = null }) {
  if (!items?.length) return null;
  const refocus = () => inputRef?.current?.focus?.();
  // Keep focus in the field on press, as RecentSearches does: on a phone
  // the blur closes the keyboard, the list hides and the tap is lost.
  const keepFocus = (e) => e.preventDefault();
  return (
    <div className="recent-searches recently-viewed" role="group" aria-label="Recently viewed places">
      <div className="recent-searches-head">
        <span className="recent-searches-label">Recently viewed</span>
        <button
          type="button"
          className="recent-searches-clear"
          aria-label="Clear recently viewed places"
          onMouseDown={keepFocus}
          onClick={() => {
            onClear?.();
            refocus();
          }}
        >
          Clear
        </button>
      </div>
      <ul className="recent-searches-list">
        {items.map((p) => {
          const city = cityName(p.regionId) || '';
          return (
            <li key={`${p.regionId}/${p.id}`} className="recent-searches-row">
              <button
                type="button"
                className="recent-searches-term"
                onMouseDown={keepFocus}
                onClick={() => onOpen?.(p)}
                aria-label={city ? `${p.name}, ${city}` : p.name}
              >
                {p.name}
                {city && <span className="recently-viewed-city">{` \u{00B7} ${city}`}</span>}
              </button>
              {onRemove && (
                <button
                  type="button"
                  className="recent-searches-remove"
                  aria-label={`Remove ${p.name} from recently viewed`}
                  onMouseDown={keepFocus}
                  onClick={() => {
                    onRemove(p);
                    refocus();
                  }}
                >
                  <span aria-hidden="true">{'\u{2715}'}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
