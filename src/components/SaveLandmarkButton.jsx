import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTrip } from '../lib/TripContext';
import { useAuth } from '../lib/AuthContext';
import { useToast } from '../lib/ToastContext';
import { useFavorites } from '../lib/FavoritesContext';
import { FAVORITE_NOTE_MAX } from '../lib/favorites';
import { getRegion } from '../data/regions';
import GlassSheet from './GlassSheet';
import { useReopenKey } from '../lib/glassMotion';
import { addGroupPlace, listMyGroupTrips, removeGroupPlace, toggleGroupLandmark } from '../lib/groupTrips';
import { claimGroupItineraryBonus } from '../lib/itineraryBonus';
import { allTripLabels } from '../lib/tripNames';
import IconSwap from './IconSwap';
import '../styles/motion-respond.css';

// The bookmark, outlined until the place is saved, then filled.
export function BookmarkIcon({ filled = false, size = 20 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path
        d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4.6L5.5 20.5v-16a1 1 0 0 1 1-1z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Instagram-style save. Tapping the bookmark slides up a sheet with two tabs:
// an itinerary (any you have, this city's first) or Favorites (anywhere in the
// world, with a note of your own, listed in Itinerary > Favorites). The bookmark is filled once the place is a favorite (or was saved
// for later before that list was replaced by favorites).
// withLabel: "Save" or "Saved" beside the bookmark (a place's page, where it
// sits in a row of labeled actions).
export default function SaveLandmarkButton({ landmark, regionId, className = 'share-icon-btn', withLabel = false }) {
  const { isSavedForLater } = useTrip();
  const { isFavorite, isPending } = useFavorites();
  const [open, setOpen] = useState(false);
  // A tap while the sheet is still sliding out opens a fresh one.
  const [sheetKey, reopen] = useReopenKey();
  const saved = isFavorite(regionId, landmark.id) || isSavedForLater(regionId, landmark.id);
  // A favorite save or remove still on its way: the fill shows at once, dimmed.
  const pending = isPending(regionId, landmark.id);
  // Never "Saved" to a screen reader before the server has it.
  const favOn = isFavorite(regionId, landmark.id);
  const label = pending
    ? favOn
      ? `Saving ${landmark.name} to your favorites…`
      : `Removing ${landmark.name} from your favorites…`
    : saved
      ? `Saved. Change how ${landmark.name} is saved`
      : `Save ${landmark.name}`;

  const onClick = (e) => {
    e?.stopPropagation?.();
    setOpen(true);
    reopen();
  };

  return (
    <>
      <button
        type="button"
        className={`${className} ${saved ? 'is-saved' : ''}`}
        data-pending={pending || undefined}
        onClick={onClick}
        aria-haspopup="dialog"
        aria-label={label}
        title={pending ? 'Saving…' : saved ? 'Saved' : 'Save'}
      >
        <IconSwap
          decorative
          state={saved ? 'filled' : 'outline'}
          icons={{ outline: <BookmarkIcon size={withLabel ? 18 : 20} />, filled: <BookmarkIcon filled size={withLabel ? 18 : 20} /> }}
        />
        {withLabel && <span aria-hidden="true">{saved ? ' Saved' : ' Save'}</span>}
      </button>
      {open && <SaveSheet key={sheetKey} landmark={landmark} regionId={regionId} onClose={() => setOpen(false)} />}
    </>
  );
}

// A landmark going on another city's itinerary rides along as a place
// (like a Mapr find), carrying its home city and id so the stop still opens
// its page for check-in and rating.
export function landmarkAsPlace(landmark, regionId) {
  return {
    id: `lm:${regionId}:${landmark.id}`,
    name: landmark.name,
    address: landmark.address || '',
    lat: landmark.lat,
    lng: landmark.lng,
    url: '',
    fromRegion: regionId,
    landmarkId: landmark.id,
  };
}

function SaveSheet({ landmark, regionId, onClose }) {
  const { isSavedForLater, unsaveForLater } = useTrip();
  const { isFavorite } = useFavorites();
  const onLater = isSavedForLater(regionId, landmark.id);
  // Two ways to save, as two tabs: an itinerary, or your Favorites.
  const [tab, setTab] = useState('itinerary');
  const tabs = (
    <div className="tabs save-sheet-tabs" role="tablist" aria-label="How to save">
      {[
        { id: 'itinerary', label: '\u{1F5FA}\u{FE0F} Itinerary' },
        {
          id: 'favorites',
          label: (
            <>
              <IconSwap
                state={isFavorite(regionId, landmark.id) ? 'on' : 'off'}
                icons={{ off: '\u{2B50}', on: '\u{2705}' }}
              />{' '}
              Favorites
            </>
          ),
        },
      ].map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={tab === t.id}
          className={`tab-btn ${tab === t.id ? 'active' : ''}`}
          onClick={() => setTab(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
  return (
    <ItinerarySheet
      landmark={landmark}
      regionId={regionId}
      onClose={onClose}
      head={
        <>
          <BookmarkIcon filled size={22} />
          <div>
            <strong>Save</strong>
            <div className="save-sheet-sub">{landmark.name}</div>
          </div>
        </>
      }
      before={tabs}
      replaceList={tab === 'favorites' ? <FavoriteSection landmark={landmark} regionId={regionId} /> : null}
      label="Add it to an itinerary"
      secondary={
        onLater ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => unsaveForLater(regionId, landmark.id)}>
            Remove from Save for later
          </button>
        ) : (
          <span />
        )
      }
    />
  );
}

// Favorites: one tap to keep the place, then a note of your own ("great
// pizza, ask for the garlic knots") that shows under it on its page and in
// Itinerary > Favorites.
function FavoriteSection({ landmark, regionId }) {
  const { signedIn, isFavorite, isPending, getFavorite, add, remove, setNote } = useFavorites();
  const toast = useToast();
  // Optimistic (FavoritesContext): the row flips the moment it's tapped and
  // its mark stays dimmed until the save lands. It stays tappable, so a
  // second tap simply changes it back.
  const on = isFavorite(regionId, landmark.id);
  const pending = isPending(regionId, landmark.id);
  const saved = getFavorite(regionId, landmark.id);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  // The latest state and saves, for a failure toast's Try again.
  const latestRef = useRef(null);
  const note = draft ?? saved?.note ?? '';
  const dirty = on && draft !== null && draft !== (saved?.note || '');

  const toggle = async () => {
    const wasOn = on;
    // The note as it was, so Undo on a remove puts it back with the place.
    const keptNote = saved?.note || '';
    try {
      if (wasOn) {
        await remove(regionId, landmark.id);
        // After it lands, as before: a refused remove keeps a typed note.
        setDraft(null);
      } else {
        await add({ region: regionId, id: landmark.id, name: landmark.name, lat: landmark.lat, lng: landmark.lng, note: draft || '' });
      }
      // Save and remove both say so, with Undo (the app's toast). Undo is
      // the opposite write, through the same optimistic list, so every
      // screen and device that reads users/{uid}/favorites follows it.
      toast?.show(wasOn ? `Removed ${landmark.name} from Favorites.` : `Saved ${landmark.name} to Favorites.`, {
        tone: 'info',
        actionLabel: 'Undo',
        onAction: () =>
          (wasOn
            ? add({ region: regionId, id: landmark.id, name: landmark.name, lat: landmark.lat, lng: landmark.lng, note: keptNote })
            : remove(regionId, landmark.id)
          ).catch(() => toast?.show(`Couldn't undo that for ${landmark.name}.`)),
      });
    } catch {
      // Rolled back already (the overlay dropped): it reads as the server has it.
      toast?.show(`Couldn't ${wasOn ? 'remove' : 'save'} ${landmark.name}.`, {
        actionLabel: 'Try again',
        // Only if it's still as it was: it re-sends the same save or remove.
        onAction: () => latestRef.current?.on === wasOn && latestRef.current.toggle(),
      });
    }
  };
  const saveNote = async () => {
    setBusy(true);
    try {
      await setNote(regionId, landmark.id, note);
      setDraft(null);
      toast?.show('Note saved.', { tone: 'success', durationMs: 2000 });
    } catch {
      toast?.show("Couldn't save your note.", { actionLabel: 'Try again', onAction: () => latestRef.current?.saveNote() });
    } finally {
      setBusy(false);
    }
  };
  latestRef.current = { on, toggle, saveNote };

  if (!signedIn) {
    return (
      <div className="save-sheet-fav">
        <p className="screen-subtitle" style={{ margin: '12px 0 0' }}>
          <Link to="/profile">Sign in</Link> to keep favorites with your own notes.
        </p>
      </div>
    );
  }
  return (
    <div className="save-sheet-fav">
      <button type="button" className={`save-sheet-row ${on ? 'on' : ''}`} data-pending={pending || undefined} disabled={busy} onClick={toggle}>
        <span>
          {'\u{2B50}'} {on ? 'In your Favorites' : 'Add to Favorites'}
          {pending && <span className="visually-hidden"> (saving)</span>}
          <span className="save-sheet-row-sub">Find it again anywhere, with a note</span>
        </span>
        <span className="save-sheet-mark">
          <IconSwap state={on ? 'on' : 'off'} icons={{ off: '+', on: '\u{2713}' }} />
        </span>
      </button>
      <textarea
        className="rating-comment save-sheet-note"
        aria-label={`Your note about ${landmark.name}`}
        placeholder="Add a note, like “Great pizza, ask for the garlic knots”"
        rows={3}
        maxLength={FAVORITE_NOTE_MAX}
        value={note}
        onChange={(e) => setDraft(e.target.value)}
      />
      {dirty && (
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={saveNote}>
          Save note
        </button>
      )}
      {!on && draft && <p className="screen-subtitle" style={{ margin: '4px 0 0' }}>Tap Add to Favorites above to keep this note.</p>}
    </div>
  );
}

// Every itinerary you have, solo or group, in any city: this city's first
// (or "Start a <city> itinerary" when you have none), then the rest. A
// landmark joins its own city's list as a stop and any other as a place.
export function ItinerarySheet({ landmark, regionId, onClose, head, before = null, replaceList = null, label = 'Add it to an itinerary', secondary = <span /> }) {
  const { trip, addLandmark, removeLandmark, addPlace, removePlace, itineraryName, regionsWithItineraries } = useTrip();
  const { user } = useAuth();
  const toast = useToast();
  const city = getRegion(regionId);
  const place = landmarkAsPlace(landmark, regionId);
  const [groups, setGroups] = useState(null);
  // The latest groups and toggle, for a failure toast's Try again.
  const latestRef = useRef(null);

  useEffect(() => {
    if (!user?.uid) return undefined;
    let live = true;
    listMyGroupTrips(user.uid)
      .then((all) => live && setGroups(all))
      .catch(() => live && setGroups([]));
    return () => {
      live = false;
    };
  }, [user?.uid]);

  const soloOn = (rid) =>
    rid === regionId
      ? (trip.byRegion?.[rid] || []).includes(landmark.id)
      : (trip.placesByRegion?.[rid] || []).some((p) => p.id === place.id);
  const toggleSolo = (rid) => {
    if (rid === regionId) (soloOn(rid) ? removeLandmark : addLandmark)(landmark.id, rid);
    else if (soloOn(rid)) removePlace(rid, place.id);
    else addPlace(rid, place);
  };
  const otherRegions = regionsWithItineraries().filter((rid) => rid !== regionId && getRegion(rid));
  const hasHere = regionsWithItineraries().includes(regionId);

  const groupOn = (g) =>
    g.regionId === regionId ? (g.landmarkIds || []).includes(landmark.id) : (g.places || []).some((p) => p.id === place.id);
  const toggleGroup = async (g) => {
    const add = !groupOn(g);
    const sameCity = g.regionId === regionId;
    setGroups((cur) =>
      cur.map((x) => {
        if (x.id !== g.id) return x;
        if (sameCity)
          return { ...x, landmarkIds: add ? [...(x.landmarkIds || []), landmark.id] : (x.landmarkIds || []).filter((id) => id !== landmark.id) };
        return { ...x, places: add ? [...(x.places || []), place] : (x.places || []).filter((p) => p.id !== place.id) };
      })
    );
    try {
      if (sameCity) {
        await toggleGroupLandmark(g, landmark.id, add);
        // The group itinerary points once a friend has joined and it has 2
        // or more stops (lib/itineraryBonus.js; the server judges it).
        if (add) claimGroupItineraryBonus({ uid: user?.uid, trip: g, landmarkIds: [...(g.landmarkIds || []), landmark.id] });
      } else if (add) await addGroupPlace(g, place);
      else await removeGroupPlace(g, place.id);
    } catch {
      setGroups((cur) => cur.map((x) => (x.id === g.id ? g : x)));
      toast?.show(`Couldn't update ${groupLabel(g)}.`, {
        actionLabel: 'Try again',
        // Only if that trip is still as it was: it re-sends the same change.
        onAction: () => {
          const cur = latestRef.current?.groups?.find((x) => x.id === g.id);
          if (cur && groupOn(cur) === !add) latestRef.current.toggleGroup(cur);
        },
      });
    }
  };
  latestRef.current = { groups, toggleGroup };
  const sortedGroups = [...(groups || [])].sort((a, b) => (b.regionId === regionId) - (a.regionId === regionId));

  const row = (key, text, sub, on, onClick) => (
    <button key={key} type="button" className={`save-sheet-row ${on ? 'on' : ''}`} onClick={onClick}>
      <span>
        {text}
        {sub && <span className="save-sheet-row-sub">{sub}</span>}
      </span>
      <span className="save-sheet-mark">
        <IconSwap state={on ? 'on' : 'off'} icons={{ off: '+', on: '\u{2713}' }} />
      </span>
    </button>
  );
  // Every trip's name as the Itinerary shows it (lib/tripNames.js), over
  // all your solo and group trips.
  const labels = allTripLabels(regionsWithItineraries(), itineraryName, groups || []);
  const soloLabel = (rid) => labels.get(`s:${rid}`) || itineraryName(rid);
  const groupLabel = (g) => labels.get(`g:${g.id}`) || g.name;
  const cityName = (rid) => getRegion(rid)?.name || '';
  const subFor = (rid, name) => (cityName(rid) && cityName(rid) !== name ? cityName(rid) : null);

  return (
    // Glass sheet: Done, the backdrop, Escape or a swipe down slide it away
    // before onClose; a pull up past the top rubber-bands.
    <GlassSheet onClose={onClose} backdropClassName="save-sheet-backdrop" className="save-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={label}>
      {(dismiss) => (
        <>
          {head && <div className="save-sheet-head">{head}</div>}
          {before}
          {replaceList}
          {!replaceList && <p className="save-sheet-label">{label}</p>}
          {!replaceList && <div className="save-sheet-list">
            {/* A pin far from every curated city has no city itinerary to start. */}
            {(city || hasHere) &&
              row(
                'solo-here',
                hasHere ? soloLabel(regionId) : `Start a ${city?.name || 'new'} itinerary`,
                hasHere ? subFor(regionId, soloLabel(regionId)) : null,
                soloOn(regionId),
                () => toggleSolo(regionId)
              )}
            {sortedGroups
              .filter((g) => g.regionId === regionId)
              .map((g) => row(g.id, `\u{1F465} ${groupLabel(g)}`, subFor(g.regionId, groupLabel(g)), groupOn(g), () => toggleGroup(g)))}
            {otherRegions.map((rid) =>
              row(`solo-${rid}`, soloLabel(rid), subFor(rid, soloLabel(rid)), soloOn(rid), () => toggleSolo(rid))
            )}
            {sortedGroups
              .filter((g) => g.regionId !== regionId)
              .map((g) => row(g.id, `\u{1F465} ${groupLabel(g)}`, subFor(g.regionId, groupLabel(g)), groupOn(g), () => toggleGroup(g)))}
          </div>}
          <div className="save-sheet-actions">
            {secondary}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => dismiss()}>
              Done
            </button>
          </div>
        </>
      )}
    </GlassSheet>
  );
}
