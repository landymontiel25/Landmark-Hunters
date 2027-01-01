// A reused picture never blocks a verified check-in (owner, 2026-12-31): the
// check-in photo is mainly a memory, and geolocation is what matters. Here a
// Park City Mountain Resort, Mountain Village selfie (resort, lift, snow, a
// building behind the people) that another account already used at another
// place syncs with an offline check-in.
import { describe, it, expect, vi } from 'vitest';
import { fakeDb } from './_lib/fakeDb.testutil.js';

vi.mock('firebase-admin/firestore', async () => {
  const m = await import('./_lib/fakeDb.testutil.js');
  return { FieldValue: m.fakeFieldValue, FieldPath: m.fakeFieldPath, Timestamp: { fromMillis: (ms) => ({ toMillis: () => ms }) } };
});
vi.mock('./_lib/loadPlace.js', async () => {
  const { getLandmark } = await import('../src/data/regions.js');
  return { loadPlace: async () => ({ ...getLandmark('park-city', 'park-city-mountain-village'), regionId: 'park-city' }) };
});
const { syncOfflineCheckin } = await import('./offline-checkin.js');
const { getLandmark } = await import('../src/data/regions.js');
const { CHECKIN_RADIUS_ON } = await import('../src/lib/maprConstants.js');

const LM = 'park-city-mountain-village';
const place = getLandmark('park-city', LM);
const SELFIE = `https://firebasestorage.googleapis.com/v0/b/landmark-hunters-284ab.firebasestorage.app/o/checkin_photos%2F${LM}%2Fu1_selfie.jpg?alt=media`;
const capturedAtMs = Date.UTC(2026, 11, 31, 18, 0);
const at = (metersNorth) => ({ lat: place.lat + metersNorth / 111320, lng: place.lng, accuracy: 10, timestamp: capturedAtMs });
const body = (fix, clientId = 'pcmvselfie1') => ({ clientId, region: 'park-city', landmarkId: LM, fix, capturedAtMs, photoURL: SELFIE });
// What the photo check would say about this selfie when asked: a duplicate.
const duplicate = () => vi.fn(async () => ({ ok: false, why: 'duplicate-photo' }));
const opts = (photoCheck, extra = {}) => ({ nowMs: capturedAtMs + 60_000, pro: async () => false, photoCheck, pay: async () => ({ awarded: 100 }), notify: async () => {}, ...extra });

describe('Park City Mountain Village selfie, already hashed by another account and place', () => {
  it('the radius stays off for everyone', () => {
    expect(CHECKIN_RADIUS_ON).toBe(false);
  });

  it('as it ships (radius off): the check-in is verified and the photo is saved, no duplicate check', async () => {
    const db = fakeDb();
    const photoCheck = duplicate();
    const out = await syncOfflineCheckin(db, 'u1', body(at(3000)), opts(photoCheck));
    expect(out.body).toMatchObject({ ok: true, saved: true, verified: true, via: 'gps', awarded: 100 });
    expect(photoCheck).not.toHaveBeenCalled();
    expect(db.docs[`checkins/u1_${LM}`]).toMatchObject({ photoURL: SELFIE, photoURLs: [SELFIE], presence: { verified: true } });
  });

  it('radius on, at the village: verified by GPS, photo saved, no duplicate check', async () => {
    const db = fakeDb();
    const photoCheck = duplicate();
    const out = await syncOfflineCheckin(db, 'u1', body(at(20)), opts(photoCheck, { radiusOn: true }));
    expect(out.body).toMatchObject({ saved: true, verified: true, via: 'gps' });
    expect(photoCheck).not.toHaveBeenCalled();
    expect(db.docs[`checkins/u1_${LM}`]).toMatchObject({ photoURL: SELFIE });
  });

  it('radius on, too far for GPS so the photo is the proof: still saved with the photo, and the reason is the duplicate, never "doesn\'t show the place"', async () => {
    const db = fakeDb();
    const photoCheck = duplicate();
    const out = await syncOfflineCheckin(db, 'u1', body(at(600)), opts(photoCheck, { radiusOn: true }));
    expect(photoCheck).toHaveBeenCalledOnce();
    expect(out.body).toMatchObject({ saved: true, verified: false, reason: 'duplicate-photo', awarded: 0 });
    expect(db.docs[`checkins/u1_${LM}`]).toMatchObject({ photoURL: SELFIE, presence: { verified: false, reason: 'duplicate-photo' } });
  });
});
