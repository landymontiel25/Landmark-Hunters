import { describe, it, expect, vi } from 'vitest';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './fakeDb.testutil.js';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./push.js', () => ({ sendPushToUser: vi.fn(async () => ({ sent: 1, reason: 'ok' })) }));
const { runCityArrivals } = await import('./cityArrivals.js');
const { CITY_ARRIVED_MESSAGE } = await import('../../src/lib/cityRequests.js');

const MESSAGE = "Good news, your city has been added to Landmark Hunters! Let's plan your first day and find hidden gems!";
const NOW = Date.parse('2026-12-07T08:00:00Z');
const austin = { id: 'austin', name: 'Austin', city: 'Austin', state: 'Texas', country: 'USA', tagline: 'Live music & breakfast tacos', landmarks: [] };
const paris = { id: 'paris', name: 'Paris', city: 'Paris', country: 'France', tagline: 'Cafés', landmarks: [] };
const notices = (db) => Object.entries(db.docs).filter(([p]) => p.startsWith('notifications/')).map(([, d]) => d);

describe('runCityArrivals', () => {
  it('a match sends exactly once, with the exact words, and marks the request', async () => {
    expect(CITY_ARRIVED_MESSAGE).toBe(MESSAGE);
    const db = fakeDb({ 'city_requests/u1': { uid: 'u1', cityKey: 'austin-us', cityLabel: 'Austin, Texas', country: 'United States' } });
    const push = vi.fn(async () => ({ sent: 1, reason: 'ok' }));
    expect(await runCityArrivals(db, { nowMs: NOW, regions: [paris, austin], push })).toEqual({ open: 1, matched: 1, notified: 1, pushed: 1 });
    expect(notices(db)).toEqual([{ uid: 'u1', type: 'city_arrived', message: MESSAGE, read: false, createdAt: expect.anything(), createdAtMs: NOW, region: 'austin' }]);
    expect(push).toHaveBeenCalledOnce();
    expect(push).toHaveBeenCalledWith('u1', { title: 'Landmark Hunters', body: MESSAGE, data: { type: 'city_arrived', region: 'austin' }, pref: 'cityArrived' });
    expect(db.docs['city_requests/u1']).toMatchObject({ notifiedAtMs: NOW, region: 'austin' });
    expect(db.docs['city_requests/u1'].notifiedAt).toBeDefined();
    // The next night: nothing again.
    expect(await runCityArrivals(db, { nowMs: NOW + 86400000, regions: [paris, austin], push })).toEqual({ open: 0, matched: 0, notified: 0, pushed: 0 });
    expect(push).toHaveBeenCalledOnce();
    expect(notices(db)).toHaveLength(1);
  });

  it("matches with the shared matcher against today's regions by default", async () => {
    const db = fakeDb({
      'city_requests/u1': { uid: 'u1', cityKey: 'coral-gables-us', cityLabel: 'Coral Gables, Florida' },
      'city_requests/u2': { uid: 'u2', cityKey: 'rome-it', cityLabel: 'Rome' },
    });
    const push = vi.fn(async () => ({ sent: 1 }));
    expect(await runCityArrivals(db, { nowMs: NOW, push })).toEqual({ open: 2, matched: 1, notified: 1, pushed: 1 });
    expect(notices(db)).toEqual([expect.objectContaining({ uid: 'u1', region: 'miami' })]);
  });

  it('tells the doc id, never a uid field inside the request', async () => {
    const db = fakeDb({ 'city_requests/u1': { uid: 'someone-else', cityKey: 'austin-us', cityLabel: 'Austin' } });
    const push = vi.fn(async () => ({ sent: 1 }));
    await runCityArrivals(db, { nowMs: NOW, regions: [austin], push });
    expect(notices(db)).toEqual([expect.objectContaining({ uid: 'u1' })]);
    expect(push).toHaveBeenCalledWith('u1', expect.anything());
  });

  it('no match sends nothing and leaves the request open', async () => {
    const db = fakeDb({ 'city_requests/u1': { uid: 'u1', cityKey: 'boise-us', cityLabel: 'Boise, Idaho' } });
    const push = vi.fn();
    expect(await runCityArrivals(db, { nowMs: NOW, regions: [paris, austin], push })).toEqual({ open: 1, matched: 0, notified: 0, pushed: 0 });
    expect(push).not.toHaveBeenCalled();
    expect(notices(db)).toEqual([]);
    expect(db.docs['city_requests/u1'].notifiedAt).toBeUndefined();
  });

  it('skips a request that was already told', async () => {
    const db = fakeDb({ 'city_requests/u1': { uid: 'u1', cityKey: 'austin-us', cityLabel: 'Austin', notifiedAt: { _ts: 1 }, notifiedAtMs: 1 } });
    const push = vi.fn();
    expect(await runCityArrivals(db, { nowMs: NOW, regions: [austin], push })).toEqual({ open: 0, matched: 0, notified: 0, pushed: 0 });
    expect(push).not.toHaveBeenCalled();
    expect(notices(db)).toEqual([]);
  });

  it('a push that fails or is off still leaves the inbox row and the mark', async () => {
    const db = fakeDb({
      'city_requests/u1': { uid: 'u1', cityKey: 'austin-us', cityLabel: 'Austin' },
      'city_requests/u2': { uid: 'u2', cityKey: 'austin-us', cityLabel: 'Austin' },
    });
    const push = vi.fn().mockRejectedValueOnce(new Error('fcm down')).mockResolvedValueOnce({ sent: 0, reason: 'disabled' });
    expect(await runCityArrivals(db, { nowMs: NOW, regions: [austin], push })).toEqual({ open: 2, matched: 2, notified: 2, pushed: 0 });
    expect(notices(db).map((n) => n.uid).sort()).toEqual(['u1', 'u2']);
    expect(db.docs['city_requests/u1'].notifiedAtMs).toBe(NOW);
    expect(db.docs['city_requests/u2'].notifiedAtMs).toBe(NOW);
  });

  it('sends nothing when the request changed or was told between the read and the write', async () => {
    const db = fakeDb({ 'city_requests/u1': { uid: 'u1', cityKey: 'austin-us', cityLabel: 'Austin' } });
    const runTransaction = db.runTransaction;
    db.runTransaction = async (fn) => {
      db.docs['city_requests/u1'] = { ...db.docs['city_requests/u1'], notifiedAt: { _ts: 1 } }; // another run got there first
      return runTransaction(fn);
    };
    const push = vi.fn();
    expect(await runCityArrivals(db, { nowMs: NOW, regions: [austin], push })).toMatchObject({ matched: 1, notified: 0 });
    expect(push).not.toHaveBeenCalled();
    expect(notices(db)).toEqual([]);
  });
});
