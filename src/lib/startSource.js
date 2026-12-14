// Where a trip's starting point came from (TripContext's startingSource):
// 'entered' (typed or picked in a starting-location box), 'gps' ("Use My
// Current Location", lib/useGpsStartLocation.js) or 'home' (filled in from
// your saved home, LocationAutocomplete's HomeStartPrefill). Only an
// entered start is a numbered stop (owner, 2026-12-14); a GPS or home start
// stays the unnumbered START point. Starts saved before the source was kept
// have none: the GPS placeholder label is 'gps', anything else 'entered'.

// The label "Use My Current Location" saves until the address lands.
export const CURRENT_LOCATION_LABEL = 'Your Current Location';

export function startSource(trip) {
  if (!trip?.startingCoords && !(trip?.startingLocation || '').trim()) return null;
  if (trip.startingSource) return trip.startingSource;
  return trip.startingLocation === CURRENT_LOCATION_LABEL ? 'gps' : 'entered';
}
