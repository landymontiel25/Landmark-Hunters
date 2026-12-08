import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getUserProfile } from '../../lib/friends';
import UserAvatar from '../UserAvatar';

// A row of your friends' pictures at the bottom of Profile. Tap one for
// their profile; "See all" (onSeeAll) opens the Friends screen with invite
// and requests.
const SHOWN = 8;

export default function FriendsStrip({ friendUids, onSeeAll }) {
  const navigate = useNavigate();
  const ids = [...(friendUids || [])].sort().slice(0, SHOWN);
  const key = ids.join(',');
  const [people, setPeople] = useState({ key: null, list: [] });
  useEffect(() => {
    if (!key) return undefined;
    let cancelled = false;
    Promise.all(key.split(',').map((uid) => getUserProfile(uid).then((p) => (p ? { uid, ...p } : null)).catch(() => null))).then(
      (list) => !cancelled && setPeople({ key, list: list.filter(Boolean) })
    );
    return () => {
      cancelled = true;
    };
  }, [key]);
  const total = friendUids?.size || 0;
  const list = people.key === key ? people.list : [];
  return (
    <section className="pfx-section" aria-labelledby="pfx-friends-title">
      <div className="pfx-section-head">
        <h2 id="pfx-friends-title" className="pfx-section-title">
          Friends{total ? ` (${total.toLocaleString()})` : ''}
        </h2>
        <button type="button" className="pfx-link" onClick={onSeeAll}>
          {total ? 'See all' : 'Add friends'}
        </button>
      </div>
      {total === 0 ? (
        <p className="pfx-empty">Add friends by their username to see their check-ins and plan together.</p>
      ) : (
        <ul className="pfx-friends">
          {list.map((p) => {
            const name = p.username || p.displayName || 'friend';
            return (
              <li key={p.uid}>
                <button type="button" className="pfx-friend" aria-label={`Open @${name}'s profile`} onClick={() => navigate(`/friend/${p.uid}`)}>
                  <UserAvatar url={p.avatarURL || null} initial={name[0].toUpperCase()} className="pfx-friend-avatar" />
                  <span className="pfx-friend-name">@{name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
