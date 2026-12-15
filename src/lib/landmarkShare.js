import { ALL_LANDMARKS, getRegion } from '../data/regions';
import { buildLandmarkLink } from './deepLinks';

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

// The place's link (landmarkhunters.com/l/<city>/<id>), or null when its
// city can't be found: then the share goes as text only. The city comes from
// the caller, else the place itself (regionId, region), else the catalog
// when exactly one city has a place with that id.
export function landmarkShareLink(landmark, regionId) {
  const id = landmark?.id;
  const given = [regionId, landmark?.regionId, landmark?.region].find((r) => typeof r === 'string' && r.trim() && r !== 'undefined');
  if (given) return buildLandmarkLink(given, id);
  if (!id) return null;
  const cities = new Set(ALL_LANDMARKS.filter((l) => l.id === id).map((l) => l.regionId));
  return cities.size === 1 ? buildLandmarkLink([...cities][0], id) : null;
}
