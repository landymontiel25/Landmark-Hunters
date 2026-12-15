import { useEffect, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { useTrip } from './TripContext';
import { useFavorites } from './FavoritesContext';
import { useGeo } from './GeoContext';
import { usePlacePacksVersion } from './placePacks';
import { nearestPickableCity } from './nearestCity';
import { getRegion } from '../data/regions';
import { spotlightAvailable, syncSpotlight } from './spotlight';

// Keeps iPhone Spotlight in step with the app (item 19, src/lib/spotlight.js):
// the city you're browsing (or, before you pick one, the city you're in),
// and, signed in with a real account, your own itineraries and favorites.
// Waits a moment after the last change and skips unchanged domains, so a
// re-render never re-indexes.
export const SPOTLIGHT_DELAY_MS = 2000;

let queue = Promise.resolve();

export function useSpotlightSync() {
  const native = spotlightAvailable();
  const { user, isGuest, loading } = useAuth();
  const { trip, regionsWithItineraries, itineraryName } = useTrip();
  const { favorites, ready: favoritesReady } = useFavorites();
  const { coords } = useGeo();
  const packsVersion = usePlacePacksVersion();
  const signedIn = !!user && !isGuest;

  // Rounded so GPS jitter doesn't redo the nearest-city search.
  const lat = coords ? Math.round(coords.lat * 100) / 100 : null;
  const lng = coords ? Math.round(coords.lng * 100) / 100 : null;
  const regionId = useMemo(() => {
    if (!native) return null;
    if (trip.activeRegion && getRegion(trip.activeRegion)) return getRegion(trip.activeRegion).id;
    return lat == null ? null : nearestPickableCity({ lat, lng });
  }, [native, trip.activeRegion, lat, lng]);

  // Only the parts of the trip Spotlight shows, as one string, so the
  // effect below runs when they change and not on every render.
  const itinerariesKey = native && signedIn
    ? JSON.stringify(
        regionsWithItineraries().map((r) => ({
          regionId: r,
          name: itineraryName(r),
          city: getRegion(r)?.name || itineraryName(r),
          stops: (trip.byRegion[r]?.length || 0) + (trip.placesByRegion[r]?.length || 0),
        }))
      )
    : '[]';
  const favoritesKey = native && signedIn
    ? JSON.stringify(favorites.map((f) => ({ region: f.region, id: f.id, name: f.name })))
    : '[]';

  useEffect(() => {
    if (!native || loading || (signedIn && !favoritesReady)) return undefined;
    const timer = setTimeout(() => {
      const input = {
        signedIn,
        region: regionId ? getRegion(regionId) : null,
        itineraries: JSON.parse(itinerariesKey),
        favorites: JSON.parse(favoritesKey),
      };
      // One sync at a time, in order.
      queue = queue.then(() => syncSpotlight(input)).catch(() => {});
    }, SPOTLIGHT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [native, loading, signedIn, favoritesReady, regionId, packsVersion, itinerariesKey, favoritesKey]);
}
