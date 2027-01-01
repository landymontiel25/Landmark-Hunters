// @vitest-environment jsdom
//
// With Mapr AI off, the photo bonus can't check the photo. Saying so once is
// enough: the check-in popup, the landmark page and the outbox (one queued
// photo after another) each used to say it again, and the banner stacked
// three times (Saddleback Express, 2027-01-01).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { claimPhotoBonusAndTell, photoBonusToast, AI_OFF_TOLD_MS, _resetAiOffTold } from './photoBonus';
import { makePhotoBonusHandler } from './photoBonusQueue';
import { AI_CONSENT_KEY, _resetAiConsent } from './aiConsent';

vi.mock('./apiAuth', () => ({ authHeaders: async () => ({}) }));
vi.mock('./firebase', () => ({ db: null }));

const LM = 'saddleback-express-canyons';
const place = { id: LM, region: 'park-city', name: 'Saddleback Express' };

beforeEach(() => {
  _resetAiOffTold();
  _resetAiConsent?.();
  localStorage.setItem(AI_CONSENT_KEY, 'declined');
});

describe('photo bonus with Mapr AI off', () => {
  it('says it plainly, with a way to Settings', () => {
    const t = photoBonusToast({ awarded: 0, reason: 'ai-off' });
    expect(t.message).toBe('Photo saved. Want the photo bonus? Turn on Mapr AI in Settings so it can check your photo.');
    expect(t.settings).toBe(true);
  });

  it('is said once per check-in, however many paths ask', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const toast = { show: vi.fn() };
    // The check-in popup asks, then the landmark page's Add photo asks.
    await claimPhotoBonusAndTell(LM, toast, { uid: 'u1', landmark: place });
    await claimPhotoBonusAndTell(LM, toast, { uid: 'u1', landmark: place });
    // And the outbox finishes two queued photos for the same place.
    const handler = makePhotoBonusHandler();
    const a = await handler({ uid: 'u1', payload: { landmarkId: LM, landmark: place } });
    const b = await handler({ uid: 'u1', payload: { landmarkId: LM, landmark: place } });
    expect(toast.show).toHaveBeenCalledTimes(1);
    expect(toast.show.mock.calls[0][1]).toMatchObject({ actionLabel: 'Settings', tone: 'info' });
    expect(a).toEqual({ done: true });
    expect(b).toEqual({ done: true });
    // Nothing went to the server with AI off.
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('the outbox says it (with Settings) when nothing else has yet, then never again', async () => {
    const handler = makePhotoBonusHandler();
    const first = await handler({ uid: 'u1', payload: { landmarkId: LM, landmark: place } });
    expect(first).toMatchObject({ done: true, notice: expect.stringContaining('Turn on Mapr AI'), href: '#/settings', actionLabel: 'Settings' });
    const toast = { show: vi.fn() };
    await claimPhotoBonusAndTell(LM, toast, { uid: 'u1', landmark: place });
    expect(toast.show).not.toHaveBeenCalled();
  });

  it('a later check-in (after the window) is told again', async () => {
    vi.useFakeTimers();
    try {
      const toast = { show: vi.fn() };
      await claimPhotoBonusAndTell(LM, toast, { uid: 'u1', landmark: place });
      vi.setSystemTime(Date.now() + AI_OFF_TOLD_MS + 1);
      await claimPhotoBonusAndTell(LM, toast, { uid: 'u1', landmark: place });
      expect(toast.show).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
