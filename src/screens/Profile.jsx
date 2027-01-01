import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { getUserProfile } from '../lib/friends';
import { useTrip } from '../lib/TripContext';
import { useCheckIn } from '../lib/useCheckIn';
import UserAvatar from '../components/UserAvatar';
import { MaprLine, ProgressRing } from '../components/NewUI';
import {
  subscribeLeaderboard,
  getFriendsLeaderboard,
  getRegionalLeaderboard,
  backfillUserName,
  cleanName,
  rankOf,
  getMyLeaderboardEntry,
} from '../lib/leaderboard';
import { useRatings } from '../lib/RatingsContext';
import { RATING_GOAL } from '../lib/ratingFlow';
import { ALL_LANDMARKS, getRegion, REGIONS } from '../data/regions';
import { usePlacePacksVersion } from '../lib/placePacks';
import { useBadges } from '../lib/BadgesContext';
import { PICKS_STREAK_THRESHOLD, dayKey, displayStreakCount, isDayHeld } from '../lib/streaks';
import { subscribeMySoloStreak } from '../lib/soloStreaks';
import { useInStreakWarningWindow } from '../lib/useStreakWarning';
import { claimMyReferralBonuses } from '../lib/referrals';
import { hasCompletedOnboardingLocally } from '../lib/onboarding';
import { ONBOARDING_VERSION, onboardingStatus } from '../lib/onboardingVersion';
import ReferralCard from '../components/ReferralCard';
import FriendsPanel from '../components/FriendsPanel';
import FollowsPanel from '../components/FollowsPanel';
import ReputationCard from '../components/ReputationCard';
import { COMMUNITY_REGIONS } from '../lib/community';
import { canonicalRegionId } from '../data/regions';
import SignInForm from '../components/SignInForm';
import Onboarding from './Onboarding';
import PhoneVerifyScreen from '../components/PhoneVerifyScreen';
import { markPhoneVerified, needsPhoneVerify } from '../lib/needsPhoneVerify';
import SwitchedAccountNotice from '../components/SwitchedAccountNotice';
import FriendPopoverName from '../components/FriendPopoverName';
import RegionSearch from '../components/RegionSearch';
import DiscoveryStatsCard from '../components/DiscoveryStatsCard';
import ProfileMemories from '../components/ProfileMemories';
import ProfileList from '../components/ProfileList';
import TasteProfileCard from '../components/TasteProfileCard';
import ExplorerProfilePanel from '../components/ExplorerProfilePanel';
import MaprLearnedCard from '../components/MaprLearnedCard';
import { CountsRow, RankBar, ProfileBio, ProfileTabs } from '../components/profile/ProfileParts';
import BadgesGrid from '../components/profile/BadgesGrid';
import CheckinsLifelog from '../components/profile/CheckinsLifelog';
import FriendsStrip from '../components/profile/FriendsStrip';
import ShareProfileButton from '../components/profile/ShareProfileButton';
import ShareProfileImageButton from '../components/profile/ShareProfileImageButton';
import { useCheckinRows, visitedPlaces } from '../components/profile/useCheckinRows';
import { SHOW_PROFILE_BADGES } from '../lib/featureFlags';
// Edit Profile's own screen (owner, 2026-12-08: never Settings).
import { EDIT_PROFILE_PATH } from '../lib/routes';
import './Profile.css';
import { Skeleton, SkeletonList } from '../components/Skeleton';
import ErrorNotice from '../components/ErrorNotice';
import { friendlyError } from '../lib/friendlyError';
import { usePersistentState } from '../lib/usePersistentState';
import { shareLink } from '../lib/share';

// The Discoverer and Follows cards are hidden for now (owner, 2026-10-27);
// flip this to bring them back.
const SHOW_DISCOVERER_AND_FOLLOWS = false;

// The Map tab's Leaflet map downloads only when the tab opens.
const VisitedMap = lazy(() => import('../components/profile/VisitedMap'));
const CONTENT_TABS = [
  { id: 'checkins', label: 'Check-ins' },
  { id: 'map', label: 'Map' },
  { id: 'photos', label: 'Photos' },
];

const PERIOD_LABEL = { weekly: 'This Week', monthly: 'This Month', yearly: 'This Year' };
const TABS = [
  { id: 'weekly', label: 'This Week' },
  { id: 'monthly', label: 'This Month' },
  { id: 'yearly', label: 'This Year' },
];
// The Ranks tabs you last picked stick (this device, no expiry) -- the
// period key is shared with Full Leaderboard's tabs.
const REMEMBER = { ttlMs: 0 };
// subscribeLeaderboard's onError catches a listener that fails outright;
// this catches one that never delivers a first snapshot at all.
const STALL_MS = 15000;
const MEDAL = ['\u{1F947}', '\u{1F948}', '\u{1F949}'];

function InviteButton({ myUsername }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const text = myUsername
      ? `I'm on Landmark Hunters. Come join me! My name is ${myUsername}.`
      : `I'm on Landmark Hunters. Come join me!`;
    const url = myUsername ? `https://landmarkhunters.com/?ref=${myUsername}` : 'https://landmarkhunters.com';
    // The share sheet, or the link copied (lib/share.js); the button itself
    // says when it copied.
    const { method } = await shareLink({ title: 'Landmark Hunters', text, url });
    if (method === 'clipboard' || method === 'select') {
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };
  return (
    <button className="btn btn-primary btn-block" onClick={share}>
      {copied ? '✓ Link copied' : '\u{1F465} Invite Friends'}
    </button>
  );
}

// The only thing left of the old badge-progress teaser: if onboarding was
// never finished, a plain (not badge-framed) nudge to go finish it.
function FinishOnboardingCard({ onStartOnboarding }) {
  return (
    <div className="card section">
      <p style={{ margin: '0 0 8px' }}>Finish setting up your account to unlock your Welcome bonus.</p>
      <button type="button" className="btn btn-ghost btn-sm btn-block" onClick={onStartOnboarding}>
        Finish Onboarding {'\u{2192}'}
      </button>
    </div>
  );
}

export default function Profile() {
  // Sign Out lives in Settings (the gear), not on Profile (owner, 2026-12-08).
  const { user, isGuest, loading: authLoading, firebaseEnabled } = useAuth();
  const { myUsername, friendUids, myProfile } = useFriends();
  const myAvatar = myProfile?.avatarURL || null;
  // Home city and travel preferences as visitors see them: the public doc's
  // (Edit Profile), not the private "where's home" FriendsContext merges in.
  const [publicAbout, setPublicAbout] = useState({ uid: null, homeCity: '', travelPrefs: [] });
  const myUid = user && !isGuest ? user.uid : null;
  useEffect(() => {
    if (!myUid) return undefined;
    let cancelled = false;
    getUserProfile(myUid)
      .then((p) => !cancelled && setPublicAbout({ uid: myUid, homeCity: p?.homeCity || '', travelPrefs: Array.isArray(p?.travelPrefs) ? p.travelPrefs : [] }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [myUid, myProfile]);
  const { trip } = useTrip();
  const { claimedMap, claimedLoaded } = useCheckIn();
  // Recount the city once the imported place packs land.
  usePlacePacksVersion();
  const navigate = useNavigate();
  // Which Profile screen is open: none is the profile itself; a row or count
  // opens its own screen (?view=...), so the browser Back button returns to
  // it. The old /leaderboard path opens the leaderboard.
  const location = useLocation();
  const [params] = useSearchParams();
  const viewParam = params.get('view') || (location.pathname === '/leaderboard' ? 'leaderboard' : null);
  const view = ['memories', 'stats', 'explorer', 'today', 'ranks', 'leaderboard', 'friends', 'following', 'followers'].includes(viewParam) ? viewParam : null;
  const openView = (v) => navigate(`/profile?view=${v}`);
  const { stats, badgeCounts, badgeEarnedAt, reload: reloadStats } = useBadges();
  // The content tabs (Check-ins first) and your visits, which the Check-ins
  // and Map tabs both list. Read again after every check-in (claimedMap).
  const [contentTab, setContentTab] = useState('checkins');
  const contentRef = useRef(null);
  const checkinRows = useCheckinRows(user && !isGuest ? user.uid : null, claimedMap);
  // Solo streak's own doc (mode: 'solo', streaks/{uid}) -- kept live here
  // the same way Header's badge and the streak-risk banner below do, so
  // this tile can never show a different number than either of those.
  const [soloStreak, setSoloStreak] = useState(null);
  const streakWarnWindow = useInStreakWarningWindow();
  useEffect(() => {
    if (!user) return undefined;
    return subscribeMySoloStreak(user.uid, setSoloStreak, () => {});
  }, [user]);

  // Your own reviews come from RatingsContext (refreshed after every save),
  // for the "X/10 rated" progress line and the taste card. Only reviews
  // made through the tier + chips flow count: a leftover star-only review
  // from before that flow tells Mapr nothing about *why* you liked it.
  const { myReviews: myReviewsById } = useRatings();
  const myReviews = Object.values(myReviewsById).filter((r) => r.ratingTier);
  const ratingsCount = myReviews.length;
  const [savedTab, setTab] = usePersistentState('leaderboard.period', 'weekly', REMEMBER); // weekly | monthly | yearly
  const [savedScope, setScope] = usePersistentState('profile.lbScope', 'friends', REMEMBER); // 'friends' | 'global'
  // 'global' | 'regional' (only when scope === 'global')
  const [savedGlobalMode, setGlobalMode] = usePersistentState('profile.lbGlobalMode', 'global', REMEMBER);
  const [regionalRegionId, setRegionalRegionId] = usePersistentState('profile.lbRegion', null, REMEMBER);
  // Guard against anything odd left in storage by an older build.
  const tab = TABS.some((t) => t.id === savedTab) ? savedTab : 'weekly';
  const scope = savedScope === 'global' ? 'global' : 'friends';
  const globalMode = savedGlobalMode === 'regional' ? 'regional' : 'global';
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  // Kept apart from "entries is empty" so a failed read never looks like
  // "no one has points yet".
  const [loadError, setLoadError] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  // The onboarding flow takes over this tab for a new account (started right
  // after sign-up, or resumed on a later visit once the saved progress or the
  // sign-up marker says it isn't finished). Accounts from before onboarding
  // existed are never dropped in: they get the notification and banner and
  // open it from there.
  const [flowActive, setFlowActive] = useState(false);
  // Set the moment sign-up succeeds, before the account's own marker has
  // reached the profile listener.
  const [signedUpNow, setSignedUpNow] = useState(false);
  // Bumped once the phone gate's code is confirmed, so the flow takes over.
  const [, setPhoneVerified] = useState(0);
  // A guest whose "Create Account" email or Google already had an account
  // was signed into that one instead (AuthContext): say so before anything else.
  const [switchedNotice, setSwitchedNotice] = useState(false);
  const { profileFresh } = useFriends();
  // Never for a guest (iPhone app, before sign-up): its onboarding runs on
  // /onboarding, and here it gets the sign-in form.
  const launchFlow =
    !!user &&
    !isGuest &&
    profileFresh &&
    (onboardingStatus(myProfile) === 'new' || myProfile?.onboardingProgress?.version === ONBOARDING_VERSION);
  useEffect(() => {
    if (launchFlow) setFlowActive(true);
  }, [launchFlow]);
  const healedRef = useRef(false);
  // Signing out and into a different account while this screen stays
  // mounted must not carry the previous account's onboarding takeover or
  // "already healed" flag over to the next one.
  useEffect(() => {
    if (user) return;
    setFlowActive(false);
    setSignedUpNow(false);
    healedRef.current = false;
  }, [user]);

  const period = tab; // the board always tracks a period

  // Referral bonuses (item i8) -- claims anything owed (as the referred
  // user, and/or as a referrer whose link brought in a new signup) once per
  // Profile visit. Fire-and-forget: the resulting points show up in myPoints
  // via the normal leaderboard read, no separate display to keep in sync.
  useEffect(() => {
    if (!firebaseEnabled || !user) return;
    claimMyReferralBonuses(user.uid).catch(() => {});
    // myUsername only labels the leaderboard-entry write below, not
    // something that should re-run the whole claim flow when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseEnabled, user]);

  // Self-heal: if your board row still shows an email/old name, rewrite it.
  useEffect(() => {
    if (healedRef.current || !user || !myUsername) return;
    const mine = entries.find((e) => e.userId === user.uid);
    if (mine && mine.userName !== myUsername) {
      healedRef.current = true;
      backfillUserName(user.uid, myUsername).catch(() => {});
    }
  }, [entries, myUsername, user]);

  // Default the Regional picker to whichever city you're currently
  // exploring, falling back to your most-recently-visited city, then just
  // the first curated region -- computed once, the first time Regional is opened.
  useEffect(() => {
    if (globalMode === 'regional' && !regionalRegionId) {
      setRegionalRegionId(trip.activeRegion || stats?.cityIds?.[0] || REGIONS[0]?.id || null);
    }
  }, [globalMode, regionalRegionId, trip.activeRegion, stats, setRegionalRegionId]);

  useEffect(() => {
    if (!firebaseEnabled || !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);

    if (scope === 'friends') {
      let cancelled = false;
      getFriendsLeaderboard(period, friendUids, user.uid)
        .then((data) => {
          if (!cancelled) {
            setEntries(data);
            setLoading(false);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setEntries([]);
            setLoadError(err);
            setLoading(false);
          }
        });
      return () => {
        cancelled = true;
      };
    }

    if (globalMode === 'regional') {
      if (!regionalRegionId) {
        setEntries([]);
        setLoading(false);
        return undefined;
      }
      let cancelled = false;
      getRegionalLeaderboard(period, regionalRegionId)
        .then((data) => {
          if (!cancelled) {
            setEntries(data);
            setLoading(false);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setEntries([]);
            setLoadError(err);
            setLoading(false);
          }
        });
      return () => {
        cancelled = true;
      };
    }

    let arrived = false;
    const stall = setTimeout(() => {
      if (!arrived) {
        setEntries([]);
        setLoadError(new Error('Leaderboard listener stalled'));
        setLoading(false);
      }
    }, STALL_MS);
    let unsub = () => {};
    try {
      unsub = subscribeLeaderboard(period, (data) => {
        arrived = true;
        clearTimeout(stall);
        setEntries(data);
        setLoadError(null);
        setLoading(false);
      }, 50, (err) => {
        arrived = true;
        clearTimeout(stall);
        setLoadError(err);
        setLoading(false);
      });
    } catch (err) {
      clearTimeout(stall);
      setLoadError(err);
      setLoading(false);
    }
    return () => {
      clearTimeout(stall);
      unsub();
    };
  }, [period, firebaseEnabled, user, scope, globalMode, regionalRegionId, friendUids, loadAttempt]);

  // The worldwide board only lists its top 50, so someone ranked below that
  // is absent from `entries` -- fetch their own row so they see their points
  // instead of "no points yet".
  const [outsideEntry, setOutsideEntry] = useState(null);
  const onGlobalBoard = scope === 'global' && globalMode === 'global';
  const missingFromBoard =
    !!user && !loading && !loadError && onGlobalBoard && entries.length > 0 && !entries.some((e) => e.userId === user.uid);
  useEffect(() => {
    setOutsideEntry(null);
    if (!missingFromBoard) return undefined;
    let cancelled = false;
    getMyLeaderboardEntry(period, user.uid)
      .then((e) => {
        if (!cancelled) setOutsideEntry(e);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [missingFromBoard, period, user?.uid]);

  if (!firebaseEnabled) {
    return (
      <div className="empty-state">
        <p>Profiles &amp; leaderboard aren't configured yet.</p>
        <p>
          Add your Firebase project keys to a <code>.env</code> file — see the README.
        </p>
      </div>
    );
  }

  // Auth is still restoring the saved session: not signed out yet, so don't
  // flash the sign-in form at someone who is signed in.
  if (authLoading) return <SkeletonList count={3} label="Loading" />;

  // A guest (iPhone app, before sign-up) sees the form too: "I already have
  // an account" in onboarding lands here. Signing in replaces the guest;
  // creating an account links it (same uid).
  if (switchedNotice) {
    return (
      <SwitchedAccountNotice
        onDone={() => {
          setSwitchedNotice(false);
          navigate('/');
        }}
      />
    );
  }

  if (!user || isGuest) return (
      <div className="nav-clear">
        <SignInForm
          initialMode={params.get('signup') ? 'signup' : 'signin'}
          onSignedUp={() => {
            setSignedUpNow(true);
            setFlowActive(true);
          }}
          onSwitchedToExisting={() => setSwitchedNotice(true)}
        />
      </div>
    );

  if (flowActive) {
    const isNewAccount = signedUpNow || onboardingStatus(myProfile) === 'new';
    // A brand-new account verifies its number before onboarding starts, and
    // again on a relaunch until it has (needsPhoneVerify: Firebase Auth's
    // phoneNumber only, never for an account that finished onboarding).
    if (needsPhoneVerify(user, { newAccount: isNewAccount })) {
      return (
        <PhoneVerifyScreen
          onVerified={() => {
            markPhoneVerified(user.uid);
            setPhoneVerified((n) => n + 1);
          }}
        />
      );
    }
    return <Onboarding isNew={isNewAccount || undefined} onExit={() => setFlowActive(false)} />;
  }

  const myIdx = entries.findIndex((e) => e.userId === user.uid);
  const myPoints = myIdx >= 0 ? entries[myIdx].points : outsideEntry?.points || 0;
  const myRank = myIdx >= 0 ? rankOf(entries, myIdx) : null;
  const belowBoard = myIdx < 0 && !!outsideEntry && outsideEntry.points > 0;

  const displayFor = (e) => (e.userId === user.uid && myUsername ? myUsername : cleanName(e.userName));

  let motivator;
  if (loading) {
    motivator = <Skeleton width="70%" height={13} />;
  } else if (loadError) {
    motivator = '';
  } else if (belowBoard) {
    const last = entries[entries.length - 1];
    motivator = `${Math.max(0, last.points - myPoints + 1).toLocaleString()} pts to reach the top ${entries.length} 🔥`;
  } else if (myIdx < 0) {
    motivator = 'Check in at a landmark to get on the board! 🚀';
  } else if (myIdx === 0) {
    motivator = "👑 You're #1 — don't let anyone catch you!";
  } else {
    const above = entries[myIdx - 1];
    const gap = above.points - myPoints;
    motivator =
      gap > 0
        ? `${gap.toLocaleString()} pts behind ${cleanName(above.userName)} 🔥`
        : `Tied with ${cleanName(above.userName)} — one more check-in breaks it 🔥`;
  }

  const top3 = entries.slice(0, 3);
  const podiumOrder = [top3[1], top3[0], top3[2]]; // 2nd · 1st · 3rd
  const rest = entries.slice(3);

  // Closest rival: the friend nearest above you on this period's board --
  // a friend-scoped nudge, distinct from the motivator above (which compares
  // against whoever's immediately above you on the board, friend or not).
  const rivalCandidates = entries.filter((e) => e.userId !== user.uid && friendUids.has(e.userId) && e.points > myPoints);
  const closestRival = rivalCandidates.length
    ? rivalCandidates.reduce((closest, e) => (e.points - myPoints < closest.points - myPoints ? e : closest))
    : null;

  // onboardingCompleted also checks the local guard (see FirstCheckInStep)
  // so "Finish Onboarding" can't reappear on this device even on a load
  // where myProfile hasn't picked up the Firestore flag.
  const onboardingDone = !!myProfile?.onboardingCompleted || hasCompletedOnboardingLocally(user.uid);

  // Solo streak urgency: an active solo streak whose day isn't secured yet
  // -- same server-authority signal (lastCompletedDay) Header's badge and
  // the warning banner use, so this line can never disagree with either.
  // displayStreakCount is 0 once the streak has already lapsed (a stored
  // count lingers until the next close), so a dead streak is neither "at
  // risk" nor "safe" here -- and a freeze spent today counts as held.
  const soloCount = displayStreakCount(soloStreak);
  const todayKey = dayKey(new Date());
  // Red only in the day's last 5 hours (owner, 2026-10-13).
  const soloStreakAtRisk =
    soloCount > 0 && !isDayHeld(soloStreak, todayKey) && streakWarnWindow;

  const leaderboardLabel =
    scope === 'friends'
      ? 'Friends Leaderboard'
      : globalMode === 'regional'
      ? `${getRegion(regionalRegionId)?.name || 'Regional'} Leaderboard`
      : 'Leaderboard';

  const scopeTabs = (
    <div className="tabs" style={{ justifyContent: 'center', marginBottom: 14 }}>
      <button type="button" className={`tab-btn ${scope === 'friends' ? 'active' : ''}`} aria-pressed={!!(scope === 'friends')} onClick={() => setScope('friends')}>
        Friends
      </button>
      <button type="button" className={`tab-btn ${scope === 'global' ? 'active' : ''}`} aria-pressed={!!(scope === 'global')} onClick={() => setScope('global')}>
        Global
      </button>
    </div>
  );
  const periodTabs = (
    <div className="tabs" style={{ marginTop: 12, flexWrap: 'wrap' }}>
      {TABS.map((t) => (
        <button key={t.id} className={`tab-btn ${tab === t.id ? 'active' : ''}`} aria-pressed={!!(tab === t.id)} onClick={() => setTab(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );

  // New UI: how much of the city you're in you have found (places checked
  // in out of the city's catalog; on the Map tab), and Mapr's one line about
  // your streak (on Today's landmarks).
  const homeRegion = getRegion(trip?.activeRegion);
  const cityPlaces = homeRegion ? ALL_LANDMARKS.filter((l) => canonicalRegionId(l.regionId || l.region) === homeRegion.id) : [];
  const cityFound = cityPlaces.filter((l) => claimedMap?.[l.id]).length;
  const streakNote = soloStreakAtRisk
    ? `Your ${soloCount} day streak ends tonight. One check-in keeps it going.`
    : soloCount > 0
      ? `You're on a ${soloCount} day streak. Check in anywhere today to keep it going.`
      : "Check in at a place today and I'll start counting your streak.";

  // One section's own screen: a Back button, its title, then what used to be
  // stacked on the long Profile page.
  const sectionScreen = (title, children) => (
    <div className="pf-screen">
      <button type="button" className="btn btn-ghost btn-sm pf-back" onClick={() => navigate('/profile')}>
        {'\u2190'} Profile
      </button>
      <h1 className="screen-title">{title}</h1>
      {children}
    </div>
  );

  if (view === 'memories') return sectionScreen('My Memories', <ProfileMemories all />);
  if (view === 'stats')
    return sectionScreen(
      'Your Stats',
      <>
      <div className="card section">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>{'\u{1F4CA}'} Your Stats</h3>
          <button type="button" className="btn btn-ghost btn-tight" onClick={() => navigate('/stats')}>
            See Full Stats ›
          </button>
        </div>
        <div className="profile-stats">
          <button
            type="button"
            className="profile-stat profile-stat-btn"
            onClick={() => stats?.checkins && navigate('/checkins')}
          >
            <span className="profile-stat-num">
              {stats && !stats.failed ? stats.checkins.toLocaleString() : '–'}
            </span>
            <span className="profile-stat-label">check-ins{stats?.checkins ? ' ›' : ''}</span>
          </button>
          <button
            type="button"
            className="profile-stat profile-stat-btn"
            onClick={() => stats?.cityIds?.length && navigate('/cities')}
          >
            <span className="profile-stat-num">{stats?.failed ? '–' : stats ? stats.cities : <Skeleton className="skeleton-inline" width={28} height={22} />}</span>
            <span className="profile-stat-label">cities{stats?.cityIds?.length ? ' ›' : ''}</span>
          </button>
          <button type="button" className="profile-stat profile-stat-btn" onClick={() => navigate('/streaks')}>
            <span className="profile-stat-num">
              {soloCount}{soloCount ? ' \u{1F525}' : ''}
            </span>
            <span className="profile-stat-label">streak ›</span>
          </button>
        </div>

        {stats?.failed && (
          <ErrorNotice
            compact
            message="We couldn't load your stats. Check your connection and try again."
            onRetry={() => reloadStats()}
          />
        )}

        <div className="rating-progress">
          {ratingsCount >= RATING_GOAL ? (
            <>
              <strong>{ratingsCount} rated</strong> — Mapr understands you.
            </>
          ) : (
            <>
              <strong>
                {ratingsCount}/{RATING_GOAL} rated
              </strong>{' '}
              — your picks get sharper from here.
            </>
          )}
          <div className="rating-progress-track">
            <div
              className="rating-progress-fill"
              style={{ width: `${Math.min(100, (ratingsCount / RATING_GOAL) * 100)}%` }}
            />
          </div>
        </div>
      </div>
      <DiscoveryStatsCard />
      </>
    );
  if (view === 'explorer')
    return sectionScreen(
      'My Explorer Profile',
      <>
        <TasteProfileCard />
        <ExplorerProfilePanel />
        {/* Edit, correct and reset what Mapr learned (pre-launch, 2026-12-31). */}
        <MaprLearnedCard />
        {/* Your story-format image (item 20), as on Profile. */}
        <ShareProfileImageButton myUsername={myUsername} displayName={myProfile?.displayName || user?.displayName} stats={stats} className="pfx-btn pfx-btn-block" />
      </>
    );
  if (view === 'today') return sectionScreen("Today's landmarks", <>      <MaprLine>{streakNote}</MaprLine>
      <div className="card section">
        <div className="streak-focus">
          <p style={{ margin: '0 0 4px', fontWeight: 700 }}>{'\u{1F525}'} Today's landmarks</p>
          <p className="screen-subtitle" style={{ margin: '0 0 10px' }}>
            Rate {PICKS_STREAK_THRESHOLD} places in your city to keep your streak, and as many more as you like to teach Mapr.
          </p>
          <button type="button" className="btn btn-primary btn-block" onClick={() => navigate('/streaks')}>
            Rate today's landmarks {'\u{2192}'}
          </button>
        </div>

        {soloStreakAtRisk && (
          <p className="tag tag-error" style={{ display: 'block', marginTop: 14, whiteSpace: 'normal' }}>
            {'\u{26A0}\u{FE0F}'} Rate {PICKS_STREAK_THRESHOLD} landmarks today — or your {soloCount}-day
            streak breaks!
          </p>
        )}
        {soloCount > 0 && !soloStreakAtRisk && (
          <p className="tag tag-free" style={{ display: 'block', marginTop: 14, whiteSpace: 'normal' }}>
            {'\u{2705}'} Your {soloCount}-day streak is safe today
          </p>
        )}
      </div></>);
  if (view === 'ranks')
    return sectionScreen(
      'Ranks',
      <>
      {closestRival && (
        <div className="card section">
          <p style={{ margin: 0 }}>
            {'\u{1F3AF}'} Closest rival: <strong>{cleanName(closestRival.userName)}</strong> —{' '}
            {(closestRival.points - myPoints).toLocaleString()} pts ahead
          </p>
        </div>
      )}

      {scopeTabs}

      {/* 1 — Your hero card */}
      <div className="card section rank-hero">
        {scope === 'global' && (
          <div className="tabs" style={{ justifyContent: 'center', marginBottom: 12 }}>
            <button
              type="button"
              className={`tab-btn ${globalMode === 'global' ? 'active' : ''}`} aria-pressed={!!(globalMode === 'global')}
              onClick={() => setGlobalMode('global')}
            >
              Worldwide
            </button>
            <button
              type="button"
              className={`tab-btn ${globalMode === 'regional' ? 'active' : ''}`} aria-pressed={!!(globalMode === 'regional')}
              onClick={() => setGlobalMode('regional')}
            >
              Regional
            </button>
          </div>
        )}
        {scope === 'global' && globalMode === 'regional' && (
          <div style={{ marginBottom: 12 }}>
            <RegionSearch
              region={getRegion(regionalRegionId) || { name: 'Choose a region' }}
              onSelect={(r) => setRegionalRegionId(r.id)}
            />
          </div>
        )}
        <div className="rank-hero-top">
          <div className="rank-hero-rank">
            {loading ? (
              <Skeleton className="skeleton-inline" width={48} height={30} radius={10} />
            ) : myRank ? (
              `#${myRank}`
            ) : belowBoard ? (
              `${entries.length}+`
            ) : (
              '—'
            )}
          </div>
          <div className="rank-hero-meta">
            <div className="rank-hero-name">{myUsername ? `@${myUsername}` : user.displayName || 'Explorer'}</div>
            <div className="rank-hero-pts">
              {loading ? <Skeleton className="skeleton-inline" width={56} height={18} /> : myPoints.toLocaleString()}{' '}
              <span>pts {PERIOD_LABEL[period].toLowerCase()}</span>
            </div>
          </div>
        </div>
        <div className="rank-hero-motivator">{motivator}</div>
        <div className="tabs" style={{ marginTop: 12, flexWrap: 'wrap' }}>
          {TABS.map((t) => (
            <button key={t.id} className={`tab-btn ${tab === t.id ? 'active' : ''}`} aria-pressed={!!(tab === t.id)} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      </>
    );
  if (view === 'leaderboard')
    return sectionScreen(
      'Leaderboard',
      <>
        {scopeTabs}
        {periodTabs}
      {/* 2 — Leaderboard */}
      <div className="section">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>
            {'\u{1F3C6}'} {leaderboardLabel}
          </h3>
          {!loading && !loadError && entries.length > 0 && scope === 'global' && globalMode === 'global' && (
            <button
              type="button"
              className="btn btn-ghost btn-tight"
              onClick={() => navigate(`/leaderboard/full?period=${period}`)}
            >
              See Full List
            </button>
          )}
        </div>
        {loading && <SkeletonList count={5} variant="rank" label="Loading rankings" />}
        {!loading && loadError && (
          <ErrorNotice
            message={friendlyError(loadError, "We couldn't load the rankings. Check your connection and try again.")}
            onRetry={() => setLoadAttempt((n) => n + 1)}
          />
        )}
        {!loading && !loadError && entries.length === 0 && (
          <div className="empty-state">
            <p>No points yet {PERIOD_LABEL[period].toLowerCase()} — check in to be first!</p>
          </div>
        )}

        {!loading && top3.length > 0 && (
          <div className="podium">
            {podiumOrder.map((e, i) =>
              e ? (
                <div
                  key={e.id}
                  className={`podium-slot podium-${i === 1 ? 'first' : i === 0 ? 'second' : 'third'} ${
                    e.userId === user.uid ? 'me' : ''
                  }`}
                >
                  <div className="podium-medal">{MEDAL[i === 1 ? 0 : i === 0 ? 1 : 2]}</div>
                  <div className="podium-name">
                    <FriendPopoverName userId={e.userId} fallbackName={displayFor(e)}>
                      {displayFor(e)}
                    </FriendPopoverName>
                    {e.userId === user.uid && <span className="leaderboard-you-tag">You</span>}
                  </div>
                  <div className="podium-pts">{e.points.toLocaleString()}</div>
                </div>
              ) : (
                <div key={`empty-${i}`} className="podium-slot podium-empty" />
              )
            )}
          </div>
        )}

        {!loading && rest.map((e, idx) => (
          <div key={e.id} className={`leaderboard-row ${e.userId === user.uid ? 'me' : ''}`}>
            <div className="leaderboard-rank">#{rankOf(entries, idx + 3)}</div>
            <div className="leaderboard-name" style={{ flex: 1 }}>
              <FriendPopoverName userId={e.userId} fallbackName={displayFor(e)}>
                {displayFor(e)}
              </FriendPopoverName>
              {e.userId === user.uid && <span className="leaderboard-you-tag">You</span>}
            </div>
            <div style={{ fontFamily: 'var(--font-heading)', color: 'var(--color-brass-bright)', fontWeight: 700 }}>
              {e.points.toLocaleString()} pts
            </div>
          </div>
        ))}

        {/* How points are earned and checked (visitProof.js), for the radius state that ships. */}
        <p style={{ marginTop: 16, marginBottom: 0 }}>
          <button type="button" className="btn btn-ghost btn-tight" onClick={() => navigate('/leaderboard/rules')}>
            Leaderboard rules and fair play
          </button>
        </p>
      </div>
      </>
    );
  if (view === 'following') return sectionScreen('Following', <FollowsPanel mode="following" />);
  if (view === 'followers') return sectionScreen('Followers', <FollowsPanel mode="followers" />);
  if (view === 'friends')
    return sectionScreen(
      'Friends',
      <>
      {/* 3 — Friends & invite */}
      <div className="section">
        <InviteButton myUsername={myUsername} />
      </div>
      <FriendsPanel />
      {/* Discoverer levels, badges and "Trusted in" (Phase 4): the board's city is the leaderboard's, else your current trip's, else the launch city. */}
      {SHOW_DISCOVERER_AND_FOLLOWS && (
        <>
          <ReputationCard uid={user.uid} region={canonicalRegionId(regionalRegionId || trip.activeRegion || COMMUNITY_REGIONS[0])} />
          <FollowsPanel />
        </>
      )}
      </>
    );


  // The profile itself, top to bottom (owner, 2026-12-08, the Instagram /
  // Snapchat order): @handle and the Settings gear, your picture, name and
  // @handle, level, counts, bio and link, Edit Profile and Share Profile,
  // rank chips, badges, the Check-ins / Map / Photos tabs, friends, then the
  // rest of what Profile used to list. No email, phone, birthday, home or
  // settings here: those live in Settings and Edit Profile.
  const handle = myUsername ? `@${myUsername}` : '';
  const displayName = myProfile?.displayName || user.displayName || (myUsername ? myUsername : 'Explorer');
  const initial = (myUsername || user.displayName || user.email || 'E').replace(/^@/, '')[0].toUpperCase();
  const statsReady = stats && !stats.failed;
  const landmarksVisited = Object.values(claimedMap || {}).filter(Boolean).length;
  const countOf = (n) => Math.max(0, Number(n) || 0).toLocaleString();
  const showContent = (tab) => {
    setContentTab(tab);
    contentRef.current?.scrollIntoView?.({ block: 'start' });
  };
  const periodLabel = PERIOD_LABEL[period].toLowerCase();
  const places = contentTab === 'map' ? visitedPlaces(checkinRows.rows || []) : [];
  return (
    <div className="pf-hub pfx">
      <div className="pfx-top">
        <p className="pfx-top-handle">{handle || 'Profile'}</p>
        <button type="button" className="pfx-icon-btn" aria-label="Settings" onClick={() => navigate('/settings')}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </svg>
        </button>
      </div>

      <div className="pfx-hero">
        {/* Tap your picture to open Edit Profile, where it's changed (owner, 2026-12-08). */}
        <button type="button" className="pf-avatar pf-avatar-btn" aria-label={myAvatar ? 'Change your profile picture in Edit Profile' : 'Add a profile picture in Edit Profile'} onClick={() => navigate(EDIT_PROFILE_PATH)}>
          <UserAvatar url={myAvatar} initial={initial} />
          <span className="pf-avatar-edit" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
          </span>
        </button>
        <h1 className="pfx-name">{displayName}</h1>
        {handle && <p className="pfx-handle">{handle}</p>}
      </div>

      {/* Level by landmarks visited (lib/ranks.js), the same count as Landmarks
          below; never "Not ranked yet" while your check-ins still load.
          Lifetime points beside it, never a lone 0 while they load (owner,
          2026-11-14). */}
      <RankBar visited={claimedLoaded === false ? null : landmarksVisited} points={stats && !stats.failed ? stats.totalPoints || 0 : null} />
      {stats?.failed && <ErrorNotice compact message="We couldn't load your stats. Check your connection and try again." onRetry={() => reloadStats()} />}

      <CountsRow
        label="Your counts"
        items={[
          { id: 'landmarks', label: 'Landmarks', value: landmarksVisited.toLocaleString(), hint: `${landmarksVisited.toLocaleString()} landmarks visited, see them on the map`, onClick: () => showContent('map') },
          { id: 'checkins', label: 'Check-ins', value: statsReady ? stats.checkins.toLocaleString() : '–', hint: 'See all your check-ins', onClick: () => navigate('/checkins') },
          { id: 'following', label: 'Following', value: countOf(myProfile?.followingCount), hint: `${countOf(myProfile?.followingCount)} following, see who`, onClick: () => openView('following') },
          { id: 'followers', label: 'Followers', value: countOf(myProfile?.followerCount), hint: `${countOf(myProfile?.followerCount)} followers, see who`, onClick: () => openView('followers') },
        ]}
      />

      <ProfileBio
        bio={myProfile?.bio}
        link={myProfile?.link}
        homeCity={publicAbout.uid === myUid ? publicAbout.homeCity : ''}
        travelPrefs={publicAbout.uid === myUid ? publicAbout.travelPrefs : []}
        onAdd={() => navigate(EDIT_PROFILE_PATH)}
      />

      <div className="pfx-actions">
        <button type="button" className="pfx-btn" onClick={() => navigate(EDIT_PROFILE_PATH)}>
          Edit Profile
        </button>
        <ShareProfileButton myUsername={myUsername} />
        {/* Your story-format image (item 20), across both columns. */}
        <ShareProfileImageButton myUsername={myUsername} displayName={displayName} stats={stats} landmarks={claimedLoaded === false ? null : landmarksVisited} className="pfx-btn pfx-btn-wide" />
      </div>

      {/* The badge grid has its own switch (featureFlags.js SHOW_PROFILE_BADGES). */}
      {SHOW_PROFILE_BADGES && <BadgesGrid counts={badgeCounts || {}} earnedAt={badgeEarnedAt || {}} />}

      <section className="pfx-section" ref={contentRef} aria-label="Your check-ins, map and photos">
        <ProfileTabs tabs={CONTENT_TABS} current={contentTab} onChange={setContentTab} />
        <div role="tabpanel" id={`pfx-panel-${contentTab}`} aria-labelledby={`pfx-tab-${contentTab}`}>
          {contentTab === 'checkins' && <CheckinsLifelog rows={checkinRows.rows} failed={checkinRows.failed} />}
          {contentTab === 'map' && (
            <>
              {homeRegion && cityPlaces.length > 0 && (
                <div className="pfx-map-found">
                  <ProgressRing found={cityFound} total={cityPlaces.length} size={52} count={false} />
                  <div>
                    <p className="nl-found-title">
                      {cityFound.toLocaleString()} of {cityPlaces.length.toLocaleString()} found in {homeRegion.name}
                    </p>
                    <p className="nl-found-sub">Every check-in fills the ring.</p>
                  </div>
                </div>
              )}
              {checkinRows.rows == null ? (
                <SkeletonList count={1} label="Loading your map" />
              ) : places.length === 0 ? (
                <p className="pfx-empty">Check in at a place and it shows up on your map.</p>
              ) : (
                <Suspense fallback={<SkeletonList count={1} label="Loading your map" />}>
                  <VisitedMap places={places} />
                </Suspense>
              )}
            </>
          )}
          {contentTab === 'photos' && <ProfileMemories emptyText="Your check-in photos show up here." />}
        </div>
      </section>

      <FriendsStrip friendUids={friendUids} onSeeAll={() => openView('friends')} />

      <div className="pfx-section">
        {/* Ranks and Leaderboard open their own screens, as before; below the
            friends (owner, 2026-12-08: the profile's order first). */}
        <div className="pfx-chips">
          <button type="button" className="pfx-chip" onClick={() => openView('ranks')}>
            {loading ? 'Rank' : myRank ? `Rank #${myRank}` : 'Unranked'} {periodLabel}
            {!loading && myPoints > 0 ? ` · ${myPoints.toLocaleString()} pts` : ''}
          </button>
          <button type="button" className="pfx-chip" onClick={() => openView('leaderboard')}>
            Leaderboard
          </button>
        </div>

        {!onboardingDone && <FinishOnboardingCard onStartOnboarding={() => navigate('/onboarding')} />}
      </div>

      <section className="pfx-section" aria-labelledby="pfx-more-title">
        <h2 id="pfx-more-title" className="pfx-section-title">
          More
        </h2>
        <ProfileList
          label="Profile sections"
          items={[
            { id: 'memories', icon: 'memories', label: 'My Memories', onClick: () => openView('memories') },
            { id: 'stats', icon: 'stats', label: 'Your Stats', detail: statsReady ? `${stats.checkins.toLocaleString()} check-ins` : '', onClick: () => openView('stats') },
            { id: 'explorer', icon: 'explorer', label: 'My Explorer Profile', onClick: () => openView('explorer') },
            { id: 'today', icon: 'today', label: "Today's landmarks", detail: soloStreakAtRisk ? 'Streak at risk' : soloCount > 0 ? `${soloCount} day streak` : '', onClick: () => openView('today') },
          ]}
        />
      </section>

      <div className="pfx-section">
        <ReferralCard uid={user.uid} myUsername={myUsername} />
      </div>
    </div>
  );
}
