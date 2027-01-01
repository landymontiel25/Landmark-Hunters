import L from './leafletGuards';

// Where you are on an itinerary's map, always on top (owner, 2027-01-01).
// Numbered stop pins sit in Leaflet's marker pane (z-index 600) with
// zIndexOffsets up to ~1100, so a zIndexOffset alone can still lose to a
// pin; the dot gets its own pane above the marker pane instead, under the
// tooltip (650) and popup (700) panes so a stop's name and card still cover it.
export const USER_DOT_PANE = 'lh-user-dot';
export const USER_DOT_PANE_Z = 640;

// The same blue dot as the Map's, without the pulse.
export const userDotIcon = L.divIcon({
  className: '',
  html: '<div class="map-pin-user"></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});
