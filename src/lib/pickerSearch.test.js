import { describe, it, expect } from 'vitest';
import { filterPicker, pickerKey } from './pickerSearch';

const OPTIONS = [
  { id: 'a', name: 'Vizcaya Museum & Gardens' },
  { id: 'b', name: 'Pérez Art Museum Miami' },
  { id: 'c', name: "Joe's Stone Crab" },
  { id: 'd', name: 'Bayfront Park' },
  { id: 'e', name: 'Frost Science Museum' },
];
const ids = (list) => list.map((l) => l.id);

describe('pickerKey', () => {
  it('drops accents, case, apostrophes and extra spaces', () => {
    expect(pickerKey('  Pérez   ART ')).toBe('perez art');
    expect(pickerKey("Joe’s")).toBe('joes');
    expect(pickerKey(null)).toBe('');
  });
});

describe('filterPicker', () => {
  it('matches part of a name, in the order given', () => {
    expect(ids(filterPicker(OPTIONS, 'museum'))).toEqual(['a', 'b', 'e']);
    expect(ids(filterPicker(OPTIONS, 'front'))).toEqual(['d']);
  });

  it('ignores accents and case, both ways', () => {
    expect(ids(filterPicker(OPTIONS, 'PEREZ'))).toEqual(['b']);
    expect(ids(filterPicker(OPTIONS, 'pérez art'))).toEqual(['b']);
    expect(ids(filterPicker([{ id: 'x', name: 'Perez Park' }], 'Pérez'))).toEqual(['x']);
    expect(ids(filterPicker(OPTIONS, "joe's"))).toEqual(['c']);
    expect(ids(filterPicker(OPTIONS, 'joes'))).toEqual(['c']);
  });

  it('an empty or blank query gives the options back in their order', () => {
    expect(filterPicker(OPTIONS, '')).toBe(OPTIONS);
    expect(filterPicker(OPTIONS, '   ')).toBe(OPTIONS);
    expect(filterPicker(OPTIONS)).toBe(OPTIONS);
    expect(ids(filterPicker(OPTIONS, ''))).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('no match gives an empty list', () => {
    expect(filterPicker(OPTIONS, 'zzz')).toEqual([]);
    expect(filterPicker([], 'museum')).toEqual([]);
  });

  it('leaves the options and the picks as they were', () => {
    const options = OPTIONS.map((l) => ({ ...l }));
    const before = JSON.stringify(options);
    const picked = ['d', 'a'];
    const shown = filterPicker(options, 'perez');
    expect(ids(shown)).toEqual(['b']);
    expect(JSON.stringify(options)).toBe(before);
    expect(picked).toEqual(['d', 'a']);
    // A pick filtered out of view is still a pick, in the list's order.
    expect(ids(options.filter((l) => picked.includes(l.id)))).toEqual(['a', 'd']);
  });
});
