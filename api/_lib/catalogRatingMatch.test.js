import { describe, it, expect, vi } from 'vitest';
import { catalogGooglePlaceId, SearchUnavailableError } from './catalogRatingMatch.js';

const art = { region: 'miami', id: 'art-deco', name: 'Art Deco Historic District and Ocean Drive', lat: 25.7825, lng: -80.1301, categories: ['history-culture'] };
const cand = (over) => ({ id: 'ChIJart', name: 'Art Deco Historic District', lat: 25.7825, lng: -80.1301, ...over });
const deps = (over = {}) => ({ read: vi.fn(async () => null), write: vi.fn(async () => {}), markFailed: vi.fn(async () => {}), search: vi.fn(async () => [cand()]), ...over });
const googleError = (status) => Object.assign(new Error(`google search ${status}`), { status });

describe('catalogGooglePlaceId', () => {
  it('uses the stored place ID without searching', async () => {
    const d = deps({ read: vi.fn(async () => ({ status: 'ok', placeId: 'ChIJstored' })) });
    expect(await catalogGooglePlaceId(art, d)).toBe('ChIJstored');
    expect(d.search).not.toHaveBeenCalled();
  });

  it('matches a sure candidate once and saves only the ID', async () => {
    const d = deps();
    expect(await catalogGooglePlaceId(art, d)).toBe('ChIJart');
    expect(d.write).toHaveBeenCalledWith('miami__art-deco', { status: 'ok', placeId: 'ChIJart', matchedName: 'Art Deco Historic District', lat: art.lat, lng: art.lng, match: 'rating', origin: 'rating' });
  });

  it('a district whose Google pin sits farther off than the sure radius is still matched', async () => {
    const d = deps({ search: vi.fn(async () => [cand({ lat: 25.7825 + 0.0055 })]) }); // ~610 m north
    expect(await catalogGooglePlaceId(art, d)).toBe('ChIJart');
  });

  it('a district whose pin sits over a kilometer from Google\'s still gets its rating', async () => {
    const pinned = { ...art, lat: 25.794, lng: -80.13 }; // our pin ~1.3 km north of Google's
    const d = deps();
    expect(await catalogGooglePlaceId(pinned, d)).toBe('ChIJart');
  });

  it('a single building with the right name but far off is not guessed', async () => {
    const shop = { region: 'miami', id: 'cafe', name: 'Cafe Roma', lat: 25.78, lng: -80.13, categories: ['food'] };
    const d = deps({ search: vi.fn(async () => [{ id: 'ChIJother', name: 'Cafe Roma', lat: 25.78 + 0.0055, lng: -80.13 }]) });
    expect(await catalogGooglePlaceId(shop, d)).toBeNull();
    expect(d.write).toHaveBeenCalledWith('miami__cafe', expect.objectContaining({ status: 'no-match', placeId: null }));
  });

  // The photo route's no-match only says its strict photo search found
  // nothing; it must never hide a rating (2026-12-11).
  it("ignores the photo route's no-match (origin 'photo', or a v) and matches for itself", async () => {
    for (const doc of [{ status: 'no-match', origin: 'photo', v: 2 }, { status: 'no-match', v: 2 }]) {
      const d = deps({ read: vi.fn(async () => ({ ...doc, verifiedAt: Date.now() - 1000 })) });
      expect(await catalogGooglePlaceId(art, d)).toBe('ChIJart');
      expect(d.search).toHaveBeenCalled();
    }
  });

  it('remembers a no-match for 30 days, then tries again', async () => {
    const fresh = deps({ read: vi.fn(async () => ({ status: 'no-match', verifiedAt: Date.now() - 1000 })) });
    expect(await catalogGooglePlaceId(art, fresh)).toBeNull();
    expect(fresh.search).not.toHaveBeenCalled();
    const old = deps({ read: vi.fn(async () => ({ status: 'no-match', verifiedAt: Date.now() - 40 * 24 * 60 * 60 * 1000 })) });
    expect(await catalogGooglePlaceId(art, old)).toBe('ChIJart');
  });

  it('needs a name and a spot, and lets a failed search throw', async () => {
    expect(await catalogGooglePlaceId({ ...art, name: '' }, deps())).toBeNull();
    expect(await catalogGooglePlaceId({ ...art, lat: NaN }, deps())).toBeNull();
    await expect(catalogGooglePlaceId(art, deps({ search: vi.fn(async () => { throw new Error('google search 503'); }) }))).rejects.toThrow('503');
  });

  // 2026-12-14: a search Google refuses with a 429 or 5xx is marked and not
  // tried again for 6 hours, so one exhausted day stops costing every view.
  it('marks a 429 or 5xx search and rethrows; a 400 is not marked', async () => {
    for (const status of [429, 500, 503]) {
      const d = deps({ search: vi.fn(async () => { throw googleError(status); }) });
      await expect(catalogGooglePlaceId(art, d)).rejects.toThrow(String(status));
      expect(d.markFailed).toHaveBeenCalledWith('miami__art-deco', expect.objectContaining({ create: true, matchedName: art.name, lat: art.lat, lng: art.lng }));
      expect(d.write).not.toHaveBeenCalled();
    }
    const d = deps({ search: vi.fn(async () => { throw googleError(400); }) });
    await expect(catalogGooglePlaceId(art, d)).rejects.toThrow('400');
    expect(d.markFailed).not.toHaveBeenCalled();
  });

  it('on an existing doc the mark is added to it, not a new doc', async () => {
    const d = deps({ read: vi.fn(async () => ({ status: 'no-match', origin: 'photo', v: 2, verifiedAt: Date.now() })), search: vi.fn(async () => { throw googleError(429); }) });
    await expect(catalogGooglePlaceId(art, d)).rejects.toThrow('429');
    expect(d.markFailed).toHaveBeenCalledWith('miami__art-deco', expect.objectContaining({ create: false }));
  });

  it('waits 6 hours after a failed search without searching, then searches again', async () => {
    const t = 1_800_000_000_000;
    const marked = (ago) => deps({ read: vi.fn(async () => ({ status: 'search-failed', placeId: null, failedAt: t - ago })), now: () => t });
    const waiting = marked(60 * 60 * 1000);
    await expect(catalogGooglePlaceId(art, waiting)).rejects.toBeInstanceOf(SearchUnavailableError);
    expect(waiting.search).not.toHaveBeenCalled();
    const later = marked(7 * 60 * 60 * 1000);
    expect(await catalogGooglePlaceId(art, later)).toBe('ChIJart');
  });

  it("waits out a 'search-failed' doc the photo route wrote (failedAt as ms or a Timestamp)", async () => {
    const t = 1_800_000_000_000;
    for (const failedAt of [t - 1000, { toMillis: () => t - 1000 }]) {
      const d = deps({ read: vi.fn(async () => ({ status: 'search-failed', failedAt, placeId: null, matchedName: art.name, lat: art.lat, lng: art.lng, origin: 'photo' })), now: () => t });
      await expect(catalogGooglePlaceId(art, d)).rejects.toBeInstanceOf(SearchUnavailableError);
      expect(d.search).not.toHaveBeenCalled();
    }
  });

  it("keeps the photo route's photoMatch 'search-failed' when it rewrites the doc", async () => {
    const d = deps({ read: vi.fn(async () => ({ status: 'no-match', origin: 'rating', verifiedAt: Date.now() - 40 * 24 * 60 * 60 * 1000, photoMatch: 'search-failed', photoCheckedAt: 123 })) });
    expect(await catalogGooglePlaceId(art, d)).toBe('ChIJart');
    expect(d.write).toHaveBeenCalledWith('miami__art-deco', expect.objectContaining({ status: 'ok', placeId: 'ChIJart', photoMatch: 'search-failed', photoCheckedAt: 123 }));
  });

  it('a stored ID wins over a mark', async () => {
    const d = deps({ read: vi.fn(async () => ({ status: 'ok', placeId: 'ChIJstored', failedAt: Date.now() })) });
    expect(await catalogGooglePlaceId(art, d)).toBe('ChIJstored');
  });

  describe('a landmark with its own Google name (googleMatch)', () => {
    const nippers = { region: 'abacos', id: 'nippers', name: 'Nippers', lat: 26.6784722, lng: -77.1284836, categories: ['food'] };
    const hit = { id: 'ChIJnip', name: "Nipper's Beach Bar & Grill", lat: 26.69, lng: -77.135 }; // ~1.4 km off the island point

    it('searches that name and accepts a match within its distance', async () => {
      const d = deps({ search: vi.fn(async () => [hit]) });
      expect(await catalogGooglePlaceId(nippers, d)).toBe('ChIJnip');
      expect(d.search.mock.calls[0][0].name).toBe("Nipper's Beach Bar & Grill");
      expect(d.write).toHaveBeenCalledWith('abacos__nippers', expect.objectContaining({ status: 'ok', placeId: 'ChIJnip', hinted: true, match: 'hinted' }));
    });

    it('searches again past a "no match" saved before it had that name', async () => {
      const d = deps({ read: vi.fn(async () => ({ status: 'no-match', verifiedAt: { toMillis: () => Date.now() } })), search: vi.fn(async () => [hit]) });
      expect(await catalogGooglePlaceId(nippers, d)).toBe('ChIJnip');
    });

    it('keeps a "no match" found with that name', async () => {
      const d = deps({ read: vi.fn(async () => ({ status: 'no-match', hinted: true, verifiedAt: { toMillis: () => Date.now() } })) });
      expect(await catalogGooglePlaceId(nippers, d)).toBeNull();
      expect(d.search).not.toHaveBeenCalled();
    });

    it('turns down a same-name place too far away', async () => {
      const d = deps({ search: vi.fn(async () => [{ ...hit, lat: 26.8 }]) });
      expect(await catalogGooglePlaceId(nippers, d)).toBeNull();
    });
  });
});
