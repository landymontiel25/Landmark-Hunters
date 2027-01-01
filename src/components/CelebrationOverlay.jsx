import { useEffect, useRef, useState } from 'react';
import { SHOW_BADGES } from '../lib/featureFlags';
import { useAuth } from '../lib/AuthContext';
import { useBadges } from '../lib/BadgesContext';
import { rankFor, RANKS } from '../lib/ranks';
import ConfettiBurst from './ConfettiBurst';
import { CLOSE_CHECKIN_OVERLAYS_EVENT } from '../lib/closeCheckInOverlays';

// The level is the rank by landmarks visited (lib/ranks.js) since
// 2026-12-16. A new key, so a baseline saved for the old points level
// (lh-last-level-<uid>) can't make the first rank read as a level-up.
const LEVEL_KEY_PREFIX = 'lh-last-rank-';
const AUTO_DISMISS_MS = 3200;

// Global Duolingo-style popup for two moments: earning a new badge (shown
// from BadgesContext's justEarned queue -- one at a time, oldest first) and
// reaching a new rank (detected here by comparing against the last level we've
// shown this account, remembered in localStorage so it survives reloads
// and never repeats for a level already celebrated). Badges take priority;
// once the queue drains, a pending level-up shows on the next render.
export default function CelebrationOverlay() {
  const { user } = useAuth();
  const { stats, landmarksVisited, landmarksLoaded, justEarned, dismissJustEarned } = useBadges();
  const [levelUp, setLevelUp] = useState(null);

  useEffect(() => {
    // Only a finished read counts: an empty check-in map still loading (or
    // one that failed while the stats say there are check-ins) is not a real
    // level 0, and recording it as the baseline would later celebrate the
    // account's actual level as a level-up.
    if (!user || !landmarksLoaded || !stats || stats.failed) return;
    if (landmarksVisited === 0 && stats.checkins > 0) return;
    const key = `${LEVEL_KEY_PREFIX}${user.uid}`;
    const { level } = rankFor(landmarksVisited);
    // Storage can be blocked/full; this effect runs app-wide, so a throw
    // here would crash the whole app. Without storage, skip level-ups.
    try {
      const stored = localStorage.getItem(key);
      if (stored == null || !Number.isFinite(Number(stored))) {
        // First time we've ever seen this account's level -- record a
        // baseline instead of celebrating whatever level they already were
        // (level 0, before the first visit, is a real baseline too).
        localStorage.setItem(key, String(level));
        return;
      }
      if (level > Number(stored)) {
        localStorage.setItem(key, String(level));
        setLevelUp(level);
      }
    } catch {
      /* storage unavailable */
    }
  }, [user, stats, landmarksVisited, landmarksLoaded]);

  // Badges are hidden for now (featureFlags.js): no "Badge Earned" popup.
  const badge = SHOW_BADGES ? justEarned[0] || null : null;

  // A toast's button going to another screen closes the popup first
  // (closeCheckInOverlays.js), so the new screen isn't covered.
  const latest = useRef({});
  latest.current = { justEarned, dismissJustEarned };
  useEffect(() => {
    const close = () => {
      setLevelUp(null);
      // Every badge waiting, not only the one showing.
      const { justEarned: all, dismissJustEarned: dismiss } = latest.current;
      (all || []).forEach((b) => dismiss(b.id));
    };
    window.addEventListener(CLOSE_CHECKIN_OVERLAYS_EVENT, close);
    return () => window.removeEventListener(CLOSE_CHECKIN_OVERLAYS_EVENT, close);
  }, []);

  useEffect(() => {
    if (!badge) return;
    const t = setTimeout(() => dismissJustEarned(badge.id), AUTO_DISMISS_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [badge?.id]);

  useEffect(() => {
    // Not while a badge popup is covering it, or the level-up would expire
    // unseen before the badge queue drains.
    if (!levelUp || badge) return;
    const t = setTimeout(() => setLevelUp(null), AUTO_DISMISS_MS);
    return () => clearTimeout(t);
  }, [levelUp, badge]);

  if (badge) {
    return (
      <div className="modal-backdrop" onClick={() => dismissJustEarned(badge.id)}>
        {/* Keying on the badge id forces a fresh mount per badge, so the
            pop-in and confetti (both one-shot CSS animations) actually
            replay for every badge shown -- reusing the same DOM nodes
            across a queue of several would just leave them frozen at their
            first, already-finished state. */}
        <div className="celebration-enter" key={badge.id}>
          <div className="celebration-float">
            <ConfettiBurst />
            <p className="celebration-eyebrow">{'\u{1F3C5}'} Badge Earned</p>
            <span className="celebration-icon">{badge.icon}</span>
            <p className="celebration-title">{badge.label}</p>
            <p className="celebration-subtitle">{badge.description}</p>
          </div>
        </div>
      </div>
    );
  }

  if (levelUp) {
    const rank = RANKS[levelUp - 1];
    const next = RANKS[levelUp] || null;
    return (
      <div className="modal-backdrop" onClick={() => setLevelUp(null)}>
        <div className="celebration-enter" key={levelUp}>
          <div className="celebration-float">
            <ConfettiBurst />
            <p className="celebration-eyebrow">Level Up</p>
            <span className="celebration-icon">{rank?.icon}</span>
            <p className="celebration-title">
              Level {levelUp} · {rank?.name}
            </p>
            <p className="celebration-subtitle">
              {next ? `Visit ${next.n.toLocaleString()} landmarks to reach ${next.name}.` : 'You reached the top level.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
