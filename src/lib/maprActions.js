import { ALL_LANDMARKS, getRegion } from '../data/regions';
import { lookupPlace, nearestRegionId, placeId, reverseGeocodePlace } from './placeLookup';
import {
  addGroupMember,
  addGroupPlace,
  createGroupTrip,
  deleteGroupTrip,
  removeGroupPlace,
  renameGroupTrip,
  setGroupLandmarks,
} from './groupTrips';
import { findUserByUsername, isFriend } from './friends';
import { allTripLabels, autoTripName, autoTripNameFor, groupTripName } from './tripNames';
import { friendlyError } from './friendlyError';
import { addPrivatePlaceAtPin } from './privatePlaces';
import { searchPlaces, getPlaceDetails, makeSessionToken } from './places';
import { claimGroupItineraryBonus, claimSoloItineraryBonus, MIN_ITINERARY_STOPS } from './itineraryBonus';
import { celebrateItinerary } from './achievements';

// Mapr can do what a traveler could do by hand with their itineraries: add
// or remove a stop, create, rename, and invite someone. The AI only
// proposes actions (api/plan-ai.js); this runs them as the signed-in user,
// through the same functions and Firestore rules the screens use, so it
// can never do anything the traveler couldn't.
//
// Each result: { ok, text, undo?, link?, needsConfirm? } -- shown under
// Mapr's reply. Mapr never starts a new itinerary on its own: an action
// that would create one stops before changing anything and comes back as
// needsConfirm, and only runs once the traveler taps "Create it" (which
// re-runs it with ctx.allowCreate).

export const ACTION_TYPES = ['add_stop', 'remove_stop', 'create_itinerary', 'rename_itinerary', 'add_member', 'create_landmark_here'];

// Undo handlers for actions Mapr ran this session, keyed by message id +
// index. Module-level so they survive leaving the Mapr tab and coming
// back; not saved to disk, so they're gone after a full reload.
const undoRegistry = new Map();
export function registerUndo(key, fn) {
  undoRegistry.set(key, fn);
}
export function getUndo(key) {
  return undoRegistry.get(key);
}
export function forgetUndo(key) {
  undoRegistry.delete(key);
}

// The stops mentioned earlier in a chat (catalog matches and web finds),
// keyed by message id -- a failed action's Retry button re-resolves "it"/
// exact names against the same conversation, not just what's in this reply.
const conversationStopsRegistry = new Map();
export function registerConversationStops(msgId, stops) {
  conversationStopsRegistry.set(msgId, stops);
}
export function getConversationStops(msgId) {
  return conversationStopsRegistry.get(msgId) || [];
}

// TripContext's state only refreshes on the next render, so several
// actions in one reply track what they've already created/renamed here.
function soloExists(ctx, regionId) {
  return ctx.session.created.has(regionId) || ctx.tripApi.regionsWithItineraries().includes(regionId);
}
function soloName(ctx, regionId) {
  return ctx.session.names[regionId] || ctx.tripApi.itineraryName(regionId);
}
function rename(ctx, regionId, name) {
  ctx.tripApi.renameItinerary(regionId, name);
  ctx.session.names[regionId] = name || autoTripNameFor(regionId);
}

function confirmNew(regionId, stopName, newName) {
  const label = newName ? `"${newName}"` : `${getRegion(regionId)?.name || 'new'}`;
  return { ok: false, needsConfirm: true, text: `Start a new ${label} itinerary with ${stopName}?` };
}

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// "miami/wynwood-walls", or a name from anything Mapr has suggested in
// this conversation (catalog or web), or a catalog landmark by name.
function resolveStop(ref, conversationStops) {
  const text = String(ref || '').trim();
  if (!text) return null;
  if (text.includes('/')) {
    const [regionId, id] = text.split('/');
    const l = ALL_LANDMARKS.find((x) => x.regionId === regionId && x.id === id);
    if (l) return { kind: 'landmark', regionId, id, name: l.name };
  }
  const n = norm(text);
  // norm() of a non-Latin or emoji-only name is '', and every string
  // .includes('') -- so only an exact name counts for those, never a guess.
  const exact = text.toLowerCase();
  const match =
    conversationStops.find((s) => String(s.name || '').trim().toLowerCase() === exact) ||
    (n
      ? conversationStops.find((s) => norm(s.name) === n) ||
        conversationStops.find((s) => norm(s.name) && (norm(s.name).includes(n) || n.includes(norm(s.name))))
      : null);
  if (match) {
    if (!match.external) return { kind: 'landmark', regionId: match.region, id: match.id, name: match.name };
    return { kind: 'place', name: match.name, address: match.address || '', place: match.place || '', url: match.url || '' };
  }
  const l = n ? ALL_LANDMARKS.find((x) => norm(x.name) === n) : null;
  return l ? { kind: 'landmark', regionId: l.regionId, id: l.id, name: l.name } : null;
}

// By id, then by the name the Itinerary shows ("Park City · Dec 16",
// lib/tripNames.js), then by a plain name: a trip's own name, its old
// stored one ("Villanova University Trip") or its city. A plain name two
// trips share ("Park City" for a solo and a group trip) means the solo one.
function findItinerary(ref, ctx) {
  const r = String(ref || '').trim();
  if (!r || r === 'new') return null;
  const groups = ctx.groupTrips || [];
  const soloIds = [...new Set([...ctx.tripApi.regionsWithItineraries(), ...ctx.session.created])];
  // name: the trip as every list shows it, for Mapr's replies.
  const labels = allTripLabels(soloIds, (id) => soloName(ctx, id), groups);
  const asGroup = (g) => ({ kind: 'group', trip: g, name: labels.get(`g:${g.id}`) || groupTripName(g), regionId: g.regionId });
  const asSolo = (id) => ({ kind: 'solo', regionId: id, name: labels.get(`s:${id}`) || soloName(ctx, id) });
  const byIdGroup = groups.find((g) => g.id === r);
  if (byIdGroup) return asGroup(byIdGroup);
  if (soloIds.includes(r)) return asSolo(r);
  const want = norm(r);
  const labelled = [...labels].filter(([, label]) => norm(label) === want).map(([key]) => key);
  if (labelled.length === 1) {
    const [kind, id] = [labelled[0].slice(0, 1), labelled[0].slice(2)];
    if (kind === 's') return asSolo(id);
    const g = groups.find((x) => x.id === id);
    if (g) return asGroup(g);
  }
  const soloId = soloIds.find((id) => norm(soloName(ctx, id)) === want || norm(getRegion(id)?.name) === want);
  if (soloId) return asSolo(soloId);
  const group = groups.find((g) => norm(g.name) === want || norm(groupTripName(g)) === want);
  return group ? asGroup(group) : null;
}

// Throws a plain-language Error (never the raw "No match"/"No coordinates"
// from lookupPlace) so a failed lookup reads as a real answer, not a crash.
async function placeFor(stop, near) {
  const query = [stop.name, stop.address || stop.place].filter(Boolean).join(', ');
  let spot;
  try {
    spot = await lookupPlace(query, near);
  } catch {
    // .userMessage is friendlyError's convention for "this text is already
    // safe to show" (see fetchJson) -- without it, a plain Error's message
    // is treated as raw/technical and replaced with the generic fallback.
    const err = new Error('Place lookup failed');
    err.userMessage = `Couldn't find "${stop.name}" on the map${stop.address ? ` at ${stop.address}` : ''}. It may be closed, or the name might not match what Google has -- try the exact business name.`;
    throw err;
  }
  return {
    id: placeId(stop.name, spot.lat, spot.lng),
    name: stop.name.slice(0, 120),
    address: (stop.address || spot.address || '').slice(0, 160),
    lat: spot.lat,
    lng: spot.lng,
    url: stop.url || '',
  };
}

const soloLink = (regionId) => ({ to: '/itinerary', regionId });
const groupLink = (tripId) => ({ to: `/group/${tripId}` });

async function addStop(action, ctx) {
  const stop = resolveStop(action.stop, ctx.conversationStops);
  if (!stop) return { ok: false, text: `Couldn't tell which place "${action.stop}" is. Try naming it exactly.` };
  let target = findItinerary(action.itinerary, ctx);

  if (target?.kind === 'group') {
    const trip = target.trip;
    if (stop.kind === 'landmark') {
      if (stop.regionId !== trip.regionId) {
        return { ok: false, text: `${stop.name} is in ${getRegion(stop.regionId)?.name}, but ${target.name} is for ${getRegion(trip.regionId)?.name}.` };
      }
      await setGroupLandmarks(trip, [stop.id], true);
      trackGroupAdd(ctx, trip, stop.id);
      return {
        ok: true,
        text: `Added ${stop.name} to ${target.name}.`,
        undo: () => setGroupLandmarks(trip, [stop.id], false),
        link: groupLink(trip.id),
      };
    }
    const place = await placeFor(stop, ctx.coords);
    await addGroupPlace(trip, place);
    return {
      ok: true,
      text: `Added ${stop.name} to ${target.name}.`,
      undo: () => removeGroupPlace({ ...trip, places: [...(trip.places || []), place] }, place.id),
      link: groupLink(trip.id),
    };
  }

  // Solo itinerary (one per city). A web place's city comes from where it
  // actually is, not from what the AI guessed.
  if (stop.kind === 'landmark') {
    const regionId = stop.regionId;
    const existed = soloExists(ctx, regionId);
    if (target?.kind === 'solo' && target.regionId !== regionId) {
      return { ok: false, text: `${stop.name} is in ${getRegion(regionId)?.name}, not ${target.name}. Want it in a ${getRegion(regionId)?.name} itinerary instead?` };
    }
    if (!existed && !ctx.allowCreate) return confirmNew(regionId, stop.name, action.newName);
    ctx.tripApi.addLandmark(stop.id, regionId);
    if (!existed) maprMadeSolo.add(regionId);
    (ctx.session.added[regionId] ||= []).push(stop.id);
    if (!existed && action.newName) rename(ctx, regionId, action.newName);
    const name = soloName(ctx, regionId);
    ctx.session.created.add(regionId);
    return {
      ok: true,
      text: `Added ${stop.name} to ${existed ? 'your' : 'a new'} ${name} itinerary.`,
      undo: () => {
        ctx.tripApi.removeLandmark(stop.id, regionId);
        if (!existed) ctx.tripApi.removeItinerary(regionId);
      },
      link: soloLink(regionId),
    };
  }

  const place = await placeFor(stop, ctx.coords);
  const regionId = target?.kind === 'solo' ? target.regionId : nearestRegionId(place.lat, place.lng);
  if (!regionId) {
    return { ok: false, text: `${stop.name} is outside the cities the app plans trips for, so it can't go on an itinerary yet.` };
  }
  const existed = soloExists(ctx, regionId);
  if (!existed && !ctx.allowCreate) return confirmNew(regionId, stop.name, action.newName);
  ctx.tripApi.addPlace(regionId, place);
  if (!existed && action.newName) rename(ctx, regionId, action.newName);
  const name = soloName(ctx, regionId);
  ctx.session.created.add(regionId);
  return {
    ok: true,
    text: `Added ${stop.name} to ${existed ? 'your' : 'a new'} ${name} itinerary.`,
    undo: () => {
      ctx.tripApi.removePlace(regionId, place.id);
      if (!existed) ctx.tripApi.removeItinerary(regionId);
    },
    link: soloLink(regionId),
  };
}

async function removeStop(action, ctx) {
  const target = findItinerary(action.itinerary, ctx);
  const stop = resolveStop(action.stop, ctx.conversationStops);
  const n = norm(action.stop);
  // A name with nothing left after norm() (empty, emoji, non-Latin) would
  // match every place via .includes('') -- don't guess which one.
  if (!n && !stop) return { ok: false, text: `Couldn't tell which place "${action.stop}" is. Try naming it exactly.` };
  if (target?.kind === 'group') {
    const trip = target.trip;
    if (stop?.kind === 'landmark' && (trip.landmarkIds || []).includes(stop.id)) {
      await setGroupLandmarks(trip, [stop.id], false);
      return { ok: true, text: `Removed ${stop.name} from ${target.name}.`, undo: () => setGroupLandmarks(trip, [stop.id], true), link: groupLink(trip.id) };
    }
    const place = n ? (trip.places || []).find((p) => norm(p.name) === n || norm(p.name).includes(n)) : null;
    if (place) {
      await removeGroupPlace(trip, place.id);
      return { ok: true, text: `Removed ${place.name} from ${target.name}.`, undo: () => addGroupPlace({ ...trip, places: [] }, place), link: groupLink(trip.id) };
    }
    return { ok: false, text: `"${action.stop}" isn't on ${target.name}.` };
  }
  const regionIds = target ? [target.regionId] : ctx.tripApi.regionsWithItineraries();
  for (const regionId of regionIds) {
    if (stop?.kind === 'landmark' && stop.regionId === regionId && ctx.tripApi.getRegionSelection(regionId).includes(stop.id)) {
      ctx.tripApi.removeLandmark(stop.id, regionId);
      return { ok: true, text: `Removed ${stop.name} from your ${ctx.tripApi.itineraryName(regionId)} itinerary.`, undo: () => ctx.tripApi.addLandmark(stop.id, regionId), link: soloLink(regionId) };
    }
    const place = n ? (ctx.trip.placesByRegion?.[regionId] || []).find((p) => norm(p.name) === n || norm(p.name).includes(n)) : null;
    if (place) {
      ctx.tripApi.removePlace(regionId, place.id);
      return { ok: true, text: `Removed ${place.name} from your ${ctx.tripApi.itineraryName(regionId)} itinerary.`, undo: () => ctx.tripApi.addPlace(regionId, place), link: soloLink(regionId) };
    }
  }
  return { ok: false, text: `Couldn't find "${action.stop}" on your itineraries.` };
}

async function createItinerary(action, ctx) {
  const regionId = getRegion(action.city) ? action.city : null;
  // No name given: the city's (lib/tripNames.js).
  const name = String(action.name || '').trim().slice(0, 80) || (regionId && autoTripName(getRegion(regionId)));
  if (!regionId) return { ok: false, text: 'Which city is this itinerary for?' };
  if (action.group) {
    if (!ctx.user) return { ok: false, text: 'Sign in to create a group itinerary.' };
    if (!ctx.allowCreate) return { ok: false, needsConfirm: true, text: `Create the group itinerary ${name}?` };
    const id = await createGroupTrip({ ownerUid: ctx.user.uid, ownerName: ctx.ownerName, name, regionId });
    ctx.onGroupsChanged?.();
    // The new group itinerary's celebration and share card (item 20).
    celebrateItinerary({ kind: 'group', regionId, cityName: getRegion(regionId)?.name || null });
    return { ok: true, text: `Created the group itinerary ${name}.`, undo: () => deleteGroupTrip(id).then(() => ctx.onGroupsChanged?.()), link: groupLink(id) };
  }
  const existed = soloExists(ctx, regionId);
  if (!existed && !ctx.allowCreate) return { ok: false, needsConfirm: true, text: `Create your ${name} itinerary?` };
  const oldName = ctx.trip.itineraryNames?.[regionId];
  rename(ctx, regionId, name);
  ctx.session.created.add(regionId);
  if (!existed) maprMadeSolo.add(regionId);
  if (existed) {
    return {
      ok: true,
      text: `You already had a ${getRegion(regionId).name} itinerary, so I named it ${name}.`,
      undo: () => ctx.tripApi.renameItinerary(regionId, oldName || ''),
      link: soloLink(regionId),
    };
  }
  return { ok: true, text: `Created your ${name} itinerary.`, undo: () => ctx.tripApi.removeItinerary(regionId), link: soloLink(regionId) };
}

async function renameItin(action, ctx) {
  const target = findItinerary(action.itinerary, ctx);
  const name = String(action.name || '').trim().slice(0, 80);
  if (!target || !name) return { ok: false, text: "Couldn't tell which itinerary to rename." };
  if (target.kind === 'group') {
    const old = target.trip.name;
    await renameGroupTrip(target.trip, name);
    ctx.onGroupsChanged?.();
    return { ok: true, text: `Renamed ${target.name} to ${name}.`, undo: () => renameGroupTrip({ ...target.trip, name }, old).then(() => ctx.onGroupsChanged?.()), link: groupLink(target.trip.id) };
  }
  const old = ctx.trip.itineraryNames?.[target.regionId] || '';
  rename(ctx, target.regionId, name);
  return { ok: true, text: `Renamed ${target.name} to ${name}.`, undo: () => ctx.tripApi.renameItinerary(target.regionId, old), link: soloLink(target.regionId) };
}

async function addMember(action, ctx) {
  if (!ctx.user) return { ok: false, text: 'Sign in to add people to an itinerary.' };
  const target = findItinerary(action.itinerary, ctx);
  if (!target) return { ok: false, text: "Couldn't tell which itinerary to add them to." };
  const username = String(action.username || '').trim().replace(/^@/, '').toLowerCase();
  const found = username ? await findUserByUsername(username) : null;
  if (!found?.uid) return { ok: false, text: `No one goes by @${username || '?'}. Check the username.` };
  if (found.uid === ctx.user.uid) return { ok: false, text: "That's you." };
  // Friends only (firestore.rules, security pass attack 7, 2026-12-18).
  if (!(await isFriend(ctx.user.uid, found.uid))) {
    return { ok: false, text: `You can only invite friends. Send @${found.username || username} a friend request first; once they accept, I can add them.` };
  }
  const member = { uid: found.uid, name: found.username || found.displayName || username };
  if (target.kind === 'group') {
    if ((target.trip.memberUids || []).includes(member.uid)) return { ok: true, text: `${member.name} is already on ${target.name}.`, link: groupLink(target.trip.id) };
    if ((target.trip.invitedUids || []).includes(member.uid)) return { ok: true, text: `${member.name} is already invited to ${target.name}.`, link: groupLink(target.trip.id) };
    await addGroupMember(target.trip, member.uid, member.name);
    ctx.onGroupsChanged?.();
    return { ok: true, text: `Invited ${member.name} to ${target.name}. They join when they accept.`, link: groupLink(target.trip.id) };
  }
  // Solo -> group trip with the same name (its own, not the label with a
  // date or number), stops and places.
  const regionId = target.regionId;
  // Its stops, read before the solo itinerary goes (for the share card).
  const picked = ctx.tripApi.getRegionSelection(regionId);
  const id = await createGroupTrip({
    ownerUid: ctx.user.uid,
    ownerName: ctx.ownerName,
    name: soloName(ctx, regionId),
    regionId,
    // Only catalog stops: the saved order can also hold Mapr-found places' ids.
    landmarkIds: ctx.tripApi
      .getRegionSelection(regionId)
      .filter((id) => ALL_LANDMARKS.some((l) => l.regionId === regionId && l.id === id)),
    places: (ctx.trip.placesByRegion?.[regionId] || []).filter((p) => !p?.private),
    initialMembers: [member],
  });
  ctx.tripApi.removeItinerary(regionId);
  ctx.onGroupsChanged?.();
  // Now a group itinerary: its celebration and share card (item 20).
  celebrateItinerary({ kind: 'group', regionId, cityName: getRegion(regionId)?.name || null, stops: ALL_LANDMARKS.filter((l) => l.regionId === regionId && picked.includes(l.id)) });
  return { ok: true, text: `Invited ${member.name}. ${target.name} is now a group trip you can both edit once they accept.`, link: groupLink(id) };
}

// "Make a landmark for where I am" -- identifies the real place at the
// traveler's exact GPS point (or, if they named one, searches for that
// name near them instead -- covers both the original ask and a correction
// like "no, I'm at the visitor center"), then asks them to confirm before
// creating anything, the same needsConfirm/allowCreate pattern as starting
// a new itinerary. Re-resolves on the confirm step too rather than caching
// across the round trip -- simpler, and the traveler hasn't moved in the
// few seconds since.
// Added landmarks are private (owner, 2027-01-01): it is saved to the
// traveler's My Places at that point (addPrivatePlaceAtPin, source 'pin',
// which folds it into a place of theirs with the same name right there),
// never a public custom landmark. No points, no check-in.
async function createLandmarkHere(action, ctx) {
  if (!ctx.user) return { ok: false, text: 'Sign in first — adding a landmark needs an account.' };
  if (!ctx.coords) return { ok: false, text: "I don't have your location yet — turn on location and try again." };

  let resolved;
  const nameOverride = String(action.nameOverride || '').trim();
  if (nameOverride) {
    const token = makeSessionToken();
    const viewbox = {
      minLat: ctx.coords.lat - 0.01,
      maxLat: ctx.coords.lat + 0.01,
      minLng: ctx.coords.lng - 0.01,
      maxLng: ctx.coords.lng + 0.01,
    };
    const [top] = await searchPlaces(nameOverride, { viewbox }, token);
    if (!top) return { ok: false, text: `Couldn't find "${nameOverride}" near you.` };
    const details = await getPlaceDetails(top.placeId, token);
    resolved = { name: details.primary || nameOverride, lat: details.lat, lng: details.lng, address: details.secondary || '' };
  } else {
    const nearby = await reverseGeocodePlace(ctx.coords.lat, ctx.coords.lng);
    if (!nearby?.name) {
      return { ok: false, text: "I can't tell exactly what's at your location -- try naming the place (\"make a landmark for the visitor center here\")." };
    }
    resolved = nearby;
  }

  if (!ctx.allowCreate) {
    return {
      ok: false,
      needsConfirm: true,
      text: `Just to confirm -- you're at ${resolved.name}${resolved.address ? ` (${resolved.address})` : ''}, right?`,
    };
  }

  const id = await addPrivatePlaceAtPin(ctx.user.uid, { name: resolved.name, lat: resolved.lat, lng: resolved.lng, address: resolved.address || '' });
  return {
    ok: true,
    text: `Saved ${resolved.name} to My Places. It's private: only you can see it unless you share it, and it doesn't earn points.`,
    link: { to: `/my-places?place=${encodeURIComponent(id)}` },
  };
}

// The itinerary bonus (lib/itineraryBonus.js, +100 if the server pays it):
// a solo itinerary Mapr made pays once it has 2 or more stops, which can be
// a later message ("make me a Paris itinerary", then "add the Louvre"), so
// the cities Mapr made are remembered for the app session, like the undo
// handlers above. Group trips: a trip that got stops from Mapr is asked
// about after the run (the helper checks a friend joined, age and stops).
const maprMadeSolo = new Set();
function trackGroupAdd(ctx, trip, id) {
  const g = (ctx.session.groupAdded[trip.id] ||= { trip, ids: [] });
  g.ids.push(id);
}
function claimMaprItineraryBonuses(ctx) {
  const uid = ctx.user?.uid;
  if (!uid) return;
  for (const regionId of [...maprMadeSolo]) {
    const ids = [...new Set([...(ctx.tripApi.getRegionSelection?.(regionId) || []), ...(ctx.session.added[regionId] || [])])];
    if (ids.length < MIN_ITINERARY_STOPS) continue;
    maprMadeSolo.delete(regionId);
    claimSoloItineraryBonus({ uid, regionId, stopIds: ids }).catch(() => {});
  }
  for (const { trip, ids } of Object.values(ctx.session.groupAdded)) {
    claimGroupItineraryBonus({ uid, trip, landmarkIds: [...(trip.landmarkIds || []), ...ids] }).catch(() => {});
  }
}
export function resetMaprItineraryBonusForTests() {
  maprMadeSolo.clear();
}

const RUNNERS = {
  add_stop: addStop,
  remove_stop: removeStop,
  create_itinerary: createItinerary,
  rename_itinerary: renameItin,
  add_member: addMember,
  create_landmark_here: createLandmarkHere,
};

export async function runMaprActions(actions, baseCtx) {
  const ctx = { ...baseCtx, session: { created: new Set(), names: {}, added: {}, groupAdded: {} } };
  const results = [];
  for (const action of actions || []) {
    const run = RUNNERS[action?.type];
    if (!run) continue;
    try {
      results.push({ ...(await run(action, ctx)), action });
    } catch (err) {
      // A place lookup throws its own plain-language Error (see placeFor);
      // anything else (a rules rejection, a dropped connection) falls back
      // to a generic one. Either way the failed action itself -- not just
      // the whole message -- can be retried without retyping the request.
      results.push({ ok: false, text: friendlyError(err, "That didn't go through. Try again."), action });
    }
  }
  // In the background: never holds up Mapr's reply.
  try {
    claimMaprItineraryBonuses(ctx);
  } catch {
    /* best effort */
  }
  return results;
}

/** Re-runs exactly one previously-failed action, e.g. from a Retry button. */
export async function retryMaprAction(action, baseCtx, { allowCreate = false } = {}) {
  const [result] = await runMaprActions([action], { ...baseCtx, allowCreate });
  return result;
}

// What Mapr is told about your itineraries, so "add it to my itinerary"
// and "rename my Philly trip" can point at the right one.
export function itinerarySummary(trip, tripApi, groupTrips) {
  // The names as the Itinerary shows them (lib/tripNames.js).
  const labels = allTripLabels(tripApi.regionsWithItineraries(), tripApi.itineraryName, groupTrips || []);
  const solo = tripApi.regionsWithItineraries().map((regionId) => ({
    kind: 'solo',
    ref: regionId,
    name: labels.get(`s:${regionId}`) || tripApi.itineraryName(regionId),
    city: getRegion(regionId)?.name || regionId,
    stops: [
      ...tripApi.getRegionSelection(regionId).map((id) => ALL_LANDMARKS.find((l) => l.regionId === regionId && l.id === id)?.name).filter(Boolean),
      // Never a private place (My Places): its name stays on your phone.
      ...(trip.placesByRegion?.[regionId] || []).filter((p) => !p?.private).map((p) => p.name),
    ].slice(0, 30),
  }));
  const groups = groupTrips.map((g) => ({
    kind: 'group',
    ref: g.id,
    name: labels.get(`g:${g.id}`) || groupTripName(g),
    city: getRegion(g.regionId)?.name || g.regionId,
    members: Object.values(g.memberNames || {}).map((n) => n || 'A traveler').slice(0, 10),
    stops: [
      ...(g.landmarkIds || []).map((id) => ALL_LANDMARKS.find((l) => l.regionId === g.regionId && l.id === id)?.name).filter(Boolean),
      ...(g.places || []).map((p) => p.name),
    ].slice(0, 30),
  }));
  return [...solo, ...groups].slice(0, 20);
}
