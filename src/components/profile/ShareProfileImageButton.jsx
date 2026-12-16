import { useState } from 'react';
import { rankFor } from '../../lib/ranks';
import { referralLink } from '../../lib/referrals';
import { createShareImage } from '../../lib/shareImage';
import ShareImageSheet from '../ShareImageSheet';

// Share image on Profile (item 20, 2026-12-15): your story-format card,
// @username, level and rank (lib/ranks.js, by `landmarks` visited), lifetime
// points and cities, all from your real stats (useBadges). No place photo
// here, so it's the branded gradient card. Waits for the stats and the
// landmark count: a card with no numbers isn't worth sharing.
export default function ShareProfileImageButton({ myUsername, displayName, stats, landmarks = null, className = 'pfx-btn' }) {
  const [open, setOpen] = useState(false);
  const ready = !!stats && !stats.failed && Number.isFinite(landmarks);
  const rank = ready ? rankFor(landmarks) : null;
  const points = ready ? Math.max(0, Number(stats.totalPoints) || 0) : null;
  const name = myUsername ? `@${myUsername}` : displayName || 'Explorer';
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} disabled={!ready}>
        Share image
      </button>
      {open && ready && (
        <ShareImageSheet
          getImage={() =>
            createShareImage({
              variant: 'profile',
              title: name,
              level: rank.level,
              rank: rank.level > 0 ? rank.name : undefined,
              points,
              cities: Number.isFinite(stats.cities) ? stats.cities : undefined,
              date: new Date(),
            })
          }
          share={{
            title: 'Landmark Hunters',
            text: myUsername ? `Find me on Landmark Hunters: @${myUsername}` : 'Find me on Landmark Hunters',
            url: referralLink(myUsername),
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
