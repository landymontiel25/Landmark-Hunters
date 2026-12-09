import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: { increment: (n) => ({ __inc: n }), serverTimestamp: () => 'now' } }));
vi.mock('../../api/_lib/firebaseAdmin.js', () => ({ adminDb: () => null }));

const { MIAMI_LANDMARKS } = await import('./landmarks.miami.js');
const { TRIVIA_ANSWERS } = await import('../../api/_lib/triviaAnswers.js');
const { answerMission } = await import('../../api/_lib/missionAnswer.js');
const { getLandmark } = await import('./regions.js');
const { ensureServerPlacePacks } = await import('../../api/_lib/placePacks.js');

// A mission for every Miami place (owner, 2026-11-29): the 142 hand-picked
// landmarks and every imported place in the Miami packs.
const AUTHORED = JSON.parse(fs.readFileSync('scripts/missions/miami.json', 'utf8'));
const packPlaces = fs.readdirSync('public/places/miami').flatMap((f) => JSON.parse(fs.readFileSync(`public/places/miami/${f}`, 'utf8')));
const ALL = [...MIAMI_LANDMARKS, ...packPlaces];
const WORDS = Object.fromEntries('zero one two three four five six seven eight nine ten eleven twelve'.split(' ').map((w, i) => [String(i), w]));

describe('Miami missions', () => {
  it('every Miami place has a mission, trivia or photo', () => {
    expect(MIAMI_LANDMARKS.length).toBe(142);
    // 1011: 12 imported places closed for good dropped (2026-12-08).
    expect(ALL.length).toBe(1011);
    for (const l of ALL) {
      expect(['trivia', 'photo'], l.id).toContain(l.mission?.type);
      expect(l.mission.text, l.id).toBeTruthy();
    }
  });

  it('trivia: four distinct options, the answer only on the server, no em dashes', () => {
    for (const l of ALL.filter((x) => x.mission.type === 'trivia')) {
      const m = l.mission;
      expect(m.options, l.id).toHaveLength(4);
      expect(new Set(m.options).size, l.id).toBe(4);
      expect(m.answer, l.id).toBeUndefined();
      expect(m.fact, l.id).toBeUndefined();
      const right = TRIVIA_ANSWERS[l.id];
      expect(Number.isInteger(right) && right >= 0 && right < 4, l.id).toBe(true);
    }
    expect(JSON.stringify(ALL.map((l) => l.mission))).not.toMatch(/[–—]/);
  });

  it('each trivia answer comes from a fact in that place\'s own data (sourced, for imported places)', () => {
    for (const l of ALL.filter((x) => x.mission.type === 'trivia')) {
      const a = AUTHORED[l.id];
      expect(l.facts, l.id).toContain(a.fact);
      if (l.id.startsWith('osm-')) {
        expect(l.factSources?.[a.fact], l.id).toMatch(/^https?:\/\//);
        expect(l.mission.source, l.id).toBe(l.factSources[a.fact]);
      }
      // Any number in the right option is in the fact.
      const fact = a.fact.replace(/,/g, '').toLowerCase();
      for (const n of a.options[a.answer].match(/\d+/g) || []) expect(fact.includes(n) || fact.includes(WORDS[n]), `${l.id}: ${n}`).toBe(true);
      expect(a.options[a.answer]).toBe(l.mission.options[TRIVIA_ANSWERS[l.id]]);
    }
  });

  it('photo missions are specific: no two places share the same text', () => {
    const texts = ALL.filter((x) => x.mission.type === 'photo').map((x) => x.mission.text.toLowerCase());
    expect(new Set(texts).size).toBe(texts.length);
  });
});

function fakeDb(checkins) {
  const docs = new Map();
  return {
    docs,
    collection: (name) => ({
      doc: (id) => ({ path: `${name}/${id}` }),
      where: () => ({ where: () => ({ get: async () => ({ docs: checkins.map((c) => ({ data: () => c })) }) }) }),
    }),
    runTransaction: async (fn) =>
      fn({
        get: async (r) => ({ exists: docs.has(r.path), data: () => docs.get(r.path) }),
        create: (r, d) => docs.set(r.path, d),
        set: (r, d) => docs.set(r.path, { ...(docs.get(r.path) || {}), ...d }),
      }),
  };
}

describe('a Miami trivia mission after a verified check-in (server)', () => {
  const verified = [{ userId: 'u', landmarkId: 'x', visited: true, ratingOnly: false, presence: { verified: true } }];

  it('a hand-picked landmark: the right answer pays +10, once', async () => {
    const id = MIAMI_LANDMARKS.find((l) => l.mission.type === 'trivia').id;
    const db = fakeDb(verified);
    expect(await answerMission(db, 'u', 'miami', id, TRIVIA_ANSWERS[id], '2026-11-29')).toMatchObject({ awarded: 10, correct: true });
    expect((await answerMission(db, 'u', 'miami', id, TRIVIA_ANSWERS[id], '2026-11-29')).reason).toBe('already');
  });

  it('an imported place (loaded from its pack): a wrong answer pays 0, and no check-in means no answer', async () => {
    await ensureServerPlacePacks();
    const place = packPlaces.find((p) => p.mission.type === 'trivia');
    expect(getLandmark('miami', place.id)?.mission?.type).toBe('trivia');
    const wrong = (TRIVIA_ANSWERS[place.id] + 1) % 4;
    expect(await answerMission(fakeDb(verified), 'u', 'miami', place.id, wrong, '2026-11-29')).toMatchObject({ awarded: 0, correct: false });
    expect((await answerMission(fakeDb([]), 'u', 'miami', place.id, wrong, '2026-11-29')).reason).toBe('no-checkin');
  });
});
