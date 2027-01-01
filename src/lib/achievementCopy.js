// The words for sharing an achievement (item 20, owner 2026-12-18): the
// celebration after a check-in or a new itinerary, the share card drawn for
// it (achievementCard.js) and the text that rides along in the share sheet.
// No em or en dashes; contractions, as the app talks everywhere.

export const SHARE_TITLE = 'Landmark Hunters';

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const count = (n) => Math.round(n).toLocaleString('en-US');

/** "a Park City itinerary", "an Abacos itinerary", or "an itinerary" with no city. */
export function itineraryPhrase(city) {
  const name = String(city || '').trim();
  if (!name) return 'an itinerary';
  return `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name} itinerary`;
}

const kindOf = (kind) => (kind === 'group' ? 'group' : kind === 'checkin' ? 'checkin' : 'solo');

export const ACHIEVEMENT_COPY = {
  label: 'Congratulations',
  share: 'Share',
  sharing: 'Opening share sheet…',
  making: 'Making your image…',
  notNow: 'Not now',
  done: 'Done',
  downloadApp: 'Download the App',
  totalLoading: 'Total: adding it up…',
  imageFailed: "The image didn't load. Share sends the text and link.",
  previewAlt: "The image you're about to share",
};

/** The celebration's headline. */
export function celebrationHeadline(kind, { place, city } = {}) {
  const k = kindOf(kind);
  if (k === 'checkin') return place ? `You checked in at ${place}` : 'You checked in';
  return `You ${k === 'group' ? 'added' : 'made'} ${itineraryPhrase(city)}`;
}

/** The line under it. */
export function celebrationSub(kind) {
  const k = kindOf(kind);
  if (k === 'checkin') return 'Your picture is ready to share.';
  if (k === 'group') return 'Share it with the people you want to add.';
  return 'Share it and make it a duo itinerary.';
}

/** "+100 points", or null when nothing was paid (or it is not known yet). */
export function pointsLabel(points) {
  return isNum(points) && points > 0 ? `+${count(points)} points` : null;
}

/** "Total: 1,250 points", or null without a number from the server. */
export function totalLabel(total) {
  return isNum(total) && total >= 0 ? `Total: ${count(total)} points` : null;
}

/**
 * The card's points line: "+100 points · 1,250 total", "+100 points",
 * "1,250 points total", or null. `points` null means not known: no line
 * at all for an itinerary (the bonus is the server's to tell).
 */
export function cardPointsLine({ points, total, needsPoints = false } = {}) {
  const paid = isNum(points) && points > 0;
  const hasTotal = isNum(total) && total >= 0;
  if (needsPoints && !isNum(points)) return null;
  if (paid && hasTotal) return `+${count(points)} points · ${count(total)} total`;
  if (paid) return `+${count(points)} points`;
  if (hasTotal) return `${count(total)} points total`;
  return null;
}

/** The small label over the card's title. */
export function cardKicker(kind) {
  const k = kindOf(kind);
  if (k === 'checkin') return 'Checked in at';
  return k === 'group' ? 'Group itinerary' : 'New itinerary';
}

/** The card's big title for an itinerary. */
export function itineraryCardTitle(kind, city) {
  return `I ${kindOf(kind) === 'group' ? 'added' : 'made'} ${itineraryPhrase(city)} on Landmark Hunters`;
}

/** The card's invite line for an itinerary. */
export function itineraryCardInvite(kind) {
  return kindOf(kind) === 'group' ? 'I want to add you.' : 'Join me and we can make it a duo itinerary.';
}

/** "5 stops", or null. */
export function stopsLine(stops) {
  return isNum(stops) && stops > 0 ? `${count(stops)} ${stops === 1 ? 'stop' : 'stops'}` : null;
}

/** The text that goes with the image in the share sheet (the link rides along separately). */
export function shareText(kind, { place, city } = {}) {
  const k = kindOf(kind);
  if (k === 'checkin') return place ? `I just checked in at ${place} on Landmark Hunters.` : 'I just checked in on Landmark Hunters.';
  if (k === 'group') return `I added ${itineraryPhrase(city)} on Landmark Hunters and I want to add you.`;
  return `I just made ${itineraryPhrase(city)} on Landmark Hunters. Join me and we can make it a duo itinerary.`;
}
