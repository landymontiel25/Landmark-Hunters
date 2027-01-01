import { useEffect, useState } from 'react';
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
import NoPhotoTile from '../NoPhotoTile';
import { admissionText } from '../AdmissionTag';
import GoogleRatingLine from '../ratings/GoogleRatingLine';
import { revealPhoto, watchForReveal } from '../../lib/maskReveal';

// Google's line on a pick, on its own line under the meta: "⭐ 4.6 (2,340
// reviews) Google Maps", a placeholder while the list's lookup is on its way,
// or nothing when Google has none (owner, 2026-12-08, 2026-12-14). `rating` is the list's
// answer for this pick (useListGoogleRatings: one lookup per list, never per
// card); without one, the Google answer the pick already carries (Highest
// rated), else no line.
function PickGoogleLine({ pick, rating, className }) {
  const line = rating || (pick.google ? { status: 'done', google: pick.google } : null);
  if (!line) return null;
  return <GoogleRatingLine compact className={className} status={line.status} google={line.google} />;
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
// with neither, the designed "No photo yet" tile LandmarkThumb uses
// (NoPhotoTile: the place's kind as an icon).
// A stored Wikimedia Commons photo carries its "Photo: <author>, <license>"
// credit as LandmarkThumb does: a strip along the card's wide photo, the (c)
// badge on a row's small one. Its links stop the tap from reaching the card.
// The first time a photo loads on screen it wipes in from the top
// (maskReveal.js); one that loads off screen just appears.
export function PickPhoto({ pick, className }) {
  const [failed, setFailed] = useState(null);
  const [node, setNode] = useState(null);
  useEffect(() => watchForReveal(node), [node]);
  const place = usePlacePhoto(pick, { enabled: !pick.image || failed === pick.image });
  if (pick.image && failed !== pick.image) {
    const credit = commonsCreditFor(pick, pick.image);
    const img = <img ref={setNode} className={credit ? undefined : className} src={pick.image} alt="" loading="lazy" decoding="async" onLoad={(e) => revealPhoto(e.currentTarget, pick.image)} onError={() => setFailed(pick.image)} />;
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
        <img ref={setNode} src={place.photo.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onLoad={(e) => revealPhoto(e.currentTarget, place.photo.url)} onError={place.onError} />
        <PlacePhotoCredit photo={place.photo} compact />
      </span>
    );
  }
  // 2026-12-31: a definite none is the designed tile (NoPhotoTile), on rows
  // too (the icon only), never a blank box.
  if (place.missing) {
    const card = className.includes('card');
    return <NoPhotoTile tileRef={place.ref} landmark={pick} className={`${className} mpp-img-tile`} label={card} decorative />;
  }
  return <span ref={place.ref} className={`${className} mpp-img-tile photo-tile is-pending`} aria-hidden="true" />;
}

// Tap a pick: Directions (the app's usual Directions sheet) or the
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

export default function PickCard({ pick, showChainLabel = false, showTag = true, voteSlot = null, rating = null }) {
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
          </span>
          {/* Google's line only; the app's own ratings never show here (owner, 2026-11-08). */}
          <PickGoogleLine pick={pick} rating={rating} className="mpp-card-rating" />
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
export function PickRow({ pick, action = null, voteSlot = null, rating = null }) {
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
          </span>
          <PickGoogleLine pick={pick} rating={rating} className="mpp-row-rating" />
        </span>
      </button>
      {action}
      {voteSlot}
      {sheet}
    </li>
  );
}
