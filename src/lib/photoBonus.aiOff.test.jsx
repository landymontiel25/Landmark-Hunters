// @vitest-environment jsdom
//
// With Mapr AI off, the photo bonus can't check the photo. Saying so once is
// enough: the check-in popup, the landmark page and the outbox (one queued
// photo after another) each used to say it again, and the banner stacked
// three times (Saddleback Express, 2027-01-01).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { claimPhotoBonusAndTell, photoBonusToast, AI_OFF_TOLD_MS, AI_OFF_TOLD_KEY, _resetAiOffTold } from './photoBonus';
import { makePhotoBonusHandler } from './photoBonusQueue';
import { AI_CONSENT_KEY, _resetAiConsent } from './aiConsent';
import { outboxNotice } from './outbox';
import { ToastProvider, useToast } from './ToastContext.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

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

  it('the outbox banner and the in-app one share a key, so they never stack', async () => {
    let toast;
    function Consumer() {
      toast = useToast();
      return null;
    }
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () => root.render(<ToastProvider><Consumer /></ToastProvider>));
    // The outbox says it first (nothing else had)...
    const out = await makePhotoBonusHandler()({ uid: 'u1', payload: { landmarkId: LM, landmark: place } });
    expect(out.key).toBe('photo-bonus-ai-off');
    await act(async () => outboxNotice(out.notice, out.tone, { href: out.href, actionLabel: out.actionLabel, key: out.key }));
    // ...and the same banner from the app, for another place a moment later, doesn't stack on it.
    await act(async () => {
      await claimPhotoBonusAndTell('red-pine-gondola', toast, { uid: 'u1', landmark: { id: 'red-pine-gondola', region: 'park-city' } });
    });
    expect(host.querySelectorAll('.toast')).toHaveLength(1);
    expect(host.querySelector('.toast-action').textContent).toBe('Settings');
    act(() => root.unmount());
  });

  it('what was said is kept on the phone: a relaunch (fresh module) does not say it again', async () => {
    const toast = { show: vi.fn() };
    await claimPhotoBonusAndTell(LM, toast, { uid: 'u1', landmark: place });
    expect(JSON.parse(localStorage.getItem(AI_OFF_TOLD_KEY))).toHaveProperty(LM);
    vi.resetModules();
    const fresh = await import('./photoBonusQueue');
    expect(await fresh.makePhotoBonusHandler()({ uid: 'u1', payload: { landmarkId: LM, landmark: place } })).toEqual({ done: true });
  });

  it('one place id on every path: a pre-rename check-in doc id counts as the landmark', async () => {
    // Renamed in San Francisco because another city had the same id (regions.js).
    const [region, oldId, newId] = ['san-francisco', 'the-battery', 'the-battery-sf'];
    const toast = { show: vi.fn() };
    // The popup with the landmark's own id, then the page with the old doc id.
    await claimPhotoBonusAndTell(newId, toast, { uid: 'u1', landmark: { id: newId, regionId: region } });
    await claimPhotoBonusAndTell(oldId, toast, { uid: 'u1', landmark: { id: newId, regionId: region } });
    // The outbox, with only the old id and the region.
    expect(await makePhotoBonusHandler()({ uid: 'u1', payload: { landmarkId: oldId, landmark: { id: oldId, region } } })).toEqual({ done: true });
    expect(toast.show).toHaveBeenCalledTimes(1);
  });
});
