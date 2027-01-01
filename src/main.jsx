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
import './styles/motion-pulse.css';
import './styles/motion-reveal.css';
import './styles/motion-expand.css';
import './styles/motion-targets.css';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary';
import { capturePendingReferralFromUrl, routeReferralLinkToSignup } from './lib/referrals';
import { registerOfflineServiceWorker } from './lib/offlineMap';
import { watchForNewVersion } from './lib/versionCheck';
import { applyStoredTheme } from './lib/useTheme';
import { installHapticTaps } from './lib/haptics';
import { startTextZoom } from './lib/textZoom';
import { ensurePlacePacks } from './lib/placePacks';
import { isDashboardPath } from './dashboard/isDashboardPath';
import { installNativeDeepLinks, rewriteDeepLinkPath } from './lib/deepLinks';
import { Capacitor } from '@capacitor/core';
import { initCrashReporting } from './lib/crashReporting';
import DashboardRoot from './dashboard/LazyDashboardRoot.jsx';

// The web dashboard (/dashboard, a real path, not a # route) is its own
// chunk: the public site never downloads it.
const onDashboard = isDashboardPath(window.location.pathname);

// Before HashRouter takes over the URL -- ?ref=... lives in the real query
// string, ahead of the # it routes on.
applyStoredTheme();
// The iOS app follows the iPhone's Text Size setting (no-op on the web).
startTextZoom();
// A referral link never lands on the dashboard; skip it there so the URL
// stays /dashboard with no #.
if (!onDashboard) {
  // A share link (/l/<region>/<id>, /i/<shareId>) becomes its # route
  // first, so the referral step below sees a screen and leaves it alone.
  rewriteDeepLinkPath();
  capturePendingReferralFromUrl();
  routeReferralLinkToSignup();
}
registerOfflineServiceWorker();
// Crashlytics on or off to match CRASH_REPORTING_ON (off today), iPhone app
// only (lib/crashReporting.js).
initCrashReporting();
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

// The iPhone app: landmarkhunters:// links (and https share links, once
// universal links are on) open their screen, warm or cold start. Started
// after the first render and never awaited, so the app's first screen never
// waits on the native bridge.
if (!onDashboard && Capacitor.isNativePlatform()) installNativeDeepLinks().catch(() => {});

// Imported places load after the first screen so they never delay it.
if (!onDashboard) setTimeout(() => ensurePlacePacks().catch(() => {}), 1500);
