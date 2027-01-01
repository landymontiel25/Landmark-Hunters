import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useNavigationType, useParams } from 'react-router-dom';
import { restoreScroll, saveListReturn, takeListReturn } from '../lib/listReturn';
import { useAuth } from '../lib/AuthContext';
import { useTrip } from '../lib/TripContext';
import { useCheckIn } from '../lib/useCheckIn';
import { useGeo } from '../lib/GeoContext';
import { itineraryPhase, groupKey } from '../lib/itineraryStatus';
import { getRegion } from '../data/regions';
import { allTripLabels, groupTripName } from '../lib/tripNames';
import {
  subscribeGroupTrip,
  listMyGroupTrips,
  toggleGroupLandmark,
  setGroupLandmarks,
  reorderGroupLandmarks,
  withUnshownIds,
  addGroupMember,
  removeGroupMember,
  deleteGroupTrip,
  renameGroupTrip,
  removeGroupPlace,
  syncMyPrivateStopSharing,
  removeGroupStopById,
  MAX_GROUP_MEMBERS,
} from '../lib/groupTrips';
import { isPrivateGroupStop, subscribeSharedWithMe } from '../lib/privatePlaces';
import { usePrivatePlaces } from '../lib/usePrivatePlaces';
import { usePeopleNames } from '../lib/usePeopleNames';
import { loadHiddenPeople } from '../lib/safetyApi';
import PrivateGroupStop from '../components/PrivateGroupStop';
import { orderStops, annotateRoute } from '../lib/routing';
import { useTravelLegs } from '../lib/useTravelLegs';

// The leg line's icon for the mode it was measured by.
const LEG_ICON = { walk: '\u{1F6B6}', car: '\u{1F697}', bike: '\u{1F6B2}', bus: '\u{1F68C}', boat: '\u{26F5}' };
import { useDragReorder } from '../lib/useDragReorder';
import { useUnits, formatDistance } from '../lib/UnitsContext';
import AddMemberSheet from '../components/AddMemberSheet';
import EditableTitle from '../components/EditableTitle';
import DirectionsButton from '../components/DirectionsButton';
import StopCard from '../components/StopCard';
import { DragHandle, RemoveStopButton } from '../components/EditListControls';
import { friendlyError } from '../lib/friendlyError';
import { writePersisted, usePersistentState } from '../lib/usePersistentState';
import { useRatings } from '../lib/RatingsContext';
import { runOptimistic, useToast } from '../lib/ToastContext';
import ErrorNotice from '../components/ErrorNotice';
import { success as hapticSuccess } from '../lib/haptics';
import { pulse } from '../lib/pulse';
import AddSquareIcon from '../components/AddSquareIcon';
import LiveLocationCard from '../components/LiveLocationCard';
import { itineraryShareText, routeMode, shareItinerary } from '../lib/itineraryShare';
import { useReopenKey } from '../lib/glassMotion';
import { Skeleton, SkeletonList } from '../components/Skeleton';
import ItinerarySort, { normalizeItinerarySort } from '../components/ItinerarySort';
import { useStopRatingsPreload } from '../lib/useStopRatingsPreload';
import CityGuides from '../components/CityGuides';
import CityTriviaEntry from '../components/CityTriviaEntry';
import QuizHub from '../components/QuizHub';
import { stopLandmarkId } from '../lib/quizHub';
import { claimGroupItineraryBonus } from '../lib/itineraryBonus';

// Same outline as the loaded screen: back button, title, members card,
// landmarks card.
function GroupTripSkeleton() {
  return (
    <div className="skeleton-screen" role="status" aria-live="polite">
      <span className="visually-hidden">Loading group trip…</span>
      <Skeleton width={120} height={30} radius={999} style={{ marginBottom: 12 }} />
      <Skeleton width="55%" height={30} radius={10} style={{ marginBottom: 10 }} />
      <Skeleton width="70%" height={14} style={{ marginBottom: 18 }} />
      <div className="card section">
        <Skeleton width="30%" height={18} style={{ marginBottom: 12 }} />
        <SkeletonList count={2} label="Loading members" />
      </div>
      <div className="card section">
        <Skeleton width="45%" height={18} style={{ marginBottom: 12 }} />
        <SkeletonList count={4} label="Loading landmarks" />
      </div>
    </div>
  );
}

// One trip a few friends build together (item i6) -- a single shared
// landmark list, live-updated for every member via subscribeGroupTrip.
export default function GroupTrip() {
  const { tripId } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();
  const [trip, setTrip] = useState(null);
  // Back from a landmark's page lands where you were on this trip (the Add
  // Landmarks list is long), not at the top. Only on Back (POP).
  const navType = useNavigationType();
  const [returned] = useState(() => {
    const saved = takeListReturn(`group:${tripId}`);
    return navType === 'POP' ? saved : null;
  });
  const openLandmark = (regionId, landmarkId) => {
    saveListReturn(`group:${tripId}`, { y: window.scrollY });
    navigate(`/landmarks/${regionId}/${landmarkId}`);
  };
  // 'loading' | 'ready' | 'missing' (deleted, or you're not a member --
  // Firestore can't tell us which) | 'error' (couldn't reach it; retryable)
  const [status, setStatus] = useState('loading');
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [showAdd, setShowAdd] = useState(false);
  // A friend just invited: one buzz when the invite saves, and their
  // "Invited" row pulses once when the trip's update brings it in.
  const [justInvited, setJustInvited] = useState(null);
  const invitedRows = useRef(new Map());
  useEffect(() => {
    if (!justInvited) return;
    const el = invitedRows.current.get(justInvited);
    if (!el) return; // Not in yet: the next update runs this again.
    pulse(el, { scale: 1.03 });
    setJustInvited(null);
  }, [justInvited, trip]);
  // A fresh sheet on every open, so a tap during the last one's slide-out
  // opens it instead of being lost (lib/glassMotion.js).
  const [addSheetKey, reopenAddSheet] = useReopenKey();
  const scrolledBack = useRef(false);
  // The scroll retry outlives later re-runs of the effect below; it's
  // cancelled on unmount.
  const cancelScrollBack = useRef(null);
  useEffect(() => () => cancelScrollBack.current?.(), []);
  useEffect(() => {
    if (!returned || scrolledBack.current || status !== 'ready') return;
    scrolledBack.current = true;
    cancelScrollBack.current = restoreScroll(Number(returned.y) || 0);
  }, [returned, status]);
  // Landmark ticks you've made that the server hasn't confirmed yet, so the
  // checkbox flips the instant you tap it. { [landmarkId]: true | false }
  const [pendingLandmarks, setPendingLandmarks] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { trip: myTrip, setMapFocus, setMapFocusStops, setItineraryStatus, regionsWithItineraries, itineraryName } = useTrip();
  const { claimedMap, checkingIn, checkIn, firebaseEnabled } = useCheckIn();
  const { coords } = useGeo();
  const { units } = useUnits();
  const { ratings } = useRatings();
  // Same "Edit List" + nearest-by-default behavior as the solo Itinerary
  // route -- a group trip is the same kind of itinerary, just with more
  // people on it, so it shouldn't behave differently. No sort preference to
  // remember until someone's actually used Edit List once.
  const [sortPrefRaw, setSortPref] = usePersistentState(trip?.id ? `itin-sort.v2.group-${trip.id}` : null, null);
  const sortPref = normalizeItinerarySort(sortPrefRaw);
  const [editing, setEditing] = useState(false);
  // Edit List's remove (a stop waiting on its confirm).
  const [pendingRemove, setPendingRemove] = useState(null);
  const sort = editing ? 'custom' : sortPref;

  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return undefined;
    setStatus('loading');
    setLoadError(null);
    const unsub = subscribeGroupTrip(
      tripId,
      (data) => {
        setTrip(data);
        setStatus(data ? 'ready' : 'missing');
      },
      (err) => {
        const code = String(err?.code || '');
        if (code === 'permission-denied' || code === 'not-found') {
          setStatus('missing');
        } else {
          setLoadError(err);
          setStatus('error');
        }
      }
    );
    return unsub;
  }, [tripId, uid, attempt]);

  // The group itinerary points (lib/itineraryBonus.js): the owner, looking
  // at a trip a friend has joined, with 2 or more stops, asks (and sees the
  // "+100 points" when paid). The helper skips it when it can't pay and
  // asks at most once per trip once the server has a last word.
  const bonusReady = !!trip && trip.ownerUid === uid && (trip.memberUids || []).length >= 2 && (trip.landmarkIds || []).length >= 2;
  useEffect(() => {
    if (bonusReady) claimGroupItineraryBonus({ uid, trip });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bonusReady, trip?.id, uid]);

  // Private stops (a member's My Places on this trip): the creator's client
  // keeps who reads each of theirs right across all their trips
  // (syncMyPrivateStopSharing): a friend who joined after it was added can
  // read it, and someone who left or was removed can't any more.
  const { places: myPlaces, ready: myPlacesReady } = usePrivatePlaces();
  const myStopsKey =
    trip && uid
      ? (trip.places || [])
          .filter((s) => isPrivateGroupStop(s) && s.ownerUid === uid)
          .map((s) => s.placeId)
          .join(',')
      : '';
  const membersKey = (trip?.memberUids || []).join(',');
  const viaTrip = myPlaces.some((p) => Array.isArray(p.tripSharedWith) && p.tripSharedWith.length);
  useEffect(() => {
    if ((!myStopsKey && !viaTrip) || !myPlacesReady || !trip) return;
    syncMyPrivateStopSharing(uid).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myStopsKey, membersKey, myPlacesReady, uid]);
  // The live words of other members' private stops, once they're shared
  // with you; until then (or if they can't be read) the stop's snapshot.
  const hasOthersStops = !!trip && (trip.places || []).some((s) => isPrivateGroupStop(s) && s.ownerUid !== uid);
  const [sharedLive, setSharedLive] = useState({});
  // Never a blocked person's live words (either way); the stop itself
  // still shows from its snapshot, as every member sees it.
  const [hiddenPeople, setHiddenPeople] = useState(() => new Set());
  useEffect(() => {
    if (!uid || !hasOthersStops) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => loadHiddenPeople())
      .then((set) => live && set && setHiddenPeople(set))
      .catch(() => {});
    const unsub = subscribeSharedWithMe(
      uid,
      (rows) => setSharedLive(Object.fromEntries(rows.map((r) => [`${r.ownerUid}/${r.id}`, r]))),
      () => setSharedLive({})
    );
    return () => {
      live = false;
      unsub?.();
    };
  }, [uid, hasOthersStops]);
  // "Private place by @username": their handle, not the name on the trip.
  const stopOwners = trip ? (trip.places || []).filter((s) => isPrivateGroupStop(s)).map((s) => s.ownerUid) : [];
  const ownerNames = usePeopleNames(stopOwners);

  // Your other trips, only to label this one as every list does ("Park
  // City · Dec 16" when another trip is also "Park City"; lib/tripNames.js).
  // Without them it shows its own name.
  const [myGroups, setMyGroups] = useState([]);
  useEffect(() => {
    if (!uid) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => listMyGroupTrips(uid))
      .then((all) => live && setMyGroups(Array.isArray(all) ? all : []))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [uid]);

  // Tapping Map from here frames this trip's city, then every stop in it.
  useEffect(() => {
    if (!trip?.regionId) return;
    const region = getRegion(trip.regionId);
    const ids = trip.landmarkIds || [];
    const pts = [...(region?.landmarks || []).filter((l) => ids.includes(l.id)), ...(trip.places || [])]
      .filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng))
      .map((p) => ({ lat: p.lat, lng: p.lng }));
    setMapFocus(trip.regionId);
    setMapFocusStops(pts.length ? pts : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip]);

  const back = (
    <button className="btn btn-ghost btn-sm" style={{ marginBottom: 12 }} onClick={() => navigate('/itinerary')}>
      {'← Itineraries'}
    </button>
  );

  // Computed unconditionally (with safe fallbacks) since useDragReorder
  // below is a hook -- it has to run every render, loading or not, in the
  // same order every time. landmarkIds' own array order IS the drag order,
  // same as byRegion for a solo trip (see reorderLandmarks in TripContext.jsx).
  const regionSafe = trip?.regionId ? getRegion(trip.regionId) : null;
  const landmarkIdsSafe = trip?.landmarkIds || [];
  const isSelectedSafe = (id) => (id in pendingLandmarks ? pendingLandmarks[id] : landmarkIdsSafe.includes(id));
  const selectedLandmarks = (regionSafe?.landmarks || []).filter((l) => isSelectedSafe(l.id));
  const selectedIdsKey = selectedLandmarks.map((l) => l.id).join(',');
  // The stop cards' Google lines, in one batch as the trip opens.
  useStopRatingsPreload(selectedLandmarks);
  const route = useMemo(() => {
    if (!selectedLandmarks.length) return [];
    if (!coords) {
      // No GPS yet: the saved order, unannotated (leg distances need an
      // origin we don't have). Custom order still sorts, with the saved order
      // as the tie-break; Optimized route keeps the saved order until a fix
      // comes in (owner, 2027-01-01).
      const byId = new Map(selectedLandmarks.map((l) => [l.id, l]));
      const ordered = landmarkIdsSafe.map((id) => byId.get(id)).filter(Boolean);
      const placed = new Set(ordered.map((l) => l.id));
      const saved = [...ordered, ...selectedLandmarks.filter((l) => !placed.has(l.id))];
      return sort === 'custom' ? orderStops(sort, null, saved, landmarkIdsSafe) : saved;
    }
    return annotateRoute(coords, orderStops(sort, coords, selectedLandmarks, landmarkIdsSafe));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIdsKey, sort, coords?.lat, coords?.lng, landmarkIdsSafe.join(',')]);
  // Each leg measured like the cards (owner, 2026-11-23): by route, in the
  // mode you're using (useTravelLegs); nothing while it loads, the straight
  // line only when there's no route.
  const legInfo = useTravelLegs(coords ? route.map((s, i) => ({ from: i === 0 ? coords : route[i - 1], to: s })) : []);
  const legIndex = useMemo(() => Object.fromEntries(route.map((s, i) => [s.id, i])), [route]);
  const stopsById = useMemo(() => Object.fromEntries(route.map((s) => [s.id, s])), [route]);
  const stopIds = useMemo(() => route.map((s) => s.id), [route]);
  // Read at write time (a drag's release handler holds the render it started in).
  const latestIds = useRef(null);
  latestIds.current = { landmarkIds: landmarkIdsSafe, pending: pendingLandmarks };
  const fullOrder = (ids) =>
    withUnshownIds(ids, latestIds.current.landmarkIds, (id) => latestIds.current.pending[id] === false);
  // The order last sent: a failed save's Try again re-sends its order only
  // while no newer one has been sent since.
  const lastOrderRef = useRef(null);
  const saveOrder = (ids, failMessage) => {
    lastOrderRef.current = ids;
    const send = () =>
      reorderGroupLandmarks(trip, ids).catch((e) =>
        toast.show(friendlyError(e, failMessage), { actionLabel: 'Try again', onAction: () => lastOrderRef.current === ids && send() })
      );
    send();
  };
  const { order: dragOrder, registerNode, startDrag, keyReorder, draggingId, dragY, shifts } = useDragReorder(stopIds, (newIds) => {
    // A refused/dropped write used to vanish silently, leaving the new order
    // on screen for you while everyone else (and a reopen) still had the old one.
    if (trip) saveOrder(fullOrder(newIds), "Couldn't save the new order.");
  });
  const orderedRoute = dragOrder.map((id) => stopsById[id]).filter(Boolean);

  if (authLoading || (user && status === 'loading')) return <GroupTripSkeleton />;

  if (!user) {
    return (
      <div>
        {back}
        <div className="empty-state">
          <p>
            <Link to="/profile">Sign in</Link> to see this group trip.
          </p>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div>
        {back}
        <ErrorNotice
          error={loadError}
          message={friendlyError(loadError, "Couldn't load this group trip.")}
          onRetry={() => setAttempt((a) => a + 1)}
        />
      </div>
    );
  }

  if (status === 'missing' || !trip) {
    return (
      <div>
        {back}
        <div className="empty-state">
          <p>{'\u{1F465}'} This group trip isn't available. It may have been deleted, or you're not a member of it.</p>
        </div>
      </div>
    );
  }

  const region = getRegion(trip.regionId);
  const isOwner = trip.ownerUid === user.uid;
  // Every write path stores landmarkIds/memberUids as arrays, but never
  // trust a remote document that fully -- a doc from an older schema, or
  // one edited outside the app, shouldn't crash this screen.
  const landmarkIds = trip.landmarkIds || [];
  const memberUids = trip.memberUids || [];
  const invitedUids = Array.isArray(trip.invitedUids) ? trip.invitedUids : [];
  const isSelected = (id) => (id in pendingLandmarks ? pendingLandmarks[id] : landmarkIds.includes(id));
  const selectedCount = (region?.landmarks || []).filter((l) => isSelected(l.id)).length;

  // +100 for a new group itinerary (lib/itineraryBonus.js): group trips
  // start empty, so it's asked as stops are added, once a friend has joined
  // and there are 2 or more. The server judges it on the trip doc and pays
  // the owner.
  const askGroupBonus = (added) => claimGroupItineraryBonus({ uid: user?.uid, trip, landmarkIds: [...(trip?.landmarkIds || []), ...added] });

  const setLandmark = (landmark, add) => {
    const clearPending = () =>
      setPendingLandmarks((cur) => {
        const next = { ...cur };
        delete next[landmark.id];
        return next;
      });
    runOptimistic({
      apply: () => setPendingLandmarks((cur) => ({ ...cur, [landmark.id]: add })),
      commit: () =>
        toggleGroupLandmark(trip, landmark.id, add).then(() => {
          clearPending();
          if (add) askGroupBonus([landmark.id]);
        }),
      rollback: clearPending,
      toast,
      errorMessage: `Couldn't ${add ? 'add' : 'remove'} ${landmark.name}, so we put it back.`,
      retry: () => setLandmark(landmark, add),
    });
  };

  const regionLandmarks = region?.landmarks || [];
  const allSelected = regionLandmarks.length > 0 && selectedCount === regionLandmarks.length;
  const setAll = (add) => {
    const ids = regionLandmarks.filter((l) => isSelected(l.id) !== add).map((l) => l.id);
    if (!ids.length) return;
    const clearPending = () =>
      setPendingLandmarks((cur) => {
        const next = { ...cur };
        ids.forEach((id) => delete next[id]);
        return next;
      });
    runOptimistic({
      apply: () => setPendingLandmarks((cur) => ({ ...cur, ...Object.fromEntries(ids.map((id) => [id, add])) })),
      commit: () =>
        setGroupLandmarks(trip, ids, add).then(() => {
          clearPending();
          if (add) askGroupBonus(ids);
        }),
      rollback: clearPending,
      toast,
      errorMessage: add ? "Couldn't select them all, so we put the list back." : "Couldn't clear the list, so we put it back.",
      retry: () => setAll(add),
    });
  };

  // Member changes show up right away through Firestore's own local copy of
  // the trip (the snapshot above fires before the server confirms) and are
  // undone the same way if the write is refused -- this just makes sure a
  // refusal is said out loud, with a way to try again.
  const addMember = (m) =>
    runOptimistic({
      commit: () =>
        addGroupMember(trip, m.uid, m.name).then(() => {
          hapticSuccess();
          setJustInvited(m.uid);
          toast.show(`Invited ${m.name}. They join ${shownName} when they accept.`, { tone: 'success', durationMs: 3000 });
        }),
      toast,
      // A refusal that says why ("You've sent the most invites for today.
      // Try again tomorrow.") shows that instead.
      errorMessage: (e) => e?.userMessage || `Couldn't invite ${m.name || 'them'}. Try again.`,
      retry: () => addMember(m),
    });
  const rename = (name) =>
    runOptimistic({
      commit: () => renameGroupTrip(trip, name),
      toast,
      errorMessage: "Couldn't rename the trip. Try again.",
      retry: () => rename(name),
    });
  const removePlace = (place) =>
    runOptimistic({
      commit: () => removeGroupPlace(trip, place.id),
      toast,
      errorMessage: `Couldn't remove ${place.name}. Try again.`,
      retry: () => removePlace(place),
    });
  const removeMember = (memberUid) =>
    runOptimistic({
      commit: () => removeGroupMember(trip, memberUid),
      toast,
      errorMessage: `Couldn't remove ${trip.memberNames?.[memberUid] || 'that member'}. Try again.`,
      retry: () => removeMember(memberUid),
    });
  // Members' own places on the trip (PrivateGroupStop), apart from the
  // Mapr-found ones. They have a point but no region or catalog entry, so
  // they never go through StopCard, the route sort or a quiz.
  const privateStops = (trip.places || []).filter(isPrivateGroupStop);
  const otherPlaces = (trip.places || []).filter((p) => !isPrivateGroupStop(p));
  const liveOf = (s) =>
    s.ownerUid === user.uid
      ? myPlaces.find((p) => p.id === s.placeId) || null
      : hiddenPeople.has(s.ownerUid)
        ? null
        : sharedLive[`${s.ownerUid}/${s.placeId}`] || null;
  // Taking your own stop off also takes back the trip's access to it
  // (unless you shared it with them yourself), read fresh from the server.
  // The stop is off once removeGroupStopById lands; a sync that fails here
  // runs again next time this trip or My Places opens.
  const removePrivateStop = (s) =>
    runOptimistic({
      // By id, re-reading the trip: the stop may have been renamed since.
      commit: () => removeGroupStopById(trip.id, s.id).then(() => {
        syncMyPrivateStopSharing(user.uid).catch(() => {});
      }),
      toast,
      errorMessage: `Couldn't remove ${s.name}. Try again.`,
      retry: () => removePrivateStop(s),
    });

  // Every stop on the trip (ticked landmarks + Mapr-found places) for the
  // Map's route view.
  const listOrder = orderedRoute.map((s) => s.id);
  const tripStops = [
    ...(region?.landmarks || []).filter((l) => isSelected(l.id)),
    ...(trip.places || []),
  ]
    // A private stop by its live name and point when they can be read.
    .map((p) => (isPrivateGroupStop(p) ? { ...p, ...(liveOf(p) ? { name: liveOf(p).name, lat: liveOf(p).lat, lng: liveOf(p).lng } : {}) } : p))
    .filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng))
    .map((p) => ({ id: p.id, name: p.name, lat: p.lat, lng: p.lng }))
    // In the order the list shows (owner, 2027-01-01: the editor's numbers
    // are the list's, Optimized route or Custom order), then anything the
    // list doesn't number (Mapr's places) in the trip's own order.
    .map((p, i) => ({ p, i, shown: listOrder.indexOf(p.id), at: (trip.landmarkIds || []).indexOf(p.id) }))
    .sort(
      (a, b) =>
        (a.shown < 0 ? Infinity : a.shown) - (b.shown < 0 ? Infinity : b.shown) ||
        (a.at < 0 ? Infinity : a.at) - (b.at < 0 ? Infinity : b.at) ||
        a.i - b.i
    )
    .map((x) => x.p);
  const viewInMap = () =>
    navigate('/', {
      state: {
        tripRoute: {
          name: shownName,
          stops: tripStops,
          edit: true,
          ordered: true,
          // The editor opens on this trip's own order choice.
          organize: sortPref === 'custom' ? 'custom' : 'optimized',
          source: { kind: 'group', tripId: trip.id, order: [...(trip.landmarkIds || [])] },
        },
      },
    });
  // Share with anyone, app or not: the route's stops in order and a Google
  // Maps link, by the phone's share sheet or copied.
  const shareTrip = () => {
    // Private stops stay in the app: a shared text can reach anyone.
    const placed = new Set(route.map((s) => s.id));
    const privateIds = new Set(privateStops.map((s) => s.id));
    const stops = [...route, ...tripStops.filter((s) => !placed.has(s.id) && !privateIds.has(s.id))];
    shareItinerary({ title: shownName, text: itineraryShareText({ name: ownName, regionName: region?.name || '', stops, mode: routeMode(stops) }), toast });
  };

  // This trip's name as every list shows it, and the name you edit.
  const ownName = groupTripName(trip);
  const shownName =
    allTripLabels(regionsWithItineraries(), itineraryName, [...myGroups.filter((g) => g.id !== trip.id), trip]).get(`g:${trip.id}`) || ownName;

  // Leave right away; the delete finishes in the background. If it's
  // refused, say so (the trip is still there) and offer to try again.
  const deleteTrip = () => {
    const id = trip.id;
    const name = shownName;
    navigate('/itinerary');
    deleteGroupTrip(id).catch((e) =>
      toast.show(friendlyError(e, `Couldn't delete ${name}. It's still there.`), {
        actionLabel: 'Retry',
        onAction: () => deleteGroupTrip(id).catch((err) => toast.show(friendlyError(err))),
      })
    );
  };

  return (
    <div>
      {back}
      {/* The city's quiz at the top of the trip (owner, 2026-12-25;
          CityTriviaEntry, on for everyone, CITY_TRIVIA_ON). */}
      <CityTriviaEntry regionId={trip.regionId} />
      <EditableTitle value={ownName} display={shownName} onSave={rename} prefix={<span>{'\u{1F465}'}</span>} label="Rename group trip" />
      <p className="screen-subtitle">{region?.name} — a trip you're building together</p>
      {/* The city's PDF guides (src/data/cityGuides.js); nothing when it has none. */}
      <CityGuides regionId={trip.regionId} />

      <div className="card section">
        <h3 style={{ marginTop: 0 }}>Members</h3>
        {memberUids.map((memberUid) => (
          <div key={memberUid} className="friend-row">
            <span>
              {trip.memberNames?.[memberUid] || 'A traveler'}
              {memberUid === trip.ownerUid ? ' (owner)' : ''}
            </span>
            {isOwner && memberUid !== trip.ownerUid && (
              <button className="btn btn-ghost btn-tight" onClick={() => removeMember(memberUid)}>
                Remove
              </button>
            )}
          </div>
        ))}
        {invitedUids.map((invitedUid) => (
          <div
            key={invitedUid}
            ref={(el) => (el ? invitedRows.current.set(invitedUid, el) : invitedRows.current.delete(invitedUid))}
            className="friend-row"
          >
            <span>
              {trip.invitedNames?.[invitedUid] || 'A traveler'}
              <span className="screen-subtitle"> · Invited</span>
            </span>
          </div>
        ))}
        {/* Always the last row, under whoever joined most recently. */}
        {memberUids.length + invitedUids.length >= MAX_GROUP_MEMBERS ? (
          <p className="screen-subtitle" style={{ marginBottom: 0 }}>
            This trip is full: a group trip fits up to {MAX_GROUP_MEMBERS} people.
          </p>
        ) : (
          <button
            type="button"
            className="member-add-row"
            onClick={() => {
              setShowAdd(true);
              reopenAddSheet();
            }}
          >
            <AddSquareIcon />
            Invite a friend
          </button>
        )}
        {showAdd && (
          <AddMemberSheet
            key={addSheetKey}
            title={`Invite a friend to ${shownName}`}
            excludeUids={[...memberUids, ...invitedUids]}
            onPick={(m) => addMember(m)}
            onClose={() => setShowAdd(false)}
          />
        )}
      </div>

      {user && (
        <LiveLocationCard
          tripId={trip.id}
          uid={user.uid}
          myName={trip.memberNames?.[user.uid] || user.displayName || 'A traveler'}
        />
      )}

      <div className="card section">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}>
            {'\u{1F5FA}\u{FE0F}'} Your Route ({selectedCount})
          </h3>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
            {tripStops.length > 0 && (
              <button type="button" className="btn btn-primary btn-sm" onClick={viewInMap}>
                Directions
              </button>
            )}
            {tripStops.length > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={shareTrip}>
                {'\u{1F4E4}'} Share
              </button>
            )}
            {selectedCount > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  if (editing) {
                    setSortPref('custom');
                    setEditing(false);
                  } else {
                    if (trip) saveOrder(fullOrder(orderedRoute.map((s) => s.id)), "Couldn't save your list order.");
                    setEditing(true);
                  }
                }}
              >
                {editing ? `${'\u{2705}'} Done` : `${'✏️'} Edit List`}
              </button>
            )}
          </div>
        </div>
        {!editing && selectedCount > 1 && <ItinerarySort value={sortPref} onChange={setSortPref} />}
        {orderedRoute.length === 0 && privateStops.length === 0 && (
          <p className="screen-subtitle" style={{ margin: 0 }}>
            Nothing added yet -- tick landmarks below to build this trip's route.
          </p>
        )}
        {orderedRoute.map((l, idx) => (
          <div
            key={l.id}
            ref={registerNode(l.id)}
            style={{
              transform: `translateY(${draggingId === l.id ? dragY : shifts[l.id] || 0}px)`,
              transition: draggingId === l.id ? 'none' : 'transform 150ms ease',
              position: 'relative',
              zIndex: draggingId === l.id ? 20 : 1,
            }}
          >
            {coords &&
              (idx > 0 || l.distanceFromPrevMeters <= 80000) &&
              legInfo &&
              (() => {
                const cell = legInfo.cells[legIndex[l.id]];
                return (
                  <div className="route-travel">
                    {cell
                      ? `${LEG_ICON[legInfo.mode] || LEG_ICON.car} ${Math.max(1, Math.round(cell.seconds / 60))} min · ${formatDistance(cell.meters, units)}`
                      : `${l.distanceFromPrevMeters <= 1200 ? '\u{1F6B6}' : '\u{1F697}'} ${l.travelMinutesFromPrev || 1} min · ${formatDistance(l.distanceFromPrevMeters, units)}`}{' '}
                    {idx === 0 ? 'from you' : 'from the last stop'}
                  </div>
                );
              })()}
            <div className={`route-step ${editing ? 'route-step-editing' : ''} ${draggingId === l.id ? 'dragging' : ''}`}>
              {/* Edit List: remove on the left, drag handle on the right. */}
              {editing ? (
                <RemoveStopButton name={l.name} onClick={() => setPendingRemove(l)} />
              ) : sort === 'custom' ? (
                <DragHandle name={l.name} onPointerDown={startDrag(l.id)} onKeyDown={keyReorder(l.id)} />
              ) : (
                <div className={`route-num ${claimedMap[l.id] ? 'found' : ''}`}>{idx + 1}</div>
              )}
              <StopCard
                stop={l}
                community={ratings[l.id]}
                visited={!!claimedMap[l.id]}
                onOpen={() => openLandmark(region.id, l.id)}
                onRemove={() => setLandmark(l, false)}
                checkIn={{ user, firebaseEnabled, claimedMap, checkingIn, onCheckIn: checkIn }}
              />
              {editing && <DragHandle className="drag-handle-end" name={l.name} onPointerDown={startDrag(l.id)} onKeyDown={keyReorder(l.id)} />}
            </div>
          </div>
        ))}
        {privateStops.length > 0 && (
          <section aria-label="Private places on this trip" style={{ marginTop: orderedRoute.length ? 16 : 0 }}>
            <h4 style={{ margin: '0 0 8px' }}>
              <span aria-hidden="true">{'\u{1F512}'} </span>Private places ({privateStops.length})
            </h4>
            {privateStops.map((s) => (
              <PrivateGroupStop
                key={s.id}
                uid={user.uid}
                stop={s}
                live={liveOf(s)}
                myPlaces={myPlaces}
                creatorName={ownerNames[s.ownerUid]?.username || trip.memberNames?.[s.ownerUid] || ''}
                onRemove={() => removePrivateStop(s)}
              />
            ))}
          </section>
        )}
      </div>

      <div className="card section">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>{'\u{2795}'} Add Landmarks</h3>
          {regionLandmarks.length > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAll(!allSelected)}>
              {allSelected ? 'Clear all' : '\u{2705} Select all'}
            </button>
          )}
        </div>
        {regionLandmarks.filter((l) => !isSelected(l.id)).length === 0 && (
          <p className="screen-subtitle" style={{ margin: 0 }}>Every catalog landmark in {region?.name} is already on your route.</p>
        )}
        {/* The same card as a finished itinerary's stop (owner, 2026-11-19):
            photo, name and rating, description, Directions, Show more.
            The photo or name opens the place's page; the checkbox adds it. */}
        {regionLandmarks
          .filter((l) => !isSelected(l.id))
          .map((l) => (
            <div key={l.id} className="route-step route-step-add">
              <input
                type="checkbox"
                className="stop-add-check"
                checked={false}
                onChange={() => setLandmark(l, true)}
                aria-label={`Add ${l.name} to the trip`}
              />
              <StopCard stop={{ ...l, regionId: region.id }} community={ratings[l.id]} visited={!!claimedMap[l.id]} onOpen={() => openLandmark(region.id, l.id)} />
            </div>
          ))}
      </div>

      {otherPlaces.length > 0 && (
        <div className="card section">
          <h3 style={{ marginTop: 0 }}>
            {'\u{1F310}'} Places From Mapr &amp; Other Cities ({otherPlaces.length})
          </h3>
          {otherPlaces.map((p) => (
            <div key={p.id} className="friend-row" style={{ alignItems: 'flex-start' }}>
              <span style={{ minWidth: 0 }}>
                {p.landmarkId ? (
                  <Link to={`/landmarks/${p.fromRegion}/${p.landmarkId}`}>
                    <strong>{p.name}</strong>
                  </Link>
                ) : (
                  <strong>{p.name}</strong>
                )}
                {p.landmarkId && getRegion(p.fromRegion) && (
                  <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    From {getRegion(p.fromRegion).name}
                  </span>
                )}
                {p.address && (
                  <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{p.address}</span>
                )}
              </span>
              <span style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <DirectionsButton place={p} name={p.name} lat={p.lat} lng={p.lng} className="btn btn-ghost btn-tight">
                  {'\u{1F9ED}'}
                </DirectionsButton>
                <button type="button" className="btn btn-ghost btn-tight" aria-label={`Remove ${p.name}`} onClick={() => removePlace(p)}>
                  {'\u{1F5D1}\u{FE0F}'}
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      {/* The quizzes for this trip's landmarks, cross-city catalog places by
          their landmarkId; nothing when none has one (owner, 2026-12-24). */}
      <QuizHub landmarkIds={[...orderedRoute, ...otherPlaces].map(stopLandmarkId)} />

      {(() => {
        // Current/Past is per person (on this device), not for the whole group.
        const past = itineraryPhase(groupKey(trip.id), landmarkIds, claimedMap, myTrip.itineraryStatus) === 'past';
        return (
          <button
            type="button"
            className="btn btn-ghost btn-block"
            style={{ marginBottom: 12 }}
            onClick={() => {
              setItineraryStatus(groupKey(trip.id), past ? 'current' : 'past');
              writePersisted('itinerary.tab', past ? 'current' : 'past');
              toast.show(`Moved ${shownName} to ${past ? 'Current' : 'Past'}.`, { tone: 'success' });
              navigate('/itinerary');
            }}
          >
            {past ? `${'\u{21A9}\u{FE0F}'} Move back to Current` : `${'\u{1F4E6}'} Move to Past`}
          </button>
        );
      })()}

      {isOwner && (
        <button type="button" className="btn btn-danger btn-block" onClick={() => setConfirmDelete(true)}>
          {'\u{1F5D1}\u{FE0F}'} Delete This Group Trip
        </button>
      )}

      {pendingRemove && (
        <div className="modal-backdrop" onClick={() => setPendingRemove(null)}>
          <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Remove this stop?</h3>
            <p className="screen-subtitle" style={{ marginTop: 0 }}>
              Take <strong>{pendingRemove.name}</strong> off your {shownName} itinerary? You can always add it back later.
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button className="btn btn-ghost btn-block" onClick={() => setPendingRemove(null)}>
                Keep it
              </button>
              <button
                className="btn btn-danger btn-block"
                onClick={() => {
                  setLandmark(pendingRemove, false);
                  setPendingRemove(null);
                }}
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="modal-backdrop" onClick={() => setConfirmDelete(false)}>
          <div className="modal-card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{'\u{1F5D1}\u{FE0F}'} Delete this group trip?</h3>
            <p className="screen-subtitle" style={{ marginTop: 0 }}>
              <strong>{shownName}</strong> will be deleted for everyone in it. This can't be undone.
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button className="btn btn-ghost btn-block" onClick={() => setConfirmDelete(false)}>
                Keep it
              </button>
              <button className="btn btn-danger btn-block" onClick={deleteTrip}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
