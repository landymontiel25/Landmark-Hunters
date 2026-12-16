import { describe, it, expect } from 'vitest';
import { photoLookupRows } from './photoPageAhead';

const rows = Array.from({ length: 152 }, (_, i) => ({ id: `p${i}`, name: `Place ${i}` }));
const ids = (list) => list.map((l) => l.id);

// 2026-12-15: the list asks for the photos of the screen you see first, then
// the page or two ahead of where you are, never all 152 places at once.
describe('photoLookupRows (page-ahead)', () => {
  it('starts with the first visible screen, then the rest of the page, then two pages ahead', () => {
    const out = photoLookupRows(rows, { page: 0, pageSize: 25, pagesAhead: 2 });
    expect(ids(out.slice(0, 6))).toEqual(['p0', 'p1', 'p2', 'p3', 'p4', 'p5']);
    expect(out).toHaveLength(75);
    expect(ids(out).at(-1)).toBe('p74');
  });

  it('follows the page you are on and never asks behind it', () => {
    const out = photoLookupRows(rows, { page: 3, pageSize: 25, pagesAhead: 2 });
    expect(out[0].id).toBe('p75');
    expect(ids(out)).not.toContain('p74');
    expect(ids(out).at(-1)).toBe('p149');
  });

  it('never hands over the whole list', () => {
    expect(photoLookupRows(rows, { page: 0, pageSize: 25, pagesAhead: 2 }).length).toBeLessThan(rows.length);
  });

  it('skips rows that are not places', () => {
    const mixed = [{ id: 'a', name: 'A' }, { divider: true }, null, { id: 'b', name: 'B' }];
    expect(ids(photoLookupRows(mixed, { page: 0, pageSize: 25, pagesAhead: 0 }))).toEqual(['a', 'b']);
  });
});
