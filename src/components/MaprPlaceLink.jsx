import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import GlassSheet from './GlassSheet';
import { getLandmark } from '../data/regions';
import { lookupPlace } from '../lib/placeLookup';
import { safeHref } from '../lib/safeHref';
import { focusPlaceFor, googleMapsPlaceUrl } from '../lib/maprPlaceLinks';

// A place Mapr names in its reply (owner, 2026-12-29: "every location name
// is a hyperlink inside the name itself, never a link below it"). The name
// is the one tap target; it opens a small sheet with where it can go:
//   Show on Landmark Hunters map (the Map tab centered on it, its pin named)
//   Open in Google Maps
//   the place's page in the app, or the page a search found it on
// One target per name (no second glyph squeezed into the sentence) and the
// same sheet the reply's "address" link already opens (DirectionsButton),
// so a name never needs a second line under it. A place with no card
// ({{placeq:...}}, noLookup) offers Google Maps, plus our map only when it
// is a catalog place.
export default function MaprPlaceLink({ stop, near }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState(null); // { lat, lng, placeId } from a lookup
  const [lookup, setLookup] = useState('idle'); // idle | looking | failed
  if (!stop?.name) return null;

  const id = stop.createdId || (!stop.external ? stop.id : null);
  const region = stop.createdRegion || (!stop.external ? stop.region : null);
  const lm = id && region ? getLandmark(region, id) : null;
  const lat = stop.lat ?? lm?.lat ?? found?.lat;
  const lng = stop.lng ?? lm?.lng ?? found?.lng;
  const focus = focusPlaceFor({ name: stop.name, lat, lng, id, region });
  const google = googleMapsPlaceUrl({ name: stop.name, lat, lng, placeId: stop.placeId || found?.placeId, address: stop.address, place: stop.place });
  const query = [stop.name, stop.address || stop.place].filter(Boolean).join(', ');

  // A web place with no coordinates yet: find it so it can go on our map.
  const findSpot = async () => {
    if (focus || found || !query || stop.noLookup) return;
    setLookup('looking');
    try {
      const spot = await lookupPlace(query, near);
      setFound({ lat: spot.lat, lng: spot.lng, placeId: spot.placeId || '' });
      setLookup('idle');
    } catch {
      setLookup('failed');
    }
  };

  return (
    <>
      <button
        type="button"
        className="chat-place-link"
        aria-haspopup="dialog"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
          findSpot();
        }}
      >
        {stop.name}
      </button>
      {open && (
        <GlassSheet onClose={() => setOpen(false)} className="directions-sheet mapr-place-sheet" role="dialog" aria-label={stop.name}>
          {(dismiss) => (
            <>
              <h3 style={{ marginTop: 0 }}>{stop.name}</h3>
              {lookup !== 'failed' && (focus || !stop.noLookup) && (
                <button
                  type="button"
                  className="btn btn-primary btn-block directions-choice"
                  disabled={!focus}
                  onClick={() => {
                    dismiss();
                    navigate('/', { state: { focusPlace: focus } });
                  }}
                >
                  {'\u{1F5FA}\u{FE0F}'} {lookup === 'looking' ? 'Finding it on the map…' : 'Show on Landmark Hunters map'}
                </button>
              )}
              {lookup === 'failed' && <p className="screen-subtitle directions-mode-note">I couldn't pin this spot on our map. Google Maps will still find it.</p>}
              {google && (
                <a className="btn btn-ghost btn-block directions-choice" href={google} target="_blank" rel="noopener noreferrer" onClick={() => dismiss()}>
                  {'\u{1F310}'} Open in Google Maps
                </a>
              )}
              {id && region ? (
                <Link className="btn btn-ghost btn-block directions-choice" to={`/landmarks/${region}/${id}`} onClick={() => dismiss()}>
                  {'\u{1F4CD}'} Open its page
                </Link>
              ) : /^https?:\/\//.test(stop.url || '') ? (
                <a className="btn btn-ghost btn-block directions-choice" href={safeHref(stop.url)} target="_blank" rel="noopener noreferrer" onClick={() => dismiss()}>
                  {'\u{1F517}'} Open where I found it
                </a>
              ) : null}
              <button type="button" className="btn btn-ghost btn-block" onClick={() => dismiss()}>
                Cancel
              </button>
            </>
          )}
        </GlassSheet>
      )}
    </>
  );
}
