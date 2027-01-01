// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }), appCheckHeaders: async () => ({}) }));
vi.mock('./apiBase', () => ({ API_BASE: 'https://api.example' }));
vi.mock('./firebase', () => ({ db: null, auth: { currentUser: { uid: 'u1', getIdToken: async () => 't' } }, storage: null }));

const consent = await import('./aiConsent');
const { _resetAiConsent, AI_CONSENT_KEY, AI_ROUTES, aiAllowed, aiConsent, aiFetch, aiFetchJson, aiRouteOf, applyAccountAiConsent, setAiConsent } = consent;
const { fetchPickReasons } = await import('./pickReasonsApi');
const { loadWhyGo, _resetWhyGo } = await import('./whyGoApi');
const { classifyInterest } = await import('./interestClassifier');
const { findRelatedStop } = await import('./habitNearby');
const { claimPhotoBonus, photoBonusToast } = await import('./photoBonus');
const { claimCommunityPhotoBonus } = await import('./communityPhotos');
const { postGuide } = await import('./guideDropper');
const { submitMissionPhoto } = await import('./missions');

let fetchSpy;
const aiCalls = () => fetchSpy.mock.calls.map(([url]) => String(url)).filter((u) => AI_ROUTES.some((r) => u.includes(`/api/${r}`)) || u.includes('/api/mission-answer'));

beforeEach(() => {
  // No default from the suite's setup file here: each test sets its own answer.
  delete globalThis.__lhAiConsentDefault;
  localStorage.clear();
  _resetAiConsent();
  _resetWhyGo();
  fetchSpy = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }));
  globalThis.fetch = fetchSpy;
});
afterEach(() => {
  globalThis.__lhAiConsentDefault = 'granted';
});

// Every client entry point to an AI-backed route, called the way the app calls it.
async function callEveryAiFeature() {
  const picks = [{ region: 'miami', id: 'a', pickType: 'usual' }];
  await fetchPickReasons(picks);
  await loadWhyGo([{ region: 'miami', id: 'a' }]);
  await classifyInterest('racing');
  await findRelatedStop({ coords: { lat: 25.7, lng: -80.2 }, placeName: 'Coffee', myProfile: { tasteIntro: 'x' }, savedInterests: ['food'], regionId: 'miami' });
  await claimPhotoBonus('lm1');
  await claimCommunityPhotoBonus({ region: 'miami', id: 'a', url: 'https://x/y.jpg' });
  await postGuide('guide-analyze', { uploadPath: 'p' });
  await submitMissionPhoto({ id: 'a', regionId: 'miami' }, 'https://x/y.jpg').catch(() => {});
  await aiFetchJson('https://api.example/api/plan-ai', { method: 'POST', body: '{}' }).catch(() => {});
  await aiFetchJson('https://api.example/api/verify-landmark', { method: 'POST', body: '{}' }).catch(() => {});
  await aiFetch('https://api.example/api/smart-search', { method: 'POST', body: '{}' }).catch(() => {});
}

describe('Mapr AI consent gate', () => {
  it('declining sends nothing to any AI route', async () => {
    await setAiConsent(false, { write: async () => {} });
    expect(aiConsent()).toBe('declined');
    await callEveryAiFeature();
    expect(aiCalls()).toEqual([]);
  });

  it('not asked yet also sends nothing', async () => {
    expect(aiConsent()).toBe(null);
    await callEveryAiFeature();
    expect(aiCalls()).toEqual([]);
  });

  it('allowing lets the same calls through', async () => {
    await setAiConsent(true, { write: async () => {} });
    await callEveryAiFeature();
    const hit = new Set(aiCalls().map((u) => /\/api\/([a-z-]+)/.exec(u)[1]));
    for (const r of ['pick-reasons', 'why-go', 'classify-interest', 'plan-ai', 'photo-bonus', 'community-photo-bonus', 'guide-analyze', 'mission-answer', 'verify-landmark', 'smart-search']) expect(hit.has(r)).toBe(true);
  });

  it('the gate throws a plain-words error with the ai-consent-required code', async () => {
    await setAiConsent(false, { write: async () => {} });
    await expect(aiFetchJson('https://api.example/api/plan-ai', {})).rejects.toMatchObject({ code: 'ai-consent-required', status: 403, userMessage: expect.stringContaining('Settings') });
    // Non-AI routes are never gated.
    await aiFetch('https://api.example/api/guide-publish', {});
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('turning it off (Settings) withdraws at once and writes the account', async () => {
    const write = vi.fn(async () => {});
    await setAiConsent(true, { uid: 'u1', write });
    expect(aiAllowed()).toBe(true);
    await setAiConsent(false, { uid: 'u1', write });
    expect(aiAllowed()).toBe(false);
    expect(localStorage.getItem(AI_CONSENT_KEY)).toBe('declined');
    expect(write.mock.calls).toEqual([['u1', true], ['u1', false]]);
    await fetchPickReasons([{ region: 'miami', id: 'a' }]);
    expect(aiCalls()).toEqual([]);
  });

  it("a failed account write doesn't undo the phone's answer", async () => {
    await setAiConsent(false, { uid: 'u1', write: async () => Promise.reject(new Error('offline')) });
    expect(aiConsent()).toBe('declined');
  });

  it("the account's answer wins on this phone; a missing one changes nothing", () => {
    applyAccountAiConsent('u1', { aiConsent: false });
    expect(aiConsent()).toBe('declined');
    applyAccountAiConsent('u1', { aiConsent: true });
    expect(aiConsent()).toBe('granted');
    applyAccountAiConsent('u1', {});
    expect(aiConsent()).toBe('granted');
  });

  it('a photo with Mapr AI off says how to earn the bonus', async () => {
    await setAiConsent(false, { write: async () => {} });
    const res = await claimPhotoBonus('lm1');
    expect(res).toEqual({ awarded: 0, reason: 'ai-off' });
    expect(photoBonusToast(res).message).toContain('Mapr AI');
  });

  it('knows the AI routes by URL', () => {
    expect(aiRouteOf('https://x/api/plan-ai')).toBe('plan-ai');
    expect(aiRouteOf('/api/why-go?x=1')).toBe('why-go');
    expect(aiRouteOf('/api/landmark-ratings')).toBe(null);
    expect(aiRouteOf('/api/places-autocomplete')).toBe(null);
  });
});
