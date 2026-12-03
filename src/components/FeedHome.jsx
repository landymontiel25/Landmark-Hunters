import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useFeedCity } from '../lib/useFeedGate';
import { isFirstRunActive } from '../lib/firstLaunch';

// The Feed opens first (Phase 6) only in a city past the density gate:
// once per session, opening the app on the Map takes you to the Feed.
// Everywhere else the Map stays home. Not during the iPhone app's first run
// (FirstRunGate), which opens onboarding instead.
export default function FeedHome() {
  const city = useFeedCity();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isGuest, loading } = useAuth();
  // A real account updating the app is never in a first run (FirstRunGate).
  const firstRun = isFirstRunActive() && (loading || !user || isGuest);
  useEffect(() => {
    if (city === undefined) return; // still loading
    if (firstRun) return;
    try {
      // Decided once per session, as soon as the gate is known: a later
      // tap on the Map tab always opens the Map.
      if (sessionStorage.getItem('lh-feed-home')) return;
      sessionStorage.setItem('lh-feed-home', '1');
    } catch {
      return;
    }
    if (city && location.pathname === '/') navigate('/feed', { replace: true });
  }, [city, firstRun, location.pathname, navigate]);
  return null;
}
