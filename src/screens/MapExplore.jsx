import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { ROUTE_LINE_BLUE, laterLegs, stopPinState } from '../lib/tripLegs';
import { USER_DOT_PANE, USER_DOT_PANE_Z } from '../lib/userDot';
import { clearRouteDraft, readRouteDraft, saveRouteDraft } from '../lib/routeEditDraft';
import { MapContainer, AttributionControl, TileLayer, Marker, Pane, Popup, Tooltip, Polyline, Polygon, Circle, useMap, useMapEvents } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
// leafletGuards: Leaflet plus a fix for two timers that outlive their map.
import L from '../lib/leafletGuards';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import { ALL_LANDMARKS, ALL_LANDMARKS_BOUNDS, INTERESTS, getRegion, normalizeCategories } from '../data/regions';
import { SEARCHABLE_PLACES } from '../data/places';
import { isIslandPlace } from '../lib/islands';
import { descriptionLine } from '../lib/stopCard';
import { useTrip } from '../lib/TripContext';
import { useGeo } from '../lib/GeoContext';
import { useZoomRadius, ZOOM_RADIUS_OPTIONS } from '../lib/useZoomRadius';
import { useTheme } from '../lib/useTheme';
import { distanceMeters } from '../lib/geo';
import { useUnits, formatDistance } from '../lib/UnitsContext';
import { useCheckIn } from '../lib/useCheckIn';
import { useMyPhotos } from '../lib/MyPhotosContext';
import { getLandmarkOverrides, saveLandmarkPosition } from '../lib/landmarkOverrides';
import { bubbleRadius } from '../lib/landmarkBubble';
import { getCustomLandmarks, deleteCustomLandmark, updateCustomLandmark } from '../lib/customLandmarks';
import { usePlacePacksVersion } from '../lib/placePacks';
import { createPositionCache } from '../lib/positionCache';
import { fanOutPins, fanOutStops } from '../lib/fanOutPins';
import { numberedStart, orderedStops } from '../lib/orderedStops';
import { isAdmin } from '../lib/admins';
import { useAdminMode } from '../lib/AdminModeContext';
import { useLandmarkEdits } from '../lib/LandmarkEditsContext';
import MapCategoryBar, { passesMapCategories, MAP_CATEGORIES_DEFAULT, MY_PLACES, currentMapCategories } from '../components/MapCategoryBar';
import { setMapCardOpen, cardPanPadding } from '../lib/mapCardFocus';
import { flyMap, mapAnimate } from '../lib/mapMotion';
import LocateControl from '../components/LocateControl';
import { mapFocusFromState } from '../lib/maprPlaceLinks';
import MapDrawOverlay from '../components/MapDrawOverlay';
import { inArea } from '../lib/cityScope';
import { setMapView } from '../lib/nearestCity';
import { searchScore, proximityBonus } from '../lib/search';
import CheckInButton from '../components/CheckInButton';
import DirectionsButton from '../components/DirectionsButton';
import ShareLandmarkButton from '../components/ShareLandmarkButton';
import SaveLandmarkButton from '../components/SaveLandmarkButton';
import AdmissionTag from '../components/AdmissionTag';
import TurnByTurnPanel from '../components/TurnByTurnPanel';
import ActiveNavOverlay from '../components/ActiveNavOverlay';
import { prepareRoute, navProgress } from '../lib/navProgress';
import { useSmartSearch, landmarkSearchText } from '../lib/smartSearch';
import SmartSearchLabel from '../components/SmartSearchLabel';
import RecentSearches from '../components/RecentSearches';
import { useRecentSearches } from '../lib/recentSearches';
import { routeFor, buildNearestNeighborRoute, cheapestInsertIndex, googleMapsMultiStopLegs, routeInOrder } from '../lib/routing';
import { useBoatLegs } from '../lib/useBoatLegs';
import TravelDistance from '../components/TravelDistance';
import { travelMode } from '../lib/travelModes';
import TripRouteEditPanel from '../components/TripRouteEditPanel';
import { attachMapCardGestures } from '../lib/mapCardGestures';
import LandmarkThumb from '../components/LandmarkThumb';
import QuickRateButton from '../components/QuickRateButton';
import { useSessionState, readPersisted, writePersisted } from '../lib/usePersistentState';
import { mergeRouteOrder, sameOrder } from '../lib/routeSave';
import { reorderGroupLandmarks } from '../lib/groupTrips';
import { goBack } from '../lib/goBack';
import { useToast, runOptimistic } from '../lib/ToastContext';
import { friendlyError } from '../lib/friendlyError';
import OnboardingBanner from '../components/OnboardingBanner';
import { useRatings } from '../lib/RatingsContext';
import MapPicksOverlay from '../components/nearbyPicks/MapPicksOverlay';
import PrivatePlacesLayer from '../components/PrivatePlacesLayer';
import { usePrivatePlaces } from '../lib/usePrivatePlaces';
import { kindOf, ownPrivatePins } from '../lib/privatePlaces';
import { useGoogleTiles, googleTileUrl } from '../lib/googleTiles';
import GoogleMapAttribution from '../components/GoogleMapAttribution';
import MapPopupRating from '../components/ratings/MapPopupRating';
import { MallStoresLine } from '../components/MallStores';
import { navigateWithTransition } from '../lib/viewTransition';
import { warmScreen } from '../lib/screenWarm';
import { PICKS_SHEET_H, distanceUnitLabel, optionToMiles } from '../lib/nearbyPicks';


// Turn-by-turn's actual route, once directions are up -- see the dimming
// rule on body.map-nav-open in theme.css.
const NAV_ROUTE_GREEN = '#22c55e';

const CATEGORY_LABEL = Object.fromEntries(INTERESTS.map((i) => [i.id, i.label]));

// Only 4 combinations exist -- cache them instead of building a fresh
// L.divIcon every render for every marker. Reusing the same icon object also
// avoids feeding unnecessary churn into the marker cluster layer, which
// rebuilds (visibly, including any open popup) when it sees new icon refs.
const PIN_ICON_CACHE = new Map();
const BUILDING_GLYPH =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4.5A1.5 1.5 0 0 1 6.5 3h7A1.5 1.5 0 0 1 15 4.5V21M15 10h3.5A1.5 1.5 0 0 1 20 11.5V21M3 21h18M9 7.5h2M9 11h2M9 14.5h2"/></svg>';

// island: a place on an island (lib/islands.js) is red until you check in.
// fan: a pin that shares its point with another is drawn [dx, dy] screen
// pixels off it (lib/fanOutPins.js); the marker itself stays on the point.
const CHECKED_IN_ICONS = new Set();
const ISLAND_ICONS = new Set();
function pinIcon(checkedIn, addedToTrip, island = false, fan = null) {
  const [dx, dy] = fan || [0, 0];
  const key = `${checkedIn}-${addedToTrip}-${island}-${dx},${dy}`;
  if (!PIN_ICON_CACHE.has(key)) {
    const icon = L.divIcon({
      className: '',
      // A round building pin: blue until you check in, green after (red
      // instead of blue on an island, owner 2026-11-18). No photo on a pin
      // (owner, 2026-11-09). The circle is centered on its coordinate.
      html: `
          <div class="map-pin-wrap">
            <div class="map-pin ${checkedIn ? 'map-pin-checked-in' : island ? 'map-pin-island' : ''}">${BUILDING_GLYPH}</div>
            ${addedToTrip ? '<span class="map-pin-star">★</span>' : ''}
          </div>
        `,
      iconSize: [30, 30],
      iconAnchor: [15 - dx, 15 - dy],
      popupAnchor: [dx, dy - 18],
    });
    PIN_ICON_CACHE.set(key, icon);
    if (checkedIn) CHECKED_IN_ICONS.add(icon);
    else if (island) ISLAND_ICONS.add(icon);
  }
  return PIN_ICON_CACHE.get(key);
}

// A marker's icon is one of the instances cached by pinIcon, so whether it is
// a checked-in one is a lookup, with no second source of truth per marker.
function isCheckedInIcon(icon) {
  return CHECKED_IN_ICONS.has(icon);
}

// A trip-stop or search pin's popup (owner, 2026-11-19): the name and, under
// it in small text, the Itinerary's short description (two lines at most).
// Tapping it opens the place's page.
const LANDMARK_BY_ID = new Map(ALL_LANDMARKS.map((l) => [l.id, l]));
const landmarkAtPath = (path) => {
  const m = /^\/landmarks\/([^/]+)\/([^/]+)$/.exec(path || '');
  return m ? ALL_LANDMARKS.find((l) => l.regionId === m[1] && l.id === m[2]) || null : null;
};
// A place the map highlights on its own (the focus pin, a search result),
// as the catalog or custom landmark it is, for the category check; null
// for a place that's neither (a city, or a web place Mapr found). Looked up
// live: imported places join ALL_LANDMARKS after this module loads.
const catalogLandmark = (regionId, id) => ALL_LANDMARKS.find((l) => l.regionId === regionId && l.id === id) || null;

// The photo on a pin's popup card, from any tap inside the card.
const popupPhoto = (e) => e?.currentTarget?.closest?.('.map-popup')?.querySelector('.map-popup-photo') || null;

function PinPopup({ name, landmark, onOpen, onOpenChange }) {
  return (
    <Popup eventHandlers={onOpenChange ? { add: () => onOpenChange(true), remove: () => onOpenChange(false) } : undefined}>
      <div
        className="map-popup map-pin-popup"
        role={onOpen ? 'button' : undefined}
        tabIndex={onOpen ? 0 : undefined}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (onOpen && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onOpen();
          }
        }}
        style={onOpen ? { cursor: 'pointer' } : undefined}
      >
        <h4 style={{ margin: 0 }}>{name}</h4>
        {landmark && <p className="map-popup-desc">{descriptionLine(landmark)}</p>}
      </div>
    </Popup>
  );
}

function clusterIcon(cluster) {
  const children = cluster.getAllChildMarkers();
  const count = children.length;
  const size = count < 10 ? 34 : count < 30 ? 42 : 50;
  const allCheckedIn = count > 0 && children.every((m) => isCheckedInIcon(m.options.icon));
  // A bubble of island places, some still to visit, is red like their pins.
  const islands = !allCheckedIn && count > 0 && children.every((m) => isCheckedInIcon(m.options.icon) || ISLAND_ICONS.has(m.options.icon));
  return L.divIcon({
    className: '',
    html: `<div class="map-cluster ${allCheckedIn ? 'map-cluster-done' : islands ? 'map-cluster-island' : ''}" style="width:${size}px;height:${size}px;">${count}</div>`,
    iconSize: [size, size],
  });
}

const userIcon = L.divIcon({
  className: '',
  html: '<div class="map-pin-user"><div class="map-pin-user-pulse"></div></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

// Bright, unmistakable pin for the landmark you just came from.
const focusIcon = L.divIcon({
  className: '',
  html: '<div class="map-pin-focus"></div>',
  // Same geometry as pinIcon: 26px pin centered at (13,13), tip at 13+13*sqrt(2).
  iconSize: [28, 32],
  iconAnchor: [13, 31],
  popupAnchor: [0, -36],
});

// Numbered stop on a trip's route ("View in Map", Edit route, My
// Itinerary, a trip you're navigating).
const tripStopIconCache = new Map();
// A numbered trip stop: the number only, blue until you've checked in
// there, green after (done), like every landmark pin (owner, 2027-01-01;
// tripLegs.js stopPinState).
// fan: [dx, dy] screen pixels off its point when another stop shares it
// (lib/fanOutPins.js); the marker and the route keep the true point.
function tripStopIcon(n, done = false, fan = null) {
  const [dx, dy] = fan || [0, 0];
  const key = `${n}|${done ? 1 : 0}|${dx},${dy}`;
  if (!tripStopIconCache.has(key)) {
    tripStopIconCache.set(
      key,
      L.divIcon({
        className: '',
        html: `<div class="trip-stop-pin ${stopPinState(done)}">${n}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14 - dx, 14 - dy],
        popupAnchor: [dx, dy],
        tooltipAnchor: [dx, dy],
      })
    );
  }
  return tripStopIconCache.get(key);
}
// A stop taken off the route while editing it: grey, no number, still
// tappable to put it back. fan as for tripStopIcon.
const tripStopOffIconCache = new Map();
function tripStopOffIcon(fan = null) {
  const [dx, dy] = fan || [0, 0];
  const key = `${dx},${dy}`;
  if (!tripStopOffIconCache.has(key)) {
    tripStopOffIconCache.set(
      key,
      L.divIcon({
        className: '',
        html: '<div class="trip-stop-pin trip-stop-pin-off" aria-hidden="true"></div>',
        iconSize: [24, 24],
        iconAnchor: [12 - dx, 12 - dy],
        tooltipAnchor: [dx, dy],
      })
    );
  }
  return tripStopOffIconCache.get(key);
}

// Six tile errors before any tile loads means Google's map isn't working
// (key, quota): fall back to the Esri layers for this page load.
function googleTileGuard(onFailed) {
  let loaded = 0;
  let errors = 0;
  return {
    tileload: () => {
      loaded += 1;
    },
    tileerror: () => {
      errors += 1;
      if (!loaded && errors >= 6) onFailed();
    },
  };
}

const TILE_LAYERS = {
  street: {
    url: 'https://{s}.basemaps.cartocdn.com/{style}_all/{z}/{x}/{y}{r}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri, Maxar, Earthstar Geographics',
  },
};

// Web Mercator meters-per-pixel-at-zoom-0-at-the-equator constant.
const EARTH_MPP_ZOOM0 = 156543.03392;
const METERS_PER_MILE = 1609.34;

// Zoom level such that `miles` is visible across the map's on-screen WIDTH
// (the dimension people actually eyeball for "how far is this"), independent
// of the container's aspect ratio.
function zoomForRadiusMiles(map, lat, miles) {
  const width = map.getSize().x;
  const metersPerPixel = (miles * METERS_PER_MILE) / width;
  return Math.log2((EARTH_MPP_ZOOM0 * Math.cos((lat * Math.PI) / 180)) / metersPerPixel);
}

const MAP_RETURN_KEY = 'lh.mapReturnView';

function InitialView({ coords, lastKnown, bounds, homeBounds, regionBounds, stopBounds, focusPoint, radiusMiles, restoreView = null }) {
  const map = useMap();
  const framed = useRef(null); // 'fixed' (a landmark, itinerary or city) | 'provisional' | 'gps'
  const userMoved = useRef(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => map.invalidateSize());
    return () => cancelAnimationFrame(id);
  }, [map]);

  // Once you pan the map yourself, a late GPS fix doesn't yank it away.
  useMapEvents({
    dragstart: () => {
      userMoved.current = true;
    },
    // Where the map is looking at city scale, so the Landmarks tab can show
    // that city (zoom into San Francisco here, see San Francisco there).
    moveend: () => {
      if (map.getZoom() >= 9) {
        const c = map.getCenter();
        setMapView({ lat: c.lat, lng: c.lng });
      }
    },
  });

  useEffect(() => {
    if (framed.current === 'fixed' || framed.current === 'gps') return;
    // Priority: a specific landmark ("See it on the Map") → every stop of
    // the itinerary you came from → the city you're browsing → your GPS
    // location. Never waits on GPS: until a fix comes in, the map opens on
    // your last known location (or every landmark), then moves to you.
    if (restoreView) {
      // Back from a landmark page opened from a pin: the same view as before.
      framed.current = 'fixed';
      map.setView([restoreView.lat, restoreView.lng], restoreView.zoom, { animate: false });
    } else if (focusPoint) {
      framed.current = 'fixed';
      map.setView([focusPoint.lat, focusPoint.lng], 17);
    } else if (stopBounds) {
      framed.current = 'fixed';
      map.fitBounds(stopBounds, { padding: [50, 50], maxZoom: 16 });
    } else if (regionBounds) {
      framed.current = 'fixed';
      map.fitBounds(regionBounds, { padding: [40, 40] });
    } else if (coords) {
      if (!(framed.current === 'provisional' && userMoved.current)) {
        map.setView([coords.lat, coords.lng], zoomForRadiusMiles(map, coords.lat, radiusMiles));
      }
      framed.current = 'gps';
    } else if (!framed.current) {
      framed.current = 'provisional';
      if (lastKnown) map.setView([lastKnown.lat, lastKnown.lng], zoomForRadiusMiles(map, lastKnown.lat, radiusMiles));
      // No location yet (or it's off): open on your city, never the empty
      // world map (owner, 2026-11-14).
      else if (homeBounds) map.fitBounds(homeBounds, { padding: [30, 30], maxZoom: 13 });
      else map.fitBounds(bounds, { padding: [30, 30] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coords, regionBounds, focusPoint]);

  return null;
}

// Hold a finger on the map (or right-click on a desktop) to drop a pin
// there and add a landmark at that exact spot (owner, 2027-01-01), say a
// building on a campus that isn't one of the built-in landmarks. Leaflet's
// own long-press (its tapHold handler) only runs when the browser says
// it's mobile Safari, and the app's iOS WebView never does, so a hold
// never fired there: this timer does it on every touch screen. A hold is
// HOLD_MS with the finger within HOLD_MOVE_PX of where it went down; a
// drag, a pinch (a second finger) or a zoom cancels it, and a hold that
// starts on a pin, a card or a control isn't one. Android also fires its
// own contextmenu on a hold: one that comes right after a hold this
// handler took is the same press, so it's ignored; and one that comes
// first (some Android phones fire it before HOLD_MS) takes the press, so
// the timer then skips it. One press, one pin.
export const HOLD_MS = 500;
const HOLD_MOVE_PX = 10;
const HOLD_SKIP = '.leaflet-marker-icon, .leaflet-popup, .leaflet-control, button, a, input, select, textarea';

export function PinDropHandler({ onDrop, disabled }) {
  const map = useMap();
  const latest = useRef({ onDrop, disabled });
  useEffect(() => {
    latest.current = { onDrop, disabled };
  });
  useEffect(() => {
    const el = map.getContainer();
    let timer = null;
    let start = null;
    let held = false;
    let lastHold = 0;
    // The click a right-click or Android hold can send right after its
    // contextmenu would close the new pin's card at once: swallowed.
    let swallowUntil = 0;
    const onClick = (e) => {
      // Only a click on the map itself; the card's own buttons still work.
      if (Date.now() >= swallowUntil || e.target?.closest?.(HOLD_SKIP)) return;
      swallowUntil = 0;
      e.stopPropagation();
      e.stopImmediatePropagation?.();
      e.preventDefault();
    };
    const cancel = () => {
      clearTimeout(timer);
      timer = null;
      start = null;
    };
    const onStart = (e) => {
      cancel();
      held = false;
      if (latest.current.disabled || e.touches.length !== 1) return;
      if (e.target?.closest?.(HOLD_SKIP)) return;
      const t = e.touches[0];
      start = { clientX: t.clientX, clientY: t.clientY };
      timer = setTimeout(() => {
        const at = map.containerPointToLatLng(map.mouseEventToContainerPoint(start));
        cancel();
        if (Date.now() - lastHold < 1000) return;
        held = true;
        lastHold = Date.now();
        latest.current.onDrop({ lat: at.lat, lng: at.lng });
      }, HOLD_MS);
    };
    const onMove = (e) => {
      if (!start) return;
      const t = e.touches[0];
      if (e.touches.length !== 1 || Math.hypot(t.clientX - start.clientX, t.clientY - start.clientY) > HOLD_MOVE_PX) cancel();
    };
    const onEnd = (e) => {
      cancel();
      // The lift after a hold isn't a tap: no click reaches the map.
      if (held && e.cancelable) e.preventDefault();
      held = false;
    };
    const onContextMenu = (e) => {
      if (latest.current.disabled || Date.now() - lastHold < 1000) return;
      cancel();
      lastHold = Date.now();
      swallowUntil = Date.now() + 600;
      latest.current.onDrop({ lat: e.latlng.lat, lng: e.latlng.lng });
    };
    el.addEventListener('click', onClick, true);
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: true });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    map.on('zoomstart', cancel);
    map.on('contextmenu', onContextMenu);
    return () => {
      cancel();
      el.removeEventListener('click', onClick, true);
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      map.off('zoomstart', cancel);
      map.off('contextmenu', onContextMenu);
    };
  }, [map]);
  return null;
}

// Frames the whole route once directions come back (and again after a
// refresh), leaving room at the bottom for the steps sheet.
function FitNavRoute({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points?.length > 1) map.fitBounds(points, { paddingTopLeft: [80, 110], paddingBottomRight: [40, 340] });
  }, [map, points]);
  return null;
}

// Frames a trip's whole route once, when it's first shown.
// `panel`: a selector for the sheet over the bottom of the map; the route
// is framed in the space above it (measured, so a tall sheet never hides it).
function FitTripRoute({ points, panel = null }) {
  const map = useMap();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || points.length < 1) return undefined;
    done.current = true;
    // A frame later, so the sheet has its final size.
    const id = requestAnimationFrame(() => {
      const sheet = panel ? document.querySelector(panel) : null;
      const below = sheet ? Math.max(120, window.innerHeight - sheet.getBoundingClientRect().top + 24) : 360;
      // Below the header and whatever floats under it (the "At ..." line,
      // the search bar, the category chips), whichever are showing.
      const floating = [...document.querySelectorAll('.app-header, .where-am-i, .map-search-btn, .map-cat-bar')]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.height > 0)
        .map((r) => r.bottom);
      const top = Math.max(120, ...floating.map((b) => b + 24));
      if (points.length === 1) map.setView(points[0], 16);
      else map.fitBounds(points, { paddingTopLeft: [48, top], paddingBottomRight: [48, below], maxZoom: 16 });
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, points]);
  return null;
}

// A stop tapped in the route editor's list (owner, 2027-01-01): the map
// flies to its pin (at street zoom, or closer if you're already closer)
// and a small callout opens on it with its name and View landmark, which
// opens the landmark's page (onOpen; none for a place that isn't a
// landmark). The panel folds itself first, so the pin is in view. seq
// changes on every tap, so the same row tapped again flies and opens again.
function RouteStopCallout({ stop, label, seq, onOpen, onClose }) {
  const map = useMap();
  const position = useMemo(() => [stop.lat, stop.lng], [stop.lat, stop.lng]);
  useEffect(() => {
    const id = requestAnimationFrame(() => flyMap(map, position, Math.max(map.getZoom() || 0, 16)));
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, position, seq]);
  return (
    <Popup position={position} offset={[0, -12]} autoPan={false} className="route-stop-callout" eventHandlers={{ remove: onClose }}>
      <div className="map-popup">
        <h4 style={{ margin: 0 }}>{label}</h4>
        {onOpen && (
          <button type="button" className="btn btn-ghost btn-sm route-stop-callout-open" onClick={onOpen}>
            View landmark
          </button>
        )}
      </div>
    </Popup>
  );
}

// Any tap on the map (the "Select All first" nudge).
function MapTapNudge({ onTap }) {
  useMapEvents({ click: onTap });
  return null;
}

// Taps vs drags for the landmark card (lib/mapCardGestures.js): only a tap
// on empty map space closes it; any drag, on the card too, pans the map.
function MapCardGestures() {
  const map = useMap();
  useEffect(() => attachMapCardGestures(map), [map]);
  return null;
}

// While navigating, keeps the map centered on you (zoomed in to street
// level). Dragging the map pauses following until Recenter is tapped.
function FollowUser({ pos, following, onUserPan }) {
  const map = useMap();
  useMapEvents({ dragstart: onUserPan });
  useEffect(() => {
    if (!following || !pos) return;
    map.setView([pos.lat, pos.lng], Math.max(map.getZoom(), 17), { animate: mapAnimate() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, pos?.lat, pos?.lng, following]);
  return null;
}

// A pin popup pans fully into view. While it's open everything else over the
// map is hidden and the + and locate buttons sit in the top corner
// (mapCardFocus.js), so the card only has to clear those and the home
// indicator.
const POPUP_PAN_TOP_LEFT = cardPanPadding().topLeft;
const POPUP_PAN_BOTTOM_RIGHT = cardPanPadding().bottomRight;

// Reports whether a card (any popup) is open on the map.
function MapCardOpenSync({ onChange }) {
  useMapEvents({ popupopen: () => onChange(true), popupclose: () => onChange(false) });
  return null;
}

// Off the route this many fixes in a row -> fetch a new route from here,
// but no more often than every REROUTE_MS.
const OFF_ROUTE_FIXES = 2;
const REROUTE_MS = 15000;

// experiments: the Test tab's copy of the Map. Same screen, plus whatever is
// being tried before it goes on the real Map (admin-only route, see App.jsx).
// The search-result area flash: an outline and fill in the kind's color (CSS fades it).
const AREA_COLORS = { city: '#2dd4bf', state: '#fbbf24', country: '#a78bfa' };
const areaFlashStyle = (kind) => {
  const c = AREA_COLORS[kind] || '#c9971a';
  return { color: c, weight: 3, fillColor: c, fillOpacity: 0.25 };
};

export default function MapExplore({ experiments = false }) {
  // The landmark page is ready before a card is tapped (screenWarm.js).
  useEffect(() => warmScreen('landmarkDetail'), []);
  const { toggleLandmark, removeLandmark, getRegionSelection, trip, mapFocus, mapFocusPoint, setMapFocusPoint, mapFocusStops, reorderLandmarks } = useTrip();
  const { user, firebaseEnabled, claimedMap, checkingIn, checkIn } = useCheckIn();
  const { adminMode } = useAdminMode();
  const packsVersion = usePlacePacksVersion();
  // Stable [lat, lng] per pin so a markers rebuild doesn't move (re-cluster) every pin.
  const [stablePosition] = useState(createPositionCache);
  const { applyEdit, reload: reloadLandmarkEdits } = useLandmarkEdits();
  const { myPhotos } = useMyPhotos();
  const navigate = useNavigate();
  const { coords, error: geoError, loading: geoLoading, lastKnown, refresh: refreshGeo } = useGeo();
  const { units } = useUnits();
  // The street tiles follow the app's Light / Dark live (the phone's, by default).
  const { theme } = useTheme();
  const mapRef = useRef(null);
  const location = useLocation();
  // Tapping a landmark pin opens its page; its "Back to map" comes back to
  // exactly this view (InitialView restoreView). `state` adds to the page's
  // router state (a mall's "{n} stores" line opens it at its Stores).
  // photoEl (the card's photo, if the tap came from it) grows into the
  // page's photo (viewTransition.js).
  // onGo: runs just before the page actually opens (navigateWithTransition
  // can skip a repeat tap or one during a running transition), so work
  // tied to leaving (the route editor's parked edit) only happens then.
  const openFromMap = (path, state, photoEl, onGo = null) => {
    const m = mapRef.current;
    try {
      if (m) {
        const c = m.getCenter();
        sessionStorage.setItem(MAP_RETURN_KEY, JSON.stringify({ lat: c.lat, lng: c.lng, zoom: m.getZoom() }));
      }
    } catch {
      /* private mode: it just opens where the map normally does */
    }
    // Opening the page closes the card, so the map's header, sheet and tab
    // bar are back when the traveler returns. Closed in the same step as the
    // navigate, after the card's photo has been captured for the morph.
    const go = (to, opts) => {
      onGo?.();
      m?.closePopup();
      navigate(to, opts);
    };
    navigateWithTransition(go, path, { el: photoEl, options: { state: { fromMap: true, ...state } } });
  };
  // A card open on this screen hides everything else over the map; leaving
  // the screen (or closing the card) brings it all back.
  const [cardOpen, setCardOpen] = useState(false);
  const [screenPath] = useState(location.pathname);
  const cardFocus = cardOpen && location.pathname === screenPath;
  useEffect(() => {
    setMapCardOpen(cardFocus);
    return () => setMapCardOpen(false);
  }, [cardFocus]);
  const [restoreView] = useState(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem(MAP_RETURN_KEY) || 'null');
      sessionStorage.removeItem(MAP_RETURN_KEY);
      return v && Number.isFinite(v.lat) && Number.isFinite(v.lng) && Number.isFinite(v.zoom) ? v : null;
    } catch {
      return null;
    }
  });
  const [satellite] = useState(true);
  // Google's map while online (lib/googleTiles.js); null keeps the Esri/Carto
  // layers (offline, or no key set). Google ratings in popups only with it.
  const googleMap = useGoogleTiles();
  const googleTileEvents = useMemo(() => (googleMap ? googleTileGuard(googleMap.onTilesFailed) : undefined), [googleMap]);
  const toast = useToast();

  // "Open in Map" from any Directions sheet (DirectionsButton) lands
  // here with location.state.directionsTo. The route runs from your live
  // location, so a request waits for the GPS fix if it hasn't come in yet.
  // active: live navigation (following you, next turn up top). queue: the
  // itinerary stops still to go after this one, offered on arrival.
  // from: where the first route starts instead of your live location
  // (location.state.directionsFrom): an itinerary's start you entered, its
  // stop 1 (owner, 2026-12-15). A reroute runs from where you are.
  const [nav, setNav] = useState(null); // { dest, loading, error, data, req, active, queue, from }
  // Bumped when a multi-stop trip starts, to frame the whole trip once.
  const [fitTripKey, setFitTripKey] = useState(0);
  useEffect(() => {
    const dest = location.state?.directionsTo;
    if (!dest) return;
    mapRef.current?.closePopup();
    setNav({
      dest,
      loading: true,
      error: null,
      data: null,
      req: 0,
      active: !!location.state?.startNav,
      queue: location.state?.directionsQueue || [],
      from: location.state?.directionsFrom || null,
    });
    // A whole trip: frame every stop first (Recenter then follows you).
    if (location.state?.directionsQueue?.length) {
      setFollowing(false);
      setFitTripKey((k) => k + 1);
    }
    // Clear it so a reload or back-navigation doesn't re-open directions.
    navigate(location.pathname, { replace: true, state: {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);
  // "View in Map" from a group trip: its stops, in the most efficient order
  // from where you are, with the route drawn and Start for live navigation.
  // The search pin's popup is open (its name label hides meanwhile).
  const [focusPopupOpen, setFocusPopupOpen] = useState(false);
  const [tripRoute, setTripRoute] = useState(null); // { name, stops: [{ id, name, lat, lng }], edit, ordered }
  // The route editor (TripRouteEditPanel): the stops on the route now, in
  // route order, and whether edit mode is on. `routeTouched`: the traveler
  // changed the order or the stops, so a late GPS fix doesn't reorder it.
  const [routeIds, setRouteIds] = useState([]);
  const [routeEditing, setRouteEditing] = useState(false);
  const [routeTouched, setRouteTouched] = useState(false);
  // The route as it was when this round of editing began (Cancel goes back
  // to it), and whether it has been saved yet (before that, Cancel leaves
  // the Map). groupOrder: a group trip's whole order after our last save.
  const routeSnapshot = useRef(null);
  const routeSavedOnce = useRef(false);
  const groupOrder = useRef(null);
  // How the route is organized (owner, 2027-01-01), the editor's two
  // choices: 'optimized' (the route optimizer from where you are, or the
  // start you entered) or 'custom' (the order you dragged). Opens on the
  // itinerary's own (tripRoute.organize); an ordered route without one is
  // its own custom order.
  const [routeOrganize, setRouteOrganize] = useState('custom');
  // The stop tapped in the editor's list: the map flies to it and its
  // callout (name, View landmark) is open. { id, seq }.
  const [routeFocus, setRouteFocus] = useState(null);
  // An edit parked while you looked at one of its landmarks
  // (lib/routeEditDraft.js): its order wins over the opening order once.
  const restoredRouteIds = useRef(null);
  // Stops taken off the route in this round of editing, with the stops
  // that were either side of them then: put back in Custom order, a stop
  // goes back to that slot (withStopsBack). { [id]: { prev, next } }.
  const removedSlots = useRef({});
  // How the route was organized when it opened or was last saved: picking
  // the other way counts as a change for Save.
  const organizeSaved = useRef('custom');
  const navigationType = useNavigationType();
  useEffect(() => {
    const tr = location.state?.tripRoute;
    if (!tr?.stops?.length) {
      // Back from the landmark opened from the editor's callout (and only
      // that): this entry carries the parked edit's token
      // (lib/routeEditDraft.js). Pick the edit up where it was, unsaved.
      const token = location.state?.routeDraft;
      if (token && navigationType !== 'POP') return; // leaving for that landmark
      if (!token) {
        // Any other way onto the Map (the tab bar, directions, a place to
        // show): a parked edit is stale.
        clearRouteDraft();
        return;
      }
      const draft = readRouteDraft(token);
      if (!draft) return;
      restoredRouteIds.current = draft.routeIds;
      removedSlots.current = draft.removedSlots || {};
      organizeSaved.current = draft.organizeSaved === 'optimized' ? 'optimized' : 'custom';
      setTripRoute(draft.tripRoute);
      setRouteIds(draft.routeIds);
      setRouteTouched(!!draft.routeTouched);
      setRouteEditing(true);
      setRouteOrganize(draft.organize === 'optimized' ? 'optimized' : 'custom');
      setRouteFocus(draft.focusId ? { id: draft.focusId, seq: 1 } : null);
      routeSnapshot.current = draft.snapshot || null;
      routeSavedOnce.current = !!draft.savedOnce;
      groupOrder.current = draft.groupOrder || null;
      return;
    }
    clearRouteDraft();
    mapRef.current?.closePopup();
    setTripRoute(tr);
    setRouteTouched(false);
    setRouteEditing(!!tr.edit);
    setRouteOrganize(tr.organize === 'optimized' || tr.organize === 'custom' ? tr.organize : tr.ordered ? 'custom' : 'optimized');
    setRouteFocus(null);
    restoredRouteIds.current = null;
    removedSlots.current = {};
    organizeSaved.current = tr.organize === 'optimized' || tr.organize === 'custom' ? tr.organize : tr.ordered ? 'custom' : 'optimized';
    routeSnapshot.current = null;
    routeSavedOnce.current = false;
    groupOrder.current = tr.source?.kind === 'group' ? tr.source.order || null : null;
    navigate(location.pathname, { replace: true, state: {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);

  const coordsRef = useRef(coords);
  coordsRef.current = coords;
  const hasFix = !!coords;
  useEffect(() => {
    if (!nav?.loading) return undefined;
    const from = (nav.req === 0 && nav.from) || coordsRef.current;
    if (!from) {
      if (geoError) {
        // waitingForFix: a slow GPS reports a timeout before its first fix;
        // the effect below picks the request back up once a fix comes in.
        setNav((cur) => cur && { ...cur, loading: false, error: 'Turn on location to get directions on the map.', waitingForFix: true });
      }
      return undefined;
    }
    let cancelled = false;
    const dest = nav.dest;
    // The mode the traveler picked, never dropped: Boat goes around the
    // islands, everything else is the road route in that mode.
    routeFor(from, dest, dest.mode || null)
      .then((data) => !cancelled && setNav((cur) => (cur?.dest === dest ? { ...cur, loading: false, data } : cur)))
      .catch(
        (e) =>
          !cancelled &&
          setNav((cur) =>
            cur?.dest === dest
              ? { ...cur, loading: false, error: friendlyError(e, "Couldn't get directions right now. Try again.") }
              : cur
          )
      );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav?.dest, nav?.req, nav?.loading, hasFix, geoError]);
  // The floating Ask AI button would sit on top of the steps sheet.
  useEffect(() => {
    document.body.classList.toggle('map-nav-open', !!nav);
    return () => document.body.classList.remove('map-nav-open');
  }, [nav]);
  const refreshNav = () => setNav((cur) => cur && { ...cur, loading: true, error: null, waitingForFix: false, req: cur.req + 1 });
  // Gave up for lack of a location (a watch timeout counts as an error before
  // the first fix): route as soon as a fix arrives, instead of leaving
  // "Turn on location" up while your pin is already on the map.
  useEffect(() => {
    if (hasFix && nav?.waitingForFix) refreshNav();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasFix, nav?.waitingForFix]);

  // Ordered once you have a location (GPS, else where you last were); the
  // order doesn't reshuffle as you move.
  // An itinerary's start you entered (tripRoute.start, owner 2026-12-15):
  // its stop 1, a fixed row 1 and pin 1 that can't be dragged or dropped,
  // with the landmarks numbered from 2. The route and its directions run
  // from it, not from where you are. It's never one of tripRoute.stops, so
  // Save writes back the landmarks' order only. One still being looked up
  // ({ name, pending: true }) keeps its number but has no pin, and the
  // route runs from where you are. It counts only as the Itinerary counts
  // it (numberedStart, lib/orderedStops.js).
  const tripStart = useMemo(() => numberedStart(tripRoute?.start || null, tripRoute?.stops || []), [tripRoute]);
  const tripStartPt = tripStart && !tripStart.pending ? tripStart : null;
  const tripOrigin = tripStartPt || coords || lastKnown || null;
  const hasTripOrigin = !!tripOrigin;
  // The best order through these stops from where the route starts (the
  // start you entered, else where you are, else the first stop).
  const optimizeIds = (stops) => buildNearestNeighborRoute(tripOrigin || stops[0], stops).map((st) => st.id);
  // The starting order: exactly the order the itinerary passed (`ordered`,
  // owner 2027-01-01: so the editor's numbers are the list's, whichever way
  // it's organized, and a GPS fix arriving never reshuffles it). The route
  // is re-optimized only when you tap Optimized route or put a stop back.
  // A route with no order of its own starts optimized from where you are.
  // A parked edit (routeEditDraft.js) keeps its own order.
  useEffect(() => {
    if (!tripRoute) return;
    if (restoredRouteIds.current) {
      restoredRouteIds.current = null;
      return;
    }
    if (routeTouched) return;
    const ids = tripRoute.ordered ? tripRoute.stops.map((st) => st.id) : optimizeIds(tripRoute.stops);
    setRouteIds(ids);
    // What Undo and Cancel go back to for this first round of editing.
    routeSnapshot.current = ids;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripRoute, hasTripOrigin]);
  const tripStopById = useMemo(() => new Map((tripRoute?.stops || []).map((st) => [st.id, st])), [tripRoute]);
  const orderedTrip = useMemo(() => {
    if (!tripRoute) return null;
    const stops = routeIds.map((id) => tripStopById.get(id)).filter(Boolean);
    return { origin: tripOrigin, stops: routeInOrder(tripOrigin, stops) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripRoute, routeIds, tripStopById, hasTripOrigin]);
  // The part of the route still to go (owner, 2027-01-01): stops you've
  // checked in keep their pin (green) and number, but the line, the leg
  // distances and the Google Maps links run only through the stops still to
  // go, as Start does (all of them once every stop is checked in, as on the
  // Itinerary). tripLegById: each to-go stop's leg and its index here.
  const tripToGo = useMemo(() => {
    if (!orderedTrip) return null;
    const left = orderedTrip.stops.filter((st) => !claimedMap[st.id]);
    const stops = left.length ? left : orderedTrip.stops;
    return { origin: orderedTrip.origin, stops: routeInOrder(orderedTrip.origin, stops) };
  }, [orderedTrip, claimedMap]);
  const tripLegById = new Map((tripToGo?.stops || []).map((st, i) => [st.id, { st, i }]));
  // The route's one numbering (lib/orderedStops.js), the same as the
  // Itinerary's: every row (here and in the edit panel), pin and
  // nav stop reads its number from here. tripStopEntries[i] is
  // orderedTrip.stops[i].
  const tripNumbered = useMemo(() => orderedStops(tripStart, orderedTrip?.stops || []), [tripStart, orderedTrip]);
  const tripStartEntry = tripNumbered.offset ? tripNumbered.entries[0] : null;
  const tripStopEntries = tripNumbered.entries.filter((e) => e.kind === 'stop');
  const tripNoById = new Map(tripStopEntries.map((e) => [e.key, e.n]));
  // Trip stops at one point (Matilda and Five5eeds) fan apart on screen so
  // each numbered pin can be tapped; the lines keep the true points.
  // The start fans out with them (a hotel that's also a stop): fan[0].
  const tripRouteFan = useMemo(() => {
    const fan = fanOutStops([...(tripStartPt ? [tripStartPt] : []), ...(tripRoute?.stops || [])]);
    return tripStartPt ? fan.slice(1) : fan;
  }, [tripRoute, tripStartPt]);
  const orderedTripFan = useMemo(() => fanOutStops([...(tripStartPt ? [tripStartPt] : []), ...(orderedTrip?.stops || [])]), [orderedTrip, tripStartPt]);
  const orderedStopFan = tripStartPt ? orderedTripFan.slice(1) : orderedTripFan;
  const navStopsFan = useMemo(() => (nav?.dest ? fanOutStops([nav.dest, ...(nav.queue || [])]) : []), [nav?.dest, nav?.queue]);
  // A trip by boat: each leg's route around the islands (useBoatLegs), for
  // the lines on the map and the leg lengths in the panel.
  const tripMode = tripRoute?.mode || null;
  const tripBoatLegs = useBoatLegs(
    tripMode === 'boat' && tripToGo ? tripToGo.stops.map((st, i) => [i === 0 ? tripToGo.origin : tripToGo.stops[i - 1], st]) : []
  );
  const editRoute = (fn) => {
    setRouteTouched(true);
    setRouteIds(fn);
  };
  // Stops put back on the route (a pin tap, Select all) go where they fit,
  // never tacked on the end (owner, 2027-01-01: the map read 3, 12, 4, 13):
  // on an optimized route the optimizer runs again over the stops on it; in
  // a custom order a stop taken off in this edit goes back to its old slot
  // (after the stop that was before it, else before the one after it),
  // and any other slots in where it adds the least walking (routing.js
  // cheapestInsertIndex), the rest of your order untouched.
  const withStopsBack = (ids, backIds) => {
    if (routeOrganize === 'optimized') return optimizeIds([...ids, ...backIds].map((x) => tripStopById.get(x)).filter(Boolean));
    const next = [...ids];
    backIds.forEach((x) => {
      const st = tripStopById.get(x);
      if (!st) return;
      const slot = removedSlots.current[x];
      let at = -1;
      if (slot?.prev && next.includes(slot.prev)) at = next.indexOf(slot.prev) + 1;
      else if (slot?.next && next.includes(slot.next)) at = next.indexOf(slot.next);
      else if (slot && !slot.prev && next.length) at = 0;
      if (at < 0) at = cheapestInsertIndex(tripOrigin, next.map((y) => tripStopById.get(y)).filter(Boolean), st);
      next.splice(at, 0, x);
    });
    return next;
  };
  // In edit mode a pin tap takes the stop off the route (remembering its
  // slot), or puts it back.
  const toggleRouteStop = (id) => {
    const i = routeIds.indexOf(id);
    if (i >= 0) removedSlots.current = { ...removedSlots.current, [id]: { prev: routeIds[i - 1] || null, next: routeIds[i + 1] || null } };
    editRoute((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : withStopsBack(ids, [id])));
  };
  // The editor's two ways to organize (TripRouteEditPanel): Optimized route
  // re-runs the optimizer now; Custom order keeps the order as it stands
  // for you to drag. Dragging a row makes it Custom order.
  // Either pick counts as a change, so Save writes it even when the order
  // itself comes out the same.
  const organizeRoute = (how) => {
    setRouteOrganize(how);
    setRouteTouched(true);
    if (how === 'optimized') editRoute((ids) => optimizeIds(ids.map((x) => tripStopById.get(x)).filter(Boolean)));
  };
  const reorderRoute = (ids) => {
    setRouteOrganize('custom');
    editRoute(() => ids);
  };
  // A row tapped in the editor's list: fly to its pin and open its callout.
  const goToRouteStop = (id) => {
    const st = tripStopById.get(id);
    if (!st) return;
    setRouteFocus((cur) => ({ id, seq: (cur?.seq || 0) + 1 }));
  };
  // The landmark page for a stop (View landmark on its callout). The
  // unsaved edit is parked first (lib/routeEditDraft.js), so Back finds the
  // route as you left it, nothing saved.
  const routeStopLandmark = (id) => {
    const lm = LANDMARK_BY_ID.get(id);
    if (lm) return { regionId: lm.regionId, id: lm.id };
    const custom = customLandmarks.find((c) => c.id === id);
    return custom?.region ? { regionId: custom.region, id: custom.id } : null;
  };
  // The Map's own history entry is tagged with the draft's token, so only a
  // Back to it brings the edit back.
  const openRouteStop = (id) => {
    const lm = routeStopLandmark(id);
    if (!lm || !tripRoute) return;
    const path = `/landmarks/${lm.regionId}/${lm.id}`;
    const token = `${path}@${Date.now()}`;
    const park = () => {
      saveRouteDraft({
        token,
        tripRoute,
        routeIds,
        routeTouched,
        organize: routeOrganize,
        organizeSaved: organizeSaved.current,
        removedSlots: removedSlots.current,
        snapshot: routeSnapshot.current,
        savedOnce: routeSavedOnce.current,
        groupOrder: groupOrder.current,
        focusId: id,
      });
      navigate(location.pathname, { replace: true, state: { routeDraft: token } });
    };
    openFromMap(path, undefined, undefined, park);
  };
  // Save: ends edit mode and writes the new order back to the itinerary
  // (routeSave.js), which then shows the way it was organized here
  // (Optimized route or Custom order). Undo puts the old order (and the
  // old sort) back.
  const saveRoute = () => {
    mapRef.current?.closePopup();
    setRouteFocus(null);
    setRouteEditing(false);
    const src = tripRoute?.source;
    const wasSaved = routeSavedOnce.current;
    routeSavedOnce.current = true;
    if (!src || !routeTouched) return;
    const solo = src.kind === 'solo';
    const before = solo ? [...(trip.byRegion[src.regionId] || [])] : [...(groupOrder.current || [])];
    const next = mergeRouteOrder(before, tripRoute.stops.map((st) => st.id), routeIds);
    // The way it's organized is saved too (owner, 2027-01-01): a new pick
    // with the same order still writes the sort, and only the sort.
    const orderChanged = !sameOrder(before, next);
    const prevOrganize = organizeSaved.current;
    if (!orderChanged && routeOrganize === prevOrganize) return;
    const sortKey = solo ? `itin-sort.v2.${src.regionId}` : `itin-sort.v2.group-${src.tripId}`;
    const prevSort = readPersisted(sortKey) ?? null;
    const prevIds = routeSnapshot.current || routeIds;
    const write = (ids, sort) => {
      writePersisted(sortKey, sort);
      if (!orderChanged) return;
      if (solo) {
        reorderLandmarks(src.regionId, ids);
        return;
      }
      groupOrder.current = ids;
      saveGroupOrder(ids);
    };
    // Try again re-sends this order, unless a newer one (Undo) replaced it.
    const saveGroupOrder = (ids) =>
      reorderGroupLandmarks({ id: src.tripId }, ids).catch((e) =>
        toast.show(friendlyError(e, "Couldn't save the new order."), {
          actionLabel: 'Try again',
          onAction: () => groupOrder.current === ids && saveGroupOrder(ids),
        })
      );
    write(next, routeOrganize);
    organizeSaved.current = routeOrganize;
    removedSlots.current = {};
    // Only the way it's organized changed: say which.
    toast.show(orderChanged ? `Saved this order to ${tripRoute.name}.` : `Saved: ${routeOrganize === 'optimized' ? 'Optimized route' : 'Custom order'}`, {
      tone: 'success',
      durationMs: 10000,
      actionLabel: 'Undo',
      onAction: () => {
        write(before, prevSort);
        setRouteIds(prevIds);
        organizeSaved.current = prevOrganize;
        setRouteOrganize(prevOrganize);
        routeSavedOnce.current = wasSaved;
        toast.show(orderChanged ? `Back to the order ${tripRoute.name} had before.` : `Back to ${prevOrganize === 'optimized' ? 'Optimized route' : 'Custom order'}.`, { tone: 'info' });
      },
    });
  };
  const editRouteAgain = () => {
    routeSnapshot.current = routeIds;
    removedSlots.current = {};
    setRouteEditing(true);
  };
  // Cancel: leave edit mode without saving anything. Before the first save
  // that goes back to the itinerary it came from.
  const cancelRouteEdit = () => {
    setRouteFocus(null);
    if (!routeSavedOnce.current) {
      setTripRoute(null);
      goBack(navigate, location, '/itinerary');
      return;
    }
    if (routeSnapshot.current) setRouteIds(routeSnapshot.current);
    setRouteOrganize(organizeSaved.current);
    removedSlots.current = {};
    setRouteEditing(false);
  };
  const selectAllRouteStops = () => editRoute((ids) => withStopsBack(ids, (tripRoute?.stops || []).map((st) => st.id).filter((id) => !ids.includes(id))));
  const startTripRoute = () => {
    if (!orderedTrip?.stops.length) return;
    // Each stop carries the trip's travel mode, so every leg is routed that way.
    const mode = tripRoute?.mode || undefined;
    // Every stop keeps its number; checked-in ones stay on the map (green)
    // but navigation heads for the first one still to go, then the rest
    // still to go (all of them, if every stop is checked in).
    const all = orderedTrip.stops.map((st, i) => ({ id: st.id, name: st.name, lat: st.lat, lng: st.lng, mode, n: tripStopEntries[i].n }));
    const toGo = all.filter((st) => !claimedMap[st.id]);
    const [first, ...rest] = toGo.length ? toGo : all;
    const from = tripStartEntry && !tripStartEntry.pending ? { name: tripStartEntry.name, lat: tripStartEntry.lat, lng: tripStartEntry.lng } : null;
    setFollowing(true);
    setNav({
      dest: first,
      queue: rest,
      from,
      loading: true,
      error: null,
      data: null,
      req: 0,
      active: true,
    });
    setTripRoute(null);
  };

  // Live navigation: where you are along the route on every GPS fix.
  const navRoute = useMemo(() => (nav?.data?.points?.length > 1 ? prepareRoute(nav.data) : null), [nav?.data]);
  const alongRef = useRef(0);
  const arrivedRef = useRef(false);
  useEffect(() => {
    alongRef.current = 0;
    arrivedRef.current = false;
  }, [navRoute]);
  const navActive = !!nav?.active;
  // Navigating an itinerary: the current stop's number and whether there's
  // a trip (more stops queued, or a numbered stop) to draw around it.
  const navStopNo = nav?.dest?.n ?? 1;
  const navTrip = !!nav && (nav.queue?.length > 0 || nav.dest?.n > 1);
  // The later legs of a trip by boat, around the islands like the current one.
  const navBoatLegs = useBoatLegs(
    nav?.dest?.mode === 'boat' && nav.queue?.length ? nav.queue.map((st, i) => [i === 0 ? nav.dest : nav.queue[i - 1], st]) : []
  );
  const progress = useMemo(
    () => (navActive && navRoute && coords ? navProgress(navRoute, coords, alongRef.current) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navActive, navRoute, coords?.lat, coords?.lng]
  );
  const [following, setFollowing] = useState(true);
  const offRouteCountRef = useRef(0);
  const lastRerouteRef = useRef(0);
  useEffect(() => {
    if (!progress) return;
    alongRef.current = progress.along;
    if (progress.arrived) arrivedRef.current = true;
    // After arriving, drifting off the line is just GPS noise: no reroute.
    if (arrivedRef.current || !progress.offRoute) {
      offRouteCountRef.current = 0;
      return;
    }
    offRouteCountRef.current += 1;
    if (offRouteCountRef.current >= OFF_ROUTE_FIXES && !nav.loading && Date.now() - lastRerouteRef.current > REROUTE_MS) {
      lastRerouteRef.current = Date.now();
      offRouteCountRef.current = 0;
      refreshNav();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress]);
  const startLiveNav = () => {
    setFollowing(true);
    setNav((cur) => cur && { ...cur, active: true });
  };
  const goToNextStop = () => {
    setFollowing(true);
    setNav((cur) =>
      cur?.queue?.length
        ? { dest: cur.queue[0], queue: cur.queue.slice(1), loading: true, error: null, data: null, req: 0, active: true }
        : null
    );
  };
  // Only the part of the route still ahead of you, once you're moving.
  const remainingPoints = useMemo(() => {
    if (!navRoute) return null;
    if (!progress || !coords) return navRoute.points;
    const i = navRoute.cum.findIndex((c) => c > progress.along);
    return i === -1 ? [[coords.lat, coords.lng]] : [[coords.lat, coords.lng], ...navRoute.points.slice(i)];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navRoute, progress]);
  useEffect(() => {
    document.body.classList.toggle('map-nav-active', navActive);
    return () => document.body.classList.remove('map-nav-active');
  }, [navActive]);
  // The route editor hides the category bar so the map shows the stops.
  const routeEditOpen = !!tripRoute && routeEditing && !nav;
  useEffect(() => {
    document.body.classList.toggle('map-route-editing', routeEditOpen);
    return () => document.body.classList.remove('map-route-editing');
  }, [routeEditOpen]);
  // The menu number (5 = 5 mi or 5 km, per the units setting).
  const [radiusOption, setRadiusMiles] = useZoomRadius(experiments ? 'test' : null);
  const radiusMiles = optionToMiles(radiusOption, units);

  // "Picked for you right now": a sheet over the map, signed in, once the
  // account's ratings have loaded. It steps aside (hidden, not unmounted)
  // for directions, a trip route and pin placement, which use the same spot
  // above the tab bar, and while the search or category panel is open
  // (their lists run down the screen). Opens on the top three every launch;
  // minimized lasts while the app is open, so it doesn't pop back up on
  // every visit to the Map tab.
  const { myReviewsLoaded } = useRatings();
  const [picksMinimized, setPicksMinimized] = useSessionState('map.picksMinimized', false);
  // The sheet opens showing only the category bar; swipe up for half the
  // screen (owner, 2026-11-09).
  const [picksPeek, setPicksPeek] = useSessionState('map.picksPeek', true);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  // Recent searches (item 7): remembered on Enter or when a result is
  // picked, shown while the open search field is empty.
  const recentSearches = useRecentSearches('map', user?.uid);
  const searchInputRef = useRef(null);
  // Which categories to plot (owner, 2026-11-07): the bar at the top picks
  // Select All or category emojis. The Map opens on Select All, with every
  // category still showing as a choice to narrow to (owner, 2026-12-30;
  // it used to open with none). null (nothing), 'all', or category ids.
  // Lasts while the app is open (switching tabs keeps it) and resets every
  // launch.
  const [mapCatsStored, setMapCats] = useSessionState('map.categories', MAP_CATEGORIES_DEFAULT);
  // My Places (MapCategoryBar): only your own private places, no landmark
  // pins. One subscription feeds the pins, the chip and search.
  const { uid: placesUid, places: myPlaces, ready: myPlacesReady } = usePrivatePlaces();
  const myPlacePins = useMemo(() => ownPrivatePins(myPlaces, placesUid), [myPlaces, placesUid]);
  // A value this Map no longer has (My Itinerary, left 2027-01-01) opens on
  // Select All, and so does My Places once nobody is signed in.
  const mapCatsRaw = !placesUid && mapCatsStored === MY_PLACES ? MAP_CATEGORIES_DEFAULT : currentMapCategories(mapCatsStored);
  useEffect(() => {
    if (mapCatsRaw !== mapCatsStored) setMapCats(mapCatsRaw);
  }, [mapCatsRaw, mapCatsStored, setMapCats]);
  const mapCats = useMemo(() => (Array.isArray(mapCatsRaw) ? normalizeCategories(mapCatsRaw) : mapCatsRaw), [mapCatsRaw]);
  const placesOn = mapCats === MY_PLACES;
  // An area drawn on the map (the + dial's pencil, Zillow style): only the
  // landmarks inside it show until it is cleared. [lat, lng] points, or null.
  const [drawnArea, setDrawnArea] = useSessionState('map.drawnArea', null);
  const [drawMode, setDrawMode] = useState(false);
  const [dialOpen, setDialOpen] = useState(false);
  const drawnShape = useMemo(() => (drawnArea?.length > 2 ? { area: [drawnArea] } : null), [drawnArea]);
  const passesFilter = (l) => passesMapCategories(mapCats, l) && (!drawnShape || inArea(l.lat, l.lng, drawnShape));

  // Moving a built-in landmark's pin: Admin Mode only (same as moving a
  // custom pin, or any other admin write) -- a drop saves the corrected
  // spot to the landmark_overrides collection (landmarkOverrides.js).
  // firestore.rules enforces this server-side too, not just here.
  const [pinSavedNote, setPinSavedNote] = useState(null);
  useEffect(() => {
    if (!pinSavedNote) return;
    const t = setTimeout(() => setPinSavedNote(null), 2500);
    return () => clearTimeout(t);
  }, [pinSavedNote]);
  const handlePinDragEnd = (l, e) => {
    const { lat, lng } = e.target.getLatLng();
    savePinPosition(l, { lat, lng });
  };
  // Optimistic: the pin stays where you dropped it and says "Saved" right
  // away; if the write fails it hops back to where it was, with a Retry.
  const savePinPosition = (l, pos) => {
    const key = `${l.regionId}/${l.id}`;
    const before = overridesRef.current[key];
    runOptimistic({
      apply: () => {
        setSavedOverrides((prev) => ({ ...prev, [key]: pos }));
        setPinSavedNote(l.name);
      },
      commit: async () => {
        await saveLandmarkPosition({ region: l.regionId, id: l.id, name: l.name, ...pos, userId: user?.uid });
        // Other screens read the corrected spot from the shared edits context.
        reloadLandmarkEdits?.();
      },
      rollback: () => {
        setPinSavedNote(null);
        setSavedOverrides((prev) => {
          const next = { ...prev };
          if (before) next[key] = before;
          else delete next[key];
          return next;
        });
      },
      toast,
      errorMessage: `Couldn't save the new spot for ${l.name}, so it's back where it was.`,
      retry: () => savePinPosition(l, pos),
    });
  };

  // A pin dropped by long-pressing an exact spot on the map -- lets you
  // pinpoint somewhere that isn't one of the built-in landmarks (e.g. a
  // specific building on a campus) and carry that exact location straight
  // into Add Landmark instead of having to re-find it there.
  // A guest is asked to sign in instead (the popup's words).
  const [pinDrop, setPinDrop] = useState(null);
  const dropPin = (at) => {
    mapRef.current?.closePopup();
    setDialOpen(false);
    setSearchOpen(false);
    setPinDrop(at);
  };
  // Tapping a landmark draws its radius bubble (src/lib/landmarkBubble.js).
  const [bubble, setBubble] = useState(null); // { key, lat, lng, radius }

  // "+" no longer jumps straight into Add Landmark -- it drops into this
  // mode instead: a crosshair stays fixed at the screen's center while you
  // pan the map underneath it, and every other control hides so the map
  // is the only thing on screen until you confirm with Done (or back out
  // with Cancel).
  const [placingPin, setPlacingPin] = useState(false);
  useEffect(() => {
    document.body.classList.toggle('pin-placing', placingPin);
    return () => document.body.classList.remove('pin-placing');
  }, [placingPin]);

  const startPlacingPin = () => {
    setPinDrop(null);
    setSearchOpen(false);
    setPlacingPin(true);
  };

  const confirmPinPlacement = () => {
    const center = mapRef.current?.getCenter();
    if (!center) return;
    setPlacingPin(false);
    navigate('/add-landmark', { state: { lat: center.lat, lng: center.lng } });
  };

  // Pin corrections made in "Move pins" mode, shared for everyone via
  // Firestore -- applied wherever a landmark's position is used below
  // (markers, search, nearby, and the "See it on the Map" highlight pin)
  // instead of falling back to the static source data's position.
  const [savedOverrides, setSavedOverrides] = useState({});
  // Latest values for the optimistic handlers below, which live inside
  // memoized markers and so can hold an older render's closure.
  const overridesRef = useRef(savedOverrides);
  overridesRef.current = savedOverrides;

  // Custom (user-submitted) landmarks, added via the dedicated "Add
  // Landmark" page and merged onto the map alongside the built-in ones.
  const [customLandmarks, setCustomLandmarks] = useState([]);
  const customLandmarksRef = useRef(customLandmarks);
  customLandmarksRef.current = customLandmarks;

  const inDrawn = (p) => !drawnShape || inArea(p.lat, p.lng, drawnShape);
  // Framed once each time My Places is picked (not on a return to the Map
  // with it already on, which keeps where you were).
  const [placesFitKey, setPlacesFitKey] = useState(0);
  const pickMapCats = (v) => {
    if (v === MY_PLACES && mapCats !== MY_PLACES) setPlacesFitKey((k) => k + 1);
    setMapCats(v);
  };

  // Whether a place the map highlights on its own (the focus pin, a search
  // result) may show for the bar's choice (owner, 2026-12-31: once
  // categories are picked, only places in them stay, gold pin and label
  // included). Nothing picked keeps it: the Select All callout (catUrgent)
  // points at it. A place that isn't a landmark (a city, a web place) only
  // shows under Select All.
  const highlightPasses = (p) => {
    if (!p) return false;
    if (mapCats == null) return true;
    const key = p.regionId && p.id ? `${p.regionId}/${p.id}` : null;
    // My Places shows your places only: no landmark, city or web place.
    if (placesOn) return false;
    const lm = key ? catalogLandmark(p.regionId, p.id) : null;
    const custom = key && !lm ? customLandmarks.find((c) => c.region === p.regionId && c.id === p.id) : null;
    const l = lm || (custom ? { ...custom, categories: custom.categories || [] } : null);
    if (!l) return mapCats === 'all' && inDrawn(p);
    return passesFilter({ ...l, lat: p.lat, lng: p.lng });
  };

  // The built-in pins always show; these two only add community pins and
  // pin corrections on top. If either fails, one quiet toast offers a retry
  // instead of the map silently missing pins.
  const loadSharedPins = useCallback(() => {
    Promise.allSettled([
      getLandmarkOverrides().then(setSavedOverrides),
      getCustomLandmarks().then(setCustomLandmarks),
    ]).then((results) => {
      const failed = results.find((r) => r.status === 'rejected');
      if (failed) {
        toast.show(friendlyError(failed.reason, "Couldn't load community-added pins."), {
          actionLabel: 'Try again',
          onAction: loadSharedPins,
        });
      }
    });
  }, [toast]);
  useEffect(() => {
    loadSharedPins();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Optimistic: the pin disappears on tap and comes back (with Retry) if
  // the delete is refused.
  const removeCustomLandmark = (docId) => {
    const removed = customLandmarksRef.current.find((l) => l.docId === docId);
    runOptimistic({
      apply: () => {
        mapRef.current?.closePopup();
        setCustomLandmarks((prev) => prev.filter((l) => l.docId !== docId));
      },
      commit: async () => {
        await deleteCustomLandmark(docId);
        // Drop it from this device's itinerary too, so no ghost stop is left behind.
        if (removed?.region) removeLandmark(docId, removed.region);
      },
      rollback: () =>
        removed && setCustomLandmarks((prev) => (prev.some((l) => l.docId === docId) ? prev : [...prev, removed])),
      toast,
      errorMessage: "Couldn't remove that pin, so we put it back.",
      retry: () => removeCustomLandmark(docId),
    });
  };

  // The landmark you picked from search results — highlighted the same way
  // as "See it on the Map" from a landmark's detail page.
  const [searchFocus, setSearchFocus] = useState(null);
  // A city or neighborhood picked from search (data/places.js) lights up its
  // outline for 1.5 s after the map arrives, so you can see where it is.
  const [areaFlash, setAreaFlash] = useState(null);
  useEffect(() => {
    if (!areaFlash) return undefined;
    const t = setTimeout(() => setAreaFlash(null), 1500);
    return () => clearTimeout(t);
  }, [areaFlash]);

  // Capture the "fly to this landmark" request once (set when you view a
  // landmark), then clear the shared value so a later plain Map open doesn't
  // keep re-focusing it. The captured copy stays for this map view — it centers
  // the map AND drops a bright, named pin so you know exactly which one it is.
  // "Show on Landmark Hunters map" on a place Mapr named (MaprPlaceLink,
  // owner 2026-12-29) arrives as location.state.focusPlace and is focused
  // the same way: centered, with its named pin.
  // explicit: asked for by name ("See it on the Map", Mapr's "Show on
  // map"), so it shows even outside the picked categories until they're
  // changed; cats: the bar's choice when it arrived. A landmark you only
  // viewed (LandmarkDetail sets the point as it opens) shows only when it
  // passes the bar (highlightPasses).
  const [focusLandmark, setFocusLandmark] = useState(() => {
    const asked = mapFocusFromState(location.state);
    if (asked) return { ...asked, explicit: true, cats: mapCatsRaw };
    return mapFocusPoint ? { ...mapFocusPoint, cats: mapCatsRaw } : null;
  });
  useEffect(() => {
    if (mapFocusPoint) setMapFocusPoint(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const place = mapFocusFromState(location.state);
    if (!place) return;
    setFocusLandmark({ ...place, explicit: true, cats: mapCatsRaw });
    // Already on the Map: fly there (a fresh Map frames it on its own).
    flyMap(mapRef.current, [place.lat, place.lng], 17);
    navigate(location.pathname, { replace: true, state: {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);
  // LandmarkDetail snapshots the landmark's static lat/lng when it sets this
  // up -- apply any drag-to-fix correction here too, or the highlighted
  // "you came from here" pin sits at the OLD spot while the real marker (in
  // `markers` below) sits at the corrected one, which looks like two pins
  // for one landmark.
  const focusLandmarkPos = useMemo(() => {
    if (!focusLandmark) return null;
    const savedPos =
      focusLandmark.regionId && focusLandmark.id ? savedOverrides[`${focusLandmark.regionId}/${focusLandmark.id}`] : null;
    return { ...focusLandmark, lat: savedPos?.lat ?? focusLandmark.lat, lng: savedPos?.lng ?? focusLandmark.lng };
  }, [focusLandmark, savedOverrides]);
  // A landmark you just viewed is pinned on the map, but with nothing
  // picked it can't be tapped: say so loudly, and nudge again on every tap
  // on the map until Select All or a category is picked.
  const catUrgent = mapCats == null && focusLandmarkPos ? focusLandmarkPos.name || 'this place' : null;
  // The gold focus pin and its label: only for a place the bar lets
  // through, or one asked for by name while the bar is as it was then.
  const showFocus = !!focusLandmarkPos && (highlightPasses(focusLandmarkPos) || (focusLandmarkPos.explicit && focusLandmarkPos.cats === mapCatsRaw));
  // A search result you picked is asked for by name: it shows as picked,
  // and after the bar changes only if it passes. A city, state or country
  // (no page) is an area label, not a place, so it always shows.
  const searchAt = /^\/landmarks\/([^/]+)\/([^/]+)$/.exec(searchFocus?.path || '');
  const showSearchFocus =
    !!searchFocus &&
    (!searchAt || searchFocus.cats === mapCatsRaw || highlightPasses({ regionId: searchAt[1], id: searchAt[2], lat: searchFocus.lat, lng: searchFocus.lng }));
  // A pin's radius bubble goes with its pin when the bar hides it.
  useEffect(() => setBubble(null), [mapCats]);
  const [catNudge, setCatNudge] = useState(0);

  // The city you actively opened this session (list / detail / itinerary). The
  // map frames it when present; on a cold launch it's null, so we fall back to
  // your GPS location instead of the last city you looked at.
  const regionBounds = useMemo(() => {
    const r = mapFocus ? getRegion(mapFocus) : null;
    if (!r?.landmarks?.length) return null;
    const lats = r.landmarks.map((l) => l.lat);
    const lngs = r.landmarks.map((l) => l.lng);
    return [
      [Math.min(...lats), Math.min(...lngs)],
      [Math.max(...lats), Math.max(...lngs)],
    ];
  }, [mapFocus]);

  // The city the map opens on before (or without) a location fix: the city
  // you browse (Landmarks / Itinerary), else Miami.
  const homeBounds = useMemo(() => {
    const r = getRegion(trip?.activeRegion) || getRegion('miami');
    const pts = (r?.landmarks || []).filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lng));
    if (!pts.length) return null;
    // The middle of the city's places (trim the far outliers on each side).
    const trim = (arr) => {
      const v = [...arr].sort((a, b) => a - b);
      const k = Math.floor(v.length * 0.1);
      return [v[k], v[v.length - 1 - k]];
    };
    const [la0, la1] = trim(pts.map((l) => l.lat));
    const [ln0, ln1] = trim(pts.map((l) => l.lng));
    return [
      [la0, ln0],
      [la1, ln1],
    ];
  }, [trip?.activeRegion]);

  // Opened from an itinerary: frame all of its stops (captured once, so
  // later changes don't yank the map around while you're using it).
  const [stopBounds] = useState(() => {
    if (!mapFocusStops?.length) return null;
    const lats = mapFocusStops.map((p) => p.lat);
    const lngs = mapFocusStops.map((p) => p.lng);
    return [
      [Math.min(...lats), Math.min(...lngs)],
      [Math.max(...lats), Math.max(...lngs)],
    ];
  });

  const handleRadiusChange = (e) => chooseRadius(Number(e.target.value));
  // One distance for the Map and its sheet (owner, 2026-11-08): the menu,
  // the sheet's Within chips and its "Widen to" button all set this.
  const chooseRadius = (n) => {
    setRadiusMiles(n);
    const miles = optionToMiles(n, units);
    if (coords && mapRef.current) {
      flyMap(mapRef.current, [coords.lat, coords.lng], zoomForRadiusMiles(mapRef.current, coords.lat, miles));
    }
  };

  const handleAdd = (landmark) => {
    toggleLandmark(landmark.id, landmark.regionId);
  };

  const searchResults = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return [];
    // Results near the traveler rank above equal matches on the other side of
    // the world (e.g. "Far" in Miami should not lead with Madrid).
    const here = coords || lastKnown || null;
    const near = (lat, lng) =>
      here && Number.isFinite(lat) && Number.isFinite(lng) ? proximityBonus(distanceMeters(here.lat, here.lng, lat, lng)) : 0;
    // Includes the city/region name, category labels and facts too, joined
    // into one haystack -- so a query like "Miami F1" finds the Miami
    // International Autodrome even though no single field says "Miami F1"
    // verbatim (see matchesSearch: every WORD in the query has to appear
    // somewhere in the haystack, not the whole phrase in one field).
    const landmarkMatches = ALL_LANDMARKS.map((l) => {
      const categoryLabels = l.categories?.map((c) => CATEGORY_LABEL[c]).filter(Boolean) ?? [];
      const details = [l.summary, getRegion(l.regionId)?.name, ...categoryLabels, ...(l.facts ?? [])].join(' ');
      return { l, score: searchScore(l.name, details, term) };
    }).filter((x) => x.score > 0).map(({ l, score }) => {
      // A drag-to-fix correction (savedOverrides) has to win here too, or
      // jumping to a landmark via search flies you back to its original,
      // wrong spot -- right next to where the corrected pin actually sits,
      // which reads as two of it on the map.
      const savedPos = savedOverrides[`${l.regionId}/${l.id}`];
      return {
        // A landmark's own id is only unique within its region (two cities
        // can both have a "the-battery"), so the region has to be part of
        // the key too -- otherwise two different results collide on one
        // React key and the list can visibly duplicate/misrender as you type.
        id: `landmark-${l.regionId}-${l.id}`,
        path: `/landmarks/${l.regionId}/${l.id}`,
        name: l.name,
        sub: getRegion(l.regionId)?.name,
        lat: savedPos?.lat ?? l.lat,
        lng: savedPos?.lng ?? l.lng,
        zoom: 17,
        score: score + near(savedPos?.lat ?? l.lat, savedPos?.lng ?? l.lng),
      };
    });
    // User-submitted landmarks were never searchable here -- only via the
    // map pins themselves or the Landmarks tab. Same id/key pattern as the
    // static matches above, just namespaced with "custom-" since a custom
    // landmark's own id (from customLandmarks.js) is already globally
    // unique on its own.
    const customMatches = customLandmarks
      .map((l) => ({ l, score: searchScore(l.name, [l.summary, getRegion(l.region)?.name].join(' '), term) }))
      .filter((x) => x.score > 0)
      .map(({ l, score }) => ({
        id: `custom-${l.docId}`,
        path: `/landmarks/${l.region}/${l.id}`,
        name: l.name,
        sub: getRegion(l.region)?.name,
        lat: l.lat,
        lng: l.lng,
        zoom: 17,
        score: score + near(l.lat, l.lng),
      }));
    // Typing a place's whole name ("miami") puts that city or country first,
    // above the many landmarks whose names start with it.
    const exact = (name) => name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') === term.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const placeMatches = SEARCHABLE_PLACES.map((p) => ({ ...p, score: searchScore(p.name, '', term) + (exact(p.name) ? 20 : 0) })).filter((p) => p.score > 0);
    // Your own My Places, by name (only yours: myPlacePins). Picking one
    // pans to its pin; it never goes to the server's smart search.
    const privateMatches = myPlacePins
      .map((p) => ({ p, score: searchScore(p.name, '', term) }))
      .filter((x) => x.score > 0)
      .map(({ p, score }) => ({
        id: `private-${p.id}`,
        private: true,
        name: p.name,
        sub: `My Places \u00B7 ${kindOf(p.kind).label}`,
        lat: p.lat,
        lng: p.lng,
        zoom: 17,
        score: score + near(p.lat, p.lng),
      }));
    // Best match first -- a name match beats a word buried in a description.
    return [...landmarkMatches, ...customMatches, ...privateMatches, ...placeMatches].sort((a, b) => b.score - a.score).slice(0, 8);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- packsVersion: imported places join ALL_LANDMARKS in place
  }, [searchTerm, savedOverrides, customLandmarks, myPlacePins, coords, lastKnown, packsVersion]);

  // AI fallback when the word search finds little: catalog on the server,
  // custom landmarks sent along.
  const customSearchItems = useMemo(
    () => customLandmarks.map((l) => ({ id: `custom:${l.docId}`, text: landmarkSearchText(l, getRegion(l.region)?.name) })),
    [customLandmarks]
  );
  const smart = useSmartSearch({ query: searchTerm, localCount: searchResults.length, catalog: true, items: customSearchItems });
  const smartResults = useMemo(() => {
    const seen = new Set(searchResults.map((r) => r.id));
    return smart.ids
      .map((id) => {
        if (id.startsWith('custom:')) {
          const l = customLandmarks.find((c) => c.docId === id.slice(7));
          return l && { id: `custom-${l.docId}`, path: `/landmarks/${l.region}/${l.id}`, name: l.name, sub: getRegion(l.region)?.name, lat: l.lat, lng: l.lng, zoom: 17 };
        }
        const [rid, lid] = id.split('/');
        const l = ALL_LANDMARKS.find((x) => x.regionId === rid && x.id === lid);
        if (!l) return null;
        const savedPos = savedOverrides[`${l.regionId}/${l.id}`];
        return {
          id: `landmark-${l.regionId}-${l.id}`,
          path: `/landmarks/${l.regionId}/${l.id}`,
          name: l.name,
          sub: getRegion(l.regionId)?.name,
          lat: savedPos?.lat ?? l.lat,
          lng: savedPos?.lng ?? l.lng,
          zoom: 17,
        };
      })
      .filter((r) => r && !seen.has(r.id));
  }, [smart.ids, searchResults, customLandmarks, savedOverrides]);

  const selectSearchResult = (result) => {
    recentSearches.add(searchTerm);
    if (result.private) {
      // One of your places: its own pin is the highlight (no gold landmark pin).
      setSearchFocus(null);
      setSearchOpen(false);
      setSearchTerm('');
      setAreaFlash(null);
      flyMap(mapRef.current, [result.lat, result.lng], result.zoom);
      return;
    }
    setSearchFocus({ ...result, cats: mapCatsRaw });
    setSearchOpen(false);
    setSearchTerm('');
    setAreaFlash(null);
    const map = mapRef.current;
    // States and countries keep their outlines in a separate file, loaded
    // only when one is picked (it is large).
    const outline =
      result.kind === 'state' || result.kind === 'country'
        ? import('../data/placeAreas.json').then((m) => m.default[result.id] || null).catch(() => null)
        : Promise.resolve(result.area || null);
    if (map && (result.kind || result.area || result.radius)) {
      map.once('moveend', async () => {
        const area = await outline;
        if (area || result.radius) setAreaFlash({ ...result, area, at: Date.now() });
      });
    }
    flyMap(map, [result.lat, result.lng], result.zoom);
  };

  const toggleSearch = () => {
    setSearchOpen((open) => !open);
    setSearchTerm('');
  };

  // A live, distance-sorted view of what's closest right now, shown in the
  // search panel before you type anything. Only meaningful with a real GPS
  // fix, so it's just not offered without one.
  // Measured from a ~110 m grid, so GPS jitter while standing still doesn't
  // reshuffle (and mis-tap) the rows.
  const listLat = coords ? Math.round(coords.lat * 1000) / 1000 : null;
  const listLng = coords ? Math.round(coords.lng * 1000) / 1000 : null;
  const nearbyList = useMemo(() => {
    if (listLat == null) return [];
    const all = [
      ...ALL_LANDMARKS.map((l) => {
        const savedPos = savedOverrides[`${l.regionId}/${l.id}`];
        return {
          id: `landmark-${l.regionId}-${l.id}`,
          path: `/landmarks/${l.regionId}/${l.id}`,
          name: l.name,
          region: l.regionId,
          landmarkId: l.id,
          lat: savedPos?.lat ?? l.lat,
          lng: savedPos?.lng ?? l.lng,
        };
      }),
      ...customLandmarks.map((l) => ({ id: `custom-${l.docId}`, path: `/landmarks/${l.region}/${l.id}`, name: l.name, region: l.region, landmarkId: l.id, lat: l.lat, lng: l.lng })),
    ];
    return all
      .map((l) => ({ ...l, meters: distanceMeters(listLat, listLng, l.lat, l.lng) }))
      .sort((a, b) => a.meters - b.meters)
      .slice(0, 12);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- packsVersion: imported places join ALL_LANDMARKS in place
  }, [listLat, listLng, customLandmarks, savedOverrides, packsVersion]);

  // Build the markers once and reuse the same elements across re-renders. GPS
  // ticks update `coords` several times a minute; if the markers were rebuilt
  // inline each time, the whole cluster layer (and any open popup) would tear
  // down and flash. We only rebuild when something that actually changes a pin
  // or its popup changes — the itinerary selection, check-in state, or user —
  // NOT on location updates. CheckInButton reads live coords from context
  // itself, so the open popup still updates without rebuilding the cluster.
  // Plot EVERY landmark, in every city, all the time — clustering keeps the map
  // uncluttered (world view shows a few number bubbles; zoom into a city and
  // they break apart into individual pins). This lets you zoom out, spot a city,
  // and zoom in to its landmarks even when you're on another continent.
  // Pins that share a point (Matilda and Five5eeds, one building) are fanned
  // out on screen so each can be seen and tapped; the marker, popup,
  // directions and check-in keep the true point.
  const pinFan = useMemo(
    () =>
      fanOutPins([
        ...ALL_LANDMARKS.filter(passesFilter).map((l) => {
          const at = savedOverrides[`${l.regionId}/${l.id}`] || l;
          return { id: `${l.regionId}/${l.id}`, lat: at.lat, lng: at.lng };
        }),
        ...customLandmarks.filter(passesFilter).map((l) => ({ id: `custom/${l.docId}`, lat: l.lat, lng: l.lng })),
      ]),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- passesFilter only reads mapCats and drawnShape; packsVersion: imported places join ALL_LANDMARKS in place
    [savedOverrides, customLandmarks, mapCats, drawnShape, packsVersion]
  );

  const markers = useMemo(
    () =>
      ALL_LANDMARKS.filter(passesFilter).map((l) => {
        // Admin Mode's live edit, if any -- id/regionId/lat/lng never
        // change this way (position is savedOverrides' job, just below),
        // only the display fields (name/category/summary/etc).
        const landmark = applyEdit(l);
        const isSelected = getRegionSelection(l.regionId).includes(l.id);
        const region = getRegion(l.regionId);
        const isClaimed = !!claimedMap[l.id];
        // A pin tap opens the square popup card (owner, 2026-11-23: back
        // again); the card or its photo opens the full page, and that page's
        // "Back to map" returns to this same spot and zoom (openFromMap).
        const goToDetails = (e) => openFromMap(`/landmarks/${l.regionId}/${l.id}`, undefined, popupPhoto(e));
        // A tap on the card itself (not on one of its buttons or links).
        const cardTap = (e) => {
          if (e.target.closest('button, a, input, select, textarea, [role="button"]')) return;
          goToDetails(e);
        };
        const savedPos = savedOverrides[`${l.regionId}/${l.id}`];
        const position = savedPos
          ? stablePosition(`${l.regionId}/${l.id}`, savedPos.lat, savedPos.lng)
          : stablePosition(`${l.regionId}/${l.id}`, l.lat, l.lng);
        return (
          <Marker
            key={`${l.regionId}/${l.id}`}
            position={position}
            icon={pinIcon(isClaimed, isSelected, isIslandPlace(l), pinFan.get(`${l.regionId}/${l.id}`))}
            draggable={adminMode}
            eventHandlers={{
              ...(adminMode ? { dragend: (e) => handlePinDragEnd(l, e) } : {}),
              popupopen: () => setBubble({ key: `${l.regionId}/${l.id}`, lat: position[0], lng: position[1], radius: bubbleRadius(landmark) }),
              popupclose: () => setBubble((b) => (b?.key === `${l.regionId}/${l.id}` ? null : b)),
            }}
          >
            <Popup autoPanPaddingTopLeft={POPUP_PAN_TOP_LEFT} autoPanPaddingBottomRight={POPUP_PAN_BOTTOM_RIGHT}>
              <div className="map-popup" onClick={cardTap} style={{ cursor: 'pointer' }}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={goToDetails}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      goToDetails(e);
                    }
                  }}
                  className="map-popup-photo"
                  style={{ cursor: 'pointer' }}
                  title="Tap for details"
                >
                  <LandmarkThumb landmark={landmark} width={228} height={110} myPhoto={myPhotos[l.id]?.[0]} />
                </div>
                <div className="quick-rate-row" style={{ marginTop: 8 }}>
                  <h4 style={{ margin: 0 }}>{landmark.name}</h4>
                  <QuickRateButton landmark={landmark} />
                </div>
                {/* The Itinerary's short description, shown only in the tapped pin's popup (owner, 2026-11-18). */}
                <p className="map-popup-desc">{descriptionLine(landmark)}</p>
                <p style={{ margin: '2px 0 8px', fontSize: '0.72rem', color: 'var(--color-parchment-dim)' }}>
                  {region?.name}
                </p>
                {/* A mall's store count; opens its page at the Stores list. */}
                <MallStoresLine landmark={landmark} regionId={l.regionId} onOpen={() => openFromMap(`/landmarks/${l.regionId}/${l.id}`, { focus: 'stores' })} />
                {googleMap && <MapPopupRating landmark={landmark} />}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '0 0 8px' }}>
                  {landmark.categories.map((c) => (
                    <span key={c} className="tag">
                      {CATEGORY_LABEL[c]}
                    </span>
                  ))}
                  <AdmissionTag landmark={landmark} short />
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${isSelected ? 'btn-success' : 'btn-primary'}`}
                    onClick={() => handleAdd(landmark)}
                  >
                    {isSelected ? '✓ Added to Itinerary' : 'Add to Itinerary'}
                  </button>
                  <DirectionsButton place={landmark} name={landmark.name} lat={position[0]} lng={position[1]} className="btn btn-ghost btn-sm">
                    {'\u{1F9ED}'} Directions
                  </DirectionsButton>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={goToDetails}>
                    Details
                  </button>
                  <SaveLandmarkButton landmark={landmark} regionId={l.regionId} className="btn btn-ghost btn-sm" withLabel />
                  <ShareLandmarkButton landmark={{ ...landmark, lat: position[0], lng: position[1] }} regionId={l.regionId} className="btn btn-ghost btn-sm" />
                </div>
                <div style={{ marginTop: 8 }}>
                  <CheckInButton
                    landmark={landmark}
                    user={user}
                    firebaseEnabled={firebaseEnabled}
                    claimedMap={claimedMap}
                    checkingIn={checkingIn}
                    onCheckIn={checkIn}
                    className="btn-block"
                  />
                </div>
              </div>
            </Popup>
          </Marker>
        );
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // eslint-disable-next-line react-hooks/exhaustive-deps -- passesFilter only reads mapCats and drawnShape
    [trip.byRegion, claimedMap, checkingIn, user, firebaseEnabled, savedOverrides, mapCats, drawnShape, adminMode, applyEdit, packsVersion, myPhotos, googleMap, pinFan]
  );

  // Admin Mode's pin-move for a custom landmark -- separate from the
  // built-in drag-to-fix above (that one writes to landmark_overrides
  // instead). This writes straight onto the custom landmark's own doc,
  // admin-only per firestore.rules just like the built-in one is.
  const handleCustomPinDragEnd = (l, e) => {
    const { lat, lng } = e.target.getLatLng();
    runOptimistic({
      apply: () => setCustomLandmarks((prev) => prev.map((x) => (x.docId === l.docId ? { ...x, lat, lng } : x))),
      commit: () => updateCustomLandmark(l.docId, { lat, lng }),
      // Revert this one pin on failure -- everything else stays as-is.
      rollback: () =>
        setCustomLandmarks((prev) => prev.map((x) => (x.docId === l.docId ? { ...x, lat: l.lat, lng: l.lng } : x))),
      toast,
      errorMessage: `Couldn't move ${l.name}, so it's back where it was.`,
    });
  };

  const customMarkers = useMemo(
    () =>
      customLandmarks.filter(passesFilter).map((l) => {
        const region = getRegion(l.region);
        // Same shape as a built-in landmark (regionId, categories/free
        // defaulted) so this popup can be the exact same one `markers`
        // renders below -- a custom landmark deserves the full card
        // (photo, category tags, Add to Itinerary, Details, Check In),
        // not a stripped-down one just for living in Firestore instead of
        // the static catalog. Still needs both regionId (claimCheckIn/
        // leaderboard) and region (submitReview's review doc) -- omitting
        // the latter used to write `region: undefined` into the review,
        // which the Firestore SDK rejects client-side.
        const landmark = {
          ...l,
          regionId: l.region,
          categories: l.categories || [],
          images: l.images || [],
          facts: l.facts || [],
          free: l.free ?? true,
        };
        const isSelected = getRegionSelection(l.region).includes(l.id);
        const isClaimed = !!claimedMap[l.id];
        const goToDetails = (e) => navigateWithTransition(navigate, `/landmarks/${l.region}/${l.id}`, { el: popupPhoto(e) });
        return (
          <Marker
            key={l.docId}
            position={stablePosition(`custom/${l.docId}`, l.lat, l.lng)}
            icon={pinIcon(isClaimed, isSelected, isIslandPlace(l), pinFan.get(`custom/${l.docId}`))}
            draggable={adminMode}
            eventHandlers={{
              ...(adminMode ? { dragend: (e) => handleCustomPinDragEnd(l, e) } : {}),
              popupopen: (e) => {
                const at = e.target.getLatLng();
                setBubble({ key: `custom/${l.docId}`, lat: at.lat, lng: at.lng, radius: bubbleRadius(l) });
              },
              popupclose: () => setBubble((b) => (b?.key === `custom/${l.docId}` ? null : b)),
            }}
          >
            <Popup autoPanPaddingTopLeft={POPUP_PAN_TOP_LEFT} autoPanPaddingBottomRight={POPUP_PAN_BOTTOM_RIGHT}>
              <div className="map-popup">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={goToDetails}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      goToDetails(e);
                    }
                  }}
                  className="map-popup-photo"
                  style={{ cursor: 'pointer' }}
                  title="Tap for details"
                >
                  <LandmarkThumb landmark={landmark} width={228} height={110} myPhoto={myPhotos[l.id]?.[0]} />
                </div>
                <div className="quick-rate-row" style={{ marginTop: 8 }}>
                  <h4 style={{ margin: 0 }}>{l.name}</h4>
                  <QuickRateButton landmark={landmark} />
                </div>
                <p className="map-popup-desc">{descriptionLine(l)}</p>
                <p style={{ margin: '2px 0 8px', fontSize: '0.72rem', color: 'var(--color-parchment-dim)' }}>
                  {region?.name || 'Custom pin'}
                </p>
                {/* The Google rating once its Google listing is linked
                    (api/_lib/customRatingMatch.js), Google's map only. */}
                {googleMap && <MapPopupRating landmark={landmark} />}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '0 0 8px' }}>
                  {landmark.categories.map((c) => (
                    <span key={c} className="tag">
                      {CATEGORY_LABEL[c]}
                    </span>
                  ))}
                  <AdmissionTag landmark={landmark} short />
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {/* A pin far from every curated city has no city itinerary to join. */}
                  {getRegion(l.region) && (
                    <button
                      type="button"
                      className={`btn btn-sm ${isSelected ? 'btn-success' : 'btn-primary'}`}
                      onClick={() => handleAdd(landmark)}
                    >
                      {isSelected ? '✓ Added to Itinerary' : 'Add to Itinerary'}
                    </button>
                  )}
                  <DirectionsButton place={l} name={l.name} lat={l.lat} lng={l.lng} className="btn btn-ghost btn-sm">
                    {'\u{1F9ED}'} Directions
                  </DirectionsButton>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={goToDetails}>
                    Details
                  </button>
                  {/* Saved anywhere (owner, 2026-12-31); a pin with no city has no favorite key. */}
                  {l.region && <SaveLandmarkButton landmark={l} regionId={l.region} className="btn btn-ghost btn-sm" withLabel />}
                  <ShareLandmarkButton landmark={l} regionId={l.region} className="btn btn-ghost btn-sm" />
                </div>
                <div style={{ marginTop: 8 }}>
                  <CheckInButton
                    landmark={landmark}
                    user={user}
                    firebaseEnabled={firebaseEnabled}
                    claimedMap={claimedMap}
                    checkingIn={checkingIn}
                    onCheckIn={checkIn}
                    className="btn-block"
                  />
                </div>
                {user && (l.createdBy === user.uid || (isAdmin(user.email) && adminMode)) && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm btn-block"
                    style={{ marginTop: 8 }}
                    onClick={() => removeCustomLandmark(l.docId)}
                  >
                    {'\u{1F5D1}'} Remove Pin
                  </button>
                )}
              </div>
            </Popup>
          </Marker>
        );
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- passesFilter only reads mapCats and drawnShape
    [customLandmarks, claimedMap, checkingIn, user, firebaseEnabled, checkIn, navigate, mapCats, drawnShape, myPhotos, getRegionSelection, adminMode, googleMap, pinFan]
  );

  const areaCount = drawnArea ? markers.filter(Boolean).length + customMarkers.filter(Boolean).length : 0;
  const picksReady = !!user && !!myReviewsLoaded;
  const showPicks = picksReady && !nav && !tripRoute && !placingPin && !searchOpen && !drawMode && !dialOpen;
  const picksH = picksMinimized
    ? `${PICKS_SHEET_H.minimized}px`
    : picksPeek
      ? `${PICKS_SHEET_H.peek}px`
      : PICKS_SHEET_H.moodExpanded;

  return (
    <div
      className={`map-fullscreen ${showPicks ? 'has-picks' : ''}`}
      style={
        showPicks
          ? {
              '--map-picks-h': picksH,
              // The mood-first sheet sizes itself (open at half the screen, or
              // just its title), overriding the old third-of-screen cap in
              // nearbyPicks.css.
              '--mpp-h': picksH,
            }
          : undefined
      }
    >
      <OnboardingBanner variant="fixed" />
      {/* A small note, not a cover: the map and its pins are usable while
          the GPS fix is still coming in. */}
      {geoLoading && (
        <div className="map-locating-pill" role="status">
          <span className="map-loading-pulse" />
          Finding your location…
        </div>
      )}

      <MapContainer
          ref={mapRef}
          center={[20, 0]}
          zoom={2}
          zoomSnap={0.25}
          zoomDelta={0.25}
          zoomControl={false}
          attributionControl={false}
          scrollWheelZoom
          // PinDropHandler does the long-press itself, on every touch screen.
          tapHold={false}
          closePopupOnClick={false}
          style={{ height: '100%', width: '100%' }}
        >
          <MapCardGestures />
          <MapCardOpenSync onChange={setCardOpen} />
          {catUrgent && <MapTapNudge onTap={() => setCatNudge((n) => n + 1)} />}
          <InitialView
            coords={coords}
            lastKnown={lastKnown}
            bounds={ALL_LANDMARKS_BOUNDS}
            homeBounds={homeBounds}
            regionBounds={regionBounds}
            stopBounds={stopBounds}
            focusPoint={showFocus ? focusLandmarkPos : null}
            radiusMiles={radiusMiles}
            restoreView={restoreView}
          />
          {!placingPin && <LocateControl coords={coords} radiusMiles={radiusMiles} zoomFor={zoomForRadiusMiles} locationOff={!!geoError} onRetry={refreshGeo} />}
          <AttributionControl position="bottomright" prefix={false} />
          <PinDropHandler onDrop={dropPin} disabled={placingPin || drawMode || !!nav || !!tripRoute} />
          {googleMap ? (
            <>
              {/* Google satellite imagery with Google's labels (one layer). */}
              <TileLayer
                key={`google-${googleMap.session}`}
                url={googleTileUrl(googleMap.session)}
                maxNativeZoom={21}
                eventHandlers={googleTileEvents}
              />
              <GoogleMapAttribution session={googleMap.session} />
            </>
          ) : (
            <TileLayer
              key={satellite ? 'satellite' : 'street'}
              attribution={TILE_LAYERS[satellite ? 'satellite' : 'street'].attribution}
              url={
                satellite
                  ? TILE_LAYERS.satellite.url
                  : TILE_LAYERS.street.url.replace('{style}', theme === 'light' ? 'light' : 'dark')
              }
            />
          )}
          {/* Transparent labels overlay on top of the satellite imagery: country
              names when zoomed out, cities mid-zoom, neighborhoods/streets up
              close — so you can orient without leaving the satellite view. */}
          {!googleMap && satellite && (
            <TileLayer
              url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
              attribution="&copy; Esri"
              zIndex={650}
            />
          )}
          {orderedTrip && !nav && (
            <>
              {/* Framed once the stops are known, again on entering or
                  leaving edit mode (every stop, kept or not, while editing). */}
              {routeIds.length > 0 && (
                <FitTripRoute
                  key={routeEditing ? 'edit' : 'saved'}
                  panel={routeEditing ? '.trip-route-edit' : '.trip-route-panel'}
                  points={[
                    ...(orderedTrip.origin && (!routeEditing || tripStartPt) ? [[orderedTrip.origin.lat, orderedTrip.origin.lng]] : []),
                    ...(routeEditing ? tripRoute.stops : orderedTrip.stops).map((st) => [st.lat, st.lng]),
                  ]}
                />
              )}
              {tripToGo.stops.map((st, i) => {
                const from = i === 0 ? tripToGo.origin : tripToGo.stops[i - 1];
                const boat = tripBoatLegs[i];
                return from ? (
                  <Polyline
                    key={`trip-leg-${st.id || i}${boat ? '-boat' : ''}`}
                    positions={boat ? boat.points : [[from.lat, from.lng], [st.lat, st.lng]]}
                    pathOptions={{ color: ROUTE_LINE_BLUE, weight: 4, opacity: 0.95, ...(boat ? {} : { dashArray: '8 8' }) }}
                  />
                ) : null;
              })}
              {/* The start you entered: pin 1, fixed (no tap to drop it). */}
              {tripStartEntry && !tripStartEntry.pending && (
                <Marker
                  position={[tripStartEntry.lat, tripStartEntry.lng]}
                  icon={tripStopIcon(tripStartEntry.n, false, orderedTripFan[0])}
                  zIndexOffset={950}
                  interactive={false}
                  title={`${tripStartEntry.n}. ${tripStartEntry.name}`}
                />
              )}
              {routeEditing
                ? // Edit mode: every stop, named by its pin; a tap takes it
                  // off the route (grey) or puts it back. No cards. Each
                  // number is its place in the route (routeIds), the line
                  // runs in that same order (orderedTrip above).
                  tripRoute.stops.map((st, i) => {
                    const at = routeIds.indexOf(st.id);
                    return (
                      <Marker
                        // Remounted when it's toggled, so its label restyles
                        // (a Tooltip's className is only read when it's made).
                        key={`trip-edit-${st.id}-${at >= 0 ? 'on' : 'off'}`}
                        position={[st.lat, st.lng]}
                        icon={at >= 0 ? tripStopIcon(tripNoById.get(st.id), !!claimedMap[st.id], tripRouteFan[i]) : tripStopOffIcon(tripRouteFan[i])}
                        zIndexOffset={at >= 0 ? 900 : 800}
                        title={at >= 0 ? `Take ${st.name} off the route` : `Put ${st.name} back on the route`}
                        eventHandlers={{ click: () => toggleRouteStop(st.id) }}
                      >
                        <Tooltip permanent direction="right" offset={[14, 0]} className={`trip-edit-label ${at >= 0 ? '' : 'off'}`.trim()}>
                          {st.name}
                        </Tooltip>
                      </Marker>
                    );
                  })
                : orderedTrip.stops.map((st, i) => {
                    const lm = LANDMARK_BY_ID.get(st.id) || null;
                    return (
                      <Marker key={`trip-${st.id || i}`} position={[st.lat, st.lng]} icon={tripStopIcon(tripStopEntries[i].n, !!claimedMap[st.id], orderedStopFan[i])} zIndexOffset={900}>
                        <PinPopup name={`${tripStopEntries[i].n}. ${st.name}`} landmark={lm} onOpen={lm ? () => navigate(`/landmarks/${lm.regionId}/${lm.id}`) : undefined} />
                      </Marker>
                    );
                  })}
              {routeEditing && routeFocus && tripStopById.get(routeFocus.id) && (
                <RouteStopCallout
                  key={`route-focus-${routeFocus.id}-${routeFocus.seq}`}
                  stop={tripStopById.get(routeFocus.id)}
                  seq={routeFocus.seq}
                  label={`${tripNoById.has(routeFocus.id) ? `${tripNoById.get(routeFocus.id)}. ` : ''}${tripStopById.get(routeFocus.id).name}`}
                  onOpen={routeStopLandmark(routeFocus.id) ? () => openRouteStop(routeFocus.id) : undefined}
                  // Only this tap's callout: the one it replaces closes
                  // as it goes and must not clear the new one.
                  onClose={((seq) => () => setRouteFocus((cur) => (cur?.seq === seq ? null : cur)))(routeFocus.seq)}
                />
              )}
            </>
          )}
          {navActive && <FollowUser pos={coords} following={following} onUserPan={() => setFollowing(false)} />}
          {nav?.data?.points?.length > 1 && (
            <>
              {!navActive && <FitNavRoute points={nav.data.points} />}
              <Polyline positions={remainingPoints} pathOptions={{ color: '#ffffff', weight: 9, opacity: 0.6 }} />
              {/* Green once real turn-by-turn is up: this is THE way,
                  distinct from the plain blue used for a planned-but-not-
                  navigating route elsewhere in the app. The rest of the map
                  dims (body.map-nav-open, in theme.css) so it stands out --
                  the underlying satellite imagery has no real per-road data
                  we could recolor individually, only what we draw ourselves. */}
              <Polyline positions={remainingPoints} pathOptions={{ color: NAV_ROUTE_GREEN, weight: 5, opacity: 1 }} />
              <Marker position={[nav.dest.lat, nav.dest.lng]} icon={focusIcon} zIndexOffset={1000} interactive={false}>
                <Tooltip permanent direction="top" offset={[0, -34]} className="focus-tooltip">
                  {navTrip ? `${navStopNo}. ` : ''}
                  {nav.dest.name}
                </Tooltip>
              </Marker>
            </>
          )}
          {/* A whole itinerary trip: the stops after this one, numbered, with
              a line between each, so the full trip stays on the map. */}
          {navTrip && (
            <>
              {fitTripKey > 0 && (
                <FitTripRoute
                  key={fitTripKey}
                  points={[...(coords ? [[coords.lat, coords.lng]] : []), [nav.dest.lat, nav.dest.lng], ...nav.queue.map((st) => [st.lat, st.lng])]}
                />
              )}
              {/* Until the road route to the current stop loads, a straight
                  line to it. */}
              {!(nav.data?.points?.length > 1) && coords && (
                <Polyline
                  positions={[[coords.lat, coords.lng], [nav.dest.lat, nav.dest.lng]]}
                  pathOptions={{ color: ROUTE_LINE_BLUE, weight: 4, opacity: 0.9, dashArray: '8 8' }}
                />
              )}
              <Marker position={[nav.dest.lat, nav.dest.lng]} icon={tripStopIcon(navStopNo, !!(nav.dest.id && claimedMap[nav.dest.id]), navStopsFan[0])} zIndexOffset={1100}>
                <Tooltip direction="top" offset={[0, -14]} className="focus-tooltip">
                  {navStopNo}. {nav.dest.name}
                </Tooltip>
              </Marker>
              {laterLegs(nav.dest, nav.queue, navStopNo).map((leg, i) => (
                <Polyline
                  key={`leg-${leg.n}${navBoatLegs[i] ? '-boat' : ''}`}
                  positions={navBoatLegs[i]?.points || leg.positions}
                  pathOptions={{ color: leg.color, weight: 4, opacity: 0.9, ...(navBoatLegs[i] ? {} : { dashArray: '8 8' }) }}
                />
              ))}
              {nav.queue.map((st, i) => {
                const n = st.n ?? navStopNo + i + 1;
                return (
                  <Marker key={`next-${n}`} position={[st.lat, st.lng]} icon={tripStopIcon(n, !!(st.id && claimedMap[st.id]), navStopsFan[i + 1])} zIndexOffset={900}>
                    <Tooltip direction="top" offset={[0, -14]} className="focus-tooltip">
                      {n}. {st.name}
                    </Tooltip>
                  </Marker>
                );
              })}
            </>
          )}
          {/* My Places: your own private places, never anyone else's. */}
          <PrivatePlacesLayer uid={placesUid} places={myPlacePins} />
          {placesOn && placesFitKey > 0 && myPlacePins.length > 0 && (
            <FitTripRoute key={`places-${placesFitKey}`} points={myPlacePins.map((p) => [p.lat, p.lng])} />
          )}
          {/* Where you are. While a trip's numbers show
              (owner, 2027-01-01) it's above every numbered stop pin, in its
              own pane over the marker pane (lib/userDot.js), and takes no
              taps, so a stop pin under it still opens. On the plain Map it
              stays in the marker pane with its "You are here" card, so it
              never covers a landmark pin's tap. */}
          {coords &&
            (orderedTrip || navTrip ? (
              <Pane name={USER_DOT_PANE} style={{ zIndex: USER_DOT_PANE_Z }}>
                <Marker position={[coords.lat, coords.lng]} icon={userIcon} pane={USER_DOT_PANE} interactive={false} keyboard={false} />
              </Pane>
            ) : (
              <Marker position={[coords.lat, coords.lng]} icon={userIcon}>
                <Popup>You are here</Popup>
              </Marker>
            ))}
          {/* Both highlight pins sit on top of the real landmark marker at the
              same spot. interactive={false} gives them pointer-events: none, so
              a tap falls through to the real pin and opens its popup -- without
              it the highlight swallowed the tap and nothing happened. */}
          {showFocus && (
            <Marker
              position={[focusLandmarkPos.lat, focusLandmarkPos.lng]}
              icon={focusIcon}
              zIndexOffset={1000}
              interactive={false}
            >
              {focusLandmarkPos.name && (
                <Tooltip permanent direction="top" offset={[0, -34]} className="focus-tooltip">
                  {focusLandmarkPos.name}
                </Tooltip>
              )}
            </Marker>
          )}
          {bubble && (
            <Circle
              key={bubble.key}
              center={[bubble.lat, bubble.lng]}
              radius={bubble.radius}
              interactive={false}
              pathOptions={{ color: '#c9971a', weight: 2, fillColor: '#c9971a', fillOpacity: 0.18 }}
            />
          )}
          {drawnArea?.length > 2 && (
            <Polygon positions={drawnArea} interactive={false} pathOptions={{ color: '#c9971a', weight: 3, dashArray: '8 6', fillColor: '#c9971a', fillOpacity: 0.08 }} />
          )}
          {areaFlash?.area && (
            <Polygon key={areaFlash.at} positions={areaFlash.area} interactive={false} className="map-area-flash" pathOptions={areaFlashStyle(areaFlash.kind)} />
          )}
          {areaFlash && !areaFlash.area && areaFlash.radius && (
            <Circle key={areaFlash.at} center={[areaFlash.lat, areaFlash.lng]} radius={areaFlash.radius} interactive={false} className="map-area-flash" pathOptions={areaFlashStyle(areaFlash.kind)} />
          )}
          {showSearchFocus && (
            // Keyed so the label's color class (set once by Leaflet) follows
            // each new search result.
            <Marker
              key={searchFocus.id}
              position={[searchFocus.lat, searchFocus.lng]}
              icon={focusIcon}
              zIndexOffset={1000}
              // A searched place opens its page when tapped; a city, state or
              // country is just a label.
              interactive={!!searchFocus.path}
            >
              {/* A tap opens the popup (name and short description); the
                  popup opens the page. The name label steps aside meanwhile. */}
              {!focusPopupOpen && (
                <Tooltip permanent direction="top" offset={[0, -34]} className={`focus-tooltip ${searchFocus.kind ? `focus-tooltip--${searchFocus.kind}` : ''}`}>
                  {searchFocus.name}
                </Tooltip>
              )}
              {searchFocus.path && (
                <PinPopup name={searchFocus.name} landmark={landmarkAtPath(searchFocus.path)} onOpen={() => navigate(searchFocus.path)} onOpenChange={setFocusPopupOpen} />
              )}
            </Marker>
          )}
          {pinDrop && (
            <Marker
              // A new drop is a new marker, so its card opens again.
              key={`drop-${pinDrop.lat},${pinDrop.lng}`}
              position={[pinDrop.lat, pinDrop.lng]}
              icon={focusIcon}
              zIndexOffset={1000}
              eventHandlers={{
                add: (e) => e.target.openPopup(),
                popupclose: () => setPinDrop(null),
              }}
            >
              <Popup>
                <div className="map-popup map-drop-popup">
                  {user ? (
                    <>
                      <h4 style={{ marginTop: 0 }}>Add a landmark here?</h4>
                      <div className="map-drop-actions">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => navigate('/add-landmark', { state: { lat: pinDrop.lat, lng: pinDrop.lng } })}
                        >
                          Add a landmark
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPinDrop(null)}>
                          Cancel
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <h4 style={{ marginTop: 0 }}>Sign in to add a landmark here.</h4>
                      <div className="map-drop-actions">
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/profile')}>
                          Sign in
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPinDrop(null)}>
                          Cancel
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </Popup>
            </Marker>
          )}
          {/* During an itinerary trip (Start Trip) or a group trip's route,
              only that trip's numbered stops show; every other place comes
              back when the trip ends or is closed. */}
          {!navTrip && !orderedTrip && !placesOn && (
            <MarkerClusterGroup
              chunkedLoading
              maxClusterRadius={55}
              spiderfyOnMaxZoom
              // Pins at one point stay one bubble at every zoom the cluster
              // works at; from the map's last zoom (18, the tile layers'
              // default max) every pin is its own, fanned apart (pinFan).
              disableClusteringAtZoom={18}
              iconCreateFunction={clusterIcon}
            >
              {markers}
              {customMarkers}
            </MarkerClusterGroup>
          )}
        </MapContainer>

      {orderedTrip && !nav && routeEditing && (
        <TripRouteEditPanel
          name={tripRoute.name}
          stops={tripRoute.stops}
          numbered={tripNumbered}
          ids={routeIds}
          onReorder={reorderRoute}
          onSelectAll={selectAllRouteStops}
          organize={routeOrganize}
          onOrganize={organizeRoute}
          onGoTo={goToRouteStop}
          startFolded={!!routeFocus}
          onSave={saveRoute}
          onCancel={cancelRouteEdit}
        />
      )}
      {orderedTrip && !nav && !routeEditing && (
        <div className="map-nav-sheet">
          <div className="card turn-panel trip-route-panel">
            <div className="turn-panel-head">
              <h3 style={{ margin: 0 }}>
                {'\u{1F5FA}\u{FE0F}'} {tripRoute.name}
              </h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTripRoute(null)}>
                {'\u{2715}'} Close
              </button>
            </div>
            <p className="screen-subtitle" style={{ margin: '4px 0 8px' }}>
              {routeOrganize === 'custom' ? 'Custom order' : orderedTrip.origin ? 'Optimized route from where you are' : 'Optimized route between the stops'} · {tripNumbered.count}{' '}
              stop{tripNumbered.count === 1 ? '' : 's'}
            </p>
            <ol className="turn-steps trip-route-steps">
              {tripStartEntry && (
                <li className="trip-route-start">
                  <span>
                    <strong>{tripStartEntry.n}.</strong> {tripStartEntry.name}
                  </span>
                </li>
              )}
              {orderedTrip.stops.map((st, i) => {
                // A checked-in stop keeps its row and number, with no leg.
                const leg = tripLegById.get(st.id);
                return (
                  <li key={st.id || i}>
                    <span>
                      <strong>{tripStopEntries[i].n}.</strong> {st.name}
                    </span>
                    {leg && (leg.i > 0 || tripToGo.origin) && (
                      <span className="turn-step-dist">
                        {tripBoatLegs[leg.i]
                          ? `${formatDistance(tripBoatLegs[leg.i].distanceMeters, units)} · ${tripBoatLegs[leg.i].minutes} min by boat`
                          : formatDistance(leg.st.distanceFromPrevMeters, units)}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={startTripRoute} disabled={!coords && !tripStartPt}>
                {'\u{25B6}\u{FE0F}'} {coords || tripStartPt ? 'Start' : 'Start (waiting for location)'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={editRouteAgain}>
                Edit route
              </button>
              {tripMode && !travelMode(tripMode).google && (
                <p className="screen-subtitle" style={{ margin: '4px 0 0', width: '100%' }}>
                  Google Maps and Apple Maps don't give {tripMode === 'plane' ? 'flight' : 'boat'} directions.
                </p>
              )}
              {(tripMode ? travelMode(tripMode).google : 'driving') &&
                googleMapsMultiStopLegs(tripToGo.stops, tripToGo.origin, tripMode ? travelMode(tripMode).google : 'driving').map((href, i, all) => (
                <a key={href} className="btn btn-ghost btn-sm" href={href} target="_blank" rel="noreferrer">
                  {all.length > 1 ? `Google Maps, part ${i + 1} of ${all.length}` : 'All stops in Google Maps'}
                </a>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Live mode takes over the screen; a route that failed to load at
          all falls back to the regular sheet, with its error and Try again. */}
      {nav && navActive && !(nav.error && !nav.data) ? (
        <ActiveNavOverlay
          key={`${nav.dest.lat},${nav.dest.lng}`}
          dest={nav.dest}
          mode={nav.data?.mode}
          progress={progress}
          rerouting={nav.loading && !!nav.data}
          following={following}
          onRecenter={() => setFollowing(true)}
          onEnd={() => setNav(null)}
          nextStop={nav.queue?.[0] || null}
          onNextStop={goToNextStop}
        />
      ) : (
        nav && (
          <div className="map-nav-sheet">
            <TurnByTurnPanel
              stop={nav.dest}
              loading={nav.loading}
              error={nav.error}
              data={nav.data}
              onRefresh={refreshNav}
              onClose={() => setNav(null)}
              onStart={coords ? startLiveNav : null}
            />
          </div>
        )
      )}

      {!placingPin && !drawMode && (
        <>
          <button type="button" className="map-search-btn ap-search-pill" title="Search landmarks or places" aria-label={searchOpen ? 'Close search' : 'Search landmarks or places'} aria-expanded={searchOpen} onClick={toggleSearch}>
            <span className="ap-search-glyph" aria-hidden="true">{searchOpen ? '\u{2715}' : '\u{1F50D}'}</span>
            <span className="ap-search-label">{searchOpen ? 'Close' : 'Search landmarks or places'}</span>
          </button>
          {/* The + opens a small dial with exactly two choices: draw an
              area, or add a landmark (the crosshair, then Done). */}
          <button
            type="button"
            className={`map-search-btn map-add-btn ${dialOpen ? 'open' : ''}`}
            style={{ top: 'calc(var(--header-h) + 64px)' }}
            title="Draw an area or add a landmark"
            aria-label={dialOpen ? 'Close' : 'Draw an area or add a landmark'}
            aria-expanded={dialOpen}
            onClick={() => setDialOpen((o) => !o)}
          >
            {'\u{2795}'}
          </button>
          {dialOpen && (
            <div className="map-dial" style={{ top: 'calc(var(--header-h) + 64px)' }} role="menu">
              <button
                type="button"
                role="menuitem"
                className="map-dial-btn"
                onClick={() => {
                  setDialOpen(false);
                  setSearchOpen(false);
                  setDrawMode(true);
                }}
              >
                <span className="map-dial-icon" aria-hidden="true">{'\u{270F}\u{FE0F}'}</span>
                <span className="map-dial-label">Draw an area</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="map-dial-btn"
                onClick={() => {
                  setDialOpen(false);
                  startPlacingPin();
                }}
              >
                <span className="map-dial-icon" aria-hidden="true">{'\u{1F4CD}'}</span>
                <span className="map-dial-label">Add a landmark</span>
              </button>
            </div>
          )}
          {/* Signed in, the bar sits in the picks sheet instead (owner,
              2026-11-08), and the "Pick what to see" hint is gone. */}
          {!picksReady && !searchOpen && !drawMode && <MapCategoryBar value={mapCats} onChange={pickMapCats} urgent={catUrgent} nudge={catNudge} placesCount={placesUid ? myPlacePins.length : null} placesLoading={!myPlacesReady} />}
          {drawnArea && !drawMode && (
            <button
              type="button"
              className="map-filter-pill map-draw-pill"
              onClick={() => setDrawnArea(null)}
            >
              {'\u{270F}\u{FE0F}'} {areaCount} {areaCount === 1 ? 'landmark' : 'landmarks'} in your area · Clear
            </button>
          )}
          {pinSavedNote ? (
            <p className="tag tag-free map-edit-hint">Saved: {pinSavedNote}</p>
          ) : (
            adminMode && <p className="tag map-edit-hint">Admin Mode: drag any pin to move it — saves for everyone</p>
          )}
          {searchOpen && (
            <div className="map-search-panel">
              <input
                type="search"
                name="map-search"
                aria-label="Search landmarks or places"
                autoComplete="off"
                enterKeyHint="search"
                autoFocus
                ref={searchInputRef}
                className="map-search-input"
                placeholder="Search landmarks or places."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') recentSearches.add(searchTerm);
                }}
              />
              {!searchTerm.trim() && (
                <RecentSearches items={recentSearches.items} onPick={setSearchTerm} onRemove={recentSearches.remove} onClear={recentSearches.clear} inputRef={searchInputRef} />
              )}
              {!searchTerm.trim() && coords && (
                <div className="map-search-results">
                  <div className="map-search-heading">{'\u{1F4E1}'} Nearby now</div>
                  {nearbyList.length === 0 && <div className="map-search-empty">Nothing nearby yet.</div>}
                  {nearbyList.map((l) => (
                    <button
                      type="button"
                      key={l.id}
                      className="map-search-result"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => selectSearchResult({ ...l, zoom: 17 })}
                    >
                      <span className="map-search-result-name">{l.name}</span>
                      {/* The route distance by your mode, like the cards (TravelDistance). */}
                      <span className="map-search-result-city">
                        <TravelDistance place={l} origin={coords} suffix=" away" />
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {searchTerm.trim() && (
                <div className="map-search-results">
                  {searchResults.length === 0 && !smart.loading && smartResults.length === 0 && (
                    <div className="map-search-empty">Nothing matches "{searchTerm}".</div>
                  )}
                  {searchResults.map((r) => (
                    <button
                      type="button"
                      key={r.id}
                      className="map-search-result"
                      // Keep focus in the search box on press: on a phone the
                      // blur closes the keyboard, the list jumps and the tap
                      // is lost.
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => selectSearchResult(r)}
                    >
                      <span className="map-search-result-name">{r.name}</span>
                      <span className={`map-search-result-city ${r.kind ? `map-search-kind--${r.kind}` : ''}`}>{r.sub}</span>
                    </button>
                  ))}
                  <SmartSearchLabel loading={smart.loading} count={smartResults.length} />
                  {smartResults.map((r) => (
                    <button type="button" key={r.id} className="map-search-result" onMouseDown={(e) => e.preventDefault()} onClick={() => selectSearchResult(r)}>
                      <span className="map-search-result-name">{r.name}</span>
                      <span className="map-search-result-city">{r.sub}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="map-fab-bar">
            <select className="radius-select" value={radiusOption} onChange={handleRadiusChange} title="Zoom radius" aria-label="Zoom radius">
              {ZOOM_RADIUS_OPTIONS.map((miles) => (
                <option key={miles} value={miles}>
                  {miles} {distanceUnitLabel(units)}
                </option>
              ))}
            </select>
          </div>
        </>
      )}

      {drawMode && (
        <MapDrawOverlay
          map={mapRef.current}
          onCancel={() => {
            // Cancel ends the drawn area too (on the Map and the Landmarks tab).
            setDrawMode(false);
            setDrawnArea(null);
          }}
          onDone={(ring) => {
            setDrawnArea(ring);
            setDrawMode(false);
            mapRef.current?.fitBounds(ring, { padding: [40, 40] });
          }}
        />
      )}

      {placingPin && (
        <>
          <div className="map-pin-target" aria-hidden="true">
            <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
              <line x1="18" y1="1" x2="18" y2="9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="18" y1="27" x2="18" y2="35" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="1" y1="18" x2="9" y2="18" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="27" y1="18" x2="35" y2="18" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="18" cy="18" r="7" stroke="currentColor" strokeWidth="2.5" />
              <circle cx="18" cy="18" r="2" fill="currentColor" />
            </svg>
          </div>
          <p className="map-pin-target-hint">Pan the map to line up your spot</p>
          <button type="button" className="map-search-btn map-pin-cancel-btn" title="Cancel" aria-label="Cancel" onClick={() => setPlacingPin(false)}>
            {'\u{2715}'}
          </button>
          <button type="button" className="btn btn-primary map-pin-done-btn" onClick={confirmPinPlacement}>
            Done
          </button>
        </>
      )}

      {experiments && (
        <span className="map-test-badge" role="status">
          {'\u{1F9EA}'} Test version
        </span>
      )}

      {picksReady && (
        <MapPicksOverlay
          showRefresh
          topSlot={<MapCategoryBar value={mapCats} onChange={pickMapCats} className="map-cat-bar-sheet" urgent={catUrgent} nudge={catNudge} placesCount={placesUid ? myPlacePins.length : null} placesLoading={!myPlacesReady} />}
          mapDistance={radiusOption}
          onMapDistance={chooseRadius}
          distanceOptions={ZOOM_RADIUS_OPTIONS}
          hidden={!showPicks}
          coords={coords}
          geoError={geoError}
          overrides={savedOverrides}
          customLandmarks={customLandmarks}
          expanded
          onExpandedChange={() => {}}
          peek={picksPeek}
          onPeekChange={setPicksPeek}
          minimized={picksMinimized}
          onMinimizedChange={(v) => {
            setPicksMinimized(v);
          }}
        />
      )}

      {/* A watch timeout while a fix is already on screen (common when
          standing still indoors) isn't "unavailable": your pin is showing. */}
      {geoError && !coords && <p className="tag tag-error map-error-toast">{geoError}</p>}
    </div>
  );
}
