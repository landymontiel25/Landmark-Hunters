import { getLandmark } from '../data/regions';

// A place that shows another place's photo (owner, 2026-12-14): a ski run
// shows the photo of the lift that serves it (`photoFrom: '<lift id>'`,
// landmarks.parkcity.ski.js). Only when the run has no stored photo of its
// own. The lift's stored photo, else its Google runtime photo (looked up as
// the lift, with the lift's region/id, so its place ID is used), is shown
// with a caption naming the lift (photoFromSubject), so it never passes for
// a photo of the run.

/** The place whose photo `landmark` shows, or null (it shows its own). */
export function photoFromPlace(landmark) {
  const id = landmark?.photoFrom;
  if (!id || (landmark.images || []).some(Boolean)) return null;
  const region = landmark.region || landmark.regionId;
  const from = region ? getLandmark(region, id) : null;
  // One hop only: a lift never borrows in turn.
  if (!from || from.id === landmark.id || from.photoFrom) return null;
  return from.region || from.regionId ? from : { ...from, region };
}

/** "Thaynes lift" / "First Time Lift": what the borrowed photo shows. */
export function photoFromSubject(from) {
  if (!from?.name) return null;
  return /\blift$/i.test(from.name.trim()) ? from.name.trim() : `${from.name.trim()} lift`;
}
