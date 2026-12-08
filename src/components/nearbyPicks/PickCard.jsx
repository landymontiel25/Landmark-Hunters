import { useState } from 'react';
import TravelDistance from '../TravelDistance';
import { foundByLine } from '../../lib/communityLabels';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { categoryLabel } from '../../lib/nearbyPicks';
import { primaryCategory } from '../../lib/preferenceChains';
import DirectionsButton from '../DirectionsButton';
import { usePlacePhoto } from '../../lib/usePlacePhoto';
import PlacePhotoCredit from '../PlacePhotoCredit';
import CommonsCredit, { commonsCreditFor } from '../CommonsCredit';
import { admissionText } from '../AdmissionTag';
import GoogleAttribution from '../ratings/GoogleAttribution';
import { formatCount } from '../../lib/ratingSources';

// Google's stars on a pick (the Map sheet's Highest rated sort), with the
// Google Maps attribution its terms require.
function GoogleStars({ google }) {
  if (!google) return null;
  return (
    <span className="mpp-google" data-source="google">
      {' · \u{2B50} '}
      {google.rating.toFixed(1)} ({formatCount(google.count)}) <GoogleAttribution />
    </span>
  );
}

// One pick: photo, name, distance, one-line reason, Directions. Tapping a
// card or a row opens a small sheet with Directions and the landmark's own
// page (the same /landmarks/:region/:id page a map pin's popup opens).
//
// showChainLabel: the small "which link produced this" label -- off by
// default, so the Map tab never shows it.
export function PickTag({ pick }) {
  if (pick.favorite) return <span className="mpp-tag mpp-tag-fav">{(pick.favoriteStars || 0) >= 5 ? 'You loved this' : 'A favorite of yours'}</span>;
  if (pick.pickType === 'new') return <span className="mpp-tag mpp-tag-new">Something new</span>;
  return <span className="mpp-tag mpp-tag-usual">Your usual</span>;
}

export function ChainLabel({ chain }) {
  if (!chain) return null;
  return (
    <span className="mpp-chain" title={`Checked in to ${categoryLabel(chain.from)} then ${categoryLabel(chain.to)} back to back ${chain.count} times`}>
      {'\u{1F517}'} {categoryLabel(chain.from)} {'\u{2192}'} {categoryLabel(chain.to)} ({chain.count}{'\u{00D7}'})
    </span>
  );
}

// The place's photo, or -- with none in its data, or a broken one -- Google's;
// with neither, the same plain tile LandmarkThumb falls back to (no icon).
// A stored Wikimedia Commons photo carries its "Photo: <author>, <license>"
// credit as LandmarkThumb does: a strip along the card's wide photo, the (c)
// badge on a row's small one. Its links stop the tap from reaching the card.
export function PickPhoto({ pick, className }) {
  const [failed, setFailed] = useState(null);
  const place = usePlacePhoto(pick, { enabled: !pick.image || failed === pick.image });
  if (pick.image && failed !== pick.image) {
    const credit = commonsCreditFor(pick, pick.image);
    const img = <img className={credit ? undefined : className} src={pick.image} alt="" loading="lazy" decoding="async" onError={() => setFailed(pick.image)} />;
    if (!credit) return img;
    const wide = className.includes('card');
    return (
      <span className={`${className} place-photo-host`}>
        {img}
        <CommonsCredit credit={credit} compact={!wide} className={wide ? 'mpp-photo-credit' : 'commons-credit-tap'} />
      </span>
    );
  }
  if (place.photo) {
    return (
      <span className={`${className} place-photo-host`}>
        <img src={place.photo.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={place.onError} />
        <PlacePhotoCredit photo={place.photo} compact />
      </span>
    );
  }
  return (
    <span ref={place.ref} className={`${className} mpp-img-tile photo-tile ${place.missing ? 'is-none' : 'is-pending'}`} aria-hidden="true">
      {place.missing && className.includes('card') && <span className="no-image-label">No photo yet</span>}
    </span>
  );
}

// Tap a pick: Directions (the app's usual Get Directions sheet) or the
// landmark's page.
export function PickActionsSheet({ pick, onClose }) {
  const navigate = useNavigate();
  const close = (e) => {
    e?.stopPropagation?.();
    onClose();
  };
  return createPortal(
    <div className="modal-backdrop" onClick={close}>
      <div className="modal-card directions-sheet" role="dialog" aria-label={pick.name} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginTop: 0 }}>{pick.name}</h3>
        {/* "Open in Map" navigates to the Map tab, which is where this sheet
            already is -- without closing it here it stayed up over the route. */}
        <DirectionsButton
          place={pick}
          name={pick.name}
          lat={pick.lat}
          lng={pick.lng}
          className="btn btn-primary btn-block directions-choice"
          onInApp={() => {
            onClose();
            navigate('/', { state: { directionsTo: { name: pick.name, lat: pick.lat, lng: pick.lng } } });
          }}
        >
          {'\u{1F9ED}'} Directions
        </DirectionsButton>
        <button
          type="button"
          className="btn btn-primary btn-block directions-choice"
          onClick={(e) => {
            close(e);
            navigate(`/landmarks/${pick.region}/${pick.id}`);
          }}
        >
          {'\u{1F4CD}'} Open landmark page
        </button>
        <button type="button" className="btn btn-ghost btn-block" onClick={close}>
          Cancel
        </button>
      </div>
    </div>,
    document.body
  );
}

function usePickActions(pick) {
  const [open, setOpen] = useState(false);
  return {
    openActions: () => setOpen(true),
    sheet: open ? <PickActionsSheet pick={pick} onClose={() => setOpen(false)} /> : null,
  };
}

export default function PickCard({ pick, showChainLabel = false, showTag = true, voteSlot = null }) {
  const { openActions, sheet } = usePickActions(pick);
  return (
    <article className="mpp-card" data-pick={`${pick.region}/${pick.id}`}>
      <button type="button" className="mpp-card-main" onClick={openActions} aria-haspopup="dialog">
        <PickPhoto pick={pick} className="mpp-card-img" />
        <span className="mpp-card-body">
          <span className="mpp-card-tags">
            {showTag && pick.pickType && <PickTag pick={pick} />}
            {showChainLabel && <ChainLabel chain={pick.chain} />}
          </span>
          <span className="mpp-card-name">{pick.name}</span>
          <span className="mpp-card-meta">
            {pick.distanceMeters != null && <TravelDistance place={pick} suffix=" · " />}
            {categoryLabel(primaryCategory(pick.categories))}
            {admissionText(pick, true) ? ` · ${admissionText(pick, true)}` : ''}
            {/* Google's stars only; the app's own ratings never show (owner, 2026-11-08). */}
            <GoogleStars google={pick.google} />
          </span>
          {pick.reason && <span className="mpp-card-reason">{pick.reason}</span>}
          {foundByLine(pick) && <span className="mpp-card-reason mpp-card-found">{foundByLine(pick)}</span>}
        </span>
      </button>
      <div className="mpp-card-foot">
        <DirectionsButton place={pick} name={pick.name} lat={pick.lat} lng={pick.lng} className="btn btn-ghost btn-sm mpp-card-dir">
          {'\u{1F9ED}'} Directions
        </DirectionsButton>
      </div>
      {voteSlot}
      {sheet}
    </article>
  );
}

// Compact row for the collapsed bottom sheet's top three (and the meal card).
export function PickRow({ pick, action = null, voteSlot = null }) {
  const { openActions, sheet } = usePickActions(pick);
  return (
    <li className="mpp-row" data-pick={`${pick.region}/${pick.id}`}>
      <button type="button" className="mpp-row-main" onClick={openActions} aria-haspopup="dialog">
        <PickPhoto pick={pick} className="mpp-row-img" />
        <span className="mpp-row-body">
          <strong>{pick.name}</strong>
          <span>
            {pick.distanceMeters != null ? <TravelDistance place={pick} /> : ''}
            {pick.favorite ? ' · You loved this' : pick.pickType === 'new' ? ' · Something new' : ''}
            {admissionText(pick, true) ? ` · ${admissionText(pick, true)}` : ''}
            <GoogleStars google={pick.google} />
          </span>
        </span>
      </button>
      {action}
      {voteSlot}
      {sheet}
    </li>
  );
}
