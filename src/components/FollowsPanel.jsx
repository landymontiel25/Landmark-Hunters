import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { getUserProfile } from '../lib/friends';
import { listMyFollowers, listMyFollowing } from '../lib/followsApi';
import FollowButton, { followerLabel } from './FollowButton';

// Your follows (Phase 2): your follower and following counts (kept by the
// server) and a list of people, each with Follow / Following. mode picks the
// list: 'following' (the people you follow, the default) or 'followers'
// (the people who follow you), Profile's two counts (owner, 2026-12-08).
// Tapping a name opens their profile.
export default function FollowsPanel({ mode = 'following' }) {
  const { user } = useAuth();
  const { myProfile } = useFriends();
  const navigate = useNavigate();
  // Kept with the list it's for, so switching lists never shows the other one.
  const [loaded, setLoaded] = useState({ mode: null, people: null, failed: false });

  const myUid = user?.uid || null;
  useEffect(() => {
    if (!myUid) return;
    let cancelled = false;
    (mode === 'followers' ? listMyFollowers : listMyFollowing)(myUid)
      .then((rows) => Promise.all(rows.map(async (r) => ({ ...r, profile: await getUserProfile(r.uid).catch(() => null) }))))
      .then((rows) => !cancelled && setLoaded({ mode, people: rows.filter((r) => r.profile), failed: false }))
      .catch(() => !cancelled && setLoaded({ mode, people: null, failed: true }));
    return () => {
      cancelled = true;
    };
  }, [myUid, mode]);

  if (!user) return null;
  const people = loaded.mode === mode ? loaded.people : null;
  const failed = loaded.mode === mode && loaded.failed;
  const followers = Math.max(0, Number(myProfile?.followerCount) || 0);
  const following = Math.max(0, Number(myProfile?.followingCount) || 0);
  const isFollowers = mode === 'followers';
  return (
    <div className="card section">
      <h3 style={{ marginTop: 0 }}>{'\u{1F465}'} {isFollowers ? 'Followers' : 'Following'}</h3>
      <p className="secondary" style={{ margin: '0 0 8px' }}>
        {followerLabel(followers)} · {following} following
      </p>
      {myProfile && myProfile.public !== true && (
        <p className="muted" style={{ fontSize: 13, margin: '0 0 8px' }}>
          Your profile is private, so nobody can follow you. Make it public in Settings to let people follow your tips.
        </p>
      )}
      {failed && <p className="muted" style={{ fontSize: 13 }}>{isFollowers ? "Couldn't load who follows you." : "Couldn't load who you follow."}</p>}
      {people?.length === 0 && (
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>
          {isFollowers ? 'Nobody follows you yet. People can follow you from your tips once your profile is public.' : 'Follow people from their tips or their name on a leaderboard.'}
        </p>
      )}
      {people?.length > 0 && (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {people.map((p) => (
            <li key={p.uid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '6px 0', minHeight: 44 }}>
              <button type="button" className="btn btn-ghost btn-tight" style={{ minHeight: 44 }} onClick={() => navigate(`/friend/${p.uid}`)}>
                @{p.profile.username || p.profile.displayName || 'explorer'}
              </button>
              <FollowButton uid={p.uid} profile={p.profile} compact />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
