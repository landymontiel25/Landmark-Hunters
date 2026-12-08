import { useNavigate } from 'react-router-dom';
import { SkeletonList } from '../Skeleton';
import { describeCheckin } from './useCheckinRows';

// The Check-ins tab: your visits, newest first, under a heading for each
// month. The first `limit` show here; "See all check-ins" opens the full
// page (/checkins) with search, the grid and comments.
const MONTH = { month: 'long', year: 'numeric' };
const DAY = { month: 'short', day: 'numeric' };

export default function CheckinsLifelog({ rows, failed = false, limit = 20, seeAllTo = '/checkins', emptyText = 'No check-ins yet. Check in at a place and it shows up here.' }) {
  const navigate = useNavigate();
  if (rows == null) return <SkeletonList count={3} label="Loading check-ins" />;
  if (failed) return <p className="pfx-empty">Couldn't load the check-ins. Check your connection and try again.</p>;
  if (rows.length === 0) return <p className="pfx-empty">{emptyText}</p>;
  const shown = rows.slice(0, limit).map(describeCheckin);
  const months = [];
  for (const c of shown) {
    const key = c.date ? c.date.toLocaleDateString(undefined, MONTH) : 'Just now';
    if (months[months.length - 1]?.key !== key) months.push({ key, items: [] });
    months[months.length - 1].items.push(c);
  }
  return (
    <div className="pfx-lifelog">
      {months.map((m) => (
        <div key={m.key} className="pfx-lifelog-month">
          <h3 className="pfx-label">{m.key}</h3>
          <ul className="pfx-lifelog-list">
            {m.items.map((c) => (
              <li key={c.id}>
                <button type="button" className="pfx-lifelog-row" onClick={() => navigate(`/landmarks/${c.regionId}/${c.landmarkId}`)}>
                  <span className="pfx-lifelog-name">{c.name}</span>
                  <span className="pfx-lifelog-meta">{[c.city, c.date ? c.date.toLocaleDateString(undefined, DAY) : ''].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {seeAllTo && (
        <button type="button" className="pfx-btn pfx-btn-block" onClick={() => navigate(seeAllTo, { state: { layout: 'list' } })}>
          See all check-ins
        </button>
      )}
    </div>
  );
}
