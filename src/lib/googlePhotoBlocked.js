import BLOCKED from '../data/googlePhotoBlocked.json';

// Places whose Google runtime photo is never shown (audit 2026-12-31, tasks
// A13/A14): Google's photo for them showed a different place (a trail sign
// of another run, another lift's terminal, a mine), or no photo of the place
// at all, and a ski run has no Google listing of its own, so a name search
// can only find something else. src/data/googlePhotoBlocked.json lists each
// as "<region>/<id>" with the reason. placePhoto.js never asks Google for
// them; a photo a user shared of the place itself still shows. With nothing
// else they show the designed "No photo yet" tile (NoPhotoTile), never a
// neighbour's photo.

/** True when this place's Google photo must never be shown. */
export function googlePhotoBlocked(l) {
  const region = l?.region || l?.regionId;
  if (!region || !l?.id) return false;
  return Object.prototype.hasOwnProperty.call(BLOCKED, `${region}/${l.id}`);
}

export { BLOCKED as GOOGLE_PHOTO_BLOCKED };
