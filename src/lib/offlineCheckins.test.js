// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./firebase', () => ({ db: null, storage: null, auth: null, appCheckInstance: null }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
vi.mock('./leaderboard', () => ({ uploadCheckinPhotoFile: vi.fn(), addCheckinPhotoURL: vi.fn() }));

const { offlineCheckinDecision, OFFLINE_FREE_PER_DAY } = await import('./presence');
const outbox = await import('./outbox');
const oc = await import('./offlineCheckins');

const place = { name: 'Elbow Reef Lighthouse', lat: 26.5410, lng: -76.9590, categories: ['history'] };
const at = 1_800_000_000_000;
// About `m` meters north of the place.
const fixAt = (m, extra = {}) => ({ lat: place.lat + m / 111_320, lng: place.lng, accuracy: 8, timestamp: at, ...extra });

describe('offline check-in decision (owner, 2026-11-24)', () => {
  const decide = (fix, o = {}) => offlineCheckinDecision({ place, fix, capturedAtMs: at, nowMs: at + 3 * 3600_000, ...o });
  it('within 30 m: verified by GPS, hours later on sync', () => {
    expect(decide(fixAt(10))).toMatchObject({ tier: 'gps', reason: null });
  });
  it('outside 30 m but nearby: only a photo that shows the place can count', () => {
    expect(decide(fixAt(200))).toMatchObject({ tier: 'photo', reason: 'too-far' });
    expect(decide(fixAt(10, { accuracy: 400 }))).toMatchObject({ tier: 'photo', reason: 'weak-signal' });
  });
  it('kilometers away: refused, photo or not', () => {
    expect(decide(fixAt(5000))).toMatchObject({ tier: 'refused', reason: 'too-far' });
  });
  it('refuses a fix from another moment, a fake location, a check-in too old or from the future', () => {
    expect(decide(fixAt(10, { timestamp: at - 10 * 60_000 }))).toMatchObject({ tier: 'refused', reason: 'stale-fix' });
    expect(decide(fixAt(10, { mocked: true }))).toMatchObject({ tier: 'refused', reason: 'mocked' });
    expect(decide(fixAt(10), { nowMs: at + 8 * 24 * 3600_000 })).toMatchObject({ tier: 'refused', reason: 'stale-checkin' });
    expect(decide(fixAt(10), { nowMs: at - 3600_000 })).toMatchObject({ tier: 'refused', reason: 'stale-checkin' });
  });
});

describe('offline check-ins on the phone', () => {
  beforeEach(() => {
    outbox._resetOutboxForTests();
    localStorage.clear();
  });

  it('allows the free 5 a day, then refuses; Pro has no limit', async () => {
    const landmark = { id: 'x', region: 'abacos', name: 'X' };
    for (let i = 0; i < OFFLINE_FREE_PER_DAY; i++) {
      expect(oc.canCheckInOffline('u1')).toBe(true);
      await oc.queueOfflineCheckin({ uid: 'u1', landmark, fix: fixAt(1) });
    }
    expect(oc.canCheckInOffline('u1')).toBe(false);
    localStorage.setItem('lh.pro.u1', 'true');
    expect(oc.canCheckInOffline('u1')).toBe(true);
    expect((await oc.pendingOfflineCheckins('u1')).length).toBe(OFFLINE_FREE_PER_DAY);
  });

  it('a Trip Pass lifts the limit until the trip ends, for that account only', async () => {
    const now = new Date(2026, 11, 9, 12, 0).getTime();
    const ends = now + 3600_000;
    const landmark = { id: 'x', region: 'abacos', name: 'X' };
    for (let i = 0; i < OFFLINE_FREE_PER_DAY; i++) await oc.queueOfflineCheckin({ uid: 'u1', landmark, fix: fixAt(1), nowMs: now });
    expect(oc.canCheckInOffline('u1', now)).toBe(false);
    oc.setTripPassCached('u1', 'trip:miami:1', ends);
    expect(oc.hasActiveTripPass('u1', now)).toBe(true);
    expect(oc.isProCached('u1', now)).toBe(true);
    expect(oc.canCheckInOffline('u1', now)).toBe(true);
    expect(oc.hasActiveTripPass('u2', now)).toBe(false);
    // Past the trip's end (same day, today's 5 used): the free limit again.
    expect(oc.isProCached('u1', ends + 1)).toBe(false);
    expect(oc.canCheckInOffline('u1', ends + 1)).toBe(false);
    // A second pass for the same trip replaces the first; a broken list counts as none.
    oc.setTripPassCached('u1', 'trip:miami:1', ends + 3600_000);
    expect(oc.tripPassesCached('u1')).toEqual([{ id: 'trip:miami:1', until: ends + 3600_000 }]);
    localStorage.setItem('lh.tripPass.u1', '{"nope":1}');
    expect(oc.hasActiveTripPass('u1', now)).toBe(false);
  });

  it('syncs on its own once online: photo up first, the server decides, then the photo and rating attach', async () => {
    const upload = vi.fn(async () => 'https://firebasestorage.googleapis.com/v0/b/b/o/p.jpg');
    const addPhoto = vi.fn(async () => {});
    const saveReview = vi.fn(async () => {});
    let call = 0;
    const fetchImpl = vi.fn(async () => {
      call++;
      if (call === 1) throw new Error('offline');
      return { ok: true, status: 200, json: async () => ({ ok: true, saved: true, verified: true, awarded: 100, checkinId: 'c1' }) };
    });
    outbox.registerOutboxHandler('checkin', oc.makeCheckinHandler({ fetchImpl, upload, addPhoto, saveReview }));
    const notices = [];
    window.addEventListener(outbox.OUTBOX_NOTICE_EVENT, (e) => notices.push(e.detail.message));
    await oc.queueOfflineCheckin({ uid: 'u1', landmark: { id: 'lm', region: 'abacos', name: 'Nippers' }, fix: fixAt(5), review: { rating: { tier: 'love' } }, photos: [new Blob(['x'])] });

    await outbox.flushOutbox('u1');
    expect((await oc.pendingOfflineCheckins('u1')).length).toBe(1);
    await outbox.flushOutbox('u1');
    expect((await oc.pendingOfflineCheckins('u1')).length).toBe(0);
    // Uploaded once, even though the first send failed.
    expect(upload).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchImpl.mock.calls[1][1].body);
    expect(body).toMatchObject({ landmarkId: 'lm', region: 'abacos', photoURL: expect.stringContaining('firebasestorage') });
    expect(addPhoto).toHaveBeenCalledOnce();
    expect(saveReview).toHaveBeenCalledWith({ rating: { tier: 'love' } });
    expect(notices.at(-1)).toBe("Your offline check-in at Nippers synced and it's verified. +100 points.");
  });

  it("another sync still checking this visit's photo: says so once, keeps the job, then syncs (attack 6)", async () => {
    let call = 0;
    const fetchImpl = vi.fn(async () => {
      call++;
      if (call <= 2) return { ok: false, status: 409, json: async () => ({ error: 'x', retry: true, inProgress: true }) };
      return { ok: true, status: 200, json: async () => ({ ok: true, saved: true, verified: true, awarded: 100, checkinId: 'c1' }) };
    });
    outbox.registerOutboxHandler('checkin', oc.makeCheckinHandler({ fetchImpl, upload: vi.fn(), addPhoto: vi.fn() }));
    const notices = [];
    const onNotice = (e) => notices.push(e.detail.message);
    window.addEventListener(outbox.OUTBOX_NOTICE_EVENT, onNotice);
    await oc.queueOfflineCheckin({ uid: 'u1', landmark: { id: 'lm', region: 'abacos', name: 'Nippers' }, fix: fixAt(5) });
    await outbox.flushOutbox('u1');
    await outbox.flushOutbox('u1');
    expect((await oc.pendingOfflineCheckins('u1')).length).toBe(1);
    expect(notices).toEqual(["This photo's already being checked. Give it a minute, then try again."]);
    await outbox.flushOutbox('u1');
    expect((await oc.pendingOfflineCheckins('u1')).length).toBe(0);
    expect(notices.at(-1)).toBe("Your offline check-in at Nippers synced and it's verified. +100 points.");
    window.removeEventListener(outbox.OUTBOX_NOTICE_EVENT, onNotice);
  });

  it('says plainly when a synced check-in could not be verified', () => {
    expect(oc.syncedNotice('Nippers', { saved: true, verified: false, reason: 'too-far' })).toBe(
      "Your offline check-in at Nippers synced, but it couldn't be verified (too far away), so it didn't earn points."
    );
    expect(oc.syncedNotice('Nippers', { saved: false, reason: 'offline-limit', limit: 5 })).toMatch(/over today's 5 offline check-ins/);
  });

  it("a reused photo is named as that, never as one that doesn't show the place (owner, 2026-12-31)", () => {
    const text = oc.syncedNotice('Mountain Village', { saved: true, verified: false, reason: 'duplicate-photo' });
    expect(text).toBe("Your offline check-in at Mountain Village synced, but it couldn't be verified (the photo was already used by another account or at another place), so it didn't earn points.");
    expect(text).not.toMatch(/doesn't show/);
  });

  it('two pictures: both are saved on the check-in, one reused never blocks the other', async () => {
    const urls = ['https://firebasestorage.googleapis.com/v0/b/b/o/selfie.jpg', 'https://firebasestorage.googleapis.com/v0/b/b/o/lift.jpg'];
    const upload = vi.fn(async () => urls[upload.mock.calls.length - 1]);
    const addPhoto = vi.fn(async () => {});
    // The first (the reused selfie) is what the server checks; it's saved and verified by GPS.
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, saved: true, verified: true, awarded: 100, checkinId: 'c1' }) }));
    outbox.registerOutboxHandler('checkin', oc.makeCheckinHandler({ fetchImpl, upload, addPhoto }));
    await oc.queueOfflineCheckin({ uid: 'u1', landmark: { id: 'park-city-mountain-village', region: 'park-city', name: 'Mountain Village' }, fix: fixAt(5), photos: [new Blob(['selfie']), new Blob(['lift'])] });
    await outbox.flushOutbox('u1');
    expect(addPhoto.mock.calls.map((c) => c[2])).toEqual(urls);
    // And when the server couldn't verify it from a reused photo, both are still saved.
    addPhoto.mockClear();
    upload.mockClear();
    fetchImpl.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, saved: true, verified: false, reason: 'duplicate-photo', awarded: 0, checkinId: 'c2' }) }));
    await oc.queueOfflineCheckin({ uid: 'u1', landmark: { id: 'park-city-mountain-village', region: 'park-city', name: 'Mountain Village' }, fix: fixAt(5), photos: [new Blob(['selfie']), new Blob(['lift'])] });
    await outbox.flushOutbox('u1');
    expect(addPhoto.mock.calls.map((c) => c[2])).toEqual(urls);
  });
});

describe('it counts from where they were when they checked in (owner, 2026-11-24)', () => {
  beforeEach(() => {
    outbox._resetOutboxForTests();
    localStorage.clear();
  });

  it('the sync sends the fix and time saved at check-in, and never asks where the phone is now', async () => {
    const saved = fixAt(10);
    // The phone is 100 miles away by the time it gets signal back.
    const getCurrentPosition = vi.fn((ok) => ok({ coords: { latitude: place.lat + 1.45, longitude: place.lng, accuracy: 5 }, timestamp: at + 5 * 3600_000 }));
    Object.defineProperty(globalThis.navigator, 'geolocation', { value: { getCurrentPosition, watchPosition: getCurrentPosition }, configurable: true });
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, saved: true, verified: true, awarded: 100 }) }));
    outbox.registerOutboxHandler('checkin', oc.makeCheckinHandler({ fetchImpl, upload: vi.fn(), addPhoto: vi.fn() }));
    await oc.queueOfflineCheckin({ uid: 'u1', landmark: { id: 'lh', region: 'abacos', name: 'Elbow Reef Lighthouse' }, fix: saved, nowMs: at });
    await outbox.flushOutbox('u1');
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.fix).toEqual({ lat: saved.lat, lng: saved.lng, accuracy: saved.accuracy, timestamp: saved.timestamp });
    expect(body.capturedAtMs).toBe(at);
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('"Saved on your phone" says the points depend on where they were when they checked in', () => {
    const lighthouse = { ...place, checkInRadiusMeters: 150 };
    expect(oc.offlineSavedMessage(lighthouse, fixAt(20), at, { radiusOn: true })).toBe(
      "You're offline, so this check-in is saved on your phone. You were within 150 meters when you checked in, so you'll get the points when you're back online, no matter where you are then."
    );
    // A single landmark with no area of its own: 30 meters.
    expect(oc.offlineSavedMessage(place, fixAt(10), at, { radiusOn: true })).toMatch(/You were within 30 meters when you checked in, so you'll get the points when you're back online, no matter where you are then\.$/);
    expect(oc.offlineSavedMessage(place, fixAt(300), at, { radiusOn: true })).toMatch(/You were about 300 meters away when you checked in.*only if your photo shows the place, no matter where you are then\.$/);
    expect(oc.offlineSavedMessage(place, fixAt(5000), at, { radiusOn: true })).toMatch(/too far from the place when you checked in, so it'll be saved but won't earn points\.$/);
    for (const m of [oc.OFFLINE_HINT_RADIUS, oc.OFFLINE_HINT, oc.OFFLINE_SAVED_MESSAGE, oc.offlineSavedMessage(place, fixAt(10), at)]) {
      expect(m).not.toMatch(/[\u2014\u2013]/);
      expect(m).not.toMatch(/If you're within 30 meters, you'll get the points when you're back online\.$/);
    }
  });
});

describe('the radius off for everyone (owner, 2026-11-24)', () => {
  it('the offline messages promise the points wherever they are, with no distance', () => {
    expect(oc.offlineSavedMessage(place, fixAt(5000), at, { radiusOn: false })).toBe("You're offline, so this check-in is saved on your phone. You'll get the points when you're back online, no matter where you are then.");
    expect(oc.offlineHint(false)).toBe("You're offline. Check in anyway: you'll get the points once you're back online, wherever you are then.");
    expect(oc.offlineHint(false)).not.toMatch(/meters/);
  });
  it('the server counts an offline check-in made anywhere', () => {
    expect(offlineCheckinDecision({ place, fix: fixAt(5000), capturedAtMs: at, nowMs: at + 3600_000, radiusOn: false })).toMatchObject({ tier: 'gps', radiusOff: true });
  });
});


describe('offline check-in with Mapr AI off (2026-12-31)', () => {
  it('sends no photo URL for an AI check, says aiOff, still saves and attaches the photo', async () => {
    const consent = await import('./aiConsent');
    await consent.setAiConsent(false, { write: async () => {} });
    try {
      const upload = vi.fn(async () => 'https://firebasestorage.googleapis.com/v0/b/b/o/q.jpg');
      const addPhoto = vi.fn(async () => {});
      const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, saved: true, verified: false, reason: 'ai-off', awarded: 0, checkinId: 'c9' }) }));
      outbox.registerOutboxHandler('checkin', oc.makeCheckinHandler({ fetchImpl, upload, addPhoto }));
      const notices = [];
      window.addEventListener(outbox.OUTBOX_NOTICE_EVENT, (e) => notices.push(e.detail.message));
      await oc.queueOfflineCheckin({ uid: 'u9', landmark: { id: 'lm9', region: 'abacos', name: 'Nippers' }, fix: fixAt(200), photos: [new Blob(['x'])] });
      await outbox.flushOutbox('u9');
      const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
      expect(body).toMatchObject({ aiOff: true, photoURL: null });
      expect(addPhoto).toHaveBeenCalledOnce();
      expect(notices.at(-1)).toContain('Mapr AI is off');
    } finally {
      consent._resetAiConsent();
      localStorage.removeItem(consent.AI_CONSENT_KEY);
    }
  });
});
