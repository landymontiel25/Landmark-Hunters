import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useGeo } from '../lib/GeoContext';
import { useToast } from '../lib/ToastContext';
import { friendlyError } from '../lib/friendlyError';
import { geocodeLocation, streetAddress } from '../lib/geocode';
import { pickPhoto } from '../lib/imageUtils';
import { REGIONS } from '../data/regions';
import {
  PRIVATE_PLACE_KINDS,
  PRIVATE_NAME_MAX,
  PRIVATE_NOTE_MAX,
  PRIVATE_DESCRIPTION_MAX,
  PRIVATE_ADDRESS_MAX,
  PIN_NEEDED_MESSAGE,
  addPrivatePlaceAtPin,
  updatePrivatePlace,
  movePrivatePlace,
  uploadPrivatePlacePhoto,
  removePrivatePlacePhoto,
  changedFields,
} from '../lib/privatePlaces';
import '../screens/MyPlaces.css';
import './PrivatePlaceForm.css';

// Leaflet loads only when a form with a map opens (never with the list).
const PrivatePinMap = lazy(() => import('./PrivatePinMap'));

const errText = (e, fallback) => e?.userMessage || friendlyError(e, fallback);
const isPoint = (p) => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng);

// The category chips (My Places' kinds): a radio group, the chosen one with
// a heavier ring and weight, not color alone.
export function KindPicker({ value, onChange, idPrefix }) {
  return (
    <div className="mp-kinds" role="radiogroup" aria-label="Category">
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

// One private place, made or changed (2027-01-01): name (your own words),
// description, photo, category, the exact pin on a small map (drag it or
// tap the map; Use my location; or find an address) and your own note.
//
// mode 'create': saved with addPrivatePlaceAtPin (source 'pin'), which
// folds a place with the same name right there into the one you have
// ("Updated your existing place"). `initialPin` is the spot the Map handed
// over (a long press or a placed pin); without one, nothing saves until you
// put the pin somewhere yourself, so a made-up point never does.
// mode 'edit': your own doc (`place`); the pin moves with movePrivatePlace.
//
// A private place pays no points and is never a public landmark: nothing
// here writes custom_landmarks or checkins.
// onSaved({ id, name, updated, values? }) after the save and its toast
// (values: the name, kind and point an edit saved).
export default function PrivatePlaceForm({ uid, mode = 'create', place = null, initialPin = null, existing, onSaved, onCancel, idPrefix = 'ppf' }) {
  const toast = useToast();
  const { coords, refresh, refreshing } = useGeo();
  const editing = mode === 'edit' && !!place;
  const startPin = editing ? { lat: place.lat, lng: place.lng } : isPoint(initialPin) ? { lat: initialPin.lat, lng: initialPin.lng } : null;

  const [name, setName] = useState(editing ? place.name || '' : '');
  const [description, setDescription] = useState(editing ? place.description || '' : '');
  const [kind, setKind] = useState(editing ? place.kind || 'other' : 'other');
  const [note, setNote] = useState(editing ? place.note || '' : '');
  // pin: where the place is. null until one was chosen (create with no spot
  // from the Map); `view` is only where the small map looks meanwhile.
  const [pin, setPin] = useState(startPin);
  const [address, setAddress] = useState(editing ? place.address || '' : '');
  const [query, setQuery] = useState('');
  const [finding, setFinding] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [dropPhoto, setDropPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const submitting = useRef(false);
  useEffect(() => () => preview && URL.revokeObjectURL?.(preview), [preview]);

  const view = pin || (isPoint(coords) ? { lat: coords.lat, lng: coords.lng } : REGIONS[0].center);

  // Every move is numbered, so an address label for a spot you've since
  // moved away from is dropped.
  const moves = useRef(0);
  const movePin = (p, label = null) => {
    moves.current += 1;
    const n = moves.current;
    setPin({ lat: p.lat, lng: p.lng });
    setError(null);
    if (label != null) {
      setAddress(label);
      return;
    }
    setAddress('');
    Promise.resolve(streetAddress(p.lat, p.lng))
      .then((l) => n === moves.current && l && setAddress(String(l).slice(0, PRIVATE_ADDRESS_MAX)))
      .catch(() => {});
  };

  const useMyLocation = () => {
    if (isPoint(coords)) movePin(coords);
    else refresh?.();
  };

  const findAddress = async () => {
    const q = query.trim();
    if (!q || finding) return;
    setFinding(true);
    setError(null);
    try {
      const p = await geocodeLocation(q);
      if (!isPoint(p)) setError("We couldn't find that address on the map. Check it, or place the pin yourself.");
      else movePin(p, q.slice(0, PRIVATE_ADDRESS_MAX));
    } catch {
      setError("We couldn't look up that address. Check your connection, or place the pin yourself.");
    } finally {
      setFinding(false);
    }
  };

  const choosePhoto = async () => {
    try {
      const f = await pickPhoto();
      if (!f) return;
      setPhotoFile(f);
      setDropPhoto(false);
      setPreview(URL.createObjectURL ? URL.createObjectURL(f) : null);
    } catch (e) {
      setError(errText(e, "Couldn't open your photos."));
    }
  };
  const clearPhoto = () => {
    setPhotoFile(null);
    setPreview(null);
    if (editing && place.photoURL) setDropPhoto(true);
  };
  const shownPhoto = preview || (editing && !dropPhoto ? place.photoURL : null);

  const pinMoved = editing && pin && (pin.lat !== place.lat || pin.lng !== place.lng);

  const save = async (e) => {
    e?.preventDefault();
    if (busy || submitting.current) return;
    if (!name.trim()) return;
    if (!pin) {
      setError(PIN_NEEDED_MESSAGE);
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError(null);
    const clean = name.trim();
    try {
      if (editing) {
        // On a saved copy, what you change is yours: "Update my copy" leaves it.
        const isCopy = !!place.sharedFrom || place.source === 'shared';
        const localEdits = isCopy ? changedFields(place, { name, description, kind, note, lat: pin.lat, lng: pin.lng }) : [];
        await updatePrivatePlace(uid, place.id, { name, description, kind, note, ...(localEdits.length ? { localEdits } : {}) });
        if (pinMoved) await movePrivatePlace(uid, place.id, { lat: pin.lat, lng: pin.lng, address });
        let photoOk = true;
        let photoChanged = false;
        if (photoFile) photoOk = photoChanged = await uploadPrivatePlacePhoto(uid, place, photoFile).then(() => true, (err) => photoFailed(err));
        else if (dropPhoto && place.photoURL) {
          await removePrivatePlacePhoto(uid, place);
          photoChanged = true;
        }
        // Your photo on a copy counts as your edit only once it's really changed.
        if (isCopy && photoChanged) await updatePrivatePlace(uid, place.id, { localEdits: ['photo'] });
        if (photoOk) toast?.show(`Saved your changes to ${clean}.`, { tone: 'success' });
        onSaved?.({ id: place.id, name: clean, updated: true, values: { name: clean, kind, lat: pin.lat, lng: pin.lng } });
        return;
      }
      const rows = Array.isArray(existing) ? existing : null;
      const id = await addPrivatePlaceAtPin(uid, { name, lat: pin.lat, lng: pin.lng, address, kind, note, description }, rows ? { existing: rows } : undefined);
      const before = rows?.find((p) => p.id === id) || null;
      let photoOk = true;
      if (photoFile) photoOk = await uploadPrivatePlacePhoto(uid, before || { id, photoPath: null }, photoFile).then(() => true, (err) => photoFailed(err));
      if (photoOk) {
        toast?.show(before ? `Updated your existing place, ${before.name || clean}.` : `Saved ${clean} to My Places. Only you can see it.`, { tone: 'success' });
      }
      onSaved?.({ id, name: clean, updated: !!before });
    } catch (err) {
      // Everything you entered stays on the form.
      setError(errText(err, "Couldn't save that place. Try again."));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  // The place saved; only its photo didn't. Said once, and the place stays.
  const photoFailed = (err) => {
    toast?.show(`Saved ${name.trim()}, but not its photo. ${errText(err, 'Try adding it again.')}`, { tone: 'info' });
    return false;
  };

  return (
    <form className="ppf" onSubmit={save} aria-label={editing ? `Edit ${place.name}` : 'Add a private place'}>
      <label className="mp-field">
        <span className="mp-field-label">Name</span>
        <input
          type="text"
          name="ppf-name"
          value={name}
          maxLength={PRIVATE_NAME_MAX}
          placeholder="Call it whatever you like"
          autoComplete="off"
          autoCapitalize="words"
          onChange={(e) => setName(e.target.value)}
        />
      </label>

      <div className="mp-field">
        <span className="mp-field-label" id={`${idPrefix}-pin-label`}>
          Location
        </span>
        <p className="mp-meta ppf-hint">{pin ? 'Drag the pin, or tap the map, to put it exactly where the place is.' : 'Tap the map to place the pin, use your location, or find an address.'}</p>
        <Suspense fallback={<div className="ppf-map" aria-hidden="true" />}>
          <PrivatePinMap pin={pin} center={view} onMove={(p) => movePin(p)} label={pin ? 'Pin location. Drag the pin or tap to move it.' : 'Map. Tap to place the pin.'} />
        </Suspense>
        <p className="mp-meta" aria-live="polite">
          {pin ? (address ? `Pin at ${address}` : 'Pin placed') : 'No pin yet'}
        </p>
        <div className="mp-actions ppf-pin-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={useMyLocation} disabled={!coords && refreshing}>
            {!coords && refreshing ? 'Locating…' : 'Use my location'}
          </button>
        </div>
        <div className="ppf-find">
          <input
            type="text"
            name="ppf-address"
            aria-label="Find an address"
            value={query}
            maxLength={PRIVATE_ADDRESS_MAX}
            placeholder="Or find an address"
            autoComplete="street-address"
            enterKeyHint="search"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                findAddress();
              }
            }}
          />
          <button type="button" className="btn btn-ghost btn-sm" onClick={findAddress} disabled={!query.trim() || finding}>
            {finding ? 'Finding…' : 'Find'}
          </button>
        </div>
      </div>

      <div className="mp-field">
        <span className="mp-field-label">Category</span>
        <KindPicker value={kind} onChange={setKind} idPrefix={`${idPrefix}-kind`} />
      </div>

      <label className="mp-field">
        <span className="mp-field-label">Description (optional)</span>
        <textarea name="ppf-description" rows={3} maxLength={PRIVATE_DESCRIPTION_MAX} value={description} onChange={(e) => setDescription(e.target.value)} />
      </label>

      <div className="mp-field">
        <span className="mp-field-label">Photo (optional)</span>
        {shownPhoto ? (
          <div className="ppf-photo">
            <img src={shownPhoto} alt={`Photo of ${name.trim() || 'this place'}`} />
            <div className="mp-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={choosePhoto}>
                Change photo
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearPhoto}>
                Remove photo
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm ppf-add-photo" onClick={choosePhoto}>
            Add a photo
          </button>
        )}
      </div>

      <label className="mp-field">
        <span className="mp-field-label">Personal notes (optional)</span>
        <textarea name="ppf-note" rows={2} maxLength={PRIVATE_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>

      {error && (
        <p className="mp-error" role="alert">
          {error}
        </p>
      )}
      <div className="mp-actions">
        <button type="submit" className="btn btn-primary btn-block" disabled={busy || !name.trim() || !pin} aria-busy={busy}>
          {busy ? 'Saving…' : editing ? 'Save changes' : 'Save to My Places'}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-ghost btn-block" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
