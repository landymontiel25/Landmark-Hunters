import { useState } from 'react';
import { RankBar } from '../components/profile/ProfileParts';
import BadgesGrid from '../components/profile/BadgesGrid';
import { RETIRED_BADGES } from '../lib/streaks';
import './Profile.css';

// Test tab "Ranks" (2026-12-16): the real Profile rank card and badge grid
// (ProfileParts RankBar, BadgesGrid, so lib/ranks.js RANKS and lib/streaks.js
// ALL_BADGES, no copy of either) for any number of landmarks visited. The
// switch below shows the grid as it looks for someone who earned the retired
// check-in badges before 2026-12-16. Nothing here is saved.
export default function RanksLab() {
  const [visited, setVisited] = useState(75);
  const [withRetired, setWithRetired] = useState(false);
  const earnedAt = withRetired ? Object.fromEntries(RETIRED_BADGES.map((b) => [b.id, { seconds: 0 }])) : {};
  return (
    <div className="pfx ranks-lab">
      <label className="ranks-lab-field">
        <span>Landmarks visited</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          value={visited}
          onChange={(e) => setVisited(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
        />
      </label>
      <label className="ranks-lab-toggle">
        <input type="checkbox" checked={withRetired} onChange={(e) => setWithRetired(e.target.checked)} />
        <span>Earned the retired check-in badges</span>
      </label>
      <RankBar visited={visited} points={null} />
      <BadgesGrid counts={{ landmarks: visited }} earnedAt={earnedAt} />
    </div>
  );
}
