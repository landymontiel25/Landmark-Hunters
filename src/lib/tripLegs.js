// A trip on the Map and the Itinerary's map: every stop numbered in visit
// order. Owner, 2027-01-01: a stop's pin is the number only, blue until
// you've checked in there and green after, like every other landmark pin;
// no per-stop colors. The lines between the stops are one blue.
export const ROUTE_LINE_BLUE = '#2b7fff';

// The class a numbered stop pin takes (new-ui-live.css): blue to do, green
// checked in. Added to each map's own pin class (.trip-stop-pin on the Map,
// .route-map-num on the Itinerary and the planner).
export const stopPinState = (checkedIn) => (checkedIn ? 'stop-num-done' : 'stop-num-todo');

// Straight lines between the stops still ahead after the current one:
// dest -> queue[0] -> queue[1] ... Each carries the number of the stop it
// leads to. `firstNo` is the current stop's number.
export function laterLegs(dest, queue = [], firstNo = 1) {
  const legs = [];
  let from = dest;
  queue.forEach((to, i) => {
    const n = to.n ?? firstNo + i + 1;
    legs.push({ n, color: ROUTE_LINE_BLUE, positions: [[from.lat, from.lng], [to.lat, to.lng]] });
    from = to;
  });
  return legs;
}
