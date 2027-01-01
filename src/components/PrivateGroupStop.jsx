import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGeo } from '../lib/GeoContext';
import { useToast } from '../lib/ToastContext';
import { useUnits, formatDistance } from '../lib/UnitsContext';
import { friendlyError } from '../lib/friendlyError';
import {
  PRIVATE_NAME_MAX,
  PRIVATE_DESCRIPTION_MAX,
  kindOf,
  privateCopyId,
  privateCheckInStatus,
  saveGroupStopCopy,
  logPrivateVisit,
  ratePrivatePlace,
  updatePrivatePlace,
} from '../lib/privatePlaces';
import { refreshPrivateStopsOnTrips } from '../lib/groupTrips';
import DirectionsButton from './DirectionsButton';
import PrivateStars from './PrivateStars';
import '../screens/MyPlaces.css';

const errText = (e, fallback) => e?.userMessage || friendlyError(e, fallback);

// One private stop on a group trip (privatePlaces.privateGroupStop): one of
// a member's My Places, shown to every member. Its words come from the
// creator's doc when it can be read (`live`: readLiveSharedPlace, or the
// creator's own row), else from the stop's snapshot on the trip.
// Only the creator edits the name and description (their own doc). Anyone
// else checks in and rates for themselves, on their own copy
// (saveGroupStopCopy, sv_{creator}_{place}); the creator's doc is never
// written by them. 0 points, never a checkin. Tapping it opens My Places
// on the place (your own, your copy, or the shared card), never /landmarks/.
export default function PrivateGroupStop({ uid, stop, live, myPlaces, creatorName, onRemove }) {
  const toast = useToast();
  const navigate = useNavigate();
  const { coords } = useGeo();
  const { units } = useUnits();
  const mine = stop.ownerUid === uid;
  const place = live || { name: stop.name, lat: stop.lat, lng: stop.lng, kind: stop.kind, description: '', photoURL: null };
  const name = place.name || stop.name;
  const copyId = privateCopyId(stop.ownerUid, stop.placeId);
  const copy = mine ? null : (myPlaces || []).find((p) => p.id === copyId) || null;
  const k = kindOf(place.kind || stop.kind);
  const [editing, setEditing] = useState(null); // { name, description }
  const [busy, setBusy] = useState(false);

  const open = () => navigate('/my-places', { state: { focusId: mine ? stop.placeId : copy ? copy.id : `shared-${stop.ownerUid}-${stop.placeId}` } });

  const run = async (fn, fail) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast?.show(errText(e, fail));
    } finally {
      setBusy(false);
    }
  };
  const myCopyId = async () => (copy ? copy.id : saveGroupStopCopy(uid, stop, { ownerName: creatorName || '', existing: myPlaces }));

  const checkIn = () => {
    const at = { lat: place.lat ?? stop.lat, lng: place.lng ?? stop.lng };
    const { ok, meters } = privateCheckInStatus(at, coords);
    if (!ok) {
      toast?.show(
        meters == null ? "We don't have your location yet. Check in once Location is on." : `You're ${formatDistance(meters, units)} away. Check in when you're at ${name}.`,
        { tone: 'info' }
      );
      return;
    }
    run(async () => {
      if (mine) {
        const own = (myPlaces || []).find((p) => p.id === stop.placeId) || { id: stop.placeId, name, visits: [] };
        await logPrivateVisit(uid, { ...own, ...at }, coords);
      } else {
        const id = await myCopyId();
        const own = (myPlaces || []).find((p) => p.id === id) || { id, name, visits: [] };
        await logPrivateVisit(uid, { ...own, ...at }, coords);
      }
      toast?.show("Visit saved. Private places don't earn points.", { tone: 'success' });
    }, "Couldn't save that visit. Try again.");
  };
  const rate = (stars) =>
    run(async () => {
      const id = mine ? stop.placeId : await myCopyId();
      await ratePrivatePlace(uid, id, stars);
      toast?.show("Rating saved, just for you. Private places don't earn points.", { tone: 'success' });
    }, "Couldn't save your rating. Try again.");
  const saveEdit = (e) => {
    e?.preventDefault();
    if (!editing?.name.trim()) return;
    run(async () => {
      await updatePrivatePlace(uid, stop.placeId, { name: editing.name, description: editing.description });
      setEditing(null);
      // The trip's own copy of the stop takes the new name too (View in
      // Map, the shared list, anyone whose live read hasn't landed).
      refreshPrivateStopsOnTrips(uid, { ...stop, ...(live || {}), id: stop.placeId, name: editing.name.trim() }).catch(() => {});
      toast?.show(`Saved. Everyone on the trip sees the new words.`, { tone: 'success' });
    }, "Couldn't save your changes. Try again.");
  };
  const myRating = mine ? (myPlaces || []).find((p) => p.id === stop.placeId)?.myRating ?? null : copy?.myRating ?? null;

  return (
    <article className="card mp-row mp-group-stop" aria-label={`${name}, private place`}>
      <div className="mp-row-head">
        {place.photoURL && (
          <button type="button" className="mp-thumb-btn" onClick={open} aria-label={`Open ${name} in My Places`}>
            <img className="mp-thumb" src={place.photoURL} alt="" />
          </button>
        )}
        <div className="mp-row-title">
          {editing ? (
            <form className="mp-rename" onSubmit={saveEdit} aria-label={`Edit ${name}`}>
              <label className="mp-field">
                <span className="mp-field-label">Name</span>
                <input type="text" name="pgs-name" value={editing.name} maxLength={PRIVATE_NAME_MAX} autoComplete="off" onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
              </label>
              <label className="mp-field">
                <span className="mp-field-label">Description</span>
                <textarea name="pgs-description" rows={3} maxLength={PRIVATE_DESCRIPTION_MAX} value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
              </label>
              <div className="mp-actions">
                <button type="submit" className="btn btn-ghost btn-sm" disabled={busy || !editing.name.trim()}>
                  Save
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <h4 className="mp-name">
              <button type="button" className="mp-link-btn" onClick={open} aria-label={`Open ${name} in My Places`}>
                <span aria-hidden="true">{k.icon} </span>
                {name}
              </button>
            </h4>
          )}
          <p className="mp-meta">
            <span aria-hidden="true">{'\u{1F512}'} </span>
            {mine ? 'Private place by you' : `Private place by ${creatorName ? `@${creatorName}` : 'a trip member'}`}
            {`, ${k.label}`}
          </p>
        </div>
      </div>
      {!editing && place.description ? <p className="mp-note">{place.description}</p> : null}
      <PrivateStars name={name} value={myRating} onRate={rate} />
      <p className="mp-meta">No points for private places.{!mine && ' Your check-ins and rating stay on your own copy.'}</p>
      <div className="mp-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={checkIn} disabled={busy} aria-label={`Check in at ${name}, privately`}>
          Check in
        </button>
        <DirectionsButton place={place} name={name} lat={place.lat ?? stop.lat} lng={place.lng ?? stop.lng} className="btn btn-ghost btn-sm">
          Directions
        </DirectionsButton>
        {mine && !editing && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing({ name, description: place.description || '' })} aria-label={`Edit ${name}`}>
            Edit
          </button>
        )}
        {mine && onRemove && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onRemove} aria-label={`Remove ${name} from the trip`}>
            Remove from trip
          </button>
        )}
      </div>
    </article>
  );
}
