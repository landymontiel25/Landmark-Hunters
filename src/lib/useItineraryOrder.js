import { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeItinerarySort } from '../components/ItinerarySort';
import { getRegion } from '../data/regions';
import { distanceMeters } from './geo';
import { geocodeLocation } from './geocode';
import { numberedStart, orderedStops } from './orderedStops';
import { usePlacePacksVersion } from './placePacks';
import { useRatings } from './RatingsContext';
import { annotateRoute, orderStops } from './routing';
import { startSource } from './startSource';
import { tripOrder, useTripSnapshot } from './tripSnapshot';
import { usePersistentState } from './usePersistentState';
import { useStopReviewCounts } from './useStopReviewCounts';

// One visit order for a city's itinerary (owner, 2026-12-31). The
// Itinerary screen (its list and its map) and the Map tab's My Itinerary
// chip both read the order from here, so a stop's number on the Map is
// always the number it has in the list: same stops, same "Sort by", same
// start, same origin.

// How far you need to actually move before we re-route off your live GPS.
// watchPosition fires on every tiny jitter; without this, each tick would
// re-trigger the OSRM driving-time lookups for no real change in the route.
export const AUTO_ORIGIN_REFRESH_METERS = 150;

// Catalog landmarks plus any real places Mapr found on the web and you
// added -- those get a landmark-shaped stand-in so the route, map and
// directions treat them the same (no check-in or rating: they aren't in
// the catalog, so there's nothing to award points for).
export function itineraryStops(region, trip, customLms = []) {
  if (!region) return [];
  const ids = trip.byRegion?.[region.id] || [];
  // User-submitted landmarks in this city (not in region.landmarks) --
  // without these, adding one to the itinerary made it silently vanish.
  const customs = customLms
    .filter((l) => l.region === region.id && ids.includes(l.id))
    .map((l) => ({
      ...l,
      regionId: region.id,
      categories: l.categories || [],
      images: l.images || [],
      facts: l.facts || [],
      free: l.free ?? true,
      typicalMinutes: l.typicalMinutes ?? 15,
    }));
  const places = (trip.placesByRegion?.[region.id] || []).map((p) => ({
    ...p,
    external: true,
    regionId: region.id,
    categories: [],
    images: [],
    free: true,
    typicalMinutes: 45,
  }));
  return [...region.landmarks.filter((l) => ids.includes(l.id)), ...customs, ...places];
}

// My Itinerary's city (owner, 2026-12-31): the city you're browsing (the
// Map's city, then the active one) when it has stops, else the city with
// stops nearest to you, else the first. null when no itinerary has stops.
export function myItineraryRegion(trip, { mapFocus = null, coords = null } = {}) {
  const has = (r) => getRegion(r) && (trip?.byRegion?.[r]?.length || trip?.placesByRegion?.[r]?.length);
  const withStops = [...new Set([...Object.keys(trip?.byRegion || {}), ...Object.keys(trip?.placesByRegion || {})])].filter(has);
  for (const r of [mapFocus, trip?.activeRegion]) if (r && withStops.includes(r)) return r;
  if (!withStops.length) return null;
  if (!coords) return withStops[0];
  const far = (r) => {
    const c = getRegion(r).center;
    return c ? distanceMeters(coords.lat, coords.lng, c.lat, c.lng) : Infinity;
  };
  return withStops.reduce((a, b) => (far(b) < far(a) ? b : a));
}

// The numbered list for a route (lib/orderedStops.js): a start you entered,
// near the stops, is 1 and the stops count on from 2.
export const numberItinerary = (stopStart, route) => orderedStops(stopStart, route, route.map((st) => st.travelMinutesFromPrev));

const NO_CUSTOMS = [];

// region: the city (data/regions.js). editing: Edit List is open (the
// order is then "My order"). loadReviews: fetch Google review counts for
// By reviews even before it's picked (the Itinerary screen does, owner
// 2026-12-24; the Map only when that sort is on). geocode: look up a typed
// start's address (the Map only while My Itinerary is on, so opening the
// Map doesn't call the geocoder; until then that start is stop 1, pending).
// snapshot: { uid, online, notes } keeps the trip readable in airplane mode
// (lib/tripSnapshot.js; the Itinerary screen passes it). Without it the
// stops are just the live ones.
export function useItineraryOrder({ region, trip, coords, customLms = NO_CUSTOMS, editing = false, loadReviews = true, geocode = true, snapshot = null }) {
  const [origin, setOrigin] = useState(null);
  // The starting point you entered as looked up on the map, with the
  // address it's for: { text, lat, lng } once found, { text, missing: true }
  // when it can't be, null before any lookup. A start whose address isn't
  // the one looked up here yet is still being looked up.
  const [startPoint, setStartPoint] = useState(null);
  const [geocoding, setGeocoding] = useState(true);
  const { ratings } = useRatings();
  // No sort preference to remember until the traveler has actually used
  // "Edit List" once -- until then the route is just always nearest-to-me,
  // automatically, with nothing to pick. Once they've edited it, this
  // remembers whether they want to see that custom order or fall back to
  // nearest, per city.
  // The three sorts (ItinerarySort.jsx): Nearest to me (the default), By
  // reviews, My order. A remembered 'optimized' reads as Nearest to me
  // (owner, 2026-12-24).
  const [sortPrefRaw, setSortPref] = usePersistentState(region ? `itin-sort.v2.${region.id}` : null, null);
  const sortPref = normalizeItinerarySort(sortPrefRaw);
  const sort = editing ? 'custom' : sortPref;
  const autoOriginRef = useRef(null);

  // Re-read when the place packs (Miami, Philly, SF...) register: region is
  // the same object before and after, so imported stops stayed hidden.
  const placePacksVersion = usePlacePacksVersion();
  const liveLandmarks = useMemo(
    () => itineraryStops(region, trip, customLms),
    [region, trip.byRegion, trip.placesByRegion, customLms, placePacksVersion] // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Airplane mode: stops that can't load (a place pack, a user-added place)
  // come from the copy saved on every trip change, with a note saying so
  // (tripSnapshot.js).
  const { stops: selectedLandmarks, note: offlineTripNote } = useTripSnapshot({
    uid: snapshot?.uid,
    regionId: region?.id,
    ids: region ? tripOrder(trip, region.id) : [],
    stops: liveLandmarks,
    online: snapshot ? snapshot.online : true,
    notes: snapshot?.notes || null,
  });

  // Priority for the route's starting point: an explicit pin (autocomplete
  // selection or "Use My Current Location") > a typed address to geocode >
  // your live GPS, refreshed only once you've actually moved > the region's
  // center as a last resort before any of that is available. No starting
  // location is required: landmarks you've added always show a route.
  // The typed address is geocoded in its own effect, so a GPS update (which
  // can't change the answer) never re-geocodes it or flashes the skeleton.
  const geocodedRegionRef = useRef(null);
  useEffect(() => {
    let cancelled = false;

    if (!region) {
      setGeocoding(false);
      return;
    }

    if (trip.startingCoords) {
      setOrigin(trip.startingCoords);
      setStartPoint(null);
      setGeocoding(false);
      return;
    }

    if (trip.startingLocation && geocode) {
      // Only show the full-screen skeleton when there's no origin for this
      // city yet; re-geocoding an edited address keeps the current route up.
      if (geocodedRegionRef.current !== region.id) setGeocoding(true);
      geocodeLocation(trip.startingLocation, region)
        .catch(() => null)
        .then((geocoded) => {
          if (!cancelled) {
            geocodedRegionRef.current = region.id;
            setOrigin(geocoded || region.center);
            setStartPoint(geocoded ? { lat: geocoded.lat, lng: geocoded.lng, text: trip.startingLocation } : { text: trip.startingLocation, missing: true });
            setGeocoding(false);
          }
        });
      return () => {
        cancelled = true;
      };
    }
    setStartPoint(null);
  }, [region, trip.startingLocation, trip.startingCoords, geocode]);

  // No pin or typed address: follow live GPS, refreshed only once you've moved.
  useEffect(() => {
    if (!region || trip.startingCoords || trip.startingLocation) return;
    const fallback = coords || region.center;
    const last = autoOriginRef.current;
    const moved = !last || distanceMeters(last.lat, last.lng, fallback.lat, fallback.lng) > AUTO_ORIGIN_REFRESH_METERS;
    if (moved) {
      autoOriginRef.current = fallback;
      setOrigin(fallback);
    }
    setGeocoding(false);
  }, [region, trip.startingLocation, trip.startingCoords, coords]);

  // The visit order comes from the "Sort by" pick, measured from your LIVE
  // location (falling back to the saved start point). Default is nearest to
  // you first, so the list -- and the map route, which follows the same
  // order -- runs closest to farthest. Every stop then gets its leg from the
  // stop before it, so "X to next stop" and the drawn route
  // hold for whichever sort is picked.
  // Quantize to ~100m so the order/route only recomputes when you actually move,
  // not on every GPS jitter (which made the screen flicker and re-sort).
  // A starting point you entered, near this trip's stops, wins over live GPS
  // (owner, 2026-12-14): it's stop 1, so the route and the first leg run from
  // it. Farther (a home address in another city), not found, or from GPS or
  // your saved home (lib/startSource.js), it isn't a stop and everything runs
  // as before.
  // The shared start, when you typed or picked it. Its name always travels
  // with its own point: a typed address gets its point once it's found,
  // under the words it was found for, so stop 1 never shows a new address
  // at the old spot. Until then it's stop 1 with no point (pending,
  // lib/orderedStops.js, owner 2026-12-15); an address that can't be found
  // isn't a stop.
  const sharedStart = (() => {
    if (startSource(trip) !== 'entered') return null;
    const text = (trip.startingLocation || '').trim();
    const name = text || 'Your starting point';
    if (trip.startingCoords) return { name, lat: trip.startingCoords.lat, lng: trip.startingCoords.lng };
    if (!text) return null;
    if (startPoint && startPoint.text === trip.startingLocation) return startPoint.missing ? null : { name, lat: startPoint.lat, lng: startPoint.lng };
    return { name, pending: true };
  })();
  // A city's start: the one its planned trip was built from (startsByRegion;
  // null when it was planned with none), else the shared one. Picking a
  // start in that city clears its entry (TripContext's updateTrip). A start still
  // being looked up only counts in the city it's looked up for (the open
  // one): elsewhere there's no point to check it's nearby.
  const enteredStartFor = (rid) => {
    const own = trip.startsByRegion || {};
    if (Object.prototype.hasOwnProperty.call(own, rid)) return own[rid] || null;
    return sharedStart?.pending && rid !== region?.id ? null : sharedStart;
  };
  const stopStart = region ? numberedStart(enteredStartFor(region.id), selectedLandmarks) : null;
  // Its point, once it has one: the route runs from it.
  const startPin = stopStart && !stopStart.pending ? stopStart : null;
  const liveOrigin = startPin || coords || origin;
  const originKey = liveOrigin ? `${liveOrigin.lat.toFixed(3)},${liveOrigin.lng.toFixed(3)}` : 'none';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const routeOrigin = useMemo(() => liveOrigin, [originKey]);

  // The persisted drag order IS byRegion's own array order (see
  // reorderLandmarks in TripContext.jsx) -- no separate order field to keep in sync.
  const customOrder = (region && trip.byRegion?.[region.id]) || [];
  // Google's review counts for every stop, loading from the moment the
  // itinerary opens (owner, 2026-12-24), so By reviews reorders at once.
  const reviewCounts = useStopReviewCounts(selectedLandmarks, loadReviews || sort === 'reviews');
  const route = useMemo(() => {
    if (!routeOrigin || !selectedLandmarks.length) return [];
    return annotateRoute(routeOrigin, orderStops(sort, routeOrigin, selectedLandmarks, ratings, customOrder, reviewCounts));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeOrigin, selectedLandmarks, sort, ratings, customOrder.join(','), sort === 'reviews' ? reviewCounts : null]);

  return { selectedLandmarks, offlineTripNote, sortPref, setSortPref, sort, origin, routeOrigin, geocoding, enteredStartFor, stopStart, reviewCounts, route };
}
