// A stop marked private (private: true) never goes out in a shared trip
// link (shared_itineraries): it's stripped before the doc is written.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const fs = vi.hoisted(() => ({ added: [] }));
vi.mock('./firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => ({ name }),
  doc: () => ({}),
  getDoc: vi.fn(),
  serverTimestamp: () => 'SERVER_TS',
  addDoc: vi.fn(async (col, data) => {
    fs.added.push({ col: col.name, data });
    return { id: `share${fs.added.length}` };
  }),
}));

import { createShare, publicStops, shareDocFor } from './sharedItinerary';

beforeEach(() => {
  fs.added = [];
});

const stops = [
  { id: 'vizcaya', name: 'Vizcaya' },
  { id: 'my-aunts-house', name: "My aunt's house", private: true },
  { id: 'wynwood-walls', name: 'Wynwood Walls', private: false },
  { id: 'secret-spot', name: 'Secret spot', private: true },
];

describe('private stops in a shared trip', () => {
  it('publicStops keeps every stop but one with private === true', () => {
    expect(publicStops(stops).map((s) => s.id)).toEqual(['vizcaya', 'wynwood-walls']);
    // Only true counts: a truthy string or 1 is not the private flag.
    expect(publicStops([{ id: 'a', private: 'yes' }, { id: 'b', private: 1 }]).map((s) => s.id)).toEqual(['a', 'b']);
    expect(publicStops(null)).toEqual([]);
  });

  it('the shared doc holds no private stop id or name', () => {
    const d = shareDocFor({ ownerUid: 'me', title: 'Miami', regionId: 'miami', stops });
    expect(d.stopIds).toEqual(['vizcaya', 'wynwood-walls']);
    expect(d.stopNames).toEqual(['Vizcaya', 'Wynwood Walls']);
    expect(JSON.stringify(d)).not.toMatch(/aunt|secret/i);
  });

  it('createShare writes only the public stops', async () => {
    await createShare({ ownerUid: 'me', title: 'Miami', regionId: 'miami', stops });
    expect(fs.added).toHaveLength(1);
    expect(fs.added[0].col).toBe('shared_itineraries');
    expect(fs.added[0].data.stopIds).toEqual(['vizcaya', 'wynwood-walls']);
  });

  it('a trip of only private stops has nothing to share', async () => {
    await expect(createShare({ ownerUid: 'me', title: 'Miami', regionId: 'miami', stops: stops.filter((s) => s.private) })).rejects.toThrow(/Add a stop/);
    expect(fs.added).toHaveLength(0);
  });
});
