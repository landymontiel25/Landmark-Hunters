import { useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { subscribePrivatePlaces } from './privatePlaces';

// Your own private places (My Places), live. Only ever the signed-in
// user's: the subscription is to users/{your uid}/private_places, and the
// rules refuse anyone else's.
export function usePrivatePlaces() {
  const { user } = useAuth();
  const uid = user?.uid || null;
  const [state, setState] = useState({ uid: null, rows: [], ready: false, error: null });
  useEffect(() => {
    if (!uid) return undefined;
    return subscribePrivatePlaces(
      uid,
      (rows) => setState({ uid, rows, ready: true, error: null }),
      (error) => setState((s) => ({ ...s, uid, ready: true, error }))
    );
  }, [uid]);
  // A switch of account never shows the last account's places.
  const mine = state.uid === uid;
  return { uid, places: mine ? state.rows : [], ready: !uid || (mine && state.ready), error: mine ? state.error : null };
}
