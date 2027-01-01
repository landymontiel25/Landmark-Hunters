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

import { createShare, isPrivateStart, shareDocFor, shareLink } from './sharedItinerary';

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

  it('never writes a private place (My Places) into the public copy', () => {
    const d = shareDocFor({
      ownerUid: 'ana',
      title: 'T',
      regionId: 'miami',
      stops: [
        { id: 'south-beach', name: 'South Beach' },
        { id: 'private:pp1', name: 'Our hotel', private: true },
        { id: 'private:pp2', name: 'Secret bar', private: true, external: false },
      ],
    });
    expect(d.stopIds).toEqual(['south-beach']);
    expect(JSON.stringify(d)).not.toMatch(/hotel|Secret|private/i);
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

// Security audit attack 13: a public link never carries your home or where
// you are. Rules need name + lat + lng together, so the whole start goes.
describe('a start at home or where you are is never shared', () => {
  const base = { ownerUid: 'ana', title: 'T', regionId: 'miami', stops: [{ id: 'a', name: 'A' }] };
  const HOME = { homeCoords: { lat: 25.76, lng: -80.19 }, homeAddress: '12 Palm Ave, Miami' };
  const HOTEL = { name: 'Hotel Ocean', lat: 25.78, lng: -80.13 };

  it('drops "Your Current Location" and GPS / home starts', () => {
    expect(shareDocFor({ ...base, start: { name: 'Your Current Location', lat: 25.7, lng: -80.1 } }).start).toBeNull();
    expect(shareDocFor({ ...base, start: { name: 'x', lat: 25.7, lng: -80.1, here: true } }).start).toBeNull();
    expect(shareDocFor({ ...base, start: { ...HOTEL, source: 'gps' } }).start).toBeNull();
    expect(shareDocFor({ ...base, start: { ...HOTEL, source: 'home' } }).start).toBeNull();
  });

  it('drops a start at your saved home (by its point or its address)', () => {
    expect(shareDocFor({ ...base, home: HOME, start: { name: 'My place', lat: 25.7605, lng: -80.1905 } }).start).toBeNull();
    expect(shareDocFor({ ...base, home: HOME, start: { name: ' 12 palm ave,  Miami ', lat: 1, lng: 1 } }).start).toBeNull();
  });

  it('drops a start where you are right now', () => {
    expect(shareDocFor({ ...base, here: { lat: 25.7801, lng: -80.1301 }, start: HOTEL }).start).toBeNull();
  });

  it('keeps a named place away from home and from you', () => {
    expect(shareDocFor({ ...base, home: HOME, here: { lat: 26.1, lng: -80.1 }, start: HOTEL }).start).toEqual(HOTEL);
    expect(isPrivateStart(HOTEL, { home: HOME })).toBe(false);
    expect(isPrivateStart(null)).toBe(false);
  });

  it('createShare writes no start for a home start', async () => {
    await createShare({ ...base, home: HOME, start: { name: 'Home', lat: 25.76, lng: -80.19 } });
    expect(fs.added[0].data.start).toBeNull();
  });
});
