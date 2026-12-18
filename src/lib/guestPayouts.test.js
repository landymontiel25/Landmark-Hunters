// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

let heldDocs = [];
// The first itinerary bonus's ledger: undefined (none), { held }, or 'boom'.
let bonusDoc;
const queries = [];
vi.mock('./firebase', () => ({ auth: { currentUser: { uid: 'G' } }, db: {} }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => ({ name }),
  where: (f, op, v) => [f, op, v],
  limit: (n) => ['limit', n],
  query: (c, ...parts) => ({ c, parts }),
  doc: (_db, name, id) => ({ path: `${name}/${id}` }),
  getDoc: async (ref) => {
    queries.push(ref);
    if (bonusDoc === 'boom') throw new Error('offline');
    return { exists: () => bonusDoc !== undefined, data: () => bonusDoc };
  },
  getDocs: async (q) => {
    queries.push(q);
    if (heldDocs === 'boom') throw new Error('offline');
    return { empty: heldDocs.length === 0 };
  },
}));
vi.mock('./apiBase', () => ({ API_BASE: '' }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
const { releaseGuestPayouts, markGuestPayoutsPending, guestPayoutsPending, hasHeldCheckins } = await import('./guestPayouts.js');

const reply = (body, ok = true) => vi.fn(async () => ({ ok, json: async () => body }));

beforeEach(() => {
  localStorage.clear();
  bonusDoc = undefined;
});

describe('releaseGuestPayouts', () => {
  it('posts with the sign-in headers and clears the device marker when nothing is left', async () => {
    markGuestPayoutsPending('G');
    expect(guestPayoutsPending('G')).toBe(true);
    const fetchImpl = reply({ ok: true, released: 1, awarded: 100, more: false });
    expect(await releaseGuestPayouts({ fetchImpl })).toMatchObject({ awarded: 100 });
    expect(fetchImpl).toHaveBeenCalledWith('/api/release-guest-payouts', expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer t' }) }));
    expect(guestPayoutsPending('G')).toBe(false);
  });

  it('keeps the marker while something may still be held, or on any failure, and never throws', async () => {
    markGuestPayoutsPending('G');
    await releaseGuestPayouts({ fetchImpl: reply({ ok: true, released: 1, awarded: 100, more: true }) });
    expect(guestPayoutsPending('G')).toBe(true);
    expect(await releaseGuestPayouts({ fetchImpl: reply({ error: 'Sign up first.' }, false) })).toBeNull();
    expect(await releaseGuestPayouts({ fetchImpl: vi.fn(async () => { throw new Error('offline'); }) })).toBeNull();
    expect(guestPayoutsPending('G')).toBe(true);
  });

  it('no marker, no pending', () => {
    expect(guestPayoutsPending('X')).toBe(false);
    expect(guestPayoutsPending(null)).toBe(false);
  });
});

describe('hasHeldCheckins', () => {
  it("asks for one of the account's own held check-ins", async () => {
    heldDocs = [{}];
    expect(await hasHeldCheckins('G')).toBe(true);
    expect(queries.at(-1)).toEqual({ c: { name: 'checkins' }, parts: [['userId', '==', 'G'], ['payoutHeld', '==', true], ['limit', 1]] });
    heldDocs = [];
    expect(await hasHeldCheckins('G')).toBe(false);
  });

  it('answers false on any failure or with no uid', async () => {
    heldDocs = 'boom';
    expect(await hasHeldCheckins('G')).toBe(false);
    bonusDoc = 'boom';
    expect(await hasHeldCheckins('G')).toBe(false);
    expect(await hasHeldCheckins(null)).toBe(false);
  });

  it('a held first itinerary bonus counts too; a paid one does not', async () => {
    heldDocs = [];
    bonusDoc = { userId: 'G', points: 100, held: true };
    expect(await hasHeldCheckins('G')).toBe(true);
    expect(queries.at(-1)).toEqual({ path: 'first_itinerary_bonuses/G' });
    bonusDoc = { userId: 'G', points: 100, held: false };
    expect(await hasHeldCheckins('G')).toBe(false);
  });

  it('a held itinerary bonus counts too (a guest, or before the email was verified)', async () => {
    let n = 0;
    heldDocs = { get length() {
      n += 1;
      // The check-ins query finds none; the itinerary bonus query finds one.
      return n === 1 ? 0 : 1;
    } };
    expect(await hasHeldCheckins('G')).toBe(true);
    expect(queries.at(-1)).toEqual({ c: { name: 'itinerary_bonuses' }, parts: [['userId', '==', 'G'], ['held', '==', true], ['limit', 1]] });
  });
});
