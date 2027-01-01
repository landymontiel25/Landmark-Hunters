// D3 (2026-12-31): the check-in radius switched back ON (the constant
// mocked). Everything that reads it by default turns to "verified" words,
// and an ordinary account is held to the distance rule on the phone.
// api/verify-checkin.test.js runs the server the same way (radius on) and
// api/verify-checkin.radiusoff.test.js with it off.
import { describe, it, expect, vi } from 'vitest';

vi.mock('./maprConstants.js', async (orig) => ({ ...(await orig()), CHECKIN_RADIUS_ON: true }));

const { VISITS_PROVEN, visitBadge, visitPhrase, fairPlaySections, legalCheckinLine } = await import('./visitProof.js');
const { checksInAnywhere } = await import('./admins.js');
const { offlineHint } = await import('./offlineCheckins.js');
const { syncedNotice } = await import('./offlineCheckins.js');

describe('check-in radius ON (mocked)', () => {
  it('the defaults say "Verified visit"', () => {
    expect(VISITS_PROVEN).toBe(true);
    expect(visitBadge()).toBe('Verified visit');
    expect(visitPhrase()).toBe('verified visit');
    expect(legalCheckinLine()).toMatch(/GPS/);
    expect(fairPlaySections()[0].blocks.flat().join(' ')).toMatch(/only at the place/);
  });

  it('an ordinary account is held to the distance rule; signed out never checks in', () => {
    expect(checksInAnywhere({ uid: 'u', email: 'someone@example.com' })).toBe(false);
    expect(checksInAnywhere(null)).toBe(false);
  });

  it('offline copy names the distance, and a synced check-in is "verified"', () => {
    expect(offlineHint()).toMatch(/within 30 meters/);
    expect(syncedNotice('Nippers', { saved: true, verified: true, awarded: 100 })).toBe("Your offline check-in at Nippers synced and it's verified. +100 points.");
  });
});
