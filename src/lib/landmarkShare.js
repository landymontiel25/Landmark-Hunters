import { getRegion } from '../data/regions';

// What a place's Share button sends: readable by anyone, app or not. The
// place and its city, a line about it and a Google Maps link to it; the
// button adds its page's link (buildLandmarkLink in deepLinks.js, always the
// public site, so it works from the iPhone app too).
export function landmarkShareText(landmark, regionId) {
  const city = getRegion(regionId)?.name;
  const lines = [`\u{1F4CD} ${landmark.name}${city ? `, ${city}` : ''}`];
  if (landmark.summary) lines.push(landmark.summary);
  if (Number.isFinite(landmark.lat) && Number.isFinite(landmark.lng)) {
    lines.push('', `On the map: https://www.google.com/maps/search/?api=1&query=${landmark.lat},${landmark.lng}`);
  }
  return lines.join('\n');
}
