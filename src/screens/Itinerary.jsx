import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import FavoritesList from '../components/FavoritesList';
import { useFavorites } from '../lib/FavoritesContext';
import { MapContainer, TileLayer, Marker, Popup, Polyline, CircleMarker, useMap } from 'react-leaflet';
// leafletGuards: Leaflet plus a fix for two timers that outlive their map.
import L from '../lib/leafletGuards';
import 'leaflet/dist/leaflet.css';
import { useTrip } from '../lib/TripContext';
import { useAuth } from '../lib/AuthContext';
import { planStops, saveTripToItinerary } from '../lib/planBuilder';
import { claimGroupItineraryBonus, claimSoloItineraryBonus } from '../lib/itineraryBonus';
import { celebrateItinerary } from '../lib/achievements';
import { coachBuiltTrip, coachDismissedBuilder, coachOpenedItinerary, useItineraryCoach } from '../lib/itineraryCoach';
import { PlusCoachHint, PlusCoachRing } from '../components/itineraryCoach/CoachVisuals';
import { useGeo } from '../lib/GeoContext';
import { useCheckIn } from '../lib/useCheckIn';
import { useFriends } from '../lib/FriendsContext';
import { useMyPhotos } from '../lib/MyPhotosContext';
import StopCard from '../components/StopCard';
import { DragHandle, RemoveStopButton } from '../components/EditListControls';
import SwipeableRow from '../components/SwipeableRow';
import ItinerarySort, { itinerarySortLabel, normalizeItinerarySort } from '../components/ItinerarySort';
import TravelModePicker from '../components/TravelModePicker';
import { useBoatLegs } from '../lib/useBoatLegs';
import { travelModesFor, effectiveMode, legMinutes, legLabel, travelMode, rememberTravelMode } from '../lib/travelModes';
import TripRecapCard from '../components/TripRecapCard';
import OfflineDownloadButton from '../components/OfflineDownloadButton';
import { createGroupTrip, listMyGroupTrips, listMyGroupInvites, acceptGroupInvite, declineGroupInvite } from '../lib/groupTrips';
import { itineraryPhase, groupKey } from '../lib/itineraryStatus';
import { getRegion } from '../data/regions';
import { useListReveal } from '../lib/maskReveal';
import { getCustomLandmarks } from '../lib/customLandmarks';
import { geocodeLocation } from '../lib/geocode';
import { usePlacePacksVersion } from '../lib/placePacks';
import { distanceMeters } from '../lib/geo';
import { numberedStart, orderedStops } from '../lib/orderedStops';
import { startSource } from '../lib/startSource';
import { matchesSearch } from '../lib/search';
import { allTripLabels, groupTripName } from '../lib/tripNames';
import {
  orderStops,
  orderBySaved,
  annotateRoute,
  enhanceRouteWithDrivingTimes,
  routeFor,
  googleMapsMultiStopLegs,
} from '../lib/routing';
import TurnByTurnPanel from '../components/TurnByTurnPanel';
import FullScreenMap, { FullScreenView } from '../components/FullScreenMap';
import DirectionsButton from '../components/DirectionsButton';
import { useRatings } from '../lib/RatingsContext';
import { useStopReviewCounts } from '../lib/useStopReviewCounts';
import { useUnits, formatDistance } from '../lib/UnitsContext';
import { usePersistentState } from '../lib/usePersistentState';
import { useDragReorder } from '../lib/useDragReorder';
import { friendlyError } from '../lib/friendlyError';
import { useToast } from '../lib/ToastContext';
import { itineraryShareText, routeMode } from '../lib/itineraryShare';
import { shareLink } from '../lib/share';
import { createShare } from '../lib/sharedItinerary';
import { buildItineraryLink } from '../lib/deepLinks';
import AddSquareIcon from '../components/AddSquareIcon';
import SavedForLater from '../components/SavedForLater';
import CityGuides from '../components/CityGuides';
import CityTriviaEntry from '../components/CityTriviaEntry';
import QuizHub from '../components/QuizHub';
import GuidesHome from '../components/GuidesHome';
import { stopLandmarkId } from '../lib/quizHub';
import { useCityGuides } from '../lib/useCityGuides';
import RecentSearches, { useFocusWithin } from '../components/RecentSearches';
import { useRecentSearches } from '../lib/recentSearches';
import ErrorNotice from '../components/ErrorNotice';
import AddMemberSheet from '../components/AddMemberSheet';
import EditableTitle from '../components/EditableTitle';
import { ScreenSkeleton, Skeleton, SkeletonCard, SkeletonList } from '../components/Skeleton';
import { fmtVisitMinutes, placeSummary } from '../lib/itineraryCard';
import { MaprLine, ProgressRing, TripPhotos } from '../components/NewUI';
import { safeHref } from '../lib/safeHref';
import { fanOutStops } from '../lib/fanOutPins';
import { useReopenKey } from '../lib/glassMotion';
import { scrollBehavior } from '../lib/scrollMotion';
import { navigateWithTransition } from '../lib/viewTransition';
import { warmLazy, warmScreen } from '../lib/screenWarm';

const ROUTE_BLUE = '#2b7fff';
// Turn-by-turn's actual route, once directions are up -- distinct from the
// plain blue planned-order line, which is just a preview, not live
// directions. The map itself dims around it (.itinerary-map-live.navigating in
// theme.css) so it stands out; the satellite imagery has no per-road data
// we could recolor individually, only what we draw ourselves.
const NAV_ROUTE_GREEN = '#22c55e';

// The five-step trip planner (city, categories, landmarks, your plan, then
// the check-in at the first stop), opened full-screen from the + in this
// tab's header (owner, 2026-12-06; the check-in step 2026-12-07). It
// replaced "Plan a trip with Mapr" and "Create New Trip" here.
// Warmed as the tab opens (warmLazy): a lazy screen still suspends on its
// first render, and React then holds the skeleton for at least 300 ms, so
// the + used to show "Where are you going?" about 300 ms late after every
// page load, with its city covers already cached (2026-12-16).
const loadPlanBuilder = () => import('../components/planBuilder/PlanBuilder');
const PlanBuilder = lazy(loadPlanBuilder);

// Satellite basemap (matches the Explore map's default look).
const SAT_TILE = {
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  attribution: 'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
};

const LABELS_TILE = {
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  attribution: 'Place labels &copy; Esri',
};

const startIcon = L.divIcon({
  className: '',
  html: '<div class="route-map-start">START</div>',
  iconSize: [46, 22],
  iconAnchor: [23, 11],
});

// fan: [dx, dy] screen pixels off the stop's point when another stop
// shares it (lib/fanOutPins.js); the marker, popup and line keep the point.
function numberedIcon(n, fan = null) {
  const [dx, dy] = fan || [0, 0];
  return L.divIcon({
    className: '',
    html: `<div class="route-map-num">${n}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15 - dx, 15 - dy],
    popupAnchor: [dx, dy - 16],
  });
}

// Fit the map to show the whole route (origin + every stop) once it's ready.
function FitRoute({ points }) {
  const map = useMap();
  useEffect(() => {
    const id = requestAnimationFrame(() => map.invalidateSize());
    return () => cancelAnimationFrame(id);
  }, [map]);
  // `points` is a new array every render (e.g. each GPS tick), so refit only
  // when the coordinates themselves change, not on every re-render.
  const pointsKey = points.map((p) => `${p[0]},${p[1]}`).join(';');
  useEffect(() => {
    if (points.length === 1) {
      map.setView(points[0], 13);
    } else if (points.length > 1) {
      map.fitBounds(points, { padding: [40, 40] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, pointsKey]);
  return null;
}

// entries: the itinerary's numbered list (lib/orderedStops.js), so every pin
// carries the list's number. A starting point you entered is entry 1, pin 1,
// and the stops count on from 2 (owner, 2026-12-14); one still being looked
// up has no pin yet, but keeps its number. With none, the origin (where you
// are) is the unnumbered START pin and the stops count from 1.
function ItineraryMap({ origin, entries, onDetails, onInApp, navPoints, navStopId, me }) {
  const startEntry = entries[0]?.kind === 'start' ? entries[0] : null;
  const stopEntries = entries.filter((e) => e.kind === 'stop');
  const stops = stopEntries.map((e) => e.stop);
  // orderedStops only numbers a start near the stops, so it's on the map
  // once it has a point.
  const start = startEntry && !startEntry.pending ? startEntry : null;
  // Only put the START point on the map when it's actually near the city you're
  // viewing (same metro). If you're 1,000 miles away, including it would draw a
  // long line across states and zoom the map out to the whole coast — so we drop
  // it and just show the city's stops. A start you entered takes its place.
  const nearestStopKm =
    origin && stops.length
      ? Math.min(...stops.map((s) => distanceMeters(origin.lat, origin.lng, s.lat, s.lng))) / 1000
      : Infinity;
  const showOrigin = start ? true : !startEntry && !!origin && nearestStopKm <= 80; // ~50 miles

  const linePoints = [
    ...(showOrigin ? [start ? [start.lat, start.lng] : [origin.lat, origin.lng]] : []),
    ...stops.map((s) => [s.lat, s.lng]),
  ];

  const navigating = navPoints?.length > 1;
  // Stops at one point fan apart so each numbered pin can be tapped; a start
  // at a stop's point (a hotel that's also a stop) fans out with them.
  const fanned = fanOutStops(showOrigin && start ? [start, ...stops] : stops);
  const startFan = showOrigin && start ? fanned[0] : null;
  const stopFan = showOrigin && start ? fanned.slice(1) : fanned;

  // Full screen (owner, 2026-12-16; FullScreenMap.jsx): the same map over
  // the whole screen, opening on the whole route, every numbered pin and
  // the start.
  return (
    <FullScreenMap
      className="itinerary-map"
      hostClass={`itinerary-map-live${navigating ? ' navigating' : ''}`}
    >
      <MapContainer center={linePoints[0] || [25.77, -80.19]} zoom={12} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
        <FitRoute points={navigating ? navPoints : linePoints} />
        <FullScreenView points={linePoints} />
        <TileLayer url={SAT_TILE.url} attribution={SAT_TILE.attribution} />
        {/* Transparent labels overlay, same as the Explore map: country names
            zoomed out, neighborhoods/streets up close, without leaving satellite. */}
        <TileLayer url={LABELS_TILE.url} attribution={LABELS_TILE.attribution} zIndex={650} />

        {/* White casing under the blue line for contrast on satellite imagery */}
        {/* While showing directions, the stop-to-stop outline fades to a
            dashed hint and the real road route takes over. */}
        {linePoints.length > 1 &&
          (navigating ? (
            <Polyline positions={linePoints} pathOptions={{ color: '#ffffff', weight: 2, opacity: 0.45, dashArray: '6 8' }} />
          ) : (
            <>
              <Polyline positions={linePoints} pathOptions={{ color: '#ffffff', weight: 8, opacity: 0.55 }} />
              <Polyline positions={linePoints} pathOptions={{ color: ROUTE_BLUE, weight: 4, opacity: 0.95 }} />
            </>
          ))}

        {navigating && (
          <>
            <Polyline positions={navPoints} pathOptions={{ color: '#ffffff', weight: 9, opacity: 0.6 }} />
            <Polyline positions={navPoints} pathOptions={{ color: NAV_ROUTE_GREEN, weight: 5, opacity: 1 }} />
          </>
        )}

        {navigating && me && (
          <CircleMarker
            center={[me.lat, me.lng]}
            radius={8}
            pathOptions={{ color: '#ffffff', weight: 3, fillColor: ROUTE_BLUE, fillOpacity: 1 }}
          />
        )}

        {showOrigin &&
          (start ? (
            <Marker position={[start.lat, start.lng]} icon={numberedIcon(start.n, startFan)} zIndexOffset={(stops.length + 1) * 100}>
              <Popup>
                <div className="map-popup">
                  <h4>
                    {start.n}. {start.name}
                  </h4>
                  <p style={{ margin: '4px 0 0' }}>Your starting point</p>
                </div>
              </Popup>
            </Marker>
          ) : (
            <Marker position={[origin.lat, origin.lng]} icon={startIcon}>
              <Popup>Your starting point</Popup>
            </Marker>
          ))}

        {stops.map((s, idx) => (
          <Marker
            key={s.id}
            position={[s.lat, s.lng]}
            icon={numberedIcon(stopEntries[idx].n, stopFan[idx])}
            opacity={navigating && s.id !== navStopId ? 0.55 : 1}
          >
            <Popup>
              <div className="map-popup">
                <h4>
                  {stopEntries[idx].n}. {s.name}
                </h4>
                <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                  <DirectionsButton
                    place={s}
                    name={s.name}
                    lat={s.lat}
                    lng={s.lng}
                    className="btn btn-primary btn-sm"
                    onInApp={onInApp ? () => onInApp(s) : undefined}
                  >
                    {'\u{1F9ED}'} Directions
                  </DirectionsButton>
                  {onDetails && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDetails(s)}>
                      Details
                    </button>
                  )}
                </div>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </FullScreenMap>
  );
}

// How far you need to actually move before we re-route off your live GPS.
// watchPosition fires on every tiny jitter; without this, each tick would
// re-trigger the OSRM driving-time lookups for no real change in the route.
const AUTO_ORIGIN_REFRESH_METERS = 150;

// Where an itinerary is, in bold on its card: "📍 Miami · Florida,
// USA" (the city, then its state or country when that adds anything).
function ItinWhere({ region }) {
  if (!region) return null;
  const place = [region.state, region.country].filter((x) => x && x !== region.name).join(', ');
  return (
    <p className="itin-where">
      {'\u{1F4CD}'} {region.name}
      {place ? <span className="itin-where-sub"> · {place}</span> : null}
    </p>
  );
}

const cardDate = (ts) =>
  ts?.seconds ? new Date(ts.seconds * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';

// Driving times match a route by its stop order, not its array identity:
// the route is recomputed on small GPS moves and ratings reloads with the
// same order, and those shouldn't drop back to estimates.
const routeOrderKey = (route) => route.map((s) => s.id).join('|');

const wantsPlanner = (search) => new URLSearchParams(search || '').get('plan') === '1';

function ItineraryBody({ sectionTabs, itinTab, setItinTab }) {
  // The landmark page is ready before a card is tapped (screenWarm.js).
  useEffect(() => warmScreen('landmarkDetail'), []);
  // The trip planner is ready before the + is tapped.
  useEffect(() => {
    warmLazy(PlanBuilder, loadPlanBuilder);
  }, []);
  const tripActions = useTrip();
  // Guides read through one hook so runtime-published ones count too (owner, 2026-12-25).
  const { guidesFor } = useCityGuides();
  const {
    trip,
    toggleLandmark,
    setRegionSelection,
    regionsWithItineraries,
    updateTrip,
    setMapFocus,
    setMapFocusStops,
    itineraryName,
    renameItinerary,
    removePlace,
    removeItinerary,
    setRegionStart,
    addPlace,
    setItineraryStatus,
    reorderLandmarks,
  } = tripActions;
  const [showAddMember, setShowAddMember] = useState(false);
  // A fresh sheet on every open, so a tap during the last one's slide-out
  // opens it instead of being lost (lib/glassMotion.js).
  const [addSheetKey, reopenAddSheet] = useReopenKey();
  const { coords } = useGeo();
  const { user, firebaseEnabled, claimedMap, checkingIn, checkIn } = useCheckIn();
  const { myUsername, myProfile } = useFriends();
  const { units } = useUnits();
  const { myPhotos } = useMyPhotos();
  const navigate = useNavigate();
  const toast = useToast();

  // One itinerary per city. Overview lists them; opening one shows its route.
  // The open city is remembered, so closing the app mid-trip reopens that
  // city's route instead of the overview.
  // A saved city id the catalog no longer knows can't be shown (or opened).
  const myRegions = regionsWithItineraries().filter((rid) => getRegion(rid));
  const [openRegion, setOpenRegion] = usePersistentState('itinerary.openRegion', null);
  // The + in the header opens the trip planner over everything.
  const [building, setBuilding] = useState(false);
  // While it's open, body.itin-building raises the check-in's own screens
  // and the toasts above it (styles/new-ui-live.css).
  useEffect(() => {
    if (!building) return undefined;
    document.body.classList.add('itin-building');
    return () => document.body.classList.remove('itin-building');
  }, [building]);
  // Going somewhere else (the check-in's photo Retake sets the hash, say)
  // closes it, so it never sits over the new screen.
  const routeKey = useLocation().key;
  const builtAtKey = useRef(routeKey);
  useEffect(() => {
    if (building && builtAtKey.current !== routeKey) setBuilding(false);
    builtAtKey.current = routeKey;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);
  // Arriving at /itinerary?city=<region> (a Spotlight result,
  // landmarkhunters://itinerary?city=..., src/lib/deepLinks.js) opens that
  // city's itinerary once, if you have one there.
  const routeSearch = useLocation().search;
  useEffect(() => {
    const city = getRegion(new URLSearchParams(routeSearch).get('city'))?.id;
    if (city && myRegions.includes(city)) {
      setBuilding(false);
      setOpenSaved(false);
      setOpenRegion(city);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);
  // /itinerary?plan=1 (the app icon's "Plan a trip" shortcut, item 10)
  // opens the planner straight away, once per arrival.
  useEffect(() => {
    if (wantsPlanner(routeSearch)) setBuilding(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);
  const coachStage = useItineraryCoach(user?.uid);
  const [openSaved, setOpenSaved] = useState(false);
  const openReg = openRegion && myRegions.includes(openRegion) ? openRegion : null;
  const region = getRegion(openReg);

  // Opening a city's itinerary makes it the active city, so tapping Map lands
  // on this city (not on whatever you looked at last).
  useEffect(() => {
    if (openReg) {
      updateTrip({ activeRegion: openReg });
      setMapFocus(openReg);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openReg]);

  const [origin, setOrigin] = useState(null);
  // The starting point you entered as looked up on the map, with the
  // address it's for: { text, lat, lng } once found, { text, missing: true }
  // when it can't be, null before any lookup. A start whose address isn't
  // the one looked up here yet is still being looked up.
  const [startPoint, setStartPoint] = useState(null);
  const [geocoding, setGeocoding] = useState(true);
  const [view, setView] = useState('list'); // 'list' | 'map'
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
  // Local, not persisted -- always starts closed when you open an itinerary.
  const [editing, setEditing] = useState(false);
  const sort = editing ? 'custom' : sortPref;
  const [pendingRemove, setPendingRemove] = useState(null); // stop awaiting delete confirmation
  const [confirmDelete, setConfirmDelete] = useState(null); // the city whose itinerary awaits delete confirmation
  const [showRecap, setShowRecap] = useState(false);
  const [groupTrips, setGroupTrips] = useState([]);
  // Kept apart from "no group trips": a failed load must not look like
  // (or fall through to) the empty "No itineraries yet" screen.
  const [groupsLoading, setGroupsLoading] = useState(!!user);
  const [groupsError, setGroupsError] = useState(null);

  // Only the newest load may land: after an account switch (or sign-out) a
  // slower load for the previous account would otherwise list its trips.
  const groupsLoadSeq = useRef(0);
  const loadGroupTrips = () => {
    const seq = ++groupsLoadSeq.current;
    if (!user) {
      setGroupTrips([]);
      setGroupsError(null);
      setGroupsLoading(false);
      return;
    }
    setGroupsLoading(true);
    setGroupsError(null);
    const current = () => seq === groupsLoadSeq.current;
    listMyGroupTrips(user.uid)
      .then((list) => current() && setGroupTrips(list))
      .catch((e) => current() && setGroupsError(e))
      .finally(() => current() && setGroupsLoading(false));
    // Invitations load on their own: one failing never hides your trips.
    listMyGroupInvites(user.uid)
      .then((list) => current() && setGroupInvites(list))
      .catch(() => current() && setGroupInvites([]));
  };
  // Trips you're invited to (anti-farming item 8): you join only by
  // accepting here; until then you're not a member.
  const [groupInvites, setGroupInvites] = useState([]);
  const [answeringInvite, setAnsweringInvite] = useState(null);
  const answerInvite = async (t, accept) => {
    if (!user || answeringInvite) return;
    setAnsweringInvite(t.id);
    try {
      if (accept) await acceptGroupInvite(t, user.uid, myUsername || user.displayName || 'Explorer');
      else await declineGroupInvite(t, user.uid);
      setGroupInvites((list) => list.filter((x) => x.id !== t.id));
      if (accept) {
        // A friend joined: the trip's owner may now earn the group itinerary
        // points (lib/itineraryBonus.js; the server pays the owner, not you).
        claimGroupItineraryBonus({ uid: user.uid, trip: t, joinedUid: user.uid });
        toast.show(`You joined ${groupTripName(t)}.`, { tone: 'success', durationMs: 3000 });
        loadGroupTrips();
        navigate(`/group/${t.id}`);
      }
    } catch (e) {
      toast.show(friendlyError(e, accept ? `Couldn't join ${groupTripName(t)}. Try again.` : `Couldn't decline. Try again.`), {
        actionLabel: 'Retry',
        onAction: () => answerInvite(t, accept),
      });
    } finally {
      setAnsweringInvite(null);
    }
  };
  useEffect(() => {
    loadGroupTrips();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);
  const autoOriginRef = useRef(null);

  const confirmRemove = () => {
    if (pendingRemove && region) {
      if (pendingRemove.external) removePlace(region.id, pendingRemove.id);
      else toggleLandmark(pendingRemove.id, region.id);
    }
    setPendingRemove(null);
  };

  const [customLms, setCustomLms] = useState([]);
  useEffect(() => {
    getCustomLandmarks({ includeClosed: true }).then(setCustomLms).catch(() => {});
  }, []);

  // Catalog landmarks plus any real places Mapr found on the web and you
  // added -- those get a landmark-shaped stand-in so the route, map and
  // directions treat them the same (no check-in or rating: they aren't in
  // the catalog, so there's nothing to award points for).
  // Re-read when the place packs (Miami, Philly, SF...) register: region is
  // the same object before and after, so imported stops stayed hidden.
  const placePacksVersion = usePlacePacksVersion();
  const selectedLandmarks = useMemo(() => {
    if (!region) return [];
    const ids = trip.byRegion[region.id] || [];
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
  }, [region, trip.byRegion, trip.placesByRegion, customLms, placePacksVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tapping Map from here frames every stop in this itinerary. Declared
  // after the effect above that calls setMapFocus (which clears it).
  useEffect(() => {
    const pts = selectedLandmarks.filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lng)).map((l) => ({ lat: l.lat, lng: l.lng }));
    setMapFocusStops(openReg && pts.length ? pts : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openReg, selectedLandmarks]);

  // Adding someone to a solo itinerary turns it into a group trip: same
  // name, stops and places, you as owner, them as a member.
  const [converting, setConverting] = useState(false);
  const convertToGroup = async (member) => {
    if (!user || !region || converting) return;
    setConverting(true);
    try {
      const id = await createGroupTrip({
        ownerUid: user.uid,
        ownerName: myUsername || user.displayName || 'Explorer',
        name: itineraryName(region.id),
        regionId: region.id,
        // Same stops, in the order you saved them (byRegion), not catalog order.
        landmarkIds: orderBySaved(
          selectedLandmarks.filter((l) => !l.external).map((l) => l.id),
          trip.byRegion[region.id] || []
        ),
        // Never your private places (My Places): every member reads a group trip.
        places: (trip.placesByRegion?.[region.id] || []).filter((p) => !p.private).map(({ id: pid, name, address, lat, lng, url, fromRegion, landmarkId }) => ({
          id: pid,
          name,
          address: address || '',
          lat,
          lng,
          url: url || '',
          // A landmark from another city keeps its link to its own page.
          ...(landmarkId ? { fromRegion, landmarkId } : {}),
        })),
        initialMembers: [member],
      });
      removeItinerary(region.id);
      setShowAddMember(false);
      setOpenRegion(null);
      toast.show(`Invited ${member.name}. It's a group trip now; they join when they accept.`, { tone: 'success', durationMs: 4000 });
      navigate(`/group/${id}`);
      // The group itinerary's celebration and share card (item 20).
      celebrateItinerary({ kind: 'group', regionId: region.id, cityName: region.name, stops: selectedLandmarks.filter((l) => !l.private) });
    } catch (e) {
      toast.show(friendlyError(e, `Couldn't invite ${member.name}. Try again.`), {
        actionLabel: 'Retry',
        onAction: () => convertToGroup(member),
      });
    } finally {
      setConverting(false);
    }
  };

  // Priority for the route's starting point: an explicit pin (autocomplete
  // selection or "Use My Current Location") > a typed address to geocode >
  // your live GPS, refreshed only once you've actually moved > the region's
  // center as a last resort before any of that is available. No starting
  // location is required — landmarks you've added always show a route.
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

    if (trip.startingLocation) {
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
  }, [region, trip.startingLocation, trip.startingCoords]);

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
  const customOrder = (region && trip.byRegion[region.id]) || [];
  // Google's review counts for every stop, loading from the moment the
  // itinerary opens (owner, 2026-12-24), so By reviews reorders at once.
  const reviewCounts = useStopReviewCounts(selectedLandmarks);
  const route = useMemo(() => {
    if (!routeOrigin || !selectedLandmarks.length) return [];
    return annotateRoute(routeOrigin, orderStops(sort, routeOrigin, selectedLandmarks, ratings, customOrder, reviewCounts));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeOrigin, selectedLandmarks, sort, ratings, customOrder.join(','), sort === 'reviews' ? reviewCounts : null]);

  // How you're getting around (travelModes.js): Drive, Walk, Bus, Bike
  // (owner, 2026-12-24); the pick sets every leg's time and the links.
  const [pickedMode, setPickedMode] = usePersistentState(region ? `itin-mode.${region.id}` : null, null);
  const modeChoice = useMemo(() => travelModesFor({ origin: routeOrigin, stops: route }), [routeOrigin, route]);
  const mode = effectiveMode(pickedMode, modeChoice);

  // Driving-time results are tagged with the route they were computed for,
  // so after a re-sort the list never shows the old order while OSRM answers.
  const [drivingRoute, setDrivingRoute] = useState({ forRoute: null, legs: [] });

  useEffect(() => {
    // Road times only for driving; every other mode uses its own pace.
    if (!routeOrigin || !route.length || mode !== 'car') {
      setDrivingRoute({ forRoute: null, legs: [] });
      return;
    }
    let cancelled = false;
    // Driving times only refine the straight-line estimates already on
    // screen; if the lookup fails, those estimates simply stay.
    enhanceRouteWithDrivingTimes(routeOrigin, route)
      .catch(() => route)
      .then((enhanced) => {
        if (!cancelled) {
          // Keep only the legs OSRM actually refined (null = estimate kept).
          const legs = enhanced.map((e, i) =>
            e === route[i] ? null : { distanceFromPrevMeters: e.distanceFromPrevMeters, travelMinutesFromPrev: e.travelMinutesFromPrev }
          );
          setDrivingRoute({ forRoute: routeOrderKey(route), legs });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [routeOrigin, route, mode]);

  // The current stops, with each leg's time for the travel mode; driving
  // gets the road legs laid over them when they were computed for this same
  // stop order.
  // By boat, each leg is measured along its route around the islands
  // (useBoatLegs), the same route and minutes the Map draws.
  const boatLegs = useBoatLegs(mode === 'boat' && routeOrigin ? route.map((s, i) => [i === 0 ? routeOrigin : route[i - 1], s]) : []);
  const displayRoute = useMemo(() => {
    const paced = route.map((stop, i) =>
      boatLegs[i]
        ? { ...stop, distanceFromPrevMeters: boatLegs[i].distanceMeters, travelMinutesFromPrev: boatLegs[i].minutes }
        : { ...stop, travelMinutesFromPrev: legMinutes(stop.distanceFromPrevMeters || 0, mode) }
    );
    const { forRoute, legs } = drivingRoute;
    if (mode !== 'car' || forRoute !== routeOrderKey(route) || legs.length !== route.length || !legs.some(Boolean)) return paced;
    return paced.map((stop, i) => (legs[i] ? { ...stop, ...legs[i] } : stop));
  }, [drivingRoute, route, mode, boatLegs]);

  // Hold-and-drag reorder (the grip on each stop card), only offered while
  // "Sort by" is "My order" -- dragging while sorted by distance/rating/etc.
  // would just fight that sort right back.
  const stopsById = useMemo(() => Object.fromEntries(displayRoute.map((s) => [s.id, s])), [displayRoute]);
  const stopIds = useMemo(() => displayRoute.map((s) => s.id), [displayRoute]);
  const { order: dragOrder, registerNode, startDrag, keyReorder, draggingId, dragY, shifts } = useDragReorder(stopIds, (newIds) => {
    if (region) reorderLandmarks(region.id, newIds);
  });
  const orderedRoute = dragOrder.map((id) => stopsById[id]).filter(Boolean);
  // The numbered list (lib/orderedStops.js), the one numbering for this
  // itinerary: a starting point you entered, near the stops, is stop 1 in
  // the list, the header's count, pin 1 and where the directions start, and
  // the stops count on from 2. The list rows, the map's pins, the Map's
  // stops (toNavStop) and the Google Maps link all read their numbers and
  // origin from here, so they can't disagree.
  const numbered = orderedStops(stopStart, orderedRoute, orderedRoute.map((st) => st.travelMinutesFromPrev));
  const startEntry = numbered.offset ? numbered.entries[0] : null;
  // The start's point, when it has one (not while it's being looked up):
  // the origin of the directions instead of where you are.
  const startFrom = startEntry && !startEntry.pending ? { name: startEntry.name, lat: startEntry.lat, lng: startEntry.lng } : null;

  // Deletes a city's itinerary (stops, Mapr places, name) with an Undo,
  // from its own page or by a swipe on its card in My Itineraries.
  const deleteItinerary = (rid) => {
    const wasOpen = rid === openReg;
    const name = itineraryName(rid);
    const landmarks = [...(trip.byRegion[rid] || [])];
    const places = [...(trip.placesByRegion?.[rid] || [])];
    const customName = trip.itineraryNames?.[rid] || '';
    const manualStatus = trip.itineraryStatus?.[rid] || null; // a manual Past/Current move
    // The start its planned trip was built from (or its "none"), so a new
    // trip here never inherits it, and Undo puts it back.
    const plannedStart = trip.startsByRegion?.[rid];
    removeItinerary(rid);
    setConfirmDelete(null);
    if (wasOpen) setOpenRegion(null);
    toast.show(`Deleted ${name}.`, {
      actionLabel: 'Undo',
      onAction: () => {
        if (landmarks.length) setRegionSelection(rid, landmarks);
        places.forEach((pl) => addPlace(rid, pl));
        if (customName) renameItinerary(rid, customName);
        if (manualStatus) setItineraryStatus(rid, manualStatus);
        if (plannedStart !== undefined) setRegionStart(rid, plannedStart);
        if (wasOpen) setOpenRegion(rid);
      },
    });
  };

  // Live navigation on the full-screen Map through the stops still to go,
  // in list order; each arrival offers the next one.
  // n: the stop's number on the itinerary (its entry in `numbered`), shown
  // on its pin on the Map: the same as the list's, so with a start you
  // entered (stop 1) the landmarks are 2 on.
  // mode: the way you picked to get around, routed that way on the Map.
  // how/entries: a trip built with + passes its own travel mode and
  // numbered list (planStops).
  const toNavStop = (s, how = mode, entries = numbered.entries) => {
    const e = entries.find((x) => x.kind === 'stop' && x.key === s.id);
    return { name: s.name, lat: s.lat, lng: s.lng, mode: how, n: e ? e.n : undefined };
  };
  // The route from stop 1, the start you entered, runs from it, not from
  // where you are (owner, 2026-12-15): directionsFrom, when the trip starts
  // at its first stop still to go. From a later stop, or with no start (or
  // one still being looked up), it's where you are, as before.
  const firstToGo = (list) => list.find((s) => !claimedMap[s.id]) || list[0];
  const startTrip = (fromStop) => {
    const pending = orderedRoute.filter((s) => !claimedMap[s.id]);
    const list = fromStop
      ? orderedRoute.slice(orderedRoute.findIndex((s) => s.id === fromStop.id)).filter((s) => s.id === fromStop.id || !claimedMap[s.id])
      : pending.length
      ? pending
      : orderedRoute;
    if (!list.length) return;
    const from = startFrom && list[0].id === firstToGo(orderedRoute)?.id ? startFrom : null;
    navigate('/', {
      // (s) => ..., not .map(toNavStop): map's index would land in `how`.
      state: {
        directionsTo: toNavStop(list[0]),
        directionsQueue: list.slice(1).map((s) => toNavStop(s)),
        ...(from ? { directionsFrom: from } : {}),
        startNav: true,
      },
    });
  };
  // Start Your Visit in the + planner: save the trip as this city's
  // itinerary and end the coach for good. The planner then shows its fifth
  // step, the check-in at the first stop.
  const startBuiltTrip = (built) => {
    const main = saveTripToItinerary(tripActions, built);
    coachBuiltTrip(user?.uid);
    // The celebration first, so the server's answer lands in it (its points
    // and total; item 20, lib/achievements.js).
    celebrateItinerary({ kind: 'solo', regionId: main, cityName: built?.cityLabel, stops: built?.stops || [] });
    // +100 for a new itinerary, if the server pays it (lib/itineraryBonus.js:
    // once per city, 2 or more real places, 3 a day). Its own city's stops.
    claimSoloItineraryBonus({ uid: user?.uid, regionId: main, stopIds: (built?.stops || []).filter((s) => s.regionId === main).map((s) => s.id) });
  };
  // "Open directions" on the check-in: close the planner and open the Map
  // with directions through the trip's stops in the planned order, like
  // Start trip above.
  const directionsForBuiltTrip = (built) => {
    setBuilding(false);
    const stops = (built?.stops || []).filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng));
    if (!stops.length) return;
    const how = effectiveMode(null, travelModesFor({ origin: coords, stops }));
    // The plan's numbering, and its start (stop 1) as where the route starts.
    const { entries } = planStops(built);
    const start = entries[0]?.kind === 'start' ? entries[0] : null;
    navigate('/', {
      state: {
        directionsTo: toNavStop(stops[0], how, entries),
        directionsQueue: stops.slice(1).map((s) => toNavStop(s, how, entries)),
        ...(start ? { directionsFrom: { name: start.name, lat: start.lat, lng: start.lng } } : {}),
        startNav: true,
      },
    });
  };
  // The check-in step's way out: "Not there yet" and "Done" close the
  // planner (the trip's saved); "Compete on the Leaderboard" opens it.
  const checkinProps = {
    mode: 'real',
    uid: user?.uid || null,
    guest: !!user?.isAnonymous,
    onOpenDirections: directionsForBuiltTrip,
    onSkip: () => setBuilding(false),
    onDone: (result) => {
      setBuilding(false);
      if (result?.leaderboard) navigate('/leaderboard');
    },
  };
  // The header's + and, while the coach is on it, a gold ring, three
  // arrows and a short label (lib/itineraryCoach.js, the look in
  // components/itineraryCoach/CoachVisuals.jsx). The hint is decorative:
  // the button already says "Build a trip".
  const coachOnPlus = coachStage === 'plus';
  const screenHead = (
    <>
      <p className="nl-label">Your trips</p>
      <div className="nl-title-row itin-head">
        <h1 className="screen-title">Itinerary</h1>
        <span className="itin-plus-wrap">
          <button type="button" className="itin-plus" aria-label="Build a trip" onClick={() => setBuilding(true)}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" />
            </svg>
            {coachOnPlus && <PlusCoachRing spotlight />}
          </button>
          {coachOnPlus && <PlusCoachHint />}
        </span>
      </div>
    </>
  );
  // The builder's X: close it and end the coach for good, like a build.
  const closeBuilder = () => {
    setBuilding(false);
    coachDismissedBuilder(user?.uid);
  };
  // Full-screen over the tab bar, in a portal so no transformed screen
  // wrapper can trap the fixed overlay. No initialCityId: the + always
  // opens on the first step, "Where are you going?", under the lead line.
  const builder =
    building &&
    createPortal(
      <div className="itin-builder" role="dialog" aria-modal="true" aria-label="Build a trip">
        <Suspense fallback={<ScreenSkeleton label="Loading the trip planner" />}>
          <PlanBuilder
            mode="itinerary"
            lead="This is where you can continue to make your own trip/itineraries."
            withCheckin
            checkinProps={checkinProps}
            onStart={startBuiltTrip}
            onClose={closeBuilder}
          />
        </Suspense>
      </div>,
      document.body
    );

  // "Directions" (owner, 2026-11-22): the Map's route editor with the
  // stops still to go, in this itinerary's order. Start from there.
  const editRouteOnMap = () => {
    const pending = displayRoute.filter((s) => !claimedMap[s.id]);
    const stops = (pending.length ? pending : displayRoute)
      .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lng))
      .map((s) => ({ id: s.id, name: s.name, lat: s.lat, lng: s.lng }));
    if (!stops.length) return;
    // The start you entered (stop 1) goes along as the route's fixed start,
    // never as one of its stops, so Save writes back the landmarks only.
    const start = startEntry ? startFrom || { name: startEntry.name, pending: true } : null;
    navigate('/', {
      state: {
        tripRoute: { name: itineraryName(region.id), stops, mode, edit: true, ordered: true, ...(start ? { start } : {}), source: { kind: 'solo', regionId: region.id } },
      },
    });
  };
  // Share with anyone, app or not (lib/share.js: the phone's share sheet,
  // texts, WhatsApp, email..., or copied to paste). Signed in, it's a link
  // (landmarkhunters.com/i/<id>) to a read-only copy of this itinerary:
  // its stops in order and the start it was planned from (startsByRegion
  // only, never where you are now or your home). A place found on the web
  // has no page to open, so it stays out. A guest or someone signed out
  // can't make a public link: they share the stops and a Google Maps route
  // as text.
  const canShareLink = !!user && !user.isAnonymous;
  const makeShareLink = async () => {
    const shareId = await createShare({
      ownerUid: user.uid,
      title: itineraryName(region.id),
      regionId: region.id,
      stops: displayRoute.map((s) => ({ id: s.id, name: s.name, external: !!s.external, private: !!s.private })),
      start: trip.startsByRegion?.[region.id] || null,
      // A start at your home or where you are now is left out (isPrivateStart).
      home: myProfile ? { homeCoords: myProfile.homeCoords || null, homeAddress: myProfile.homeAddress || null } : null,
      here: coords || null,
    });
    return buildItineraryLink(shareId);
  };
  const [sharing, setSharing] = useState(false);
  const shareItinerary = async () => {
    if (sharing) return;
    const title = itineraryName(region.id);
    // Your private places (My Places) stay off the shared list too.
    const publicRoute = displayRoute.filter((s) => !s.private);
    const text = itineraryShareText({ name: title, regionName: region.name, stops: publicRoute, mode: routeMode(publicRoute) });
    if (!canShareLink) {
      const res = await shareLink({ title, text, toast });
      if (!res.cancelled && res.method !== 'none') toast.show('Shared as a list. Sign in to share a link.', { tone: 'info' });
      return;
    }
    setSharing(true);
    try {
      let url = null;
      try {
        url = await makeShareLink();
      } catch {
        url = null; // offline, or nothing to share: the list still goes
      }
      await shareLink(url ? { title, text: `${title} on Landmark Hunters`, url, toast } : { title, text, toast });
    } finally {
      setSharing(false);
    }
  };
  const linkStops = orderedRoute.filter((s) => !claimedMap[s.id]).length
    ? orderedRoute.filter((s) => !claimedMap[s.id])
    : orderedRoute;
  // Google Maps has no boat or flight directions: no links for those. The
  // link runs from the start you entered (stop 1), else from where you are.
  const googleMode = travelMode(mode).google;
  const allStopsLinks = googleMode ? googleMapsMultiStopLegs(linkStops, startFrom || coords, googleMode) : [];

  // In-app turn-by-turn (api/directions.js). Starts from your live GPS when
  // you're actually in the city; if you're planning from far away, from the
  // stop before this one instead, so the route is still the useful leg.
  const [nav, setNav] = useState(null); // { stop, loading, error, data }
  const mapRef = useRef(null);
  const startNav = async (stop) => {
    const idx = displayRoute.findIndex((x) => x.id === stop.id);
    const near = (p) => p && distanceMeters(p.lat, p.lng, stop.lat, stop.lng) <= 80000;
    // To the first landmark, from the start you entered (stop 1).
    const from =
      idx === 0 && startFrom ? startFrom : near(coords) ? coords : idx > 0 ? displayRoute[idx - 1] : near(routeOrigin) ? routeOrigin : null;
    setView('map');
    requestAnimationFrame(() => mapRef.current?.scrollIntoView?.({ behavior: scrollBehavior(), block: 'start' }));
    if (!from) {
      setNav({ stop, loading: false, data: null, error: `You're far from ${stop.name} right now. Directions start once you're in town, or pick a later stop to get the leg from the stop before it.` });
      return;
    }
    setNav({ stop, loading: true, error: null, data: null });
    try {
      const data = await routeFor(from, stop, mode);
      setNav((cur) => (cur?.stop.id === stop.id ? { ...cur, loading: false, data } : cur));
    } catch (e) {
      const error = friendlyError(e, "Couldn't get directions right now. Try again, or open your maps app.");
      setNav((cur) => (cur?.stop.id === stop.id ? { ...cur, loading: false, error } : cur));
    }
  };
  // Leaving the city's itinerary drops any directions that were open.
  useEffect(() => setNav(null), [openReg]);
  // Edit mode belongs to the city it was opened on.
  useEffect(() => setEditing(false), [openReg]);

  // How many of this city's planned landmarks you've already checked in at.
  const visitedCount = selectedLandmarks.filter((l) => claimedMap[l.id]).length;
  const internalCount = selectedLandmarks.filter((l) => !l.external).length;

  // Current vs Past (src/lib/itineraryStatus.js): done = every catalog
  // landmark checked into, or moved there by hand.
  const statusOverrides = trip.itineraryStatus || {};
  // byRegion also holds Mapr-found places' ids once Edit List has saved an
  // order; those aren't catalog stops (no check-in), so they're left out of
  // the done check and the stop count.
  const catalogIdsFor = (rid) => {
    const known = new Set([
      ...(getRegion(rid)?.landmarks || []).map((l) => l.id),
      ...customLms.filter((l) => l.region === rid).map((l) => l.id),
    ]);
    return (trip.byRegion[rid] || []).filter((id) => known.has(id));
  };
  const soloPhase = (rid) => itineraryPhase(rid, catalogIdsFor(rid), claimedMap, statusOverrides);
  const groupPhase = (g) => itineraryPhase(groupKey(g.id), g.landmarkIds, claimedMap, statusOverrides);
  // Typing a city searches Current and Past together, by itinerary name,
  // city and country, so a 10-city Europe trip is one search away.
  const [itinQuery, setItinQuery] = useState('');
  // Recent searches (item 7): remembered on Enter or when a trip is opened
  // from the results, shown while the field is focused and empty.
  const recentSearches = useRecentSearches('itineraries', user?.uid);
  const [itinSearchFocused, itinSearchFocusProps] = useFocusWithin();
  const itinSearchRef = useRef(null);
  const rememberSearch = () => recentSearches.add(itinQuery);
  const searching = itinQuery.trim().length > 0;
  const regionText = (rid) => [getRegion(rid)?.name, getRegion(rid)?.country].join(' ');
  const soloHits = (rid) => matchesSearch(`${itineraryName(rid)} ${regionText(rid)}`, itinQuery);
  const groupHits = (g) => matchesSearch(`${groupTripName(g)} ${regionText(g.regionId)}`, itinQuery);
  const tabSolo = searching ? myRegions.filter(soloHits) : myRegions.filter((rid) => soloPhase(rid) === itinTab);
  const tabGroups = searching ? groupTrips.filter(groupHits) : groupTrips.filter((g) => groupPhase(g) === itinTab);
  // The names on the cards, worked out over every trip you have (not just
  // this tab or search), so a trip reads the same everywhere: two that share
  // a name (a solo and a group trip to Park City) get their date, then a
  // number (lib/tripNames.js).
  const cardNames = allTripLabels(myRegions, itineraryName, groupTrips);
  // The overview's first appearance: its first cards wipe in (maskReveal.js).
  // Once a session: never again on Current/Past, a search, or coming back
  // from a trip or Favorites.
  const listReveal = useListReveal();
  const cardReveal = listReveal(
    'itineraries',
    openReg || openSaved ? [] : [...tabGroups.map((g) => `g:${g.id}`), ...tabSolo.map((rid) => `s:${rid}`)]
  );
  const pastLabel = (key, landmarkIds) =>
    statusOverrides[key] === 'past' ? 'moved to Past' : `\u{2705} all ${(landmarkIds || []).length} visited`;
  const openPhase = openReg ? soloPhase(openReg) : null;

  // "Delete this itinerary?", from the Delete Itinerary button or a swipe
  // on its card in the overview.
  const deleteCount =
    confirmDelete == null
      ? 0
      : confirmDelete === openReg
        ? displayRoute.length
        : catalogIdsFor(confirmDelete).length + (trip.placesByRegion?.[confirmDelete] || []).length;
  const deleteDialog = confirmDelete != null && (
    <div className="modal-backdrop" onClick={() => setConfirmDelete(null)}>
      <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginTop: 0 }}>{'\u{1F5D1}\u{FE0F}'} Delete this itinerary?</h3>
        <p className="screen-subtitle" style={{ marginTop: 0 }}>
          <strong>{itineraryName(confirmDelete)}</strong> and its {deleteCount} stop{deleteCount === 1 ? '' : 's'} will be removed. Your
          check-ins and ratings stay.
        </p>
        <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          <button className="btn btn-ghost btn-block" onClick={() => setConfirmDelete(null)}>
            Keep it
          </button>
          <button className="btn btn-danger btn-block" onClick={() => deleteItinerary(confirmDelete)}>
            Delete
          </button>
        </div>
      </div>
    </div>
  );

  // Each state of the tab (loading, error, empty, overview, a city's route).
  // The planner renders beside it, outside these branches, so saving a
  // first trip (empty to overview) doesn't remount it mid-flow.
  const renderView = () => {
    // The bookmark's "Save for later" list, its own itinerary-style card.
    const savedCount = (trip.savedForLater || []).length;
    if (openSaved) return <SavedForLater onBack={() => setOpenSaved(false)} />;

    // Nothing planned on this device yet: wait for (or report a failure of)
    // the group-trip load before deciding this really is a dead end.
    if (myRegions.length === 0 && groupsLoading) {
      return (
        <div>
          {sectionTabs}
          <Skeleton width="60%" height={30} radius={10} style={{ marginBottom: 16 }} />
          <SkeletonList count={2} label="Loading your itineraries" />
        </div>
      );
    }
    if (myRegions.length === 0 && groupsError && savedCount === 0) {
      return (
        <div className="empty-state">
          {sectionTabs}
          {screenHead}
          <ErrorNotice error={groupsError} message={friendlyError(groupsError, "Couldn't load your group trips.")} onRetry={loadGroupTrips} />
          {/* Every city's guides, above the quizzes (owner, 2026-12-25). */}
          <GuidesHome />
          <QuizHub />
        </div>
      );
    }

    // No personal itineraries AND no group trips -- true dead end.
    if (myRegions.length === 0 && groupTrips.length === 0 && savedCount === 0) {
      return (
        <div className="empty-state">
          {sectionTabs}
          {screenHead}
          <p>No itineraries yet. Tap + to build a trip.</p>
          {/* Every city's guides, above the quizzes (owner, 2026-12-25). */}
          <GuidesHome />
          {/* Every landmark quiz, with or without a trip (owner, 2026-12-24). */}
          <QuizHub />
        </div>
      );
    }

    // Overview: your cities. Tap one to open its route.
    if (!openReg) {
      return (
        <div>
          {sectionTabs}
          {screenHead}
          {groupsLoading && <SkeletonList count={1} label="Loading group trips" />}
          {groupsError && !groupsLoading && (
            <ErrorNotice
              error={groupsError}
              message={friendlyError(groupsError, "Couldn't load your group trips.")}
              onRetry={loadGroupTrips}
              compact
            />
          )}
          <div className="itin-search-wrap" {...itinSearchFocusProps}>
            <input
              ref={itinSearchRef}
              type="search"
              className="itin-search"
              aria-label="Search your itineraries"
              placeholder="Search your trips"
              autoComplete="off"
              enterKeyHint="search"
              value={itinQuery}
              onChange={(e) => setItinQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') rememberSearch();
              }}
            />
            {itinSearchFocused && !searching && (
              <RecentSearches items={recentSearches.items} onPick={setItinQuery} onRemove={recentSearches.remove} onClear={recentSearches.clear} inputRef={itinSearchRef} />
            )}
          </div>
          {searching && tabGroups.length + tabSolo.length === 0 && (
            <p className="screen-subtitle">No itinerary matches “{itinQuery.trim()}”.</p>
          )}
          {!searching && itinTab === 'past' && tabGroups.length + tabSolo.length > 0 && (
            <p className="screen-subtitle" style={{ marginTop: 0 }}>
              Itineraries move here once you've checked into every landmark on them.
            </p>
          )}
          {!searching && tabGroups.length + tabSolo.length === 0 && !groupsLoading && !(savedCount > 0 && itinTab === 'current') && (
            <p className="screen-subtitle">
              {itinTab === 'past'
                ? "Nothing here yet. Once you've checked into every landmark on an itinerary, it moves here."
                : 'No current itineraries. Tap + to build a trip, or check Past.'}
            </p>
          )}
          {savedCount > 0 && !searching && itinTab === 'current' && (
            <button type="button" className="card itin-city-card" onClick={() => setOpenSaved(true)} style={{ marginBottom: 14 }}>
              <div style={{ textAlign: 'left' }}>
                <h3 style={{ margin: 0 }}>Save for later</h3>
                <p style={{ margin: '4px 0 0', color: 'var(--color-parchment-dim)', fontSize: '0.85rem' }}>
                  {savedCount} saved {savedCount === 1 ? 'place' : 'places'}
                </p>
              </div>
              <span className="itin-city-arrow">{'→'}</span>
            </button>
          )}
          {groupInvites.length > 0 && itinTab === 'current' && !searching && (
            <div className="card itin-invites" style={{ marginBottom: 18 }}>
              <h3 style={{ margin: '0 0 8px' }}>Trip invitations</h3>
              {groupInvites.map((t) => (
                <div key={t.id} className="friend-row itin-invite-row">
                  <span>
                    <strong>{groupTripName(t)}</strong>
                    <span className="screen-subtitle" style={{ display: 'block', margin: 0 }}>
                      From {t.memberNames?.[t.ownerUid] || 'a friend'}
                      {getRegion(t.regionId)?.name ? ` · ${getRegion(t.regionId).name}` : ''}
                    </span>
                  </span>
                  <span style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="btn btn-ghost btn-tight" disabled={answeringInvite === t.id} onClick={() => answerInvite(t, false)}>
                      Decline
                    </button>
                    <button type="button" className="btn btn-primary btn-tight" disabled={answeringInvite === t.id} onClick={() => answerInvite(t, true)}>
                      Accept
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
          {tabGroups.length > 0 && (
            <div style={{ marginBottom: 18 }}>
              <h3 style={{ margin: '0 0 8px' }}>Group trips</h3>
              {tabGroups.map((t) => (
                <div key={t.id}>
                  <button
                    type="button"
                    className={`card itin-city-card ${cardReveal(`g:${t.id}`)?.className || ''}`}
                    style={cardReveal(`g:${t.id}`)?.style}
                    onAnimationEnd={cardReveal(`g:${t.id}`)?.onAnimationEnd}
                    onClick={() => {
                      rememberSearch();
                      navigate(`/group/${t.id}`);
                    }}
                  >
                    <TripPhotos places={(() => { const lms = new Map((getRegion(t.regionId)?.landmarks || []).map((l) => [l.id, l])); return (t.landmarkIds || []).map((id) => lms.get(id)).filter(Boolean); })()} />
                    <div style={{ textAlign: 'left' }}>
                      <h3 style={{ margin: 0 }}>{cardNames.get(`g:${t.id}`)}</h3>
                      <ItinWhere region={getRegion(t.regionId)} />
                      {cardDate(t.createdAt) && <p className="itin-card-times">Created {cardDate(t.createdAt)}</p>}
                      {(() => {
                        const lms = new Map((getRegion(t.regionId)?.landmarks || []).map((l) => [l.id, l]));
                        const names = (t.landmarkIds || []).map((id) => lms.get(id)?.name).filter(Boolean);
                        const mins = (t.landmarkIds || []).reduce((n, id) => n + (lms.get(id)?.typicalMinutes ?? 15), 0);
                        return (
                          <>
                            {names.length > 0 && <p className="itin-card-places">{placeSummary(names)}</p>}
                            {mins > 0 && <p className="itin-card-times">About {fmtVisitMinutes(mins)} at the stops</p>}
                          </>
                        );
                      })()}
                      <p style={{ margin: '4px 0 0', color: 'var(--color-parchment-dim)', fontSize: '0.85rem' }}>
                        {(t.memberUids || []).length} member{(t.memberUids || []).length !== 1 ? 's' : ''}
                        {groupPhase(t) === 'past' ? ` · ${pastLabel(groupKey(t.id), t.landmarkIds)}` : ''}
                      </p>
                    </div>
                    <span className="itin-city-arrow">{'→'}</span>
                  </button>
                  {/* The city's PDF guides, under its card (src/data/cityGuides.js). */}
                  <CityGuides regionId={t.regionId} />
                </div>
              ))}
            </div>
          )}
          {!searching && tabSolo.length > 0 && itinTab === 'current' && (
            <p className="screen-subtitle">
              {tabSolo.length} {tabSolo.length === 1 ? 'itinerary' : 'itineraries'} planned. Tap one to see its route.
            </p>
          )}
          {tabSolo.map((rid) => {
            const r = getRegion(rid);
            const named = cardNames.get(`s:${rid}`) || itineraryName(rid);
            // The trip's real places and the time they take (typical visit
            // length per place; Mapr-found places count 45 min).
            const byId = new Map([...(r?.landmarks || []), ...customLms.filter((l) => l.region === rid)].map((l) => [l.id, l]));
            const stops = catalogIdsFor(rid).map((id) => byId.get(id)).filter(Boolean);
            const extra = trip.placesByRegion?.[rid] || [];
            // A starting point you entered, near this trip, is its stop 1, as
            // inside.
            // Its name leads the place names, so the count and the names agree.
            const near = numberedStart(enteredStartFor(rid), [...stops, ...extra]);
            const count = catalogIdsFor(rid).length + extra.length + (near ? 1 : 0);
            const placeNames = [...(near ? [near.name] : []), ...stops.map((l) => l.name), ...extra.map((p) => p.name)];
            const minutes = stops.reduce((n, l) => n + (l.typicalMinutes ?? 15), 0) + extra.length * 45;
            // Swipe left to delete (owner, 2026-12-15): the same confirm and
            // Undo as Delete Itinerary inside, which stays as the button.
            // The city's PDF guides go under the card, outside the swipe row
            // (the card is a button, and the row's swipe isn't theirs).
            const hasGuides = guidesFor(rid).length > 0;
            return (
              <div key={rid}>
                <SwipeableRow
                  style={{ marginBottom: hasGuides ? 8 : 12, '--swipe-radius': '14px' }}
                  actions={[{ label: 'Delete', tone: 'destructive', onAction: () => setConfirmDelete(rid) }]}
                >
                  <button
                    type="button"
                    className={`card itin-city-card ${cardReveal(`s:${rid}`)?.className || ''}`}
                    style={{ margin: 0, ...cardReveal(`s:${rid}`)?.style }}
                    onAnimationEnd={cardReveal(`s:${rid}`)?.onAnimationEnd}
                    onClick={() => {
                      rememberSearch();
                      setOpenRegion(rid);
                    }}
                  >
                    <TripPhotos places={stops} />
                    <div style={{ textAlign: 'left' }}>
                      <h3 style={{ margin: 0 }}>{named}</h3>
                      <ItinWhere region={r} />
                      {/* One meta line (owner, 2026-11-14): stops · time · past. */}
                      <p className="itin-card-times">
                        {count} stop{count !== 1 ? 's' : ''}
                        {minutes > 0 ? ` · about ${fmtVisitMinutes(minutes)}` : ''}
                        {soloPhase(rid) === 'past' ? ` · ${pastLabel(rid, catalogIdsFor(rid))}` : ''}
                      </p>
                      {placeNames.length > 0 && <p className="itin-card-places">{placeSummary(placeNames)}</p>}
                    </div>
                    <span className="itin-city-arrow">{'→'}</span>
                  </button>
                </SwipeableRow>
                {hasGuides && <CityGuides regionId={rid} />}
              </div>
            );
          })}
          {/* "Test your knowledge": every landmark quiz in the app, below
              everything else in the overview (owner, 2026-12-24). */}
          {/* "Guides": every city's guides, right above it (owner, 2026-12-25). */}
          <GuidesHome />
          <QuizHub />
          {deleteDialog}
        </div>
      );
    }

    // Same shape as the route that's about to appear: header, tags, then a
    // card per stop.
    if (geocoding) {
      const stopCount = Math.min(Math.max(selectedLandmarks.length, 1), 4);
      return (
        <div className="skeleton-screen" role="status" aria-live="polite">
          <span className="visually-hidden">Mapping your {region.name} route…</span>
          <Skeleton width={130} height={30} radius={999} style={{ marginBottom: 12 }} />
          <Skeleton width="55%" height={30} radius={10} style={{ marginBottom: 10 }} />
          <Skeleton width="70%" height={14} style={{ marginBottom: 18 }} />
          {Array.from({ length: stopCount }, (_, i) => (
            <SkeletonCard key={i} lines={2} />
          ))}
        </div>
      );
    }

    // The Mapr line over the route (New UI): what is left and what is next.
    const nextStop = orderedRoute.find((st) => !st.external && !claimedMap[st.id]);
    const leftCount = orderedRoute.filter((st) => !st.external && !claimedMap[st.id]).length;
    const maprNote =
      internalCount === 0
        ? null
        : !nextStop
          ? 'You checked into every stop on this trip. I can plan the next one when you want it.'
          : `${leftCount} ${leftCount === 1 ? 'stop' : 'stops'} left. ${nextStop.name} is next.`;

    return (
      <div>
        <button className="btn btn-ghost btn-sm" style={{ marginBottom: 12 }} onClick={() => setOpenRegion(null)}>
          {'←'} My Itineraries
        </button>
        {/* The city's quiz at the top of its opened itinerary (owner,
            2026-12-25; CityTriviaEntry, on for everyone, CITY_TRIVIA_ON). */}
        <CityTriviaEntry regionId={region.id} />
        <p className="nl-label">
          {region.name} · {numbered.count} stop{numbered.count === 1 ? '' : 's'}
        </p>
        <div className="nl-title-row">
          <EditableTitle value={itineraryName(region.id)} display={cardNames.get(`s:${region.id}`)} onSave={(name) => renameItinerary(region.id, name)} />
          {internalCount > 0 && <ProgressRing found={visitedCount} total={internalCount} />}
        </div>
        <p className="screen-subtitle">
          {trip.itineraryNames?.[region.id] && itineraryName(region.id) !== region.name ? `${region.name} · ` : ''}
          {itinerarySortLabel(sort)}
          {sort === 'nearest'
            ? ` from ${startEntry ? startEntry.name : coords ? 'your current location' : trip.startingLocation || 'your starting point'}`
            : ''}{' '}
          · {numbered.count} stop{numbered.count === 1 ? '' : 's'}
        </p>

        {maprNote && <MaprLine>{maprNote}</MaprLine>}
        <div className="nl-itin-tags" style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
          <span className="tag">
            {selectedLandmarks.length} landmark{selectedLandmarks.length !== 1 ? 's' : ''} in {region.name}
          </span>
          <span className="tag">
            {visitedCount} of {internalCount} visited
          </span>
          {visitedCount > 0 && (
            <button type="button" className="btn btn-ghost btn-tight" onClick={() => setShowRecap(true)}>
              Trip Recap
            </button>
          )}
        </div>

        {/* The city's PDF guides (src/data/cityGuides.js); nothing when it has none. */}
        <CityGuides regionId={region.id} />

        <div className="card section">
          <h3 style={{ marginTop: 0 }}>Members</h3>
          <div className="friend-row">
            <span>{user ? `${myUsername || user.displayName || 'You'} (you)` : 'You'}</span>
          </div>
          {user ? (
            <button
              type="button"
              className="member-add-row"
              onClick={() => {
                setShowAddMember(true);
                reopenAddSheet();
              }}
              disabled={converting}
            >
              <AddSquareIcon />
              {converting ? 'Adding…' : 'Add a friend'}
            </button>
          ) : (
            <p className="screen-subtitle" style={{ margin: '10px 0 0' }}>
              <Link to="/profile" className="it-signin-link">Sign in</Link> to plan this with friends.
            </p>
          )}
          {showAddMember && (
            <AddMemberSheet
              key={addSheetKey}
              title={`Add someone to ${itineraryName(region.id)}`}
              excludeUids={user ? [user.uid] : []}
              onPick={convertToGroup}
              onClose={() => setShowAddMember(false)}
            />
          )}
        </div>

        {showRecap && (
          <TripRecapCard
            regionName={region.name}
            visitedLandmarks={selectedLandmarks.filter((l) => claimedMap[l.id])}
            stopCount={selectedLandmarks.length}
            onClose={() => setShowRecap(false)}
            getLink={canShareLink ? makeShareLink : undefined}
          />
        )}

        {/* Add landmarks: the Landmarks list opened on this trip's city; a
            card's + adds it to this itinerary (toggleLandmark, byRegion). */}
        <button
          type="button"
          className="btn btn-ghost btn-block itin-add-landmarks"
          onClick={() => navigate('/landmarks', { state: { city: region.id } })}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" />
          </svg>
          Add landmarks
        </button>

        <div className="itin-toolbar">
          <div className="tabs nl-seg" style={{ margin: 0, flex: 1, maxWidth: 240 }}>
            <button
              type="button"
              className={`tab-btn ${view === 'list' ? 'active' : ''}`} aria-pressed={!!(view === 'list')}
              onClick={() => setView('list')}
            >
              List
            </button>
            <button
              type="button"
              className={`tab-btn ${view === 'map' ? 'active' : ''}`} aria-pressed={!!(view === 'map')}
              onClick={() => setView('map')}
            >
              Map
            </button>
          </div>
          {selectedLandmarks.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                if (editing) {
                  setSortPref('custom');
                  setEditing(false);
                } else {
                  reorderLandmarks(region.id, displayRoute.map((s) => s.id));
                  setEditing(true);
                }
              }}
            >
              {editing ? `${'\u{2705}'} Done` : `${'✏️'} Edit List`}
            </button>
          )}
        </div>

        {!editing && selectedLandmarks.length > 0 && <TravelModePicker modes={modeChoice.modes} value={mode} picked={!!pickedMode} onChange={(m) => { rememberTravelMode(m); setPickedMode(m); }} />}
        {!editing && selectedLandmarks.length > 1 && <ItinerarySort value={sortPref} onChange={setSortPref} />}

        {view === 'map' && (
          <div ref={mapRef}>
            <ItineraryMap
              origin={routeOrigin}
              entries={numbered.entries}
              onDetails={(s) => (s.external ? safeHref(s.url) && window.open(safeHref(s.url), '_blank', 'noopener') : navigate(`/landmarks/${region.id}/${s.id}`))}
              onInApp={startNav}
              navPoints={nav?.data?.points}
              navStopId={nav?.stop.id}
              me={coords}
            />
            {nav && (
              <TurnByTurnPanel
                stop={nav.stop}
                loading={nav.loading}
                error={nav.error}
                data={nav.data}
                onRefresh={() => startNav(nav.stop)}
                onClose={() => setNav(null)}
                onStart={() => startTrip(nav.stop)}
              />
            )}
          </div>
        )}

        <div style={{ display: view === 'list' ? 'block' : 'none' }}>
          {selectedLandmarks.length === 0 && (
            <div className="empty-state" style={{ padding: '20px 10px' }}>
              <p style={{ margin: '0 0 12px' }}>No stops yet. Ask Mapr ("add Wynwood Walls to my itinerary") or pick landmarks.</p>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/landmarks', { state: { city: region.id } })}>
                {'\u{1F4CD}'} Pick Landmarks
              </button>
            </div>
          )}
          {displayRoute.length > 0 && (
            <div className="itin-trip-actions">
              <button type="button" className="btn btn-primary" onClick={editRouteOnMap}>
                Directions
              </button>
              <button type="button" className="btn btn-ghost" onClick={shareItinerary} disabled={sharing}>
                Share
              </button>
              {allStopsLinks.map((href, i) => (
                <a key={href} className="btn btn-ghost" href={href} target="_blank" rel="noreferrer">
                  {allStopsLinks.length > 1 ? `Google Maps, part ${i + 1} of ${allStopsLinks.length}` : 'All stops in Google Maps'}
                </a>
              ))}
            </div>
          )}
          {startEntry && (
            <div className="route-step route-step-start">
              <div className="route-num">1</div>
              <div className="card it-stop it-stop-start">
                <div className="it-stop-head">
                  <h4 className="it-stop-name">{startEntry.name}</h4>
                </div>
                <p className="it-stop-desc">Your starting point</p>
              </div>
            </div>
          )}
          {orderedRoute.map((stop, idx) => (
            <div
              key={stop.id}
              ref={registerNode(stop.id)}
              style={{
                transform: `translateY(${draggingId === stop.id ? dragY : shifts[stop.id] || 0}px)`,
                transition: draggingId === stop.id ? 'none' : 'transform 150ms ease',
                position: 'relative',
                zIndex: draggingId === stop.id ? 20 : 1,
              }}
            >
              {(idx > 0 || (!startEntry?.pending && stop.distanceFromPrevMeters <= 80000)) && (
                <div className="route-travel">
                  {legLabel(stop.travelMinutesFromPrev || 1, mode)} ·{' '}
                  {formatDistance(stop.distanceFromPrevMeters, units)}{' '}
                  {idx === 0 ? (startEntry ? 'from your starting point' : 'from you') : 'from the last stop'}
                </div>
              )}
              {/* Swipe left to remove (owner, 2026-12-15), through the same
                  confirm as Remove; off in Edit List, which has its own. */}
              <SwipeableRow
                disabled={editing || draggingId != null}
                actions={[{ label: 'Remove', tone: 'destructive', onAction: () => setPendingRemove(stop) }]}
              >
                <div className={`route-step ${editing ? 'route-step-editing' : ''} ${draggingId === stop.id ? 'dragging' : ''}`}>
                  {/* Edit List: remove on the left, drag handle on the right. */}
                  {editing ? (
                    <RemoveStopButton name={stop.name} onClick={() => setPendingRemove(stop)} />
                  ) : sort === 'custom' ? (
                    <DragHandle name={stop.name} onPointerDown={startDrag(stop.id)} onKeyDown={keyReorder(stop.id)} />
                  ) : (
                    <div className={`route-num ${claimedMap[stop.id] ? 'found' : ''}`}>{numbered.entries[idx + numbered.offset]?.n}</div>
                  )}
                  <StopCard
                    stop={stop}
                    community={ratings[stop.id]}
                    visited={!!claimedMap[stop.id]}
                    photo={myPhotos[stop.id]?.[0]}
                    onOpen={
                      stop.external && !stop.landmarkId
                        ? undefined
                        : (e) =>
                            // The stop's photo grows into the page's (viewTransition.js).
                            navigateWithTransition(navigate, stop.external ? `/landmarks/${stop.fromRegion}/${stop.landmarkId}` : `/landmarks/${region.id}/${stop.id}`, {
                              el: e?.currentTarget?.closest?.('.it-stop')?.querySelector('.it-stop-photo'),
                            })
                    }
                    onDirectionsInApp={() => startNav(stop)}
                    onRemove={() => setPendingRemove(stop)}
                    checkIn={{ user, firebaseEnabled, claimedMap, checkingIn, onCheckIn: checkIn }}
                  />
                  {editing && <DragHandle className="drag-handle-end" name={stop.name} onPointerDown={startDrag(stop.id)} onKeyDown={keyReorder(stop.id)} />}
                </div>
              </SwipeableRow>
            </div>
          ))}
        </div>

        {/* The quizzes for this trip's landmarks, cross-city catalog places by
            their landmarkId; nothing when none has one (owner, 2026-12-24). */}
        <QuizHub landmarkIds={[...selectedLandmarks, ...orderedRoute].map(stopLandmarkId)} />

        <button type="button" className="btn btn-ghost btn-block" onClick={() => navigate('/')}>
          Start Checking In on the Map
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-block"
          style={{ marginTop: 12 }}
          onClick={() => {
            const toPast = openPhase !== 'past';
            setItineraryStatus(region.id, toPast ? 'past' : 'current');
            setItinTab(toPast ? 'past' : 'current');
            setOpenRegion(null);
            toast.show(`Moved ${itineraryName(region.id)} to ${toPast ? 'Past' : 'Current'}.`, { tone: 'success' });
          }}
        >
          {openPhase === 'past' ? 'Move back to Current' : 'Move to Past'}
        </button>

        <button type="button" className="btn btn-danger btn-block" style={{ marginTop: 12 }} onClick={() => setConfirmDelete(region.id)}>
          {'\u{1F5D1}\u{FE0F}'} Delete Itinerary
        </button>

        {deleteDialog}

        {pendingRemove && (
          <div className="modal-backdrop" onClick={() => setPendingRemove(null)}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>{'\u{1F5D1}\u{FE0F}'} Remove this stop?</h3>
              <p className="screen-subtitle" style={{ marginTop: 0 }}>
                Take <strong>{pendingRemove.name}</strong> off your {itineraryName(region.id)} itinerary? You can always add it back later.
              </p>
              <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                <button className="btn btn-ghost btn-block" onClick={() => setPendingRemove(null)}>
                  Keep it
                </button>
                <button className="btn btn-danger btn-block" onClick={confirmRemove}>
                  Remove
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Offline map download, last on the page. */}
        <div style={{ marginTop: 24 }}>
          <OfflineDownloadButton region={region} />
        </div>
      </div>
    );
  };

  return (
    <>
      {renderView()}
      {builder}
    </>
  );
}

// The Itinerary tab has two sub-tabs: Itineraries (your trips) and Favorites
// (places you loved, with your notes). The tabs sit above the trips overview
// and its empty states; an open itinerary's route takes over the whole tab.
// A bookmark's "Favorites" link and the old /favorites route open the second.
export default function Itinerary() {
  const location = useLocation();
  // Opening this tab hands the coach's pulse from the tab bar to the +.
  const { user } = useAuth();
  useEffect(() => {
    coachOpenedItinerary(user?.uid);
  }, [user?.uid]);
  const [section, setSection] = usePersistentState('itinerary.section', 'itineraries');
  // Arriving with state { section: 'favorites' } (the /favorites redirect)
  // opens that sub-tab once.
  // ?plan=1 opens the planner, which lives on the Itineraries side.
  useEffect(() => {
    if (location.state?.section === 'favorites') setSection('favorites');
    // A city's itinerary link (?city=) lands on the itineraries, not Favorites.
    else if (new URLSearchParams(location.search).get('city')) setSection('itineraries');
    else if (wantsPlanner(location.search)) setSection('itineraries');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key]);
  const { favorites } = useFavorites();

  // Current, Past and Favorites on one switch (owner, 2026-11-14; was two
  // stacked switches: Itineraries | Favorites, then Current | Past).
  const [itinTab, setItinTab] = usePersistentState('itinerary.tab', 'current');
  const shown = section === 'favorites' ? 'favorites' : itinTab;
  const tabs = (
    <div className="tabs itin-sections nl-seg" style={{ marginBottom: 14 }} role="tablist" aria-label="Itinerary sections">
      {[
        { id: 'current', label: 'Current' },
        { id: 'past', label: 'Past' },
        { id: 'favorites', label: `Favorites${favorites.length ? ` (${favorites.length})` : ''}` },
      ].map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={shown === t.id}
          className={`tab-btn ${shown === t.id ? 'active' : ''}`}
          onClick={() => {
            if (t.id === 'favorites') return setSection('favorites');
            setSection('itineraries');
            setItinTab(t.id);
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );

  if (section === 'favorites') {
    return (
      <div>
        {tabs}
        <p className="nl-label">Places you loved</p>
        <h1 className="screen-title">Favorites</h1>
        {/* My Places: your own private places (privatePlaces.js). */}
        <Link to="/my-places" className="card saved-row my-places-link" aria-label="My Places, places only you see">
          <span>
            <span aria-hidden="true">{'\u{1F512}'} </span>
            <span className="saved-row-name">My Places</span>
            <span className="mp-link-meta"> Your hotel, a restaurant, a hidden gem. Only you see them.</span>
          </span>
          <span aria-hidden="true">{'\u203A'}</span>
        </Link>
        <FavoritesList />
      </div>
    );
  }
  return <ItineraryBody sectionTabs={tabs} itinTab={itinTab} setItinTab={setItinTab} />;
}
