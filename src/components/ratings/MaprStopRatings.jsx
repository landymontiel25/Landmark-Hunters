import { RATINGS_FLAGS, communityLabel, formatCommunity, hasCommunity } from '../../lib/ratingSources';
import { LandmarkGoogleRatingLine } from './GoogleRatingLine';
import './MaprStopRatings.css';

// The ratings on a Mapr chat reply's place card (owner, 2026-12-08): Google's
// line for a stop that is a catalog landmark (GoogleRatingLine: "⭐ 4.6
// (2,340 reviews) Google Maps", a placeholder while it loads, or nothing
// when Google has none; 2026-12-14), and the app's own average on its own line when its users
// rated it ("⭐ 4.3 · 12 Landmark Hunters ratings"). A star with no source
// (a rating Mapr found on the web) never shows; Mapr's Top rated order still
// uses it. `landmark`: the catalog landmark, or null for a place found on
// the web. `community`: { avg, count } from RatingsContext.
export default function MaprStopRatings({ landmark = null, community = null, flags = RATINGS_FLAGS }) {
  const lh = flags.landmarkHunters && hasCommunity(community) ? community : null;
  if (!landmark && !lh) return null;
  return (
    <span className="chatlab-stop-ratings">
      {landmark && <LandmarkGoogleRatingLine landmark={landmark} compact className="chatlab-stop-google" />}
      {lh && (
        <span className="chatlab-stop-lh" data-source="landmarkHunters" role="img" aria-label={communityLabel(lh)}>
          {'⭐'} {formatCommunity(lh)}
        </span>
      )}
    </span>
  );
}
