// What a shared itinerary writes (shared_itineraries, item 8): only the
// shape firestore.rules allows, external places left out, a new doc per share.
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

import { createShare, shareDocFor, shareLink } from './sharedItinerary';

beforeEach(() => {
  fs.added = [];
});

describe('shareDocFor', () => {
  it('keeps the allowed fields only and leaves web-found places out', () => {
    const d = shareDocFor({
      ownerUid: 'ana',
      title: '  Beach   day ',
      regionId: 'miami',
      stops: [
        { id: 'south-beach', name: 'South Beach', notes: 'private', lat: 1 },
        { id: 'web-1', name: 'Cafe', external: true },
        { id: 'wynwood-walls', name: '' },
      ],
      start: { name: 'Hotel', lat: 25.7, lng: -80.1, address: '1 Main St' },
    });
    expect(d).toEqual({
      ownerUid: 'ana',
      title: 'Beach day',
      regionId: 'miami',
      stopIds: ['south-beach', 'wynwood-walls'],
      stopNames: ['South Beach', 'wynwood-walls'],
      start: { name: 'Hotel', lat: 25.7, lng: -80.1 },
    });
  });

  it('caps stops at 50 and has no start without a point', () => {
    const stops = Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, name: `S${i}` }));
    const d = shareDocFor({ ownerUid: 'ana', title: '', regionId: 'miami', stops, start: { name: 'x' } });
    expect(d.stopIds).toHaveLength(50);
    expect(d.title).toBe('Shared trip');
    expect(d.start).toBeNull();
  });
});

describe('createShare', () => {
  it('writes a new doc each time and returns its id', async () => {
    const args = { ownerUid: 'ana', title: 'T', regionId: 'miami', stops: [{ id: 'a', name: 'A' }] };
    expect(await createShare(args)).toBe('share1');
    expect(await createShare(args)).toBe('share2');
    expect(fs.added[0]).toEqual({
      col: 'shared_itineraries',
      data: { ownerUid: 'ana', title: 'T', regionId: 'miami', stopIds: ['a'], stopNames: ['A'], start: null, createdAt: 'SERVER_TS' },
    });
    expect(shareLink('share1')).toBe('https://landmarkhunters.com/i/share1');
  });

  it('refuses without an account or without stops', async () => {
    await expect(createShare({ title: 'T', regionId: 'miami', stops: [{ id: 'a' }] })).rejects.toThrow(/Sign in/);
    await expect(createShare({ ownerUid: 'ana', title: 'T', regionId: 'miami', stops: [] })).rejects.toThrow(/Add a stop/);
    expect(fs.added).toHaveLength(0);
  });
});
