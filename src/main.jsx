import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/theme.css';
import './styles/ux-1.css';
import './styles/ux-2.css';
import './styles/ux-3.css';
import './screens/AppleUI.css';
import './screens/AppleScreens.css';
import './styles/apple-live.css';
import './styles/new-ui-live.css';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary';
import { capturePendingReferralFromUrl, routeReferralLinkToSignup } from './lib/referrals';
import { registerOfflineServiceWorker } from './lib/offlineMap';
import { watchForNewVersion } from './lib/versionCheck';
import { applyStoredTheme } from './lib/useTheme';
import { installHapticTaps } from './lib/haptics';
import { ensurePlacePacks } from './lib/placePacks';
import { isDashboardPath } from './dashboard/isDashboardPath';
import DashboardRoot from './dashboard/LazyDashboardRoot.jsx';

// The web dashboard (/dashboard, a real path, not a # route) is its own
// chunk: the public site never downloads it.
const onDashboard = isDashboardPath(window.location.pathname);

// Before HashRouter takes over the URL -- ?ref=... lives in the real query
// string, ahead of the # it routes on.
applyStoredTheme();
// A referral link never lands on the dashboard; skip it there so the URL
// stays /dashboard with no #.
if (!onDashboard) {
  capturePendingReferralFromUrl();
  routeReferralLinkToSignup();
}
registerOfflineServiceWorker();
watchForNewVersion();
// A light tap on every button, tab and row in the iOS app (haptics.js).
if (!onDashboard) installHapticTaps();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/* Last resort: a crash in a provider (outside every per-screen boundary)
        gets the same recovery card instead of a blank white page. */}
    <ErrorBoundary>
      {onDashboard ? <DashboardRoot /> : <App />}
    </ErrorBoundary>
  </StrictMode>
);

// Imported places load after the first screen so they never delay it.
if (!onDashboard) setTimeout(() => ensurePlacePacks().catch(() => {}), 1500);
