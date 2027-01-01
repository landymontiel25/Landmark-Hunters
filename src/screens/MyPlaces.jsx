import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useGeo } from '../lib/GeoContext';
import { useTrip } from '../lib/TripContext';
import { useToast } from '../lib/ToastContext';
import { useUnits, formatDistance } from '../lib/UnitsContext';
import { friendlyError } from '../lib/friendlyError';
import { streetAddress } from '../lib/geocode';
import { usePrivatePlaces } from '../lib/usePrivatePlaces';
import { usePeopleNames } from '../lib/usePeopleNames';
import { listMyGroupTrips, addPrivateGroupStop, syncMyPrivateStopSharing, refreshPrivateStopsOnTrips, removeGroupStopById } from '../lib/groupTrips';
import { useFriends } from '../lib/FriendsContext';
import { loadHiddenPeople } from '../lib/safetyApi';
import { groupTripName } from '../lib/tripNames';
import {
  PRIVATE_NAME_MAX,
  PRIVATE_ADDRESS_MAX,
  PRIVATE_NOTE_MAX,
  kindOf,
  addPrivatePlaceByAddress,
  addPrivatePlaceHere,
  updatePrivatePlace,
  ratePrivatePlace,
  deletePrivatePlace,
  addPrivatePlace,
  logPrivateVisit,
  privateCheckInStatus,
  privateTripStop,
  privateCopyId,
  sharePlaceWith,
  unsharePlace,
  tripPeople,
  directPeople,
  subscribeSharedWithMe,
  allowedSharedRows,
  privacyLine,
  sharedFromLive,
  readSharedPlace,
  saveSharedPlace,
  myUsername,
} from '../lib/privatePlaces';
import DirectionsButton from '../components/DirectionsButton';
import SwipeableRow from '../components/SwipeableRow';
import AddMemberSheet from '../components/AddMemberSheet';
import PrivatePlaceForm, { KindPicker } from '../components/PrivatePlaceForm';
import StarRating from '../components/PrivateStars';
import { useConfirm } from '../components/ConfirmSheet';
import './MyPlaces.css';

const errText = (e, fallback) => e?.userMessage || friendlyError(e, fallback);
const LOSE_IT = "They'll lose it unless they saved their own copy.";
const TRIP_KEEPS = 'People on a group trip with it keep it until you take it off the trip.';
// A change to one of your own places that a group trip's stop shows.
const stopFieldsChanged = (place, next) => next.name !== place.name || next.kind !== place.kind || next.lat !== place.lat || next.lng !== place.lng;

const handle = (names, u) => names[u]?.label || 'someone';

function visitLine(p) {
  const n = Array.isArray(p.visits) ? p.visits.length : 0;
  if (!n) return 'Not visited yet';
  const last = p.visits[n - 1]?.at;
  const when = Number.isFinite(last) ? new Date(last).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : null;
  return `Visited ${n} ${n === 1 ? 'time' : 'times'}${when ? `, last on ${when}` : ''}`;
}

// The add form: from where you are (GPS, with its street address as the
// label) or by address (found on OpenStreetMap; nothing saved if not found).
function AddPlaceForm({ uid }) {
  const toast = useToast();
  const { coords, refresh, refreshing, error: geoError } = useGeo();
  const [mode, setMode] = useState('here'); // here | address
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [kind, setKind] = useState('other');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // Where you are, in words, once the reverse lookup answers for this fix
  // (null while it's looking, '' when it found nothing).
  const [found, setFound] = useState({ key: null, label: null });
  const lat = coords?.lat;
  const lng = coords?.lng;
  const fixKey = Number.isFinite(lat) && Number.isFinite(lng) ? `${lat},${lng}` : null;
  const hereLabel = found.key === fixKey ? found.label : null;
  useEffect(() => {
    if (mode !== 'here' || !fixKey) return undefined;
    let live = true;
    streetAddress(lat, lng)
      .then((label) => live && setFound({ key: fixKey, label: label || '' }))
      .catch(() => live && setFound({ key: fixKey, label: '' }));
    return () => {
      live = false;
    };
  }, [mode, fixKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => {
    setName('');
    setAddress('');
    setNote('');
    setKind('other');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'address') await addPrivatePlaceByAddress(uid, { name, address, kind, note });
      else await addPrivatePlaceHere(uid, { name, coords, address: hereLabel || '', kind, note });
      toast?.show(`Saved ${name.trim()} to My Places.`, { tone: 'success' });
      reset();
    } catch (err) {
      setError(errText(err, "Couldn't save that place. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="mp-add" onSubmit={submit} aria-label="Add a place">
      <div className="tabs nl-seg mp-seg" role="tablist" aria-label="How to add it">
        {[
          { id: 'here', label: 'Where I am' },
          { id: 'address', label: 'By address' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={mode === t.id}
            className={`tab-btn ${mode === t.id ? 'active' : ''}`}
            onClick={() => {
              setMode(t.id);
              setError(null);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <label className="mp-field">
        <span className="mp-field-label">Name</span>
        <input
          type="text"
          name="private-place-name"
          value={name}
          maxLength={PRIVATE_NAME_MAX}
          placeholder="Hotel, restaurant, a spot you love"
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
      </label>

      {mode === 'address' ? (
        <label className="mp-field">
          <span className="mp-field-label">Address</span>
          <input
            type="text"
            name="private-place-address"
            value={address}
            maxLength={PRIVATE_ADDRESS_MAX}
            placeholder="Street, city"
            autoComplete="street-address"
            onChange={(e) => setAddress(e.target.value)}
          />
        </label>
      ) : (
        <div className="mp-here" aria-live="polite">
          {coords ? (
            <p className="mp-meta">
              <span aria-hidden="true">{'\u{1F4CD}'} </span>
              {hereLabel === null ? 'Finding your address…' : hereLabel || 'Your current location'}
            </p>
          ) : (
            <>
              <p className="mp-meta">{geoError || "We don't have your location yet."}</p>
              <button type="button" className="btn btn-ghost btn-sm" onClick={refresh} disabled={refreshing}>
                {refreshing ? 'Locating…' : 'Use my location'}
              </button>
            </>
          )}
        </div>
      )}

      <KindPicker value={kind} onChange={setKind} idPrefix="mp-add-kind" />

      <label className="mp-field">
        <span className="mp-field-label">Note (optional)</span>
        <textarea name="private-place-note" rows={2} maxLength={PRIVATE_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>

      {error && (
        <p className="mp-error" role="alert">
          {error}
        </p>
      )}
      <button
        type="submit"
        className="btn btn-primary btn-block"
        disabled={busy || !name.trim() || (mode === 'address' ? !address.trim() : !coords)}
      >
        {busy ? (mode === 'address' ? 'Finding it…' : 'Saving…') : 'Save place'}
      </button>
    </form>
  );
}

// A place a friend shared with you (from its notification): run through
// the word filter (readSharedPlace) before any of it shows. Saving it is
// your own copy, one per place (sv_ id): saved already, the button
// updates that copy instead of adding a second.
function SharedPlaceCard({ uid, notice, places, onDone }) {
  const toast = useToast();
  const shared = useMemo(() => readSharedPlace(notice), [notice]);
  const [busy, setBusy] = useState(false);
  if (!shared) {
    return (
      <section className="mp-shared" aria-label="Shared place">
        <p className="mp-meta">This shared place can't be shown.</p>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>
          Dismiss
        </button>
      </section>
    );
  }
  const saved = !!(shared.placeId && shared.from.uid && places.some((p) => p.id === privateCopyId(shared.from.uid, shared.placeId)));
  const save = async () => {
    setBusy(true);
    try {
      await saveSharedPlace(uid, shared, { existing: places });
      toast?.show(saved ? `Updated your copy of ${shared.name}.` : `Saved ${shared.name} to My Places.`, { tone: 'success' });
      onDone();
    } catch (e) {
      toast?.show(errText(e, "Couldn't save that place. Try again."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mp-shared" aria-label="Shared place">
      <p className="nl-label">{shared.from.name ? `Shared by @${shared.from.name}` : 'Shared with you'}</p>
      <h2 className="mp-name">
        <span aria-hidden="true">{kindOf(shared.kind).icon} </span>
        {shared.name}
      </h2>
      {shared.address && <p className="mp-meta">{shared.address}</p>}
      {shared.note && <p className="mp-note">{shared.note}</p>}
      {shared.filtered && <p className="mp-meta">Part of this share was hidden by our word filter.</p>}
      {saved && <p className="mp-meta">Saved in My Places</p>}
      <div className="mp-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={save} disabled={busy}>
          {busy ? 'Saving…' : saved ? 'Update my copy' : 'Save to My Places'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>
          Not now
        </button>
      </div>
    </section>
  );
}

// Check in at a place: only within PRIVATE_CHECKIN_METERS, said plainly
// when you're not. -> true when you're there.
function useCheckInGate() {
  const toast = useToast();
  const { coords } = useGeo();
  const { units } = useUnits();
  return (place) => {
    const { ok, meters } = privateCheckInStatus(place, coords);
    if (ok) return coords;
    toast?.show(
      meters == null
        ? "We don't have your location yet. Check in once Location is on."
        : `You're ${formatDistance(meters, units)} away. Check in when you're at ${place.name}.`,
      { tone: 'info' }
    );
    return null;
  };
}

// A place someone shares with you, live (subscribeSharedWithMe), read only:
// only its creator changes it. Save to My Places, Check in and Rate all go
// on your own copy (sv_{creator}_{place}), made the first time you need
// it; the creator's doc is never written.
function SharedWithMeCard({ uid, row, places, names, focused }) {
  const toast = useToast();
  const gate = useCheckInGate();
  const [busy, setBusy] = useState(false);
  const copy = places.find((p) => p.id === privateCopyId(row.ownerUid, row.id)) || null;
  const from = handle(names, row.ownerUid);
  const k = kindOf(row.kind);
  const saveCopy = () => saveSharedPlace(uid, sharedFromLive(row, names[row.ownerUid]?.username || ''), { existing: places });
  const myCopyId = async () => (copy ? copy.id : saveCopy());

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
  const save = () =>
    run(async () => {
      await saveCopy();
      toast?.show(copy ? `Updated your copy of ${row.name}.` : `Saved ${row.name} to My Places.`, { tone: 'success' });
    }, "Couldn't save that place. Try again.");
  const checkIn = () => {
    const at = gate(row);
    if (!at) return;
    run(async () => {
      const id = await myCopyId();
      const mine = places.find((p) => p.id === id) || { id, name: row.name, visits: [] };
      await logPrivateVisit(uid, { ...mine, lat: row.lat, lng: row.lng }, at);
      toast?.show("Visit saved on your own copy. Private places don't earn points.", { tone: 'success' });
    }, "Couldn't save that visit. Try again.");
  };
  const rate = (stars) =>
    run(async () => {
      const id = await myCopyId();
      await ratePrivatePlace(uid, id, stars);
    }, "Couldn't save your rating. Try again.");

  return (
    <article className={`card mp-row mp-live${focused ? ' is-focused' : ''}`} id={`mp-shared-${row.ownerUid}-${row.id}`} aria-label={`${row.name}, shared by ${from}`}>
      <div className="mp-row-head">
        {row.photoURL && <img className="mp-thumb" src={row.photoURL} alt={`Photo of ${row.name}`} />}
        <div className="mp-row-title">
          <h3 className="mp-name">
            <span aria-hidden="true">{k.icon} </span>
            {row.name}
          </h3>
          <p className="mp-meta">
            {k.label}
            {row.address ? `, ${row.address}` : ''}
          </p>
          <p className="mp-meta">Shared by {from}</p>
        </div>
      </div>
      {row.description ? <p className="mp-note">{row.description}</p> : null}
      {row.filtered && <p className="mp-meta">Part of this place was hidden by our word filter.</p>}
      <StarRating name={row.name} value={copy?.myRating ?? null} onRate={rate} />
      {copy && <p className="mp-meta">Saved in My Places. {visitLine(copy)} Updating keeps your name, notes and photo.</p>}
      <div className="mp-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={save} disabled={busy} aria-label={copy ? `Update your copy of ${row.name}` : `Save ${row.name} to My Places`}>
          {copy ? 'Saved · Update' : 'Save to My Places'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={checkIn} disabled={busy} aria-label={`Check in at ${row.name}, privately`}>
          Check in
        </button>
        <DirectionsButton place={row} name={row.name} lat={row.lat} lng={row.lng} className="btn btn-ghost btn-sm">
          Directions
        </DirectionsButton>
      </div>
    </article>
  );
}

// Pick one of your group trips for a place: it goes on the trip as a
// private stop, shared with every member (addPrivateGroupStop).
function GroupTripPicker({ uid, place, onClose }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [trips, setTrips] = useState(null);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  useEffect(() => {
    let live = true;
    Promise.resolve()
      .then(() => listMyGroupTrips(uid))
      .then((all) => live && setTrips(Array.isArray(all) ? all : []))
      .catch((e) => {
        if (!live) return;
        setTrips([]);
        setError(e);
      });
    return () => {
      live = false;
    };
  }, [uid]);
  const onTrip = (t) => (t.places || []).some((s) => s?.id === `private:${uid}:${place.id}`);
  const pick = async (t) => {
    if (busyId) return;
    setBusyId(t.id);
    try {
      await addPrivateGroupStop(t, uid, place);
      toast?.show(`Added ${place.name} to ${groupTripName(t)}. Everyone on the trip can see it. Private places don't earn points.`, {
        tone: 'success',
        actionLabel: 'Open',
        onAction: () => navigate(`/group/${t.id}`),
      });
      onClose();
    } catch (e) {
      toast?.show(errText(e, "Couldn't add it to that trip. Try again."));
    } finally {
      setBusyId(null);
    }
  };
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card mp-sheet" role="dialog" aria-modal="true" aria-labelledby="mp-group-title" onClick={(e) => e.stopPropagation()}>
        <h3 id="mp-group-title" style={{ marginTop: 0 }}>
          Add {place.name} to a group trip
        </h3>
        <p className="screen-subtitle" style={{ marginTop: 0 }}>
          Everyone on the trip can see it and check in for themselves. Only you can change it.
        </p>
        {trips === null && <p className="mp-meta">Loading your group trips…</p>}
        {error && <p className="mp-error">{friendlyError(error, "Couldn't load your group trips.")}</p>}
        {trips && !error && trips.length === 0 && <p className="mp-meta">You're not on a group trip yet. Start one from the Itinerary tab.</p>}
        <div className="mp-trip-list">
          {(trips || []).map((t) => (
            <button key={t.id} type="button" className="btn btn-ghost btn-block" disabled={!!busyId || onTrip(t)} onClick={() => pick(t)}>
              {groupTripName(t)}
              {onTrip(t) ? ' · On this trip' : busyId === t.id ? ' · Adding…' : ''}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-ghost btn-block" style={{ marginTop: 12 }} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

function PlaceRow({ uid, place, places, names, trips, focused, onShare, onGroupTrip }) {
  const toast = useToast();
  const gate = useCheckInGate();
  const { addPlace } = useTrip();
  const navigate = useNavigate();
  const { confirm, node: confirmNode } = useConfirm();
  const [mode, setMode] = useState(null); // null | 'rename' | 'edit'
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const k = kindOf(place.kind);
  const isCopy = !!place.sharedFrom || place.source === 'shared';
  const sharedWith = Array.isArray(place.sharedWith) ? place.sharedWith : [];

  const startRename = () => {
    setDraft(place.name);
    setMode('rename');
  };
  const saveRename = async (e) => {
    e?.preventDefault();
    if (busy || !draft.trim()) return;
    if (draft.trim() === place.name) {
      setMode(null);
      return;
    }
    setBusy(true);
    try {
      await updatePrivatePlace(uid, place.id, { name: draft, ...(isCopy ? { localEdits: ['name'] } : {}) });
      setMode(null);
      toast?.show(`Renamed to ${draft.trim()}. ${privacyLine(place)}`, { tone: 'success' });
      if (!isCopy) refreshPrivateStopsOnTrips(uid, { ...place, name: draft.trim() }).catch(() => {});
    } catch (err) {
      toast?.show(errText(err, "Couldn't rename it. Try again."));
    } finally {
      setBusy(false);
    }
  };
  // A new name, point or category also goes on this place's group trip stops.
  const onEdited = ({ values } = {}) => {
    setMode(null);
    const next = { ...place, ...(values || {}) };
    if (!isCopy && values && stopFieldsChanged(place, next)) refreshPrivateStopsOnTrips(uid, next).catch(() => {});
  };
  const rate = (stars) =>
    ratePrivatePlace(uid, place.id, stars).catch((e) => toast?.show(errText(e, "Couldn't save your rating. Try again.")));
  const remove = async () => {
    const ok = await confirm({
      title: `Remove ${place.name} from My Places?`,
      body: [
        'It comes off My Places, with its note, rating and visits.',
        sharedWith.length ? `It's also unshared with the ${sharedWith.length === 1 ? 'person' : `${sharedWith.length} people`} you shared it with. ${LOSE_IT}` : null,
        place.photoURL && !isCopy ? 'Its photo is deleted too.' : null,
      ],
      confirmLabel: 'Remove',
      cancelLabel: 'Keep it',
    });
    if (!ok) return;
    try {
      await deletePrivatePlace(uid, place.id, place);
      toast?.show(`Removed ${place.name}.`, {
        tone: 'info',
        actionLabel: 'Undo',
        onAction: () =>
          addPrivatePlace(uid, {
            name: place.name,
            lat: place.lat,
            lng: place.lng,
            address: place.address,
            source: place.source,
            kind: place.kind,
            note: place.note,
            description: place.description,
            photoURL: place.sharedFrom ? place.photoURL : null,
            sharedFrom: place.sharedFrom || null,
          }).catch(() => {}),
      });
    } catch (e) {
      toast?.show(errText(e, `Couldn't remove ${place.name}. Try again.`));
    }
  };
  const viaTrip = tripPeople(place);
  const unshare = async (who) => {
    const all = who === 'all';
    const ok = await confirm({
      title: all ? `Stop sharing ${place.name} with everyone you shared it with?` : `Stop sharing ${place.name} with ${handle(names, who)}?`,
      body: [LOSE_IT, all && viaTrip.length ? TRIP_KEEPS : null],
      confirmLabel: 'Unshare',
      cancelLabel: 'Keep sharing',
    });
    if (!ok) return;
    try {
      await unsharePlace(uid, place, who);
      toast?.show(
        all ? (viaTrip.length ? `Stopped sharing ${place.name} with the people you shared it with.` : `${place.name} isn't shared with anyone now.`) : `Stopped sharing ${place.name} with ${handle(names, who)}.`,
        { tone: 'success' }
      );
    } catch (e) {
      toast?.show(errText(e, "Couldn't unshare it. Try again."));
    }
  };
  // Someone who has it through a group trip: unsharing alone would be
  // undone (the trip shares it again), so the way to stop is taking the
  // stop off the trips they're on with it.
  const stopId = `private:${uid}:${place.id}`;
  const tripsWith = (who) => trips.filter((t) => (t.memberUids || []).includes(who) && (t.places || []).some((p) => p?.id === stopId));
  const takeOffTrips = async (who) => {
    const on = tripsWith(who);
    const names_ = on.map((t) => groupTripName(t)).join(', ');
    const ok = await confirm({
      title: `${handle(names, who)} is on a trip with this place`,
      body: [
        on.length
          ? `To unshare, take ${place.name} off ${names_}. Everyone on ${on.length === 1 ? 'that trip' : 'those trips'} you didn't share it with yourself loses it.`
          : "They're on a trip with this place. Remove it from the trip to unshare.",
        LOSE_IT,
      ],
      confirmLabel: on.length ? 'Take it off the trip' : 'OK',
      cancelLabel: 'Keep it',
    });
    if (!ok || !on.length) return;
    try {
      let removed = 0;
      for (const t of on) if (await removeGroupStopById(t.id, stopId)) removed++;
      syncMyPrivateStopSharing(uid).catch(() => {});
      if (removed) toast?.show(`Took ${place.name} off ${names_}.`, { tone: 'success' });
      else toast?.show(`${place.name} wasn't on ${names_} any more.`, { tone: 'info' });
    } catch (e) {
      toast?.show(errText(e, "Couldn't take it off the trip. Try again."));
    }
  };
  const addToTrip = () => {
    const at = privateTripStop(place);
    if (!at) {
      toast?.show("Itineraries go by city, and this place isn't near one of the app's cities yet.", { tone: 'info' });
      return;
    }
    addPlace(at.regionId, at.stop);
    toast?.show(`Added ${place.name} to your itinerary as a private stop.`, {
      tone: 'success',
      actionLabel: 'Open',
      onAction: () => navigate(`/itinerary?city=${at.regionId}`),
    });
  };
  const checkIn = async () => {
    const at = gate(place);
    if (!at) return;
    setBusy(true);
    try {
      await logPrivateVisit(uid, place, at);
      toast?.show(`Visit saved. Private visits don't earn points or count on leaderboards.`, { tone: 'success' });
    } catch (e) {
      toast?.show(errText(e, "Couldn't save that visit. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SwipeableRow
      disabled={!!mode}
      style={{ marginBottom: 12, '--swipe-radius': 'var(--radius-md)' }}
      actions={[{ label: 'Remove', tone: 'destructive', onAction: remove }]}
    >
      <article className={`card mp-row${focused ? ' is-focused' : ''}`} aria-label={place.name} id={`mp-${place.id}`}>
        {mode === 'edit' ? (
          <div className="mp-edit">
            <PrivatePlaceForm uid={uid} mode="edit" place={place} existing={places} idPrefix={`mp-edit-${place.id}`} onSaved={onEdited} onCancel={() => setMode(null)} />
          </div>
        ) : (
          <>
            <div className="mp-row-head">
              {place.photoURL && <img className="mp-thumb" src={place.photoURL} alt={`Photo of ${place.name}`} />}
              <div className="mp-row-title">
                {mode === 'rename' ? (
                  <form className="mp-rename" onSubmit={saveRename}>
                    <label className="mp-field">
                      <span className="mp-field-label">New name</span>
                      <input type="text" name="mp-rename" value={draft} maxLength={PRIVATE_NAME_MAX} autoComplete="off" autoFocus onChange={(e) => setDraft(e.target.value)} />
                    </label>
                    <div className="mp-actions">
                      <button type="submit" className="btn btn-ghost btn-sm" disabled={busy || !draft.trim()}>
                        Save name
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode(null)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <h3 className="mp-name">
                    <span aria-hidden="true">{k.icon} </span>
                    {place.name}
                  </h3>
                )}
                <p className="mp-meta">
                  {k.label}
                  {place.address ? `, ${place.address}` : ''}
                </p>
              </div>
              {mode !== 'rename' && (
                <button type="button" className="btn btn-ghost btn-sm mp-rename-btn" onClick={startRename} aria-label={`Rename ${place.name}`}>
                  Rename
                </button>
              )}
            </div>
            {place.sharedFrom?.name && <p className="mp-meta">Shared by @{place.sharedFrom.name}. This copy is yours.</p>}
            {place.description ? <p className="mp-note">{place.description}</p> : null}
            {place.note ? <p className="mp-note mp-my-note">{place.note}</p> : null}
            <StarRating name={place.name} value={place.myRating ?? null} onRate={rate} />
            <p className="mp-meta">{visitLine(place)}</p>
            {sharedWith.length > 0 && (
              <div className="mp-shared-with" aria-label={`Who can see ${place.name}`} role="group">
                <p className="mp-meta">Shared with</p>
                <ul className="mp-people">
                  {sharedWith.map((u) =>
                    viaTrip.includes(u) ? (
                      <li key={u}>
                        <span>
                          {handle(names, u)}
                          <span className="mp-meta"> · on a group trip with it</span>
                        </span>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => takeOffTrips(u)} aria-label={`Unshare with ${handle(names, u)}: they're on a trip with this place`}>
                          Unshare
                        </button>
                      </li>
                    ) : (
                      <li key={u}>
                        <span>{handle(names, u)}</span>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => unshare(u)} aria-label={`Unshare with ${handle(names, u)}`}>
                          Unshare
                        </button>
                      </li>
                    )
                  )}
                </ul>
                <p className="mp-meta">{LOSE_IT}</p>
                {viaTrip.length > 0 && <p className="mp-meta">{TRIP_KEEPS}</p>}
                {directPeople(place).length > 1 && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => unshare('all')} aria-label={`Unshare ${place.name} with everyone`}>
                    Unshare all
                  </button>
                )}
              </div>
            )}
            <div className="mp-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={checkIn} disabled={busy} aria-label={`Check in at ${place.name}, privately`}>
                Check in
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={addToTrip} aria-label={`Add ${place.name} to your itinerary`}>
                Add to trip
              </button>
              {!isCopy && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onGroupTrip(place)} aria-label={`Add ${place.name} to a group trip`}>
                  Add to group trip
                </button>
              )}
              <DirectionsButton place={place} name={place.name} lat={place.lat} lng={place.lng} className="btn btn-ghost btn-sm">
                Directions
              </DirectionsButton>
              {/* Only the creator shares: a saved copy is yours alone. */}
              {!isCopy && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onShare(place)} aria-label={`Share ${place.name} with a friend`}>
                  Share
                </button>
              )}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode('edit')} aria-label={`Edit ${place.name}`}>
                Edit
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={remove} aria-label={`Remove ${place.name} from My Places`}>
                Remove
              </button>
            </div>
          </>
        )}
        {confirmNode}
      </article>
    </SwipeableRow>
  );
}

// My Places: places only you can see (a hotel, a restaurant, a hidden
// gem), unless you share one. Reached from Itinerary's Favorites, a pin on
// the Map, Add a landmark, a group trip's private stop, and a shared
// place's notification.
export default function MyPlaces() {
  const { user } = useAuth();
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const { uid, places, ready, error } = usePrivatePlaces();
  const { friendUids } = useFriends();
  // Your group trips: whose shares may show (co-members), and the trips
  // your own stops are on (the sharing sync below).
  const [myTrips, setMyTrips] = useState(null);
  const [hidden, setHidden] = useState(() => new Set());
  useEffect(() => {
    if (!uid) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => listMyGroupTrips(uid))
      .then((all) => live && setMyTrips(Array.isArray(all) ? all : []))
      .catch(() => live && setMyTrips([]));
    Promise.resolve()
      .then(() => loadHiddenPeople())
      .then((set) => live && set && setHidden(set))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [uid]);
  // Trip readers kept right once per visit: members who left a trip (or a
  // stop taken off) lose a place they only had through it. Only ever from
  // a complete read on the server (syncMyPrivateStopSharing); offline or a
  // failed read, nothing changes until next time.
  const synced = useRef(false);
  useEffect(() => {
    if (synced.current || !uid || !ready) return;
    synced.current = true;
    syncMyPrivateStopSharing(uid).catch(() => {});
  }, [uid, ready]);
  const [sharing, setSharing] = useState(null); // the place being shared
  const [grouping, setGrouping] = useState(null); // the place going on a group trip
  const [allShared, setAllShared] = useState([]);
  const incoming = location.state?.sharedNotice || null;
  // The place to scroll to and ring: from the Map's pin card
  // (/my-places?place=<id>), Add a landmark, or a group trip's private stop.
  const focusId = location.state?.focusId || new URLSearchParams(location.search || '').get('place') || null;

  useEffect(() => {
    if (!uid) return undefined;
    return subscribeSharedWithMe(uid, setAllShared, () => setAllShared([]));
  }, [uid]);
  // Only friends' and trip co-members' places, never a blocked person's.
  const coMembers = useMemo(() => new Set((myTrips || []).flatMap((t) => t.memberUids || []).filter((m) => m !== uid)), [myTrips, uid]);
  const sharedRows = useMemo(() => allowedSharedRows(allShared, { friendUids, coMemberUids: coMembers, hiddenUids: hidden }), [allShared, friendUids, coMembers, hidden]);
  const names = usePeopleNames([...places.flatMap((p) => (Array.isArray(p.sharedWith) ? p.sharedWith : [])), ...sharedRows.map((r) => r.ownerUid)]);

  useEffect(() => {
    if (!focusId || !ready) return;
    document.getElementById(`mp-${focusId}`)?.scrollIntoView?.({ block: 'center' });
  }, [focusId, ready, sharedRows.length]);

  const clearIncoming = () => navigate(location.pathname, { replace: true, state: null });

  // Live: they can open it while it's shared, and get a notice (friends only).
  const shareTo = async ({ uid: toUid, name }) => {
    const place = sharing;
    try {
      const username = await myUsername(uid);
      await sharePlaceWith(uid, place, toUid, { username });
      setSharing(null);
      toast?.show(`Shared ${place.name} with ${name ? `@${name}` : 'your friend'}. They can see it until you unshare it.`, { tone: 'success' });
    } catch (e) {
      toast?.show(errText(e, "Couldn't share that place. Try again."));
    }
  };

  if (!user) {
    return (
      <div className="mp-screen">
        <h1 className="screen-title">My Places</h1>
        <p className="screen-subtitle">
          <Link to="/profile">Sign in</Link> to keep your own places, like your hotel or a spot you love. Only you see them.
        </p>
      </div>
    );
  }

  return (
    <div className="mp-screen">
      <p className="nl-label">Only you see these</p>
      <h1 className="screen-title">My Places</h1>
      <p className="screen-subtitle">
        Your hotel, a restaurant, a hidden gem. They show on your map and can go on your trips, but never on anyone else's, in search, or on a leaderboard, unless you share one. They don't earn points.
      </p>

      {incoming && <SharedPlaceCard uid={uid} notice={incoming} places={places} onDone={clearIncoming} />}

      <AddPlaceForm uid={uid} />
      <Link className="btn btn-ghost btn-block mp-pin-link" to="/add-landmark">
        Drop a pin instead, with a photo and a description
      </Link>

      <h2 className="mp-section">Your places</h2>
      {error && <p className="mp-error">{friendlyError(error, "Couldn't load your places.")}</p>}
      {!ready && <p className="screen-subtitle">Loading…</p>}
      {ready && !error && places.length === 0 && <p className="screen-subtitle">Nothing here yet. Add your first place above.</p>}
      {places.map((p) => (
        <PlaceRow key={p.id} uid={uid} place={p} places={places} names={names} focused={p.id === focusId} trips={myTrips || []} onShare={setSharing} onGroupTrip={setGrouping} />
      ))}

      {sharedRows.length > 0 && (
        <>
          <h2 className="mp-section">Shared with me</h2>
          <p className="screen-subtitle">Places people shared with you. Only they can change them. Save one to keep your own copy; checking in and rating go on your copy.</p>
          {sharedRows.map((r) => (
            <SharedWithMeCard key={`${r.ownerUid}/${r.id}`} uid={uid} row={r} places={places} names={names} focused={focusId === `shared-${r.ownerUid}-${r.id}`} />
          ))}
        </>
      )}

      {sharing && (
        <AddMemberSheet
          title={`Share ${sharing.name}`}
          excludeUids={Array.isArray(sharing.sharedWith) ? sharing.sharedWith : []}
          alreadyText="It's already shared with them."
          onPick={shareTo}
          onClose={() => setSharing(null)}
        />
      )}
      {grouping && <GroupTripPicker uid={uid} place={grouping} onClose={() => setGrouping(null)} />}
    </div>
  );
}
