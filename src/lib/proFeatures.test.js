// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('./firebase', () => ({ db: null, storage: null, auth: null, appCheckInstance: null }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({}) }));
vi.mock('./leaderboard', () => ({ uploadCheckinPhotoFile: vi.fn(), addCheckinPhotoURL: vi.fn() }));

const { PRO_FEATURES, PRO_FEATURE_IDS, hasProFeature, proFeatureSentence } = await import('./proFeatures');
const { OFFLINE_FREE_PER_DAY } = await import('./presence');
const { offlineLimitMessage } = await import('./offlineCheckins');

// One list of what Pro unlocks, and only what the code gates.
describe('proFeatures', () => {
  it('lists only more than the free offline check-ins a day', () => {
    expect(PRO_FEATURE_IDS).toEqual(['unlimitedOfflineCheckins']);
    expect(PRO_FEATURES[0]).toMatchObject({ title: 'Unlimited offline check-ins', detail: `Free accounts get ${OFFLINE_FREE_PER_DAY} a day.` });
    expect(proFeatureSentence()).toBe('Unlimited offline check-ins');
  });

  it('every listed feature is gated in the code by its id', () => {
    const gate = readFileSync('src/lib/offlineCheckins.js', 'utf8');
    for (const id of PRO_FEATURE_IDS) expect(gate).toContain(`hasProFeature('${id}'`);
  });

  it('a listed feature needs Pro; anything else is free', () => {
    expect(hasProFeature('unlimitedOfflineCheckins', true)).toBe(true);
    expect(hasProFeature('unlimitedOfflineCheckins', false)).toBe(false);
    expect(hasProFeature('somethingElse', false)).toBe(true);
  });

  it("the paywall and the trial screen promise nothing that isn't on the list", () => {
    for (const f of ['src/components/monetization/PaywallScreen.jsx', 'src/components/monetization/TrialOfferScreen.jsx']) {
      const src = readFileSync(f, 'utf8');
      expect(src).toContain('PRO_FEATURES');
      expect(src).not.toMatch(/plans your whole day|remembers what you like|gets better every trip|full access/);
      expect(src).not.toMatch(/\$\d/);
    }
  });

  it("with the paywall off the offline limit message doesn't mention Pro", () => {
    expect(offlineLimitMessage(true)).toContain('Pro has no limit');
    expect(offlineLimitMessage(false)).not.toMatch(/Pro/);
  });
});
