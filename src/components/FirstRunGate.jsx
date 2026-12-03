import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { isFirstRunActive, markFirstRunDone, referralSentToOnboarding } from '../lib/firstLaunch';

// Renders nothing. A fresh install of the iPhone app opens straight into
// onboarding as a guest (src/lib/firstLaunch.js): once auth has loaded, with
// nobody signed in (or a guest who hasn't finished), it starts the guest
// account and goes to /onboarding. Once per app start, so leaving onboarding
// isn't fought; the next launch brings it back until it's finished or
// skipped. A real signed-in account is never redirected, and marks the
// first run over (an existing user updating the app).
export default function FirstRunGate() {
  const { user, isGuest, loading, startGuest } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const doneRef = useRef(false);

  useEffect(() => {
    if (doneRef.current || loading || !isFirstRunActive()) return;
    doneRef.current = true;
    if (user && !isGuest) {
      markFirstRunDone();
      // An invite link sent here at boot, before auth was known: go where
      // the web sends it.
      if (pathname === '/onboarding' && referralSentToOnboarding()) {
        navigate('/profile?signup=1', { replace: true });
      }
      return;
    }
    if (!user) startGuest().catch(() => {});
    if (pathname !== '/onboarding') navigate('/onboarding', { replace: true });
  }, [user, isGuest, loading, startGuest, pathname, navigate]);

  return null;
}
