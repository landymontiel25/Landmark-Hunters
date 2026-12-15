import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { getUserProfile } from '../lib/friends';
import { followUser, isFollowing, unfollowUser } from '../lib/followsApi';
import { useToast } from '../lib/ToastContext';
import { tasteMatchFor } from '../lib/tasteMatch';
import { getReputation } from '../lib/reputationApi';
import { levelsOf } from '../lib/reputationLabels';
import { success as hapticSuccess } from '../lib/haptics';
import { pulse } from '../lib/pulse';

export const followerLabel = (n) => `${n} ${n === 1 ? 'follower' : 'followers'}`;

// Follow / Following for someone's public profile (Phase 2), with their
// follower count and, when they're one of your taste neighbors, "Taste
// match: High" or "Some" (never a number). Your own profile and a private one show the count with
// no button (a private profile can't be followed, but one you already
// follow can be unfollowed). Pass `profile` when the
// caller already has users/{uid}; otherwise it's loaded here.
export default function FollowButton({ uid, profile: given = null, compact = false, region = null }) {
  const { user } = useAuth();
  const toast = useToast();
  const [profile, setProfile] = useState(given);
  const [following, setFollowing] = useState(null); // null = not known yet
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(null);
  // The latest state and toggle, for the failure toast's Try again.
  const latestRef = useRef(null);
  // The button, for the success pulse once a follow lands.
  const btnRef = useRef(null);
  const isMe = user?.uid === uid;

  useEffect(() => {
    if (given) {
      setProfile(given);
      return;
    }
    let cancelled = false;
    getUserProfile(uid)
      .then((p) => !cancelled && setProfile(p || {}))
      .catch(() => !cancelled && setProfile({}));
    return () => {
      cancelled = true;
    };
  }, [uid, given]);

  // The count is taken from the profile once per person: a reloaded
  // profile object must not undo a follow you just made.
  const countFor = useRef(null);
  useEffect(() => {
    if (!profile || countFor.current === uid) return;
    countFor.current = uid;
    setCount(Math.max(0, Number(profile.followerCount) || 0));
  }, [profile, uid]);

  const myUid = user?.uid || null;
  // Their best discoverer level ("Trusted in Philadelphia"), Phase 4.
  const [level, setLevel] = useState(null);
  useEffect(() => {
    let cancelled = false;
    setLevel(null);
    getReputation(uid).then((r) => !cancelled && setLevel(levelsOf(r)[0]?.label || null));
    return () => {
      cancelled = true;
    };
  }, [uid]);
  // "Taste match: High" or "Some" from your own neighbors, or nothing.
  const [match, setMatch] = useState(null);
  useEffect(() => {
    let cancelled = false;
    setMatch(null);
    tasteMatchFor(myUid, uid, region)
      .then((m) => !cancelled && setMatch(m))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [myUid, uid, region]);
  useEffect(() => {
    if (!myUid || isMe || !uid) return;
    let cancelled = false;
    isFollowing(myUid, uid)
      .then((f) => !cancelled && setFollowing(f))
      // Unknown stays unknown (button disabled): guessing "not following"
      // would let a tap add a follow that already exists to the count.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [myUid, uid, isMe]);

  if (!profile || count == null) return null;
  // A profile that went private after you followed it can still be
  // unfollowed.
  const canFollow = !!user && !isMe && (profile.public === true || following === true);

  // Optimistic: flips right away, flips back with the server's reason if
  // it refuses.
  const toggle = async () => {
    if (busy || following == null) return;
    const next = !following;
    setBusy(true);
    setFollowing(next);
    setCount((c) => Math.max(0, c + (next ? 1 : -1)));
    try {
      await (next ? followUser(uid) : unfollowUser(uid));
      // The server took the follow: one buzz, and "Following" pulses once.
      // The flip itself was optimistic, so a refusal never pulses.
      if (next) {
        hapticSuccess();
        pulse(btnRef.current);
      }
    } catch (e) {
      setFollowing(!next);
      setCount((c) => Math.max(0, c + (next ? -1 : 1)));
      toast?.show?.(e?.userMessage || (next ? "Couldn't follow." : "Couldn't unfollow."), {
        actionLabel: 'Try again',
        // Only if nothing changed since: it re-sends the same follow or unfollow.
        onAction: () => latestRef.current?.following === !next && latestRef.current.toggle(),
      });
    } finally {
      setBusy(false);
    }
  };
  latestRef.current = { following, toggle };

  return (
    <span className="follow-row" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <span className={compact ? 'muted' : 'secondary'} style={{ fontSize: compact ? 12 : 14 }}>
        {followerLabel(count)}
      </span>
      {level && <span style={{ fontSize: compact ? 12 : 13 }}>{level}</span>}
      {match && (
        <span className="taste-match" style={{ fontSize: compact ? 12 : 13, fontWeight: 600 }}>
          Taste match: {match}
        </span>
      )}
      {canFollow && (
        <button
          ref={btnRef}
          type="button"
          className={following ? 'btn btn-ghost btn-tight' : 'btn btn-primary btn-tight'}
          disabled={busy || following == null}
          aria-pressed={!!following}
          onClick={toggle}
        >
          {following ? 'Following' : 'Follow'}
        </button>
      )}
    </span>
  );
}
