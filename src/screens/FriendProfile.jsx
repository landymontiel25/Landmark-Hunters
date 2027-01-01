import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { goBack } from '../lib/goBack';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { getUserProfile, hasPendingRequestTo, sendFriendRequest } from '../lib/friends';
import { getUserStats, getUserCheckins, getFriendsLeaderboard, isRealCheckin } from '../lib/leaderboard';
import { blockUser, listBlockedUsers } from '../lib/blocks';
import { getFriendSoloStreak, removeFriend } from '../lib/friendProfileApi';
import { followUser, isFollowing, unfollowUser } from '../lib/followsApi';
import { reportContent } from '../lib/safetyApi';
import { logMyReport } from '../lib/myReports';
import { readPersisted } from '../lib/usePersistentState';
import { SHOW_PROFILE_BADGES } from '../lib/featureFlags';
import { MISSING, joinedText, countriesOf, countText, friendStanding, lastCheckin, soloStreakDays } from '../lib/friendProfile';
import { useConfirm } from '../components/ConfirmSheet';
import { useToast } from '../lib/ToastContext';
import { friendlyError } from '../lib/friendlyError';
import { SkeletonCard } from '../components/Skeleton';
import UserAvatar from '../components/UserAvatar';
import { CountsRow, RankBar, ProfileBio } from '../components/profile/ProfileParts';
import BadgesGrid from '../components/profile/BadgesGrid';
import { preCutoverCheckinCount, withGrandfathered } from '../lib/streaks';
import './Profile.css';

// Someone else's profile (/friend/:uid), opened from "See full profile" in
// the friend popup, the friends strip on Profile, or a Following / Followers
// list. The same header as your own Profile (owner, 2026-12-08): picture,
// name and @username, level and lifetime points, counts, bio and link, home
// city (city only) and travel preferences (public profiles only), then
// Follow and Add Friend (Friends once you are) instead of Edit / Share.
// Under it, for a friend only, the rows from before (owner, 2026-11-06):
// joined, points with their rank among your friends, check-in / city /
// country counts, the solo streak, the last check-in as text, then Remove
// friend. Someone who isn't a friend gets the header and Block, nothing more
// (owner, 2026-12-08), and their counts don't open lists. Never their email,
// home or settings. A private profile shows only the header and a note. A
// missing value shows "–" and its row stays.

// The leaderboard period the Profile and Full Leaderboard tabs are on, so
// this page's points are the number those screens show.
const PERIOD_KEY = 'leaderboard.period';
const PERIOD_LABEL = { weekly: 'this week', monthly: 'this month', yearly: 'this year' };
const periodNow = () => {
  const p = readPersisted(PERIOD_KEY);
  return PERIOD_LABEL[p] ? p : 'weekly';
};

function Row({ label, value }) {
  return (
    <div className="fp-row">
      <span className="fp-row-label">{label}</span>
      <span className="fp-row-value">{value}</span>
    </div>
  );
}

export default function FriendProfile() {
  const { uid } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { friendUids, friendsKnown, reload, myUsername } = useFriends();
  const toast = useToast();
  const { confirm, node: confirmNode } = useConfirm();
  const [state, setState] = useState({ loading: true });
  const [busy, setBusy] = useState(false);
  // You and them, kept with whose page it's for: following is null until
  // known, delta moves their follower count with your tap, sent is true
  // once a friend request is out (just now, or already pending).
  const [rel, setRel] = useState({ uid: null, following: null, delta: 0, sent: false });
  const [followBusy, setFollowBusy] = useState(false);
  // The latest relationship and actions, for a failure toast's Try again.
  const latestRef = useRef(null);
  const period = periodNow();
  const myUid = user?.uid || null;
  const isFriend = friendUids.has(uid);
  // The effect keys on the ids, not the Set (a new Set every reload would
  // refetch the whole page).
  const friendKey = [...friendUids].sort().join(',');

  useEffect(() => {
    if (!myUid || !friendsKnown) return undefined;
    let cancelled = false;
    const done = (s) => !cancelled && setState(s);
    (async () => {
      // Blocked users never get this page, either way round: your own
      // blocks are listed; one from them shows as the server's "unavailable"
      // (a friend) or as their check-ins being refused (anyone else).
      const blocked = await listBlockedUsers(myUid).catch(() => []);
      if (uid === myUid || blocked.some((b) => b.blockedUid === uid)) return done({ unavailable: true });
      const profile = await getUserProfile(uid).catch(() => null);
      if (!profile) return done({ unavailable: true });
      const isPrivate = profile.public !== true;
      // Lifetime points, shown beside the level, the same as Full Stats.
      // A refused read is told apart from a failed one.
      const statsP = getUserStats(uid).catch((e) => (e?.code === 'permission-denied' ? 'denied' : null));
      if (isPrivate) {
        const stats = await statsP;
        return done({ profile, isPrivate, stats: stats === 'denied' ? null : stats });
      }
      if (!isFriend) {
        const [stats, checkins] = await Promise.all([statsP, getUserCheckins(uid).catch(() => null)]);
        // A public profile's check-ins are open to everyone signed in
        // (firestore.rules), so a refusal means a block from their side.
        if (stats === 'denied') return done({ unavailable: true });
        return done({ profile, isPrivate, stats, checkins, board: null, soloStreak: null });
      }
      const [stats, checkins, board, streak] = await Promise.all([
        statsP,
        getUserCheckins(uid).catch(() => null),
        getFriendsLeaderboard(period, friendKey ? friendKey.split(',') : [], myUid).catch(() => null),
        getFriendSoloStreak(uid).catch((e) => (e?.code === 'unavailable' ? 'unavailable' : null)),
      ]);
      if (streak === 'unavailable') return done({ unavailable: true });
      done({ profile, isPrivate, stats: stats === 'denied' ? null : stats, checkins, board, soloStreak: streak?.soloStreak || null });
    })();
    return () => {
      cancelled = true;
    };
  }, [myUid, uid, friendsKnown, isFriend, friendKey, period]);

  // Whether you follow them, and whether a friend request is already out.
  const relFor = (r) => (r.uid === uid ? r : { uid, following: null, delta: 0, sent: false });
  const relNow = relFor(rel);
  const patchRel = (fn) => setRel((r) => ({ ...relFor(r), ...fn(relFor(r)) }));
  useEffect(() => {
    if (!myUid || !uid || uid === myUid) return undefined;
    let cancelled = false;
    const patch = (p) => !cancelled && setRel((r) => ({ ...(r.uid === uid ? r : { uid, following: null, delta: 0, sent: false }), ...p }));
    isFollowing(myUid, uid)
      .then((f) => patch({ following: f }))
      // Unknown stays unknown (button disabled): guessing "not following"
      // would let a tap add a follow that already exists to the count.
      .catch(() => {});
    hasPendingRequestTo(myUid, uid)
      .then((sent) => sent && patch({ sent: true }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [myUid, uid]);

  const back = () => goBack(navigate, location, '/profile');
  const name = state.profile?.username ? `@${state.profile.username}` : isFriend ? 'this friend' : 'them';

  const onRemove = async () => {
    if (!(await confirm({ title: `Remove ${name}?`, body: "You'll stop seeing each other's friends-only check-ins. You can send a new friend request later.", confirmLabel: 'Remove friend' }))) return;
    await doRemove();
  };
  // Already confirmed: Try again re-sends it without asking again.
  const doRemove = async () => {
    setBusy(true);
    try {
      await removeFriend(uid);
      await reload().catch(() => {});
      toast.show(`Removed ${name} from your friends.`, { tone: 'info' });
      navigate('/profile', { replace: true });
    } catch (e) {
      setBusy(false);
      toast.show(friendlyError(e, `Couldn't remove ${name}.`), { actionLabel: 'Try again', onAction: doRemove });
    }
  };

  const onBlock = async () => {
    const body = isFriend
      ? ["They won't be able to see your reviews or send you friend requests, and this ends your friendship.", 'You can unblock them from Profile.']
      : ["They won't be able to see your reviews or send you friend requests.", 'You can unblock them from Profile.'];
    if (!(await confirm({ title: `Block ${name}?`, body, confirmLabel: 'Block' }))) return;
    await doBlock();
  };
  const doBlock = async () => {
    setBusy(true);
    try {
      await blockUser(myUid, uid, state.profile?.username || null);
      // A block ends the friendship too; best effort, the block alone already
      // hides them both ways.
      if (isFriend) await removeFriend(uid).catch(() => {});
      await reload().catch(() => {});
      toast.show(`Blocked ${name}.`, { tone: 'info' });
      navigate('/profile', { replace: true });
    } catch (e) {
      setBusy(false);
      toast.show(friendlyError(e, `Couldn't block ${name}.`), { actionLabel: 'Try again', onAction: doBlock });
    }
  };

  // A profile (its name, bio, link or picture) goes to the owner's
  // moderation queue (api/safety.js; docs/moderation.md).
  const [reported, setReported] = useState(false);
  const onReport = async () => {
    if (
      !(await confirm({
        title: `Report ${name}?`,
        body: [
          'Only report a profile whose name, bio, link or picture is offensive, fake or spam. A moderator looks at every report within a day.',
          "They won't be told who reported them. You can see what you've reported in Settings, under Blocked & Reported.",
        ],
        confirmLabel: 'Report',
      }))
    )
      return;
    await doReport();
  };
  const doReport = async () => {
    setReported(true);
    try {
      await reportContent({ kind: 'profile', targetId: uid, reason: 'offensive' });
      logMyReport(myUid, { kind: 'profile', targetId: uid, label: name });
      toast.show(`Reported ${name}. Thanks for telling us.`, { tone: 'info' });
    } catch (e) {
      setReported(false);
      toast.show(friendlyError(e, `Couldn't report ${name}.`), { actionLabel: 'Try again', onAction: doReport });
    }
  };

  // Optimistic, like FollowButton: flips at once, flips back with the
  // server's reason if it refuses.
  const onFollow = async () => {
    if (followBusy || relNow.following == null) return;
    const next = !relNow.following;
    setFollowBusy(true);
    patchRel((r) => ({ following: next, delta: r.delta + (next ? 1 : -1) }));
    try {
      await (next ? followUser(uid) : unfollowUser(uid));
    } catch (e) {
      patchRel((r) => ({ following: !next, delta: r.delta + (next ? -1 : 1) }));
      toast.show(e?.userMessage || (next ? "Couldn't follow." : "Couldn't unfollow."), {
        actionLabel: 'Try again',
        // Only if nothing changed since: it re-sends the same follow or unfollow.
        onAction: () => latestRef.current?.following === !next && latestRef.current.onFollow(),
      });
    } finally {
      setFollowBusy(false);
    }
  };

  // Optimistic, like the friend popup: "Request sent" at once; a refused
  // write flips back and says why.
  const onAddFriend = async () => {
    if (!state.profile || relNow.sent) return;
    patchRel(() => ({ sent: true }));
    try {
      await sendFriendRequest({ uid: myUid, username: myUsername, displayName: user.displayName, email: user.email }, { uid, ...state.profile });
    } catch (e) {
      patchRel(() => ({ sent: false }));
      toast.show(friendlyError(e, `Couldn't send a friend request to ${name}.`), {
        actionLabel: 'Try again',
        onAction: () => latestRef.current?.onAddFriend(),
      });
    }
  };
  latestRef.current = { following: relNow.following, onFollow, onAddFriend };

  const backButton = (
    <button type="button" className="btn btn-ghost btn-block back-sticky" style={{ marginBottom: 24 }} onClick={back}>
      {'\u{2190}'} Back
    </button>
  );

  if (!user) {
    return (
      <div>
        {backButton}
        <p className="screen-subtitle">Sign in on Profile to see your friends.</p>
      </div>
    );
  }
  if (state.unavailable) {
    return (
      <div>
        {backButton}
        <p className="screen-subtitle">This profile isn't available.</p>
      </div>
    );
  }
  if (state.loading) {
    return (
      <div role="status" aria-live="polite">
        {backButton}
        <span className="visually-hidden">Loading their profile…</span>
        <SkeletonCard lines={2} />
        <SkeletonCard lines={3} />
      </div>
    );
  }

  const { profile, isPrivate, stats } = state;
  const standing = friendStanding(state.board, uid);
  const last = lastCheckin(state.checkins);
  const streakDays = soloStreakDays(state.soloStreak);
  const handle = profile.username ? `@${profile.username}` : MISSING;
  const initial = (profile.username || profile.displayName || '?')[0].toUpperCase();
  const landmarks = Array.isArray(state.checkins) ? new Set(state.checkins.filter(isRealCheckin).map((c) => c.landmarkId)).size : null;
  const { following, sent: requestSent } = relNow;
  const followers = Math.max(0, (Number(profile.followerCount) || 0) + relNow.delta);
  const followingCount = Math.max(0, Number(profile.followingCount) || 0);
  // A private profile can't be followed, but one you already follow can be
  // unfollowed.
  const canFollow = profile.public === true || following === true;

  return (
    <div className="friend-profile pfx">
      {backButton}

      {/* 1. Header: picture, names, level */}
      <div className="pfx-hero">
        <span className="pfx-avatar">
          <UserAvatar url={profile.avatarURL || null} initial={initial} />
        </span>
        <h1 className="pfx-name">{profile.displayName || MISSING}</h1>
        <p className="pfx-handle">{handle}</p>
      </div>
      {/* Their level by unique landmarks visited (the Landmarks count below);
          a private profile's check-ins aren't read, so its level is "–". */}
      <RankBar visited={Number.isFinite(landmarks) ? landmarks : NaN} points={Number.isFinite(stats?.totalPoints) ? stats.totalPoints : null} />

      {!isPrivate && (
        <>
          <CountsRow
            label="Their counts"
            items={[
              { id: 'landmarks', label: 'Landmarks', value: countText(landmarks) },
              {
                id: 'checkins',
                label: 'Check-ins',
                value: countText(stats?.checkins),
                hint: isFriend ? `See ${name}'s check-ins` : undefined,
                onClick: isFriend && stats?.checkins ? () => navigate(`/friend/${uid}/checkins`) : undefined,
              },
              { id: 'following', label: 'Following', value: followingCount.toLocaleString() },
              { id: 'followers', label: 'Followers', value: followers.toLocaleString() },
            ]}
          />
          <ProfileBio bio={profile.bio} link={profile.link} homeCity={profile.homeCity} travelPrefs={profile.travelPrefs} />
        </>
      )}

      {/* 2. Follow and Add Friend */}
      <div className="pfx-actions">
        {canFollow ? (
          <button type="button" className={following ? 'pfx-btn' : 'pfx-btn pfx-btn-primary'} disabled={followBusy || following == null} aria-pressed={!!following} onClick={onFollow}>
            {following ? 'Following' : 'Follow'}
          </button>
        ) : (
          <button type="button" className="pfx-btn" disabled>
            Follow
          </button>
        )}
        {isFriend ? (
          <button type="button" className="pfx-btn" disabled>
            Friends
          </button>
        ) : (
          <button type="button" className="pfx-btn" disabled={requestSent} onClick={onAddFriend}>
            {requestSent ? 'Request sent' : 'Add Friend'}
          </button>
        )}
      </div>
      {!canFollow && <p className="pfx-empty">This profile is private, so it can't be followed.</p>}

      {/* Everything below the header is for friends only (owner, 2026-12-08:
          no more for someone who isn't a friend than before). */}
      {isFriend && (
        <div className="card section">
          <Row label="Joined" value={joinedText(profile.createdAt)} />
        </div>
      )}

      {!isFriend && isPrivate && <p className="pfx-empty">{'\u{1F512}'} Private profile</p>}
      {!isFriend ? null : isPrivate ? (
        <div className="card section">
          <p className="screen-subtitle" style={{ margin: 0 }}>
            {'\u{1F512}'} Private profile
          </p>
        </div>
      ) : (
        <>
          {/* Retired check-in badges they reached before the rank cutover show even if never saved. */}
          {SHOW_PROFILE_BADGES && <BadgesGrid own={false} counts={{ landmarks: landmarks || 0, checkins: stats?.checkins || 0, cities: stats?.cities || 0 }} earnedAt={withGrandfathered(profile.badgeEarnedAt || {}, Array.isArray(state.checkins) ? preCutoverCheckinCount(state.checkins) : 0)} />}

          {/* Points, from the leaderboard: their rank among your friends */}
          <div className="card section">
            <Row label={`Points (${PERIOD_LABEL[period]})`} value={standing.points === MISSING ? MISSING : `${standing.points} pts`} />
            <Row label="Rank among your friends" value={standing.rank} />
          </div>

          {/* Counts and the solo streak */}
          <div className="card section">
            <Row label="Check-ins" value={countText(stats?.checkins)} />
            <Row label="Cities" value={countText(stats?.cities)} />
            <Row label="Countries" value={countText(countriesOf(stats?.cityIds))} />
            {streakDays > 0 && <Row label="Solo streak" value={`\u{1F525} ${streakDays} ${streakDays === 1 ? 'day' : 'days'}`} />}
          </div>

          {/* Last check-in, text only */}
          <div className="card section">
            <h3 style={{ marginTop: 0 }}>Last check-in</h3>
            <Row label="Landmark" value={last.name} />
            <Row label="City" value={last.city} />
            <Row label="Date" value={last.date} />
          </div>
        </>
      )}

      {/* 3. Remove friend, Report and Block */}
      <div className="fp-actions">
        {isFriend && (
          <button type="button" className="btn btn-ghost btn-block" disabled={busy} onClick={onRemove}>
            Remove friend
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-block" disabled={busy || reported} onClick={onReport}>
          {reported ? 'Reported ✓' : 'Report'}
        </button>
        <button type="button" className="btn btn-danger btn-block" disabled={busy} onClick={onBlock}>
          Block
        </button>
      </div>
      {confirmNode}
    </div>
  );
}
