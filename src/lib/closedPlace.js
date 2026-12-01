// A place closed for good (landmark data: permanentlyClosed: true, with the
// URL that reports it in closedSource). Cards and the landmark page label it
// CLOSED, and Mapr never suggests it (maprRank/surfaces.js rankPlaces).
export const isPermanentlyClosed = (l) => !!l && l.permanentlyClosed === true;

// A place closed for part of every year (landmark data: seasonalClosure
// { fromMonth, toMonth }, 1-12, inclusive, wrapping the new year, e.g.
// Guardsman Pass, November through May). Mapr never suggests it in those
// months, on any surface (rankPlaces, the Map sheet, Mapr chat).
export function isClosedForSeason(l, date = new Date()) {
  const s = l?.seasonalClosure;
  if (!s || !Number.isInteger(s.fromMonth) || !Number.isInteger(s.toMonth)) return false;
  const m = new Date(date).getMonth() + 1;
  return s.fromMonth <= s.toMonth ? m >= s.fromMonth && m <= s.toMonth : m >= s.fromMonth || m <= s.toMonth;
}
