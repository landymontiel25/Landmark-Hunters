// D3 (2026-12-31): every word about check-in proof follows the check-in
// radius (maprConstants CHECKIN_RADIUS_ON), in both states, and with the
// radius ON the phone's distance rule and the server's verify agree.
import { describe, it, expect } from 'vitest';
import { visitBadge, visitPhrase, afterVisit, presenceProven, checkinProofLine, fairPlaySections, legalCheckinLine, VISITS_PROVEN } from './visitProof.js';
import { CHECKIN_RADIUS_ON } from './maprConstants.js';
import { presenceLabel, checkPresence } from './presence.js';
import { checkinBlockReason, BLOCK_MESSAGES, radiusFor } from './checkinRules.js';

const text = (sections) => sections.flatMap((s) => [s.h, ...s.blocks.flat()]).join(' ');
const PROOF_WORDS = /verified visit|location-proven|proves you|confirmed by location|server checks a fresh GPS/i;

describe('visitProof follows the check-in radius switch', () => {
  it('ships with the switch it reads', () => {
    expect(VISITS_PROVEN).toBe(CHECKIN_RADIUS_ON);
  });

  it('radius OFF: honor system everywhere, never "verified"', () => {
    expect(visitBadge(false)).toBe('Checked in');
    expect(visitPhrase(false)).toBe('checked in');
    expect(afterVisit(false)).toBe('after a check-in');
    expect(checkinProofLine(false)).toMatch(/honor system/);
    expect(checkinProofLine(false)).toMatch(/no location proof/);
    expect(legalCheckinLine(false)).toMatch(/honor system/);
    const rules = text(fairPlaySections(false));
    expect(rules).toMatch(/honor system/);
    expect(rules).toMatch(/"Checked in" instead of "Verified visit"/);
    expect(rules.replace('"Checked in" instead of "Verified visit"', '')).not.toMatch(PROOF_WORDS);
  });

  it('radius ON: the place check, its distances, the failure reasons and the retry', () => {
    expect(visitBadge(true)).toBe('Verified visit');
    expect(visitPhrase(true)).toBe('verified visit');
    expect(afterVisit(true)).toBe('after a verified visit');
    expect(checkinProofLine(true)).toMatch(/only at the place/);
    const rules = text(fairPlaySections(true));
    expect(rules).not.toMatch(/honor system/);
    expect(rules).toMatch(/30 m for a single landmark, 60 m indoors, 150 m/);
    expect(rules).toMatch(/too far away, too weak a signal, or the location came too late/);
    expect(rules).toMatch(/check in again/);
  });

  it('both states: who earns, who sees the boards, fair play', () => {
    for (const proven of [true, false]) {
      const rules = text(fairPlaySections(proven));
      expect(rules).toMatch(/verified email, a phone number, or a Google or Apple sign-in/);
      expect(rules).toMatch(/signed in to see them/);
      expect(rules).toMatch(/No fake check-ins, faked locations, scripts/);
    }
  });

  it("a check-in's own label says 'Verified visit' only when a GPS reading placed it", () => {
    expect(presenceProven({ verified: true })).toBe(true);
    expect(presenceProven({ verified: true, radiusOff: true })).toBe(false);
    expect(presenceProven({ verified: true, adminAnywhere: true })).toBe(false);
    expect(presenceProven({ verified: false, reason: 'too-far' })).toBe(false);
    expect(presenceLabel({ verified: true, version: 2 })).toBe('Verified visit');
    expect(presenceLabel({ verified: true, radiusOff: true })).toBe('Checked in');
    expect(presenceLabel({ verified: false, reason: 'too-far' })).toBe('Not verified: too far away');
  });
});

// With the radius ON (the phone's anywhere switch off), what the phone lets
// through and what api/verify-checkin.js (checkPresence) verifies match.
describe('radius ON: the phone and the server agree', () => {
  const bell = { id: 'bell', name: 'Liberty Bell', lat: 39.9496, lng: -75.1503, categories: ['history-culture'] };
  const NOW = Date.parse('2026-12-31T15:00:00Z');
  const fixAt = (meters, accuracy = 10) => ({ lat: bell.lat + meters / 111195, lng: bell.lng, accuracy, timestamp: NOW - 1000 });
  const server = (fix) => checkPresence({ place: bell, fix, nowMs: NOW, checkinAtMs: NOW - 5000, last: null });

  it('at the place: the phone allows it and the server verifies it', () => {
    const fix = fixAt(5);
    expect(checkinBlockReason(fix, bell, { anywhere: false })).toBe(null);
    expect(server(fix)).toMatchObject({ verified: true, reason: null });
  });

  it('far away: the phone says "Get closer" (too-far) and the server says too-far too', () => {
    const fix = fixAt(radiusFor(bell) + 500);
    expect(checkinBlockReason(fix, bell, { anywhere: false })).toBe('too-far');
    expect(BLOCK_MESSAGES['too-far']).toMatch(/at this place/);
    expect(server(fix)).toMatchObject({ verified: false, reason: 'too-far' });
    expect(presenceLabel(server(fix))).toBe('Not verified: too far away');
  });

  it('a weak signal: blocked on the phone, not verified on the server', () => {
    const fix = fixAt(5, 500);
    expect(checkinBlockReason(fix, bell, { anywhere: false })).toBe('weak-signal');
    expect(server(fix)).toMatchObject({ verified: false, reason: 'weak-signal' });
  });

  it('with the radius OFF the phone never blocks (anywhere), and the copy says honor system', () => {
    expect(checkinBlockReason(fixAt(5000), bell, { anywhere: true })).toBe(null);
    expect(checkinProofLine(false)).toMatch(/from anywhere/);
  });
});
