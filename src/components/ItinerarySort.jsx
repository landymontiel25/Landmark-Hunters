// The itinerary's sort: three choices, always shown, and every switch
// re-sorts the list (routing.js orderStops). Owner, 2026-12-24: "Nearest to
// me" and the old Optimized Route were the same thing, so Optimized Route is
// gone; the choices are exactly these, in this order, Nearest to me first
// and the default. By reviews is most Google reviews first, from counts
// loaded when the itinerary opens (useStopReviewCounts.js).
export const ITINERARY_SORTS = [
  { id: 'nearest', label: 'Nearest to me' },
  { id: 'reviews', label: 'By reviews' },
  { id: 'custom', label: 'My order' },
];
export const DEFAULT_ITINERARY_SORT = 'nearest';
export const itinerarySortLabel = (id) => ITINERARY_SORTS.find((s) => s.id === id)?.label || 'Nearest to me';
// A remembered choice from before (owner, 2026-12-24): 'optimized' and its
// old name 'route', or anything unknown, reads as Nearest to me.
export const normalizeItinerarySort = (v) => (ITINERARY_SORTS.some((s) => s.id === v) ? v : DEFAULT_ITINERARY_SORT);

export default function ItinerarySort({ value, onChange, disabled = false }) {
  return (
    <div className="tabs nl-seg itin-sort-seg" role="group" aria-label="Sort the stops">
      {ITINERARY_SORTS.map((s) => (
        <button
          key={s.id}
          type="button"
          className={`tab-btn ${value === s.id ? 'active' : ''}`}
          aria-pressed={value === s.id}
          disabled={disabled}
          onClick={() => onChange(s.id)}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
