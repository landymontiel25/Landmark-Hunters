import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { migrateInterests, canonicalLandmarkId, canonicalRegionId, getRegion } from '../data/regions';
import { nearestRegionId } from './geo';
import { TRIP_NAMES_VERSION, autoTripNameFor, migrateItineraryNames } from './tripNames';
import { saveTripSnapshots } from './tripSnapshot';

const STORAGE_KEY = 'landmarkhunters.trip.v1';

const DEFAULT_TRIP = {
  startingLocation: '',
  startingCoords: null,
  // Where startingLocation came from: 'entered' (typed or picked), 'gps'
  // ("Use My Current Location") or 'home' (filled in from your saved home).
  // Only an entered start is a numbered stop on an itinerary
  // (lib/orderedStops.js startSource). Older saves have none.
  startingSource: null,
  // { [regionId]: { name, lat, lng } | null } -- the start a trip planner
  // trip was built from, for that city's itinerary only (saveTripToItinerary
  // in lib/planBuilder.js). null: the trip was planned with no start, so
  // the shared start above isn't used there either, until you pick one
  // in that city (updateTrip).
  startsByRegion: {},
  activeRegion: null, // city currently being browsed (Setup / Landmarks context)
  // True once you've picked a city on Landmarks yourself -- from then on GPS
  // no longer overrides activeRegion when you come back to that screen.
  activeRegionPicked: false,
  // Visited/Unvisited tab selection on Choose Landmarks -- persisted so it
  // survives navigating into a landmark's Info page and back (that screen
  // unmounts Choose Landmarks, which would otherwise reset local state).
  visitFilter: [],
  interests: [],
  customInterests: [],
  // { [customInterestText]: string[] of "regionId/landmarkId" } — which landmarks
  // the AI decided fit a free-text interest like "nightlife" or "racing", since
  // those don't map to any of the built-in categories on their own.
  customInterestMatches: {},
  // { [customInterestText]: emoji } -- one emoji the AI picked to represent
  // that free-text interest (e.g. "racing" -> a race car), chosen alongside
  // its landmark matches so the chip shows something more specific than a
  // generic sparkle.
  customInterestEmoji: {},
  // "My Preferences" on Profile -- your usual picks, saved once so Setup can
  // fill interests/customInterests in with one tap instead of re-choosing
  // them on every trip. Independent of the live trip.interests below.
  savedInterests: [],
  savedCustomInterests: [],
  // Custom preference chips you've turned off without deleting -- "Use My
  // Preferences" skips these, same as an unchecked built-in category, but
  // the chip stays put so you can turn it back on later.
  deselectedCustomInterests: [],
  byRegion: {}, // { [regionId]: string[] of landmark ids } — one itinerary per city
  // { [regionId]: string } -- a name you gave that city's itinerary
  // ("Villanova Visit Weekend"); falls back to its automatic name, the
  // city's name (lib/tripNames.js). An automatic name is only stored for an
  // empty itinerary, which exists by its name alone.
  itineraryNames: {},
  // Which trip-name rule itineraryNames was last migrated to
  // (lib/tripNames.js): the move to city names runs once, so a name you
  // give a trip later, even "Park City Trip", stays. New saves start on it.
  namesV: TRIP_NAMES_VERSION,
  // { [regionId]: place[] } -- real places Mapr found on the web (not in the
  // catalog) that you added to that city's itinerary:
  // { id, name, address, lat, lng, url }
  placesByRegion: {},
  // { [regionId | `group:<id>`]: 'past' | 'current' } -- a manual "Move to
  // Past" / "Move back to Current" (see src/lib/itineraryStatus.js).
  itineraryStatus: {},
  // The bookmark's "Save for later" list, across every city:
  // [{ regionId, id, name }], newest first. Shown as its own card on Itinerary.
  savedForLater: [],
};

function loadTrip() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_TRIP;
    const parsed = JSON.parse(raw);
    const t = { ...DEFAULT_TRIP, ...parsed };
    // Migrate the old single-city model (region + selectedLandmarkIds) → byRegion map.
    if (!parsed.byRegion) {
      t.byRegion = parsed.region && parsed.selectedLandmarkIds?.length
        ? { [parsed.region]: parsed.selectedLandmarkIds }
        : {};
      t.activeRegion = parsed.region ?? null;
    }
    // Itineraries saved under a region that was folded into another (Coral
    // Gables and Key Biscayne into Miami) move to the new region and merge
    // with whatever it already had.
    const mergeRegions = (obj, join) => {
      const out = {};
      for (const [region, value] of Object.entries(obj || {})) {
        const key = canonicalRegionId(region);
        out[key] = key in out ? join(out[key], value) : value;
      }
      return out;
    };
    t.byRegion = Object.fromEntries(
      Object.entries(
        mergeRegions(t.byRegion, (a, b) => (Array.isArray(a) && Array.isArray(b) ? [...a, ...b] : a))
      ).map(([region, ids]) => [
        region,
        // Deduped: a list saved with both a renamed landmark's old id and its
        // new one would otherwise show that stop twice.
        Array.isArray(ids) ? [...new Set(ids.map((id) => canonicalLandmarkId(id, region)))] : ids,
      ])
    );
    t.placesByRegion = mergeRegions(t.placesByRegion, (a, b) => (Array.isArray(a) && Array.isArray(b) ? [...a, ...b] : a));
    const names = parsed.itineraryNames && typeof parsed.itineraryNames === 'object' && !Array.isArray(parsed.itineraryNames) ? parsed.itineraryNames : {};
    t.itineraryNames = mergeRegions(
      Object.fromEntries(Object.entries(names).filter(([, n]) => typeof n === 'string' && n.trim())),
      (a) => a
    );
    // Once, for a save from before city names (no namesV): names the app
    // made ("Your First Trip · Park City", "Park City trip") go, so they
    // show the city's name; your own renames stay.
    if (!(Number(parsed.namesV) >= TRIP_NAMES_VERSION)) {
      t.itineraryNames = migrateItineraryNames(
        t.itineraryNames,
        (r) => t.byRegion[r]?.length > 0 || t.placesByRegion[r]?.length > 0
      );
    }
    t.namesV = TRIP_NAMES_VERSION;
    t.itineraryStatus = mergeRegions(t.itineraryStatus, (a) => a);
    t.startsByRegion = mergeRegions(t.startsByRegion, (a) => a);
    t.savedForLater = (Array.isArray(t.savedForLater) ? t.savedForLater : [])
      .filter((s) => s && s.regionId && s.id)
      .map((s) => ({ ...s, regionId: canonicalRegionId(s.regionId), id: canonicalLandmarkId(s.id, canonicalRegionId(s.regionId)) }));
    if (t.activeRegion) t.activeRegion = canonicalRegionId(t.activeRegion);
    // Retired interest ids (e.g. the old "food-local-life") become their
    // replacements, so a saved preference keeps filtering after a split.
    t.interests = migrateInterests(t.interests);
    t.savedInterests = migrateInterests(t.savedInterests);
    return t;
  } catch {
    return DEFAULT_TRIP;
  }
}

const TripContext = createContext(null);

export function TripProvider({ children }) {
  const [trip, setTrip] = useState(loadTrip);
  // Which city the Map should frame — set only when you actively view a city
  // this session (list / detail / itinerary). Deliberately NOT persisted, so a
  // fresh app launch falls back to your GPS location instead of the last city.
  const [mapFocus, setMapFocusRegion] = useState(null);
  // One-shot "fly to this exact landmark" request from a detail page — {lat,lng}.
  const [mapFocusPoint, setMapFocusPoint] = useState(null);
  // Every stop of the itinerary you're looking at ({lat,lng}[]), so opening
  // the Map from it frames all of them. Framing a plain city clears it.
  const [mapFocusStops, setMapFocusStops] = useState(null);
  const setMapFocus = useCallback((regionId) => {
    setMapFocusRegion(regionId);
    setMapFocusStops(null);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trip));
    } catch {
      /* private mode / storage full: the trip still works for this session */
    }
    // A readable copy of every city's stops for airplane mode
    // (tripSnapshot.js). Only online: offline nothing new can load, and the
    // copy keeps what was last known.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    try {
      saveTripSnapshots(trip, (r) => {
        const ids = new Set(trip.byRegion?.[r] || []);
        const catalog = (getRegion(r)?.landmarks || []).filter((l) => ids.has(l.id));
        const places = (trip.placesByRegion?.[r] || []).map((p) => ({ ...p, external: true }));
        return [...catalog, ...places];
      });
    } catch {
      /* the copy is a convenience: it never breaks the trip */
    }
  }, [trip]);

  // A start you pick (startingSource 'entered' with a point: picked from
  // the suggestions, or a typed address once it's found) is newer than what
  // a planned trip saved in startsByRegion for the city it's in (owner,
  // 2026-12-15): that city's entry goes, whether it was a start or null
  // (planned with none), so the start you just picked is its stop 1. The
  // city is the one the patch makes active, else the one nearest the point.
  // Every other city's entry stays, and typing alone (no point yet) clears
  // nothing.
  const updateTrip = (patch) =>
    setTrip((t) => {
      const next = { ...t, ...patch };
      const at = patch.startingCoords;
      const picked = next.startingSource === 'entered' && Number.isFinite(at?.lat) && Number.isFinite(at?.lng);
      if (!picked || !t.startsByRegion || 'startsByRegion' in patch) return next;
      const rid = patch.activeRegion || nearestRegionId(at.lat, at.lng);
      if (!rid || !Object.prototype.hasOwnProperty.call(t.startsByRegion, rid)) return next;
      const startsByRegion = { ...t.startsByRegion };
      delete startsByRegion[rid];
      return { ...next, startsByRegion };
    });

  // Records which landmarks the AI matched to a custom interest, once classified.
  const setCustomInterestMatches = (text, ids) =>
    setTrip((t) => ({ ...t, customInterestMatches: { ...t.customInterestMatches, [text]: ids } }));

  const setCustomInterestEmoji = (text, emoji) =>
    setTrip((t) => ({ ...t, customInterestEmoji: { ...t.customInterestEmoji, [text]: emoji } }));

  const removeCustomInterest = (text) =>
    setTrip((t) => {
      const customInterestMatches = { ...t.customInterestMatches };
      delete customInterestMatches[text];
      const customInterestEmoji = { ...t.customInterestEmoji };
      delete customInterestEmoji[text];
      return {
        ...t,
        customInterests: t.customInterests.filter((i) => i !== text),
        customInterestMatches,
        customInterestEmoji,
      };
    });

  // Add/remove a landmark within its own city's itinerary (never touches other cities).
  const toggleLandmark = (id, regionId) => {
    setTrip((t) => {
      const cur = t.byRegion[regionId] || [];
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      const byRegion = { ...t.byRegion };
      if (next.length) byRegion[regionId] = next;
      else delete byRegion[regionId];
      return { ...t, byRegion, activeRegion: regionId };
    });
  };

  // Replace a city's whole selection (used by "Suggest For Me" / "Clear").
  const setRegionSelection = (regionId, ids) => {
    setTrip((t) => {
      const byRegion = { ...t.byRegion };
      if (ids.length) byRegion[regionId] = ids;
      else delete byRegion[regionId];
      return { ...t, byRegion, activeRegion: regionId };
    });
  };

  // Hold-and-drag reorder (see useDragReorder.js) writes the whole new
  // order straight back to byRegion -- the array's own order IS the
  // itinerary's visit order for the 'custom' sort, so there's no separate
  // order field to keep in sync.
  // Stops that aren't on screen yet (place packs still loading or offline, a
  // user-added landmark that didn't load) keep their place at the end, so a
  // reorder never deletes them.
  const reorderLandmarks = (regionId, orderedIds) =>
    setTrip((t) => {
      const shown = new Set(orderedIds);
      const hidden = (t.byRegion[regionId] || []).filter((id) => !shown.has(id));
      return { ...t, byRegion: { ...t.byRegion, [regionId]: [...orderedIds, ...hidden] } };
    });

  // Idempotent add (Mapr's "add it to my itinerary" shouldn't toggle a
  // stop OFF if it was already there).
  const addLandmark = (id, regionId) =>
    setTrip((t) => {
      const cur = t.byRegion[regionId] || [];
      if (cur.includes(id)) return t;
      return { ...t, byRegion: { ...t.byRegion, [regionId]: [...cur, id] }, activeRegion: regionId };
    });

  const removeLandmark = (id, regionId) =>
    setTrip((t) => {
      const next = (t.byRegion[regionId] || []).filter((x) => x !== id);
      const byRegion = { ...t.byRegion };
      if (next.length) byRegion[regionId] = next;
      else delete byRegion[regionId];
      return { ...t, byRegion };
    });

  const addPlace = (regionId, place) =>
    setTrip((t) => {
      const cur = t.placesByRegion[regionId] || [];
      if (cur.some((p) => p.id === place.id)) return t;
      return { ...t, placesByRegion: { ...t.placesByRegion, [regionId]: [...cur, place] }, activeRegion: regionId };
    });

  const removePlace = (regionId, id) =>
    setTrip((t) => {
      const next = (t.placesByRegion[regionId] || []).filter((p) => p.id !== id);
      const placesByRegion = { ...t.placesByRegion };
      if (next.length) placesByRegion[regionId] = next;
      else delete placesByRegion[regionId];
      // Edit List / drag also store a place's id in the saved order
      // (byRegion); drop it too so a deleted place can't linger there.
      const byRegion = { ...t.byRegion };
      const order = (byRegion[regionId] || []).filter((x) => x !== id);
      if (order.length) byRegion[regionId] = order;
      else delete byRegion[regionId];
      return { ...t, placesByRegion, byRegion };
    });

  const renameItinerary = (regionId, name) =>
    setTrip((t) => {
      const itineraryNames = { ...t.itineraryNames };
      const clean = String(name || '').trim().slice(0, 80);
      if (clean) itineraryNames[regionId] = clean;
      else delete itineraryNames[regionId];
      return { ...t, itineraryNames };
    });

  // Removes a city's itinerary entirely (stops, places, its name and the
  // start its planned trip was built from) -- used when it's deleted or
  // turned into a group trip.
  const removeItinerary = (regionId) =>
    setTrip((t) => {
      const byRegion = { ...t.byRegion };
      const placesByRegion = { ...t.placesByRegion };
      const itineraryNames = { ...t.itineraryNames };
      const itineraryStatus = { ...t.itineraryStatus };
      const startsByRegion = { ...t.startsByRegion };
      delete byRegion[regionId];
      delete placesByRegion[regionId];
      delete itineraryNames[regionId];
      delete itineraryStatus[regionId];
      delete startsByRegion[regionId];
      return { ...t, byRegion, placesByRegion, itineraryNames, itineraryStatus, startsByRegion };
    });

  // A city's planned start (startsByRegion): { name, lat, lng }, or null for
  // "planned with none"; undefined takes the entry away. Undo of a delete
  // puts it back with this.
  const setRegionStart = (regionId, start) =>
    setTrip((t) => {
      const startsByRegion = { ...t.startsByRegion };
      if (start === undefined) delete startsByRegion[regionId];
      else startsByRegion[regionId] = start;
      return { ...t, startsByRegion };
    });

  // 'past' | 'current' to move an itinerary by hand; null goes back to automatic.
  const setItineraryStatus = (key, status) =>
    setTrip((t) => {
      const itineraryStatus = { ...t.itineraryStatus };
      if (status) itineraryStatus[key] = status;
      else delete itineraryStatus[key];
      return { ...t, itineraryStatus };
    });

  // Save for later (the bookmark). Saving puts the place at the top; saving
  // something already saved does nothing.
  const isSavedForLater = (regionId, id) =>
    (trip.savedForLater || []).some((s) => s.regionId === canonicalRegionId(regionId) && s.id === id);
  const saveForLater = (regionId, id, name = '') =>
    setTrip((t) => {
      const rid = canonicalRegionId(regionId);
      const cur = t.savedForLater || [];
      if (cur.some((s) => s.regionId === rid && s.id === id)) return t;
      return { ...t, savedForLater: [{ regionId: rid, id, ...(name ? { name } : {}) }, ...cur] };
    });
  const unsaveForLater = (regionId, id) =>
    setTrip((t) => {
      const rid = canonicalRegionId(regionId);
      return { ...t, savedForLater: (t.savedForLater || []).filter((s) => !(s.regionId === rid && s.id === id)) };
    });

  const clearRegion = (regionId) =>
    setTrip((t) => {
      const byRegion = { ...t.byRegion };
      delete byRegion[regionId];
      return { ...t, byRegion };
    });

  const clearAll = () => setTrip((t) => ({ ...t, byRegion: {} }));

  const toggleSavedInterest = (id) =>
    setTrip((t) => ({
      ...t,
      savedInterests: t.savedInterests.includes(id) ? t.savedInterests.filter((i) => i !== id) : [...t.savedInterests, id],
    }));

  const addSavedCustomInterest = (text) =>
    setTrip((t) => (t.savedCustomInterests.includes(text) ? t : { ...t, savedCustomInterests: [...t.savedCustomInterests, text] }));

  const removeSavedCustomInterest = (text) =>
    setTrip((t) => ({
      ...t,
      savedCustomInterests: t.savedCustomInterests.filter((x) => x !== text),
      deselectedCustomInterests: t.deselectedCustomInterests.filter((x) => x !== text),
    }));

  // Turns a saved custom interest chip on/off without deleting it -- mirrors
  // toggleSavedInterest's on/off for the built-in categories.
  const toggleSavedCustomInterestSelected = (text) =>
    setTrip((t) => ({
      ...t,
      deselectedCustomInterests: t.deselectedCustomInterests.includes(text)
        ? t.deselectedCustomInterests.filter((x) => x !== text)
        : [...t.deselectedCustomInterests, text],
    }));

  const getRegionSelection = (regionId) => trip.byRegion[regionId] || [];

  // A city counts once it has catalog stops, Mapr-found places, or a name
  // (a freshly created, still-empty itinerary).
  const regionsWithItineraries = () =>
    [...new Set([...Object.keys(trip.byRegion), ...Object.keys(trip.placesByRegion), ...Object.keys(trip.itineraryNames)])].filter(
      (r) => trip.byRegion[r]?.length || trip.placesByRegion[r]?.length || trip.itineraryNames[r]
    );

  const itineraryName = (regionId) => trip.itineraryNames[regionId] || autoTripNameFor(regionId) || 'Itinerary';

  const resetTrip = () => setTrip(DEFAULT_TRIP);

  return (
    <TripContext.Provider
      value={{
        trip,
        updateTrip,
        toggleLandmark,
        addLandmark,
        removeLandmark,
        addPlace,
        removePlace,
        renameItinerary,
        removeItinerary,
        setRegionStart,
        setItineraryStatus,
        itineraryName,
        setRegionSelection,
        reorderLandmarks,
        clearRegion,
        isSavedForLater,
        saveForLater,
        unsaveForLater,
        clearAll,
        getRegionSelection,
        regionsWithItineraries,
        resetTrip,
        setCustomInterestMatches,
        setCustomInterestEmoji,
        removeCustomInterest,
        toggleSavedInterest,
        addSavedCustomInterest,
        removeSavedCustomInterest,
        toggleSavedCustomInterestSelected,
        mapFocus,
        setMapFocus,
        mapFocusPoint,
        setMapFocusPoint,
        mapFocusStops,
        setMapFocusStops,
      }}
    >
      {children}
    </TripContext.Provider>
  );
}

export function useTrip() {
  const ctx = useContext(TripContext);
  if (!ctx) throw new Error('useTrip must be used inside TripProvider');
  return ctx;
}
