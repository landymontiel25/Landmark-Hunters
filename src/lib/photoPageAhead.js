// Which places the Landmarks list hands to the photo lookup
// (prefetchPlacePhotos), in order (2026-12-15): the page on screen first,
// its first screen of cards at the top, then `pagesAhead` pages after it.
// Never the places behind the page you're on, and never the whole list at
// once: each Google lookup costs money and counts against the daily caps,
// and a card beyond these still asks for its own photo when it renders.
// isPlace leaves out rows that aren't places (dividers, the "more" tab).
export function photoLookupRows(rows, { page = 0, pageSize, pagesAhead = 2, isPlace = (l) => !!(l && l.id && l.name) } = {}) {
  const start = Math.max(0, page) * pageSize;
  return (rows || []).slice(start, start + (pagesAhead + 1) * pageSize).filter(isPlace);
}
