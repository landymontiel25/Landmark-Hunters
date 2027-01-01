import OfflineSyncCelebration from './components/OfflineSyncCelebration';
import MissionResultSync from './components/MissionResultSync';
import OutboxSync from './components/OutboxSync';
import { lazy, Suspense, useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation, useNavigationType } from 'react-router-dom';
import { AuthProvider } from './lib/AuthContext';
import { MaprChatProvider } from './lib/MaprChatContext';
import { CheckInProvider } from './lib/CheckInContext';
import { TripProvider } from './lib/TripContext';
import { useTripSnapshotSync } from './lib/tripSnapshotSync';
import { GeoProvider } from './lib/GeoContext';
import LiveLocationSharer from './components/LiveLocationSharer';
import { RatingsProvider } from './lib/RatingsContext';
import { MyPhotosProvider } from './lib/MyPhotosContext';
import { FriendsProvider } from './lib/FriendsContext';
import { FavoritesProvider } from './lib/FavoritesContext';
import { UnitsProvider } from './lib/UnitsContext';
import { BadgesProvider } from './lib/BadgesContext';
import { PairStreakProvider } from './lib/PairStreakContext';
import { AdminModeProvider } from './lib/AdminModeContext';
import { LandmarkEditsProvider } from './lib/LandmarkEditsContext';
import Header from './components/Header';
import BottomNav, { BottomNavFallback } from './components/BottomNav';
import ErrorBoundary from './components/ErrorBoundary';
import TestTabGuard from './components/TestTabGuard';
import OfflineBanner from './components/OfflineBanner';
import LocationPrimer from './components/LocationPrimer';
import StreakWarningBanner from './components/StreakWarningBanner';
import AnnouncementBanner from './components/AnnouncementBanner';
import CheckInReview from './components/CheckInReview';
import LoveReasonPrompt from './components/LoveReasonPrompt';
import TagCapPrompt from './components/TagCapPrompt';
import GlobalTasteSync from './lib/useGlobalTaste';
import HabitPlacePrompt from './components/HabitPlacePrompt';
import CityQuizPrompt from './components/CityQuizPrompt';
import LandingPrompt from './components/LandingPrompt';
import CelebrationOverlay from './components/CelebrationOverlay';
import ItineraryPointsPop from './components/ItineraryPointsPop';
import ItineraryCelebrationHost from './components/ItineraryCelebrationHost';
import AdminModeBadge from './components/AdminModeBadge';
import HometownTransitionGate from './components/HometownTransitionGate';
import FirstRunGate from './components/FirstRunGate';
import LaunchIntroHost from './components/LaunchIntroHost';
import FeedHome from './components/FeedHome';
import { ScreenSkeleton } from './components/Skeleton';
import { ToastProvider } from './lib/ToastContext';
import { useBackgroundLocationSync } from './lib/useBackgroundLocationSync';
import { usePushNotificationsSync } from './lib/usePushNotificationsSync';
import { useOnboardingNotice } from './lib/useOnboardingNotice';
import { useHeldWelcomeBonus } from './lib/useWelcomeBonus';
import { useTripAccountGuard } from './lib/tripAccountGuard';
import { useSpotlightSync } from './lib/useSpotlightSync';
import { installModalA11y } from './lib/modalA11y';
import { installFocusStage } from './lib/focusStage';
import './styles/motion-focus.css';
import { useDocumentTitle } from './lib/useDocumentTitle';
import { shouldResetScroll } from './lib/scrollReset';
import { appleScreenFor } from './lib/appleRoutes';
import { EDIT_PROFILE_PATH } from './lib/routes';
import AppleSkin from './screens/AppleSkin';
import WhereAmI from './components/WhereAmI';
import { flagSet, settleScreenModule, shouldReloadForChunkError } from './lib/chunkReload';
import { registerScreenWarmer, warmLazy } from './lib/screenWarm';

// Renders nothing -- just needs to sit inside AuthProvider/FriendsProvider to
// start/stop push registration as the traveler's own saved preference
// (Settings) changes.
function PushNotificationsSync() {
  usePushNotificationsSync();
  return null;
}

// Renders nothing -- keeps this account's saved trip copy fresh for
// airplane mode (lib/tripSnapshotSync.js).
function TripSnapshotSync() {
  useTripSnapshotSync();
  return null;
}

// Renders nothing -- clears the device-local trip when a different account
// (or nobody) is signed in than the one that built it.
function TripAccountGuard() {
  useTripAccountGuard();
  return null;
}

// Renders nothing -- keeps iPhone Spotlight's landmarks, itineraries and
// favorites in step (src/lib/spotlight.js). Nothing on the web.
function SpotlightSync() {
  useSpotlightSync();
  return null;
}

// Renders nothing -- per-route document title (inside the router).
function DocumentTitleSync() {
  useDocumentTitle();
  return null;
}

// Tapping into a main tab used to keep the previous page's scroll position
// (the Landmarks list opened halfway down). Fresh navigations to a tab start
// at the top; Back/Forward (POP) is left alone so lists that restore their
// own position (CheckinsGallery) keep working.
function ScrollToTopOnNavigate() {
  const { pathname } = useLocation();
  const navType = useNavigationType();
  useEffect(() => {
    if (shouldResetScroll(pathname, navType)) window.scrollTo(0, 0);
  }, [pathname, navType]);
  return null;
}

// Renders nothing -- pays the welcome +10 held for an account that finished
// onboarding before its email was verified, once it is (useWelcomeBonus.js).
function HeldWelcomeBonusSync() {
  useHeldWelcomeBonus();
  return null;
}

function OnboardingNoticeSync() {
  useOnboardingNotice();
  return null;
}

// Renders nothing -- just needs to sit inside AuthProvider/FriendsProvider to
// start/stop the real background location watcher as the traveler's own
// saved preference (Settings, or the onboarding step) changes.
function BackgroundLocationSync() {
  useBackgroundLocationSync();
  return null;
}

// A boundary that renders nothing when its child crashes (see ErrorBoundary's
// `fallback`), for the chrome that stays mounted on every screen.
function Soft({ children }) {
  return <ErrorBoundary fallback={null}>{children}</ErrorBoundary>;
}

// Each screen is its own file with a content hash in its name, and every
// deploy replaces them. A tab opened before a deploy then asks for a file
// that's gone, and the screen crashed with "Something went wrong" -- the
// usual cause of that screen. Reload once to pick up the current version
// (the flag stops a reload loop if the file is missing for another reason).
// Every screen loader, so they can be fetched ahead of time (see
// prefetchScreens): a screen first opened while the connection is down used
// to land on "Something went wrong", because its file had never been loaded.
const screenLoaders = [];
function lazyScreen(load) {
  screenLoaders.push(load);
  return lazy(() =>
    load()
      .then(settleScreenModule)
      .catch((err) => {
        if (shouldReloadForChunkError()) {
          flagSet();
          window.location.reload();
          return new Promise(() => {});
        }
        throw err;
      })
  );
}
// Vite's own signal for the same thing (a preloaded dependency is gone).
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (e) => {
    if (!shouldReloadForChunkError()) return;
    e.preventDefault();
    flagSet();
    window.location.reload();
  });
}

// Lazy so each screen (and, critically, Leaflet + its cluster plugin --
// only pulled in by MapExplore/AddLandmark) ships as its own chunk instead
// of all up front in one bundle, same as everything past the entry chunk
// that Vite would otherwise inline.
const LandmarkSelection = lazyScreen(() => import('./screens/LandmarkSelection'));
const MapExplore = lazyScreen(() => import('./screens/MapExplore'));
const Feed = lazyScreen(() => import('./screens/Feed'));
const AddLandmark = lazyScreen(() => import('./screens/AddLandmark'));
const loadLandmarkDetail = () => import('./screens/LandmarkDetail');
const LandmarkDetail = lazyScreen(loadLandmarkDetail);
// Warmed by the list, the map and the itinerary so a card's first tap opens
// the page at once and its photo can grow into it (screenWarm.js).
registerScreenWarmer('landmarkDetail', () => warmLazy(LandmarkDetail, loadLandmarkDetail));
const Itinerary = lazyScreen(() => import('./screens/Itinerary'));
const Profile = lazyScreen(() => import('./screens/Profile'));
const FullLeaderboard = lazyScreen(() => import('./screens/FullLeaderboard'));
const LeaderboardRules = lazyScreen(() => import('./screens/LeaderboardRules'));
const Legal = lazyScreen(() => import('./screens/Legal'));
const GroupTrip = lazyScreen(() => import('./screens/GroupTrip'));
const SharedItinerary = lazyScreen(() => import('./screens/SharedItinerary'));
const Settings = lazyScreen(() => import('./screens/Settings'));
const EditProfile = lazyScreen(() => import('./screens/EditProfile'));
const AdminPanel = lazyScreen(() => import('./screens/AdminPanel'));
const FullStats = lazyScreen(() => import('./screens/FullStats'));
const MyCheckins = lazyScreen(() => import('./screens/MyCheckins'));
const MyPlaces = lazyScreen(() => import('./screens/MyPlaces'));
const MyMaprRatings = lazyScreen(() => import('./screens/MyMaprRatings'));
const MyCities = lazyScreen(() => import('./screens/MyCities'));
const MyStreaks = lazyScreen(() => import('./screens/MyStreaks'));
const FriendCheckins = lazyScreen(() => import('./screens/FriendCheckins'));
const FriendCities = lazyScreen(() => import('./screens/FriendCities'));
const FriendProfile = lazyScreen(() => import('./screens/FriendProfile'));
const Notifications = lazyScreen(() => import('./screens/Notifications'));
const RequestFeature = lazyScreen(() => import('./screens/RequestFeature'));
const ReportBug = lazyScreen(() => import('./screens/ReportBug'));
const Mapr = lazyScreen(() => import('./screens/Mapr'));
const Help = lazyScreen(() => import('./screens/Help'));
// City trivia (item 21; on for everyone, CITY_TRIVIA_ON). While QUIZZES_ON
// is off (featureFlags.js, owner 2026-12-29) /trivia/:cityId goes home
// (TriviaQuiz.jsx) and CityQuizPrompt renders nothing.
const TriviaQuiz = lazyScreen(() => import('./screens/TriviaQuiz'));
const OnboardingLab = lazyScreen(() => import('./screens/OnboardingLab'));
const Onboarding = lazyScreen(() => import('./screens/Onboarding'));
const NotFound = lazyScreen(() => import('./screens/NotFound'));

// Keyed by path so a crash's fallback UI clears itself on the next
// navigation (React Router doesn't remount the boundary just because the
// matched route changed -- only re-keying it does).

function AppRoutes() {
  const location = useLocation();
  return (
    <ErrorBoundary key={location.pathname}>
      <Suspense fallback={<ScreenSkeleton />}>
        <Routes>
          <Route path="/" element={<MapExplore />} />
          <Route path="/feed" element={<Feed />} />
          <Route path="/add-landmark" element={<AddLandmark />} />
          <Route path="/landmarks" element={<AppleSkin name="landmarks"><LandmarkSelection /></AppleSkin>} />
          <Route path="/landmarks/:region/:id" element={<LandmarkDetail />} />
          <Route path="/itinerary" element={<AppleSkin name="itinerary"><Itinerary /></AppleSkin>} />
          <Route path="/profile" element={<AppleSkin name="profile"><Profile /></AppleSkin>} />
          <Route path={EDIT_PROFILE_PATH} element={<EditProfile />} />
          <Route path="/leaderboard" element={<AppleSkin name="profile"><Profile /></AppleSkin>} />
          <Route path="/leaderboard/full" element={<FullLeaderboard />} />
          <Route path="/leaderboard/rules" element={<LeaderboardRules />} />
          <Route path="/account" element={<AppleSkin name="profile"><Profile /></AppleSkin>} />
          <Route path="/legal" element={<Legal />} />
          <Route path="/group/:tripId" element={<GroupTrip />} />
          <Route path="/shared/:shareId" element={<SharedItinerary />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/admin" element={<AdminPanel />} />
          <Route path="/stats" element={<FullStats />} />
          <Route path="/checkins" element={<MyCheckins />} />
          <Route path="/favorites" element={<Navigate to="/itinerary" replace state={{ section: 'favorites' }} />} />
          <Route path="/my-places" element={<AppleSkin name="itinerary"><MyPlaces /></AppleSkin>} />
          <Route path="/mapr-ratings" element={<MyMaprRatings />} />
          <Route path="/cities" element={<MyCities />} />
          <Route path="/streaks" element={<MyStreaks />} />
          <Route path="/friend/:uid/checkins" element={<FriendCheckins />} />
          <Route path="/friend/:uid/cities" element={<FriendCities />} />
          <Route path="/friend/:uid" element={<FriendProfile />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/request-feature" element={<RequestFeature />} />
          <Route path="/report-bug" element={<ReportBug />} />
          <Route path="/mapr" element={<Mapr />} />
          <Route path="/help" element={<Help />} />
          <Route path="/trivia/:cityId" element={<TriviaQuiz />} />
          <Route path="/onboarding" element={<Onboarding />} />
          {/* Test tab: owner and dad only, checked on the server (owner, 2026-12-25). */}
          <Route path="/test" element={<TestTabGuard><OnboardingLab /></TestTabGuard>} />
          <Route path="/test/onboarding" element={<TestTabGuard><OnboardingLab /></TestTabGuard>} />
          <Route path="/test/*" element={<TestTabGuard><NotFound /></TestTabGuard>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

// After the app is up and quiet, quietly load the remaining screens one at a
// time, so a dropped connection mid-session doesn't make the next screen
// fail. Skipped on Data Saver / offline; failures are ignored (best effort).
const PREFETCH_START_MS = 4000;
const PREFETCH_GAP_MS = 400;
function prefetchScreens() {
  if (typeof navigator === 'undefined') return () => {};
  if (navigator.onLine === false || navigator.connection?.saveData) return () => {};
  const loaders = [...screenLoaders];
  let cancelled = false;
  let timer = setTimeout(async function run() {
    for (const load of loaders) {
      if (cancelled || navigator.onLine === false) return;
      try {
        await load();
      } catch {
        /* best effort */
      }
      await new Promise((r) => {
        timer = setTimeout(r, PREFETCH_GAP_MS);
      });
    }
  }, PREFETCH_START_MS);
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}

// Flags the body while one of the four Apple Maps tabs is open
// (body[data-apple], src/styles/apple-live.css). Mapr never sets it.
function AppleRouteSync() {
  const { pathname } = useLocation();
  useEffect(() => {
    const screen = appleScreenFor(pathname);
    if (screen) document.body.dataset.apple = screen;
    else delete document.body.dataset.apple;
    return () => {
      delete document.body.dataset.apple;
    };
  }, [pathname]);
  return null;
}

export default function App() {
  useEffect(() => prefetchScreens(), []);
  useEffect(() => installModalA11y(), []);
  // Every sheet, dialog and celebration steps the page back (lib/focusStage.js).
  useEffect(() => installFocusStage(), []);
  return (
    <ToastProvider>
    <AuthProvider>
      <AdminModeProvider>
      <LandmarkEditsProvider>
      <FriendsProvider>
      <FavoritesProvider>
      <CheckInProvider>
      <TripProvider>
      <BadgesProvider>
        <PairStreakProvider>
        <GeoProvider>
          <RatingsProvider>
          <MyPhotosProvider>
          <UnitsProvider>
          <MaprChatProvider>
          <HashRouter>
          <TripAccountGuard />
          <TripSnapshotSync />
          <DocumentTitleSync />
          <AppleRouteSync />
          <ScrollToTopOnNavigate />
          <BackgroundLocationSync />
          <PushNotificationsSync />
          <Soft><OutboxSync /></Soft>
          <Soft><SpotlightSync /></Soft>
          <OnboardingNoticeSync />
          <Soft><HeldWelcomeBonusSync /></Soft>
          <Soft><GlobalTasteSync /></Soft>
          <Soft><LiveLocationSharer /></Soft>
          {/* Each always-on piece gets its own boundary: without one, a crash
              in any of them (they sit outside the per-screen boundary) takes
              down the whole app to a blank white page. */}
          <Soft><FirstRunGate /></Soft>
          <Soft><FeedHome /></Soft>
          <Soft><OfflineBanner /></Soft>
          {/* The one-line location primer, only when location is denied or unavailable. */}
          <Soft><LocationPrimer /></Soft>
          <Soft><AnnouncementBanner /></Soft>
          <Soft><StreakWarningBanner /></Soft>
          <Soft><Header /></Soft>
          <Soft><WhereAmI /></Soft>
          <main className="app-main">
            <AppRoutes />
          </main>
          <ErrorBoundary fallback={<BottomNavFallback />}><BottomNav /></ErrorBoundary>
          <Soft><CheckInReview /></Soft>
          <Soft><LoveReasonPrompt /></Soft>
          <Soft><TagCapPrompt /></Soft>
          <Soft><HabitPlacePrompt /></Soft>
          {/* Arriving in a city with a city quiz asks once (owner, 2026-12-25). */}
          <Soft><CityQuizPrompt /></Soft>
          {/* Landing at a major airport asks once, for its points plus 10. */}
          <Soft><LandingPrompt /></Soft>
          <Soft><CelebrationOverlay /></Soft>
          <Soft><ItineraryPointsPop /></Soft>
          <Soft><ItineraryCelebrationHost /></Soft>
          <Soft><MissionResultSync /></Soft>
          <Soft><OfflineSyncCelebration /></Soft>
          <Soft><AdminModeBadge /></Soft>
          <Soft><HometownTransitionGate /></Soft>
          {/* The logo slam on app open, once per cold launch, over the app
              as it renders (owner, 2026-12-30; LaunchIntroHost.jsx). */}
          <Soft><LaunchIntroHost /></Soft>
          </HashRouter>
          </MaprChatProvider>
          </UnitsProvider>
          </MyPhotosProvider>
          </RatingsProvider>
        </GeoProvider>
        </PairStreakProvider>
      </BadgesProvider>
      </TripProvider>
      </CheckInProvider>
      </FavoritesProvider>
      </FriendsProvider>
      </LandmarkEditsProvider>
      </AdminModeProvider>
    </AuthProvider>
    </ToastProvider>
  );
}
