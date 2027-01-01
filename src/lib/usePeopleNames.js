import { useEffect, useState } from 'react';
import { getUserProfile } from './friends';

// @username (or the name they go by) for each uid, looked up once each:
// who a place is shared with, who shared one with you. Unknown stays out
// (the caller says "someone").
export function usePeopleNames(uids) {
  const [names, setNames] = useState({});
  const key = [...new Set((uids || []).filter(Boolean))].sort().join(',');
  useEffect(() => {
    let live = true;
    const missing = key ? key.split(',').filter((u) => !(u in names)) : [];
    if (!missing.length) return undefined;
    Promise.all(
      missing.map((u) =>
        Promise.resolve()
          .then(() => getUserProfile(u))
          .then((p) => [u, { username: p?.username || '', label: p?.username ? `@${p.username}` : p?.displayName || '' }])
          .catch(() => [u, { username: '', label: '' }])
      )
    ).then((pairs) => live && setNames((cur) => ({ ...cur, ...Object.fromEntries(pairs) })));
    return () => {
      live = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return names;
}
