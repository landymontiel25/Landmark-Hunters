import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { addFavorite, favoriteId, removeFavorite, setFavoriteNote, subscribeFavorites } from './favorites';
import { overlayFavorites } from './favoritesOverlay';

// One live listener on the signed-in user's favorites, shared by every
// bookmark button, the landmark page and the Favorite places screen.
const NONE = {
  favorites: [],
  ready: true,
  signedIn: false,
  isFavorite: () => false,
  isPending: () => false,
  getFavorite: () => null,
  add: async () => {},
  remove: async () => {},
  setNote: async () => {},
};
const FavoritesContext = createContext(NONE);

// Optimistic overlay (principle 9, respond in under 400 ms): a save or
// remove shows at once, everywhere, while the write is on its way. Each
// entry is { on, place, seq, settled }, keyed like the favorite docs.
//  - Pending (not settled): the overlay wins, and isPending() says so, so a
//    button can dim its mark. Never shown as final.
//  - The write lands: the entry drops if the live list already agrees, else
//    it's settled and drops on the list's next update (the server wins).
//  - The write fails: the entry drops, so the place reads exactly as the
//    server has it, and the caller's promise rejects (its toast says so).
// Taps in a row are fine: Firestore sends one client's writes in order, so
// only the newest tap's write (seq) may settle or roll back the entry.
// overlayFavorites (favoritesOverlay.js) builds the list everyone sees.

export function FavoritesProvider({ children }) {
  const { user } = useAuth();
  const uid = user?.uid || null;
  const [favorites, setFavorites] = useState([]);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(() => new Map());
  // The newest write per key, read synchronously when a write finishes.
  const seqRef = useRef(0);
  const latestRef = useRef(new Map());

  useEffect(() => {
    setFavorites([]);
    setPending(new Map());
    latestRef.current = new Map();
    setReady(!uid);
    if (!uid) return undefined;
    return subscribeFavorites(
      uid,
      (rows) => {
        setFavorites(rows);
        setReady(true);
        // A settled entry leaves on the live list's next update, whatever
        // it says (it came after the write landed, and another device may
        // have changed it).
        setPending((cur) => ([...cur.values()].some((p) => p.settled) ? new Map([...cur].filter(([, p]) => !p.settled)) : cur));
      },
      () => setReady(true)
    );
  }, [uid]);

  const byKey = useMemo(() => new Map(favorites.map((f) => [favoriteId(f.region, f.id), f])), [favorites]);

  // For a write that lands later: what the live list says by then.
  const byKeyRef = useRef(byKey);
  useEffect(() => {
    byKeyRef.current = byKey;
  }, [byKey]);

  const write = useCallback(
    (key, on, place, send) => {
      if (!key) return send();
      const seq = ++seqRef.current;
      latestRef.current.set(key, seq);
      setPending((cur) => new Map(cur).set(key, { on, place, seq, settled: false }));
      const isLatest = () => latestRef.current.get(key) === seq;
      const drop = (mutate) =>
        setPending((cur) => {
          const p = cur.get(key);
          if (!p || p.seq !== seq) return cur;
          const next = new Map(cur);
          mutate(next, p);
          return next;
        });
      return send().then(
        () => {
          if (!isLatest()) return;
          latestRef.current.delete(key);
          // Landed. If the live list already shows it, the overlay goes;
          // if not, it stays (settled) until the list's next update, so it
          // can't flicker back in between.
          drop((next, p) => {
            if (byKeyRef.current.has(key) === on) next.delete(key);
            else next.set(key, { ...p, settled: true });
          });
        },
        (e) => {
          // A newer tap on the same place owns the overlay now; its own
          // write decides what shows.
          if (!isLatest()) return;
          latestRef.current.delete(key);
          drop((next) => next.delete(key));
          throw e;
        }
      );
    },
    []
  );

  const add = useCallback(
    (place) => {
      const key = favoriteId(place?.region, place?.id);
      const shown = {
        region: String(place?.region),
        id: String(place?.id),
        name: String(place?.name || ''),
        lat: Number.isFinite(place?.lat) ? place.lat : null,
        lng: Number.isFinite(place?.lng) ? place.lng : null,
        note: String(place?.note || ''),
        savedAt: Date.now(),
      };
      return write(key, true, shown, () => addFavorite(uid, place));
    },
    [uid, write]
  );
  const remove = useCallback(
    (region, id) => write(favoriteId(region, id), false, null, () => removeFavorite(uid, region, id)),
    [uid, write]
  );

  const shownFavorites = useMemo(() => overlayFavorites(favorites, pending), [favorites, pending]);
  const isFavorite = useCallback(
    (region, id) => {
      const key = favoriteId(region, id);
      const p = pending.get(key);
      return p ? p.on : byKey.has(key);
    },
    [pending, byKey]
  );
  const isPending = useCallback((region, id) => {
    const p = pending.get(favoriteId(region, id));
    return !!p && !p.settled;
  }, [pending]);
  const getFavorite = useCallback(
    (region, id) => {
      const key = favoriteId(region, id);
      const p = pending.get(key);
      if (p) return p.on ? byKey.get(key) || p.place : null;
      return byKey.get(key) || null;
    },
    [pending, byKey]
  );

  const value = useMemo(
    () => ({
      favorites: shownFavorites,
      ready,
      signedIn: !!uid,
      isFavorite,
      isPending,
      getFavorite,
      add,
      remove,
      setNote: (region, id, note) => setFavoriteNote(uid, region, id, note),
    }),
    [shownFavorites, ready, uid, isFavorite, isPending, getFavorite, add, remove]
  );
  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export const useFavorites = () => useContext(FavoritesContext);
