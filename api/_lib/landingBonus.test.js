import { describe, it, expect, vi } from 'vitest';
import { fakeDb, fakeFieldValue } from './fakeDb.testutil.js';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue }));

const { recordLanding, extendLandingForHeld, LANDING_HELD_WINDOW_MS } = await import('./landingBonus.js');
const { FALLBACK_AIRPORTS, LANDING_COOLDOWN_MS } = await import('../../src/lib/landing.js');

const SLC = FALLBACK_AIRPORTS[0];
const NOW = 1_800_000_000_000;
const fix = { lat: SLC.lat, lng: SLC.lng, accuracy: 30, timestamp: NOW };
const priorFix = { lat: 25.76, lng: -80.19, accuracy: 30, timestamp: NOW - 6 * 3600_000 };
const args = (over = {}) => ({ place: SLC, region: 'park-city', regionInfo: { state: 'Utah' }, fix, priorFix, nowMs: NOW, push: vi.fn(async () => ({ sent: 1 })), ...over });

describe('recordLanding (owner, 2026-12-25)', () => {
  it('a confirmed landing creates one pending +10, one inbox row and one push naming Utah', async () => {
    const db = fakeDb();
    const push = vi.fn(async () => ({ sent: 1 }));
    const out = await recordLanding(db, 'u', args({ push }));
    expect(out).toMatchObject({ landing: true, created: true, bonusPoints: 10, pushed: 1 });
    const doc = db.docs[`landing_bonuses/u_park-city_${SLC.id}`];
    expect(doc).toMatchObject({ userId: 'u', region: 'park-city', landmarkId: SLC.id, status: 'pending', bonusPoints: 10, evidence: 'far' });
    expect(doc.expiresAtMs).toBe(NOW + 12 * 3600_000);
    // No raw location history is kept, only the distances judged.
    expect(doc.lat).toBeUndefined();
    const rows = Object.values(db.docs).filter((d) => d.type === 'airport_landing');
    expect(rows).toHaveLength(1);
    expect(rows[0].message).toContain('You landed in Utah.');
    expect(push).toHaveBeenCalledOnce();
    expect(push.mock.calls[0][1]).toMatchObject({ pref: 'airportLanding' });
  });

  it('reporting the same landing again is already pending: no second row, no second push', async () => {
    const db = fakeDb();
    const push = vi.fn(async () => ({ sent: 1 }));
    await recordLanding(db, 'u', args({ push }));
    const again = await recordLanding(db, 'u', args({ push, fix: { ...fix, timestamp: NOW + 60_000 }, nowMs: NOW + 60_000 }));
    expect(again).toMatchObject({ landing: true, already: true, created: false });
    expect(Object.values(db.docs).filter((d) => d.type === 'airport_landing')).toHaveLength(1);
    expect(push).toHaveBeenCalledOnce();
  });

  it('the cooldown holds after the bonus is claimed, then a later landing is a new one', async () => {
    const db = fakeDb();
    await recordLanding(db, 'u', args());
    const id = `landing_bonuses/u_park-city_${SLC.id}`;
    db.docs[id] = { ...db.docs[id], status: 'claimed', claimedAtMs: NOW + 60_000 };
    const soon = await recordLanding(db, 'u', args({ fix: { ...fix, timestamp: NOW + 3600_000 }, priorFix: { ...priorFix, timestamp: NOW - 5 * 3600_000 }, nowMs: NOW + 3600_000 }));
    expect(soon).toMatchObject({ landing: false, reason: 'cooldown' });
    const t = NOW + LANDING_COOLDOWN_MS + 3600_000;
    const later = await recordLanding(db, 'u', args({ fix: { ...fix, timestamp: t }, priorFix: { ...priorFix, timestamp: t - 6 * 3600_000 }, nowMs: t }));
    expect(later).toMatchObject({ landing: true, created: true });
    expect(db.docs[id].status).toBe('pending');
  });

  it('a drive in, a resident and a home airport create nothing', async () => {
    const db = fakeDb({ 'users/u/private/main': { homeCoords: { lat: SLC.lat, lng: SLC.lng } } });
    expect(await recordLanding(db, 'u', args())).toMatchObject({ landing: false, reason: 'near-home' });
    const db2 = fakeDb();
    const drivePrior = { lat: 40.6461, lng: -111.498, accuracy: 30, timestamp: NOW - 3600_000 };
    expect(await recordLanding(db2, 'u', args({ priorFix: drivePrior }))).toMatchObject({ landing: false, reason: 'not-a-landing' });
    expect(await recordLanding(db2, 'u', args({ priorFix: null }))).toMatchObject({ landing: false, reason: 'no-prior-fix' });
    expect(Object.keys(db2.docs)).toHaveLength(0);
  });

  it('the airportLanding switch off means no row and no push, but the bonus still pends', async () => {
    const db = fakeDb({ 'users/u/private/main': { notificationPrefs: { airportLanding: false } } });
    const push = vi.fn(async () => ({ sent: 1 }));
    const out = await recordLanding(db, 'u', args({ push }));
    expect(out).toMatchObject({ landing: true, created: true, pushed: 0 });
    expect(Object.values(db.docs).filter((d) => d.type === 'airport_landing')).toHaveLength(0);
    expect(push).not.toHaveBeenCalled();
  });

  it('a held check-in extends the pending bonus instead of letting it expire', async () => {
    const db = fakeDb();
    await recordLanding(db, 'u', args());
    expect(await extendLandingForHeld(db, 'u', 'park-city', SLC.id, NOW + 60_000)).toBe(true);
    expect(db.docs[`landing_bonuses/u_park-city_${SLC.id}`].expiresAtMs).toBe(NOW + 60_000 + LANDING_HELD_WINDOW_MS);
    expect(await extendLandingForHeld(db, 'nobody', 'park-city', SLC.id, NOW)).toBe(false);
  });
});
