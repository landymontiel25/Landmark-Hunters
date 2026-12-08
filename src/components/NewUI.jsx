import LandmarkThumb from './LandmarkThumb';

// Shared parts of the New UI (docs/design-language.md) for the live screens.
// The reference build (src/screens/NewUILab.jsx) has the same
// shapes; styles live in src/styles/new-ui-live.css under .nl-*.

// The Mapr line: the gold spark, then one or two sentences from Mapr.
// mark="logo": the gold LH logo (public/logo.png) in the spark's place. Only
// the planner's pick banner opts in (owner, 2026-12-07); every other Mapr
// line keeps the spark.
export function MaprLine({ children, mark = 'spark' }) {
  return (
    <div className="nl-mapr" role="note" aria-label="Mapr">
      {mark === 'logo' ? (
        <img className="nl-mapr-logo" src="/logo.png" alt="" width="17" height="22" decoding="async" />
      ) : (
        <svg className="nl-spark" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2c.9 5.6 3.4 8.2 10 10-6.6 1.8-9.1 4.4-10 10-.9-5.6-3.4-8.2-10-10 6.6-1.8 9.1-4.4 10-10z" />
        </svg>
      )}
      <p>{children}</p>
    </div>
  );
}

// Your progress: a gold arc on a hairline circle, with "found/total" inside.
export function ProgressRing({ found, total, size = 56, count = true }) {
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  const share = total > 0 ? Math.min(1, found / total) : 0;
  return (
    <div className="nl-ring" style={{ width: size, height: size }} role="img" aria-label={`${found} of ${total} found`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="nl-ring-track" />
        <circle cx={size / 2} cy={size / 2} r={r} className="nl-ring-fill" strokeDasharray={c} strokeDashoffset={c * (1 - share)} />
      </svg>
      {count && (
        <span>
          <strong>{found}</strong>/{total}
        </span>
      )}
    </div>
  );
}

// Up to three photos of a trip's stops: one tall on the left, two stacked.
// Each is the place's photo (or its Google photo, looked up like any list
// thumbnail), else the gold category tile; a trip with no places shows the
// logo (owner, 2026-11-14: never a blank box).
//
// Stops with their own stored photo come first (owner, 2026-11-23: the
// Abacos trip's card showed a blank tile for Sandy Cay reef, which has no
// photo anywhere, Google's included). Otherwise trip order.
export function tripPhotoPicks(places = []) {
  const own = (p) => (Array.isArray(p?.images) && p.images.some(Boolean) ? 0 : 1);
  return places
    .map((p, i) => [p, i])
    .sort((a, b) => own(a[0]) - own(b[0]) || a[1] - b[1])
    .slice(0, 3)
    .map(([p]) => p);
}

export function TripPhotos({ places = [] }) {
  const shown = tripPhotoPicks(places);
  return (
    <span className="nl-trip-photos" aria-hidden="true">
      {shown.length === 0 && <span className="nl-trip-photo nl-trip-photo-logo" />}
      {shown.map((p, i) => (
        <span key={p.id || i} className="nl-trip-photo">
          <LandmarkThumb landmark={p} size={64} />
        </span>
      ))}
    </span>
  );
}
