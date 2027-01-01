// The Map's route editor, kept while you look at one of its landmarks
// (owner, 2027-01-01). Tapping a stop in the Edit route list and then View
// landmark leaves the Map, which unmounts it and its unsaved edits with
// it. Saving the route before leaving would write an order the traveler
// hadn't chosen to keep (Cancel could no longer undo it), so the unsaved
// edit is parked here instead and the Map picks it back up on its next
// mount: same stops, same order, still in edit mode, nothing written to
// the itinerary. It comes back ONLY on Back from that landmark: the Map's
// history entry is tagged with the draft's token as it leaves (state
// { routeDraft: token }), and the Map restores it only on a Back (POP) to
// an entry carrying the same token. Any other way onto the Map (the tab
// bar, directions, a place to show, a new route) clears it. One use only,
// and stale after 30 minutes.
const KEY = 'lh-route-edit-draft.v1';
export const ROUTE_DRAFT_MAX_AGE_MS = 30 * 60 * 1000;

export function saveRouteDraft(draft) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...draft, at: Date.now() }));
  } catch {
    /* private mode: the edit is lost, as before */
  }
}

// The parked edit for `token`, once: reading it clears it, whatever it
// held. null when there's none, it's stale, or it's another edit's.
export function readRouteDraft(token, now = Date.now()) {
  let draft = null;
  try {
    draft = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    sessionStorage.removeItem(KEY);
  } catch {
    return null;
  }
  if (!token || draft?.token !== token) return null;
  if (!draft?.tripRoute?.stops?.length || !Array.isArray(draft.routeIds)) return null;
  if (!(now - (draft.at || 0) <= ROUTE_DRAFT_MAX_AGE_MS)) return null;
  return draft;
}

export function clearRouteDraft() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}
