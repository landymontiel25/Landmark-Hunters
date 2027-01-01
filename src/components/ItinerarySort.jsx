// The itinerary's order: two choices, always shown, and every switch
// re-orders the list (routing.js orderStops). Owner, 2027-01-01: exactly
// these two, Optimized route first and the default. Optimized route is the
// route optimizer run from where you are (or the start you entered);
// Custom order is the order you dragged the stops into. "By reviews" is
// gone from here (reviews still show on the stop cards and in the trip
// planner's picks).
export const ITINERARY_SORTS = [
  { id: 'optimized', label: 'Optimized route' },
  { id: 'custom', label: 'Custom order' },
];
export const DEFAULT_ITINERARY_SORT = 'optimized';
export const itinerarySortLabel = (id) => ITINERARY_SORTS.find((s) => s.id === id)?.label || 'Optimized route';
// A remembered choice from before: 'custom' (My order) stays Custom order;
// 'nearest', 'reviews', 'route' or anything unknown reads as Optimized
// route, the closest thing to each.
export const normalizeItinerarySort = (v) => (v === 'custom' ? 'custom' : DEFAULT_ITINERARY_SORT);

export default function ItinerarySort({ value, onChange, disabled = false }) {
  return (
    <div className="tabs nl-seg itin-sort-seg" role="group" aria-label="Order the stops">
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
