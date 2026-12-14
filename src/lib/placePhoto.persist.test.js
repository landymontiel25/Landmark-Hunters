// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ community: {}, answers: {} }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({}) }));
vi.mock('./apiBase', () => ({ API_BASE: '' }));
vi.mock('./communityPhotos', () => ({ getCommunityPhoto: async (region, id) => h.community[id] || null }));
vi.mock('./friendlyError', () => ({
  fetchJson: async (url) => h.answers[new URLSearchParams(url.split('?')[1]).get('id')],
}));

const place = (id) => ({ id, region: 'miami', name: `Place ${id}`, lat: 25.7, lng: -80.2 });
const fresh = async () => {
  vi.resetModules();
  return import('./placePhoto');
};

beforeEach(() => {
  localStorage.clear();
  h.community = {};
  h.answers = {};
});

// Reopening the list is instant for what may be kept on this device; a
// Google photo's URL never is (Google's terms, docs/photos.md).
describe('placePhoto kept between visits (2026-12-08)', () => {
  it('keeps shared community photos and "no photo" answers, never a Google photo', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    h.community = { shared: { url: 'https://firebasestorage.googleapis.com/s.jpg', photoUid: 'ann' } };
    h.answers = { none: { url: null, attributions: [], none: true }, google: { url: 'https://lh3.googleusercontent.com/g', attributions: [{ name: 'Sam' }] } };
    const first = await fresh();
    await Promise.all(['shared', 'none', 'google'].map((id) => first.loadPlacePhoto(place(id))));
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
    const saved = localStorage.getItem('lh.placePhoto.v2');
    expect(saved).not.toContain('googleusercontent');

    // The next visit knows two of them before asking anything.
    const next = await fresh();
    expect(next.peekPlacePhoto(place('shared'))).toEqual({ url: 'https://firebasestorage.googleapis.com/s.jpg', attributions: [], community: true });
    expect(next.peekPlacePhoto(place('none'))).toBeNull();
    expect(next.peekPlacePhoto(place('google'))).toBeUndefined();
  });

  it('an expired entry, or a Google URL somehow stored, is ignored', async () => {
    const now = Date.now();
    localStorage.setItem(
      'lh.placePhoto.v2',
      JSON.stringify({
        [`Place old|25.70000|-80.20000`]: [null, now - 1000],
        [`Place g|25.70000|-80.20000`]: [{ url: 'https://lh3.googleusercontent.com/g', attributions: [] }, now + 60_000],
      })
    );
    const next = await fresh();
    expect(next.peekPlacePhoto(place('old'))).toBeUndefined();
    expect(next.peekPlacePhoto(place('g'))).toBeUndefined();
  });

  it('forgetting a taken-down shared photo removes it from this device too', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    h.community = { shared: { url: 'https://firebasestorage.googleapis.com/s.jpg', photoUid: 'ann' } };
    const first = await fresh();
    await first.loadPlacePhoto(place('shared'));
    first.forgetPlacePhoto(place('shared'));
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
    const next = await fresh();
    expect(next.peekPlacePhoto(place('shared'))).toBeUndefined();
  });
});
