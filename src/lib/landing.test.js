import { describe, it, expect } from 'vitest';
import {
  FALLBACK_AIRPORTS,
  LANDING_COOLDOWN_MS,
  evaluateLandingEvidence,
  isMajorAirportPlace,
  landingMessage,
  mergeAirportPlaces,
  stepLanding,
} from './landing';

const SLC = FALLBACK_AIRPORTS[0];
const MIA = { id: 'osm-w113657169', name: 'Miami International Airport', region: 'miami', regionId: 'miami', lat: 25.795541, lng: -80.291882, categories: ['airports'], topic: 'airport', checkInRadiusMeters: 1500 };
const NOW = 1_800_000_000_000;
const atSlc = (over = {}) => ({ lat: SLC.lat, lng: SLC.lng, accuracy: 30, timestamp: NOW, ...over });
// Miami, about 3,100 km from Salt Lake City: the departure fix.
const fromMiami = (hoursAgo = 6) => ({ lat: 25.76, lng: -80.19, accuracy: 30, timestamp: NOW - hoursAgo * 3600_000 });
// Park City, about 35 km from the airport: a drive, not a flight.
const fromParkCity = (hoursAgo = 1) => ({ lat: 40.6461, lng: -111.498, accuracy: 30, timestamp: NOW - hoursAgo * 3600_000 });

describe('which places are major airports', () => {
  it('counts the airports category, an airport topic, and airport in the name or id', () => {
    expect(isMajorAirportPlace(MIA)).toBe(true);
    expect(isMajorAirportPlace(SLC)).toBe(true);
    expect(isMajorAirportPlace({ id: 'x', name: 'Some Place', lat: 1, lng: 2, topic: 'aerodrome' })).toBe(true);
    expect(isMajorAirportPlace({ id: 'fort-lauderdale-airport', name: 'Fort Lauderdale', lat: 1, lng: 2 })).toBe(true);
    expect(isMajorAirportPlace({ id: 'x', name: 'Heathrow Airport', lat: 1, lng: 2 })).toBe(true);
  });

  it('leaves out seaplane bases, heliports and ordinary places', () => {
    expect(isMajorAirportPlace({ id: 'osm-n1', name: 'Miami Seaplane Base', lat: 1, lng: 2, categories: ['airports'], topic: 'airport' })).toBe(false);
    expect(isMajorAirportPlace({ id: 'x', name: 'Downtown Heliport', lat: 1, lng: 2, categories: ['airports'] })).toBe(false);
    expect(isMajorAirportPlace({ id: 'bell', name: 'Liberty Bell', lat: 1, lng: 2, categories: ['history-culture'] })).toBe(false);
    expect(isMajorAirportPlace(null)).toBe(false);
    expect(isMajorAirportPlace({ id: 'x', name: 'Nowhere Airport' })).toBe(false);
  });

  it('the SLC fallback steps aside once the catalog has the airport, under any id or name variant', () => {
    expect(mergeAirportPlaces([MIA]).map((p) => p.id)).toEqual([MIA.id, SLC.id]);
    const catalogSlc = { ...SLC, id: 'salt-lake-city-international-airport', landingFallback: undefined };
    expect(mergeAirportPlaces([MIA, catalogSlc]).map((p) => p.id)).toEqual([MIA.id, catalogSlc.id]);
    const variant = { ...SLC, id: 'osm-w999', name: 'Salt Lake City Intl Airport' };
    expect(mergeAirportPlaces([variant]).map((p) => p.id)).toEqual(['osm-w999']);
    const sameId = { ...SLC, landingFallback: undefined };
    expect(mergeAirportPlaces([sameId])).toHaveLength(1);
  });
});

describe('landing evidence (the server judgment)', () => {
  it('a far prior fix at plane speed is a landing', () => {
    const v = evaluateLandingEvidence({ place: SLC, fix: atSlc(), priorFix: fromMiami(), nowMs: NOW });
    expect(v).toMatchObject({ ok: true, evidence: 'far' });
    expect(v.priorDistanceMeters).toBeGreaterThan(2_500_000);
  });

  it('a watched descent is a landing: 20 km out, two minutes ago', () => {
    const prior = { lat: SLC.lat + 20_000 / 111_195, lng: SLC.lng, accuracy: 30, timestamp: NOW - 2 * 60_000 };
    expect(evaluateLandingEvidence({ place: SLC, fix: atSlc(), priorFix: prior, nowMs: NOW })).toMatchObject({ ok: true, evidence: 'fast' });
  });

  it('driving in from Park City is not a landing, and neither is living next door', () => {
    expect(evaluateLandingEvidence({ place: SLC, fix: atSlc(), priorFix: fromParkCity(), nowMs: NOW })).toMatchObject({ ok: false, reason: 'not-a-landing' });
    const nextDoor = { lat: SLC.lat + 2000 / 111_195, lng: SLC.lng, accuracy: 30, timestamp: NOW - 3600_000 };
    expect(evaluateLandingEvidence({ place: SLC, fix: atSlc(), priorFix: nextDoor, nowMs: NOW }).ok).toBe(false);
    expect(evaluateLandingEvidence({ place: SLC, fix: atSlc(), priorFix: null, nowMs: NOW })).toMatchObject({ ok: false, reason: 'no-prior-fix' });
  });

  it('refuses a fix outside the airport, a stale or mocked fix, impossible travel and a home airport', () => {
    const far = atSlc({ lat: SLC.lat + 20_000 / 111_195 });
    expect(evaluateLandingEvidence({ place: SLC, fix: far, priorFix: fromMiami(), nowMs: NOW })).toMatchObject({ ok: false, reason: 'too-far' });
    expect(evaluateLandingEvidence({ place: SLC, fix: atSlc({ timestamp: NOW - 3600_000 }), priorFix: fromMiami(), nowMs: NOW })).toMatchObject({ ok: false, reason: 'stale-fix' });
    expect(evaluateLandingEvidence({ place: SLC, fix: atSlc({ mocked: true }), priorFix: fromMiami(), nowMs: NOW }).ok).toBe(false);
    expect(evaluateLandingEvidence({ place: SLC, fix: atSlc(), priorFix: fromMiami(0.5), nowMs: NOW })).toMatchObject({ ok: false, reason: 'impossible-travel' });
    const home = { lat: SLC.lat, lng: SLC.lng };
    expect(evaluateLandingEvidence({ place: SLC, fix: atSlc(), priorFix: fromMiami(), nowMs: NOW, home, homeRadiusMeters: 804.672 })).toMatchObject({ ok: false, reason: 'near-home' });
  });

  it('names the state, the Utah example', () => {
    expect(landingMessage(SLC, { state: 'Utah', city: 'Park City', name: 'Park City' })).toBe(
      'You landed in Utah. Check in at Salt Lake City International Airport for its points plus 10 extra.'
    );
  });
});

describe('stepLanding: once per landing', () => {
  const airports = [SLC, MIA];
  const run = (fixes, start = { lastOutsideFix: null, airports: {} }) => {
    let state = start;
    const candidates = [];
    for (const fix of fixes) {
      const r = stepLanding(fix, state, { airports, now: fix.timestamp });
      state = r.state;
      if (r.candidate) candidates.push(r.candidate);
    }
    return { state, candidates };
  };

  it('asks once on arrival from far away, then never while sitting or after a restart inside', () => {
    const start = { lastOutsideFix: fromMiami(), airports: {} };
    const first = run([atSlc(), atSlc({ timestamp: NOW + 60_000 }), atSlc({ timestamp: NOW + 3600_000 })], start);
    expect(first.candidates).toHaveLength(1);
    expect(first.candidates[0].airport.id).toBe(SLC.id);
    const restarted = run([atSlc({ timestamp: NOW + 2 * 3600_000 })], first.state);
    expect(restarted.candidates).toHaveLength(0);
  });

  it('a drive in never asks: the last outside fix follows the road', () => {
    const fixes = [60, 45, 30, 20, 13].map((km, i) => ({
      lat: SLC.lat + (km * 1000) / 111_195,
      lng: SLC.lng,
      accuracy: 30,
      timestamp: NOW - (5 - i) * 20 * 60_000,
    }));
    const { candidates, state } = run([...fixes, atSlc()]);
    expect(candidates).toHaveLength(0);
    expect(state.airports['park-city/' + SLC.id].inside).toBe(true);
  });

  it('leaving past the exit radius and landing again after the cooldown asks again; inside it, it does not', () => {
    const start = { lastOutsideFix: fromMiami(), airports: {} };
    const landed = run([atSlc()], start);
    expect(landed.candidates).toHaveLength(1);
    // Out to Park City and straight back the same day: no second ask.
    const backSameDay = run(
      [
        { ...fromParkCity(0), timestamp: NOW + 2 * 3600_000 },
        { ...fromMiami(0), timestamp: NOW + 8 * 3600_000 },
        atSlc({ timestamp: NOW + 14 * 3600_000 }),
      ],
      landed.state
    );
    expect(backSameDay.candidates).toHaveLength(0);
    // The same trip after the cooldown: a new landing asks again.
    const t = NOW + LANDING_COOLDOWN_MS + 3600_000;
    const backLater = run(
      [
        { ...fromParkCity(0), timestamp: t },
        { lat: 25.76, lng: -80.19, accuracy: 30, timestamp: t + 6 * 3600_000 },
        atSlc({ timestamp: t + 12 * 3600_000 }),
      ],
      landed.state
    );
    expect(backLater.candidates).toHaveLength(1);
  });

  it('jitter at the edge does not re-arm the prompt', () => {
    const start = { lastOutsideFix: fromMiami(), airports: {} };
    const edge = [0, 3, 6, 3, 7, 0].map((km, i) => atSlc({ lat: SLC.lat + (km * 1000) / 111_195, timestamp: NOW + i * 60_000 }));
    expect(run(edge, start).candidates).toHaveLength(1);
  });
});
