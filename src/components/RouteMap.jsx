import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Polyline, CircleMarker, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { labelSides, spreadPoints } from '../lib/untangleRoute';
import { ROUTES_CREDIT, routeLine, useOnboardingRoutes } from '../lib/onboardingRoutes';
import { shortName } from '../lib/introPlaces';

// The route map: the Test tab's intro (Plan Less), Official Onboarding's
// Act 1 screen 3 and first Mapr pick, and the real onboarding's pitch
// (components/OnboardingPitch.jsx). Moved out of ExplainerImagesLab.jsx,
// which re-exports it (2026-12-03).
const photoUrl = (landmark) => landmark?.introPhoto?.url || landmark?.images?.[0] || '';

// The real map (the Map tab's satellite with labels) with
// the route's stops numbered and a dotted line between them, zoomed to fit.
// It doesn't pan or zoom, so a swipe still moves between the five screens;
// tapping a stop opens its page.
const SATELLITE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const LABELS = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
// Each stop's pin (owner's mockup, 2026-11-03): a round photo of the
// landmark with its number on top and its (short) name under it.
const escapeHtml = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// The photo is centered on its stop, so the dotted route runs right into
// each landmark (owner, 2026-11-04); the name sits under it.
const PIN_W = 96;
const PIN_H = 86;
const stopIcon = (n, name, photo, side = '') =>
  L.divIcon({
    className: `intro-map-pin${side ? ` label-${side}` : ''}`,
    html: `<span class="intro-map-pin-photo"><img src="${photo}" alt="" /></span><span class="intro-map-pin-num">${n}</span><span class="intro-map-pin-name">${escapeHtml(name)}</span>`,
    iconSize: [PIN_W, PIN_H],
    // The photo's center (46px photo, 3px border) on the stop.
    iconAnchor: [PIN_W / 2, 26],
  });
const BOUNDS_PAD = { paddingTopLeft: [56, 34], paddingBottomRight: [56, 56] };
const STILL = { dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, zoomControl: false };

// untangle (Official Onboarding, owner 2026-11-15): stops close together
// can sit so a straight route from 1 to 2 runs right past pin 3, which then
// reads as coming before 2 (South Beach, News Café and Colony Hotel: Colony
// is 70 m from News Café, beside the line from South Beach). Each leg then
// bends away from the stops it isn't going to, so the route plainly goes
// 1, 2, 3, and each name sits on the side away from its nearest neighbor
// so no label lands under another pin.
// color / others: Official Onboarding's intro screen 3 colors the route and
// shows the city's other places as small pins (owner, 2026-11-14). The pins
// are small neutral gray dots with a thin dark edge, not blue with a white
// ring, so they never read as iOS's you-are-here dot (owner, 2026-12-03).
// you: one you-are-here dot ([lat, lng]), the iOS blue dot with its white
// ring and a still halo; the map's bounds take it in. Its own className
// replaces Leaflet's leaflet-div-icon (no white square behind it), and the
// box is the halo's 36 px, anchored at its center.
const youIcon = L.divIcon({
  className: 'oo-you-are-here',
  html: '<span class="oo-you-are-here-halo"></span><span class="oo-you-are-here-dot"></span>',
  iconSize: [36, 36],
  iconAnchor: [18, 18],
});
// Not tappable: no pointer, nothing happens.
const OTHER_PIN = { color: 'rgba(0,0,0,0.55)', weight: 1, fillColor: '#c7c7cc', fillOpacity: 1 };
export function RouteMap({ stops, onOpen, color = '#4d7fff', others = [], className = 'intro-map', untangle = false, you = null }) {
  // untangle: stops too close to show apart are spread a little, and the
  // pins and the route both use those same points, so the line reaches
  // every pin.
  const points = untangle ? spreadPoints(stops.map((s) => [s.lat, s.lng])) : stops.map((s) => [s.lat, s.lng]);
  // Real roads (owner, 2026-12-03): each leg with a walking route stored in
  // the app (lib/onboardingRoutes.js) follows it, joined to its pins by a
  // short piece; a leg without one keeps the bent (or straight) line. The
  // pins stay spread, so close stops still show apart.
  // The stored routes load in their own chunk (lib/onboardingRoutes.js);
  // until they arrive every leg is the old line.
  const routes = useOnboardingRoutes();
  const { line, roads } = routeLine(stops, points, { untangle, routes: routes || {} });
  const sides = untangle ? labelSides(points) : [];
  return (
    <MapContainer
      className={className}
      bounds={L.latLngBounds(you ? [...line, you] : line)}
      boundsOptions={BOUNDS_PAD}
      zoomSnap={0.1}
      attributionControl={false}
      {...STILL}
    >
      <TileLayer url={SATELLITE} maxZoom={19} />
      <TileLayer url={LABELS} maxZoom={19} zIndex={650} />
      {others.map((o) => (
        <CircleMarker key={o.id} className="intro-map-other" interactive={false} center={[o.lat, o.lng]} radius={3.5} pathOptions={OTHER_PIN} />
      ))}
      {you && <Marker position={you} icon={youIcon} interactive={false} keyboard={false} />}
      <FitOnRoads line={line} you={you} roads={roads} />
      <Polyline positions={line} pathOptions={{ color, weight: 4, dashArray: '2 9', lineCap: 'round' }} />
      {/* OpenStreetMap's license asks for the credit wherever its routes show. */}
      {roads > 0 && <span className="intro-map-osm">{ROUTES_CREDIT}</span>}
      {stops.map((s, i) => (
        <Marker
          key={s.id}
          position={points[i]}
          icon={stopIcon(i + 1, shortName(s.name), photoUrl(s), sides[i])}
          // Later stops above earlier ones, so stop 3 never hides 2's photo.
          zIndexOffset={i * 100}
          title={s.name}
          eventHandlers={{ click: () => onOpen(s) }}
        />
      ))}
    </MapContainer>
  );
}

// The map fits its first line when it opens; once the road routes arrive
// it fits again, at once (no animation), so a road that bulges past the
// pins stays in view.
function FitOnRoads({ line, you, roads }) {
  const map = useMap();
  useEffect(() => {
    if (roads) map.fitBounds(L.latLngBounds(you ? [...line, you] : line), { ...BOUNDS_PAD, animate: false });
  }, [roads]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
