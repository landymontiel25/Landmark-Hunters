import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { badgesForDisplay } from '../../lib/streaks';
import { badgeProgress, earnedDateText, nextTier, progressText } from '../../lib/badgeProgress';

// Every badge in the catalog (lib/streaks.js ALL_BADGES, the rank badges
// first), plus any retired badge this person earned (marked Retired), as a
// tile with a gold progress ring: full and in color once earned, partly filled on the
// way there. Tap one for its sheet: where you are, what it's for, the next
// badge of the same kind. counts: BadgesContext's badgeCounts (or what's
// known for someone else); earnedAt: users/{uid}.badgeEarnedAt.

function BadgeRing({ pct, size = 64, children }) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  return (
    <span className="pfx-badge-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="pfx-ring-track" />
        {pct > 0 && <circle cx={size / 2} cy={size / 2} r={r} className="pfx-ring-fill" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} />}
      </svg>
      <span className="pfx-badge-icon" aria-hidden="true">
        {children}
      </span>
    </span>
  );
}

export function BadgeSheet({ badge, counts, earnedAt, onClose, own = true }) {
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onCloseRef.current();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const { count, earned, pct } = badgeProgress(badge, counts, earnedAt);
  const next = badge.retired ? null : nextTier(badge);
  const when = earnedDateText(earnedAt?.[badge.id]);
  return createPortal(
    <div className="avatar-sheet-backdrop" onClick={onClose}>
      <div className="avatar-sheet pfx-badge-sheet" role="dialog" aria-modal="true" aria-labelledby="pfx-badge-sheet-title" onClick={(e) => e.stopPropagation()}>
        <span className="avatar-sheet-grip" aria-hidden="true" />
        <div className="pfx-badge-sheet-head">
          <BadgeRing pct={pct} size={88}>
            {badge.icon}
          </BadgeRing>
          <h2 id="pfx-badge-sheet-title" className="avatar-sheet-title">
            {badge.label}
          </h2>
          <p className="pfx-badge-sheet-state">
            {earned ? (when ? `Earned ${when}` : 'Earned') : 'Not earned yet'}
            {badge.retired ? ' · Retired' : ''}
          </p>
        </div>
        <dl className="pfx-badge-facts">
          <div>
            <dt>{own ? 'Where you are' : 'Where they are'}</dt>
            <dd>{progressText(badge, count)}</dd>
          </div>
          <div>
            <dt>What it's for</dt>
            <dd>{badge.description}</dd>
          </div>
          <div>
            <dt>Next badge</dt>
            <dd>
              {badge.retired
                ? 'None. This badge is retired: the levels by landmarks visited replaced it, and you keep it.'
                : next
                  ? `${next.label}: ${next.description}`
                  : `${badge.label} is the top ${badge.kind === 'milestone' ? 'one' : 'badge of its kind'}.`}
            </dd>
          </div>
        </dl>
        <button ref={closeRef} type="button" className="btn btn-ghost btn-block" onClick={onClose}>
          Close
        </button>
      </div>
    </div>,
    document.body
  );
}

export default function BadgesGrid({ counts, earnedAt = {}, own = true, title = 'Badges' }) {
  const [openId, setOpenId] = useState(null);
  const all = badgesForDisplay(earnedAt);
  const rows = all.map((b) => ({ badge: b, ...badgeProgress(b, counts, earnedAt) }));
  const earnedCount = rows.filter((r) => r.earned).length;
  const open = openId ? all.find((b) => b.id === openId) : null;
  return (
    <section className="pfx-section" aria-labelledby="pfx-badges-title">
      <div className="pfx-section-head">
        <h2 id="pfx-badges-title" className="pfx-section-title">
          {title}
        </h2>
        <span className="pfx-section-meta">
          {earnedCount} of {all.length} earned
        </span>
      </div>
      <div className="pfx-badges" role="list">
        {rows.map(({ badge, earned, pct, count }) => (
          <button
            key={badge.id}
            type="button"
            role="listitem"
            className={`pfx-badge${earned ? ' is-earned' : ''}`}
            aria-label={`${badge.label}, ${earned ? 'earned' : progressText(badge, count)}${badge.retired ? ', retired' : ''}`}
            onClick={() => setOpenId(badge.id)}
          >
            <BadgeRing pct={pct}>{badge.icon}</BadgeRing>
            <span className="pfx-badge-label">{badge.label}</span>
            {badge.retired && <span className="pfx-badge-retired">Retired</span>}
          </button>
        ))}
      </div>
      {open && <BadgeSheet badge={open} counts={counts} earnedAt={earnedAt} own={own} onClose={() => setOpenId(null)} />}
    </section>
  );
}
