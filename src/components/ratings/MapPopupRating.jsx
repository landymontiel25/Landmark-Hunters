import { LandmarkGoogleRatingLine } from './GoogleRatingLine';

// Google's line in a Map tab pin popup (GoogleRatingLine: "⭐ 3.9 (7,398
// reviews) Google Maps", a placeholder while it loads, or nothing when
// Google has none; owner, 2026-12-08, 2026-12-14). Only rendered while the map itself is Google's:
// Google forbids its Places ratings on a non-Google map, so offline
// (Esri/Carto) it is not mounted. A popup's content only mounts when it
// opens, so this is one call per open.
export default function MapPopupRating({ landmark }) {
  return <LandmarkGoogleRatingLine landmark={landmark} lazy={false} as="p" className="map-popup-rating" />;
}
