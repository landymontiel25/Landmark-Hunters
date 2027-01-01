import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useGeo } from '../lib/GeoContext';
import { useTrip } from '../lib/TripContext';
import { useToast } from '../lib/ToastContext';
import { useUnits, formatDistance } from '../lib/UnitsContext';
import { friendlyError } from '../lib/friendlyError';
import { streetAddress } from '../lib/geocode';
import { usePrivatePlaces } from '../lib/usePrivatePlaces';
import {
  PRIVATE_PLACE_KINDS,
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
  sharePrivatePlace,
  readSharedPlace,
  saveSharedPlace,
  myUsername,
} from '../lib/privatePlaces';
import DirectionsButton from '../components/DirectionsButton';
import SwipeableRow from '../components/SwipeableRow';
import AddMemberSheet from '../components/AddMemberSheet';
import { useConfirm } from '../components/ConfirmSheet';
import './MyPlaces.css';

const errText = (e, fallback) => e?.userMessage || friendlyError(e, fallback);

function KindPicker({ value, onChange, idPrefix }) {
  return (
    <div className="mp-kinds" role="radiogroup" aria-label="Kind of place">
      {PRIVATE_PLACE_KINDS.map((k) => (
        <button
          key={k.id}
          type="button"
          role="radio"
          id={`${idPrefix}-${k.id}`}
          aria-checked={value === k.id}
          className={`mp-chip${value === k.id ? ' is-on' : ''}`}
          onClick={() => onChange(k.id)}
        >
          <span aria-hidden="true">{k.icon} </span>
          {k.label}
        </button>
      ))}
    </div>
  );
}

// Your own 1 to 5 stars for a place: filled and empty stars (shape, not
// color), each a button with its own VoiceOver name. Tapping your current
// rating clears it.
function StarRating({ name, value, onRate }) {
  return (
    <div className="mp-stars" role="group" aria-label={`Your rating for ${name}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className="mp-star"
          aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`}
          aria-pressed={value != null && n <= value}
          onClick={() => onRate(value === n ? null : n)}
        >
          {value != null && n <= value ? '★' : '☆'}
        </button>
      ))}
    </div>
  );
}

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
// the word filter (readSharedPlace) before any of it shows.
function SharedPlaceCard({ uid, notice, onDone }) {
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
  const save = async () => {
    setBusy(true);
    try {
      await saveSharedPlace(uid, shared);
      toast?.show(`Saved ${shared.name} to My Places.`, { tone: 'success' });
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
      <div className="mp-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save to My Places'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>
          Not now
        </button>
      </div>
    </section>
  );
}

function PlaceRow({ uid, place, focused, onShare }) {
  const toast = useToast();
  const { coords } = useGeo();
  const { units } = useUnits();
  const { addPlace } = useTrip();
  const navigate = useNavigate();
  const { confirm, node: confirmNode } = useConfirm();
  const [editing, setEditing] = useState(null); // { name, kind, note }
  const [busy, setBusy] = useState(false);
  const k = kindOf(place.kind);

  const saveEdit = async () => {
    setBusy(true);
    try {
      await updatePrivatePlace(uid, place.id, editing);
      setEditing(null);
    } catch (e) {
      toast?.show(errText(e, "Couldn't save your changes. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const rate = (stars) =>
    ratePrivatePlace(uid, place.id, stars).catch((e) => toast?.show(errText(e, "Couldn't save your rating. Try again.")));
  const remove = async () => {
    const ok = await confirm({
      title: `Delete ${place.name}?`,
      body: 'It comes off My Places, with its note, rating and visits. This removes it from your account.',
      confirmLabel: 'Delete',
      cancelLabel: 'Keep it',
    });
    if (!ok) return;
    try {
      await deletePrivatePlace(uid, place.id);
      toast?.show(`Deleted ${place.name}.`, {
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
            sharedFrom: place.sharedFrom || null,
          }).catch(() => {}),
      });
    } catch (e) {
      toast?.show(errText(e, `Couldn't delete ${place.name}. Try again.`));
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
    const { ok, meters } = privateCheckInStatus(place, coords);
    if (!ok) {
      toast?.show(
        meters == null
          ? "We don't have your location yet. Check in once Location is on."
          : `You're ${formatDistance(meters, units)} away. Check in when you're at ${place.name}.`,
        { tone: 'info' }
      );
      return;
    }
    setBusy(true);
    try {
      await logPrivateVisit(uid, place, coords);
      toast?.show(`Visit saved. Private visits don't earn points or count on leaderboards.`, { tone: 'success' });
    } catch (e) {
      toast?.show(errText(e, "Couldn't save that visit. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SwipeableRow
      disabled={!!editing}
      style={{ marginBottom: 12, '--swipe-radius': 'var(--radius-md)' }}
      actions={[{ label: 'Delete', tone: 'destructive', onAction: remove }]}
    >
      <article className={`card mp-row${focused ? ' is-focused' : ''}`} aria-label={place.name} id={`mp-${place.id}`}>
        {editing ? (
          <div className="mp-edit">
            <label className="mp-field">
              <span className="mp-field-label">Name</span>
              <input
                type="text"
                value={editing.name}
                maxLength={PRIVATE_NAME_MAX}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              />
            </label>
            <KindPicker value={editing.kind} onChange={(v) => setEditing({ ...editing, kind: v })} idPrefix={`mp-edit-${place.id}`} />
            <label className="mp-field">
              <span className="mp-field-label">Note</span>
              <textarea rows={3} maxLength={PRIVATE_NOTE_MAX} value={editing.note} onChange={(e) => setEditing({ ...editing, note: e.target.value })} />
            </label>
            <div className="mp-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={saveEdit} disabled={busy || !editing.name.trim()}>
                Save changes
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <h3 className="mp-name">
              <span aria-hidden="true">{k.icon} </span>
              {place.name}
            </h3>
            <p className="mp-meta">
              {k.label}
              {place.address ? `, ${place.address}` : ''}
            </p>
            {place.sharedFrom?.name && <p className="mp-meta">Shared by @{place.sharedFrom.name}</p>}
            {place.note ? <p className="mp-note">{place.note}</p> : null}
            <StarRating name={place.name} value={place.myRating ?? null} onRate={rate} />
            <p className="mp-meta">{visitLine(place)}</p>
            <div className="mp-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={checkIn} disabled={busy} aria-label={`Check in at ${place.name}, privately`}>
                Check in
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={addToTrip} aria-label={`Add ${place.name} to your itinerary`}>
                Add to trip
              </button>
              <DirectionsButton place={place} name={place.name} lat={place.lat} lng={place.lng} className="btn btn-ghost btn-sm">
                Directions
              </DirectionsButton>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onShare(place)} aria-label={`Share ${place.name} with a friend`}>
                Share
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setEditing({ name: place.name, kind: place.kind || 'other', note: place.note || '' })}
                aria-label={`Edit ${place.name}`}
              >
                Edit
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={remove} aria-label={`Delete ${place.name}`}>
                Delete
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
// gem). Reached from Itinerary's Favorites, a pin on the Map, and a shared
// place's notification.
export default function MyPlaces() {
  const { user } = useAuth();
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const { uid, places, ready, error } = usePrivatePlaces();
  const [sharing, setSharing] = useState(null); // the place being shared
  const incoming = location.state?.sharedNotice || null;
  const focusId = location.state?.focusId || null;

  useEffect(() => {
    if (!focusId || !ready) return;
    document.getElementById(`mp-${focusId}`)?.scrollIntoView?.({ block: 'center' });
  }, [focusId, ready]);

  const clearIncoming = () => navigate(location.pathname, { replace: true, state: null });

  const shareTo = async ({ uid: toUid, name }) => {
    const place = sharing;
    try {
      const username = await myUsername(uid);
      await sharePrivatePlace({ toUid, place, username });
      setSharing(null);
      toast?.show(`Shared ${place.name} with ${name ? `@${name}` : 'your friend'}.`, { tone: 'success' });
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
        Your hotel, a restaurant, a hidden gem. They show on your map and can go on your trips, but never on anyone else's, in search, or on a leaderboard.
      </p>

      {incoming && <SharedPlaceCard uid={uid} notice={incoming} onDone={clearIncoming} />}

      <AddPlaceForm uid={uid} />

      <h2 className="mp-section">Your places</h2>
      {error && <p className="mp-error">{friendlyError(error, "Couldn't load your places.")}</p>}
      {!ready && <p className="screen-subtitle">Loading…</p>}
      {ready && !error && places.length === 0 && <p className="screen-subtitle">Nothing here yet. Add your first place above.</p>}
      {places.map((p) => (
        <PlaceRow key={p.id} uid={uid} place={p} focused={p.id === focusId} onShare={setSharing} />
      ))}

      {sharing && (
        <AddMemberSheet
          title={`Share ${sharing.name}`}
          alreadyText="You can't share with them."
          onPick={shareTo}
          onClose={() => setSharing(null)}
        />
      )}
    </div>
  );
}
