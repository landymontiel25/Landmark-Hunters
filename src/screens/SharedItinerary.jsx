import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import LandmarkThumb from '../components/LandmarkThumb';
import ErrorNotice from '../components/ErrorNotice';
import { ScreenSkeleton } from '../components/Skeleton';
import { useTrip } from '../lib/TripContext';
import { useToast } from '../lib/ToastContext';
import { getShare } from '../lib/sharedItinerary';
import { saveTripToItinerary } from '../lib/planBuilder';
import { writePersisted } from '../lib/usePersistentState';
import { goBack } from '../lib/goBack';
import { success as hapticSuccess } from '../lib/haptics';
import { usePulseOnChange } from '../lib/pulse';
import { ensurePlacePacks, isPlacePackId, usePlacePacksVersion } from '../lib/placePacks';
import { getLandmark, getRegion } from '../data/regions';
import { useAuth } from '../lib/AuthContext';
import { useConfirm } from '../components/ConfirmSheet';
import { reportContent } from '../lib/safetyApi';
import { logMyReport } from '../lib/myReports';
import { friendlyError } from '../lib/friendlyError';
import './SharedItinerary.css';

// A shared itinerary (https://landmarkhunters.com/i/<shareId>, item 8,
// 2026-12-15): read-only, for anyone with the link, signed in or not. Its
// title, city and stops in order, each opening the place's page, and one
// gold action, "Add to my trips", which puts the stops on this device's
// itinerary for that city the same way the trip planner saves a trip
// (saveTripToItinerary: a city that already has a list keeps it and gets the
// new stops on the end). The itinerary lives on the device, so a signed-out
// visitor can add it too, and it stays theirs when they sign in. A signed-in
// visitor who isn't its owner can report it (docs/moderation.md).
export default function SharedItinerary() {
  const { shareId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const tripActions = useTrip();
  const toast = useToast();
  const { user } = useAuth() || {};
  const { confirm, node: confirmNode } = useConfirm();
  const [reported, setReported] = useState(false);
  const [state, setState] = useState({ status: 'loading', share: null, error: null });
  const [attempt, setAttempt] = useState(0);
  const [added, setAdded] = useState(false);
  // The gold button turns to "Open my trip" and pulses once (full width,
  // so a smaller scale) with the success buzz.
  const actionRef = useRef(null);
  usePulseOnChange(actionRef, added, { scale: 1.04 });
  // Imported places arrive with the place packs, after the first screen.
  usePlacePacksVersion();

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading', share: null, error: null });
    getShare(shareId)
      .then((share) => {
        if (cancelled) return;
        setState({ status: share ? 'ready' : 'missing', share, error: null });
        if (share?.stops.some((s) => isPlacePackId(s.id))) ensurePlacePacks().catch(() => {});
      })
      .catch((error) => {
        if (!cancelled) setState({ status: 'error', share: null, error });
      });
    return () => {
      cancelled = true;
    };
  }, [shareId, attempt]);

  if (state.status === 'loading') return <ScreenSkeleton label="Loading trip" />;

  if (state.status === 'error') {
    return (
      <div className="shi nav-clear">
        <ErrorNotice error={state.error} onRetry={() => setAttempt((n) => n + 1)} />
      </div>
    );
  }

  if (state.status === 'missing' || !getRegion(state.share.regionId)) {
    return (
      <div className="shi nav-clear">
        <div className="shi-empty">
          <h1 className="shi-title">This trip isn't available</h1>
          <p className="shi-body">The link might be old or mistyped, or its owner stopped sharing it.</p>
          <Link to="/" className="shi-btn">
            Back to the Map
          </Link>
        </div>
      </div>
    );
  }

  const { share } = state;
  const region = getRegion(share.regionId);
  const stops = share.stops.map((s) => ({ ...s, landmark: getLandmark(share.regionId, s.id) }));

  const addToMyTrips = () => {
    saveTripToItinerary(tripActions, {
      regionId: share.regionId,
      name: share.title,
      start: share.start,
      stops: share.stops.map((s) => ({ id: s.id, regionId: share.regionId })),
    });
    // The Itinerary tab opens on this city.
    writePersisted('itinerary.openRegion', share.regionId);
    setAdded(true);
    hapticSuccess();
    toast?.show(`Added to your ${region.name} trip.`, { tone: 'success' });
  };

  const onReport = async () => {
    if (
      !(await confirm({
        title: 'Report this trip?',
        body: ['Only report a trip whose title or start is offensive or spam. A moderator looks at every report within a day.', "The person who shared it won't be told who reported it."],
        confirmLabel: 'Report',
      }))
    )
      return;
    setReported(true);
    try {
      await reportContent({ kind: 'itinerary', targetId: share.id, reason: 'offensive' });
      logMyReport(user.uid, { kind: 'itinerary', targetId: share.id, label: share.title });
      toast?.show('Reported. Thanks for telling us.', { tone: 'info' });
    } catch (e) {
      setReported(false);
      toast?.show(friendlyError(e, "Couldn't send that report."));
    }
  };

  return (
    <div className="shi nav-clear">
      <button type="button" className="shi-back" onClick={() => goBack(navigate, location, '/itinerary')}>
        Back
      </button>
      <p className="shi-label">Shared trip</p>
      <h1 className="shi-title">{share.title}</h1>
      <p className="shi-meta">
        {region.name} · {stops.length} {stops.length === 1 ? 'stop' : 'stops'}
      </p>

      <div className="shi-actions">
        {added ? (
          <button ref={actionRef} type="button" className="shi-primary is-done" onClick={() => navigate('/itinerary')}>
            Open my trip
          </button>
        ) : (
          <button ref={actionRef} type="button" className="shi-primary" onClick={addToMyTrips}>
            Add to my trips
          </button>
        )}
      </div>

      <ol className="shi-stops" aria-label="Stops">
        {share.start && (
          <li className="shi-stop shi-start">
            <span className="shi-num" aria-hidden="true">
              S
            </span>
            <span className="shi-stop-text">
              <span className="shi-stop-name">{share.start.name}</span>
              <span className="shi-stop-meta">Start</span>
            </span>
          </li>
        )}
        {stops.map((s, i) => (
          <li key={`${s.id}-${i}`} className="shi-stop">
            <span className="shi-num" aria-hidden="true">
              {i + 1}
            </span>
            <Link to={`/landmarks/${share.regionId}/${s.id}`} className="shi-stop-link">
              <span className="shi-thumb">
                <LandmarkThumb landmark={s.landmark || { id: s.id, name: s.name, regionId: share.regionId }} size={160} />
              </span>
              <span className="shi-stop-text">
                <span className="shi-stop-name">{s.landmark?.name || s.name}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>

      {user && !user.isAnonymous && share.ownerUid !== user.uid && (
        <p className="shi-report">
          {reported ? (
            <span className="review-reported">Reported ✓</span>
          ) : (
            <button type="button" className="btn btn-ghost btn-tight" onClick={onReport}>
              Report this trip
            </button>
          )}
        </p>
      )}
      {confirmNode}
    </div>
  );
}
