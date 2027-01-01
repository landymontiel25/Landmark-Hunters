// Which icon a place's "No photo yet" tile draws (NoPhotoTile.jsx): a
// lift cabin for a lift, a slope for a run, a pin for anything else. Park
// City's ski places keep their kind in parkCityGroup and in their lift or
// skiRun details.

/** 'lift', 'run' or 'place'. */
export function noPhotoKind(landmark) {
  const group = landmark?.parkCityGroup || landmark?.group;
  if (landmark?.lift || group === 'Lift') return 'lift';
  if (landmark?.skiRun || group === 'Run') return 'run';
  return 'place';
}
