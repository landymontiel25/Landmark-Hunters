import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import MIAMI from './miami.json' with { type: 'json' };
import { TRIVIA_LANDMARK_IDS, getTriviaQuiz, hasTriviaQuiz } from './index.js';
import { TRIVIA_REGION_FILES } from './build.js';
import { MIAMI_LANDMARKS } from '../landmarks.miami.js';
import { scoreAnswers } from '../../lib/landmarkQuizScoring.js';

// Checks on the shipped Miami quizzes themselves, not the loader.
const EXPECTED_IDS = [
  'wynwood-walls',
  'vizcaya-museum-and-gardens',
  'lincoln-road',
  'bayside-marketplace',
  'perez-art-museum-miami',
  'miami-design-district',
  'espanola-way',
  'freedom-tower',
  'frost-museum-of-science',
  'south-pointe-park-and-pier',
  'kaseya-center',
  'loandepot-park',
  'bayfront-park',
  'the-biltmore-hotel',
  'venetian-pool',
  'fairchild-tropical-botanic-garden',
  'brickell-city-centre',
  'matheson-hammock-park',
  'deering-estate',
  'institute-of-contemporary-art-miami',
];

const OPINION_WORDS = /\b(famous|famed|renowned|iconic|best|stunning|legendary|world-class)\b/i;

const quizzes = Object.entries(MIAMI);

describe('Miami trivia content', () => {
  it('ships exactly the twenty planned landmarks, in order', () => {
    expect(Object.keys(MIAMI)).toEqual(EXPECTED_IDS);
    // Other regions ship quizzes too, so only Miami's own ids are checked.
    expect([...TRIVIA_LANDMARK_IDS].filter((id) => Object.hasOwn(MIAMI, id))).toEqual(Object.keys(MIAMI));
  });

  it('keys every quiz to a real Miami landmark that shows trivia', () => {
    const miamiIds = new Set(MIAMI_LANDMARKS.map((l) => l.id));
    for (const id of EXPECTED_IDS) {
      expect(miamiIds.has(id), id).toBe(true);
      expect(hasTriviaQuiz(id), id).toBe(true);
    }
  });

  it('gives no quiz to any other Miami landmark', () => {
    expect(hasTriviaQuiz('calle-ocho')).toBe(false);
    for (const { id } of MIAMI_LANDMARKS) {
      if (!EXPECTED_IDS.includes(id)) expect(hasTriviaQuiz(id), id).toBe(false);
    }
  });

  it('has 200 questions, ten per quiz, difficulty 1 to 10 in order', () => {
    expect(quizzes.reduce((n, [, qs]) => n + qs.length, 0)).toBe(200);
    for (const [id, qs] of quizzes) {
      expect(qs.length, id).toBe(10);
      expect(qs.map((q) => q.difficulty), id).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    }
  });

  it('has whole questions: four unique choices, an answer, a one-line explanation and a source', () => {
    for (const [id, qs] of quizzes) {
      qs.forEach((q, i) => {
        const where = `${id} #${i + 1}`;
        expect(typeof q.prompt === 'string' && q.prompt.trim() !== '', where).toBe(true);
        expect(q.choices.length, where).toBe(4);
        expect(q.choices.every((c) => typeof c === 'string' && c.trim() !== ''), where).toBe(true);
        expect(new Set(q.choices.map((c) => c.trim())).size, where).toBe(4);
        expect(Number.isInteger(q.answerIndex) && q.answerIndex >= 0 && q.answerIndex <= 3, where).toBe(true);
        expect(typeof q.explanation === 'string' && q.explanation.trim() !== '', where).toBe(true);
        expect(q.explanation.includes('\n'), where).toBe(false);
        expect(q.explanation.length, where).toBeLessThanOrEqual(140);
        expect(q.source, where).toMatch(/^https?:\/\/\S+$/);
      });
    }
  });

  it('uses no dashes and no opinion words', () => {
    const text = JSON.stringify(MIAMI);
    expect(text.includes('—')).toBe(false);
    expect(text.includes('–')).toBe(false);
    for (const [id, qs] of quizzes) {
      qs.forEach((q, i) => {
        expect(q.prompt, `${id} #${i + 1} prompt`).not.toMatch(OPINION_WORDS);
        expect(q.explanation, `${id} #${i + 1} explanation`).not.toMatch(OPINION_WORDS);
      });
    }
  });

  it('scores a perfect run at exactly 100', () => {
    for (const id of EXPECTED_IDS) {
      const qs = getTriviaQuiz(id);
      expect(scoreAnswers(qs, qs.map((q) => q.answerIndex)).score, id).toBe(100);
    }
  });
});

// Every region's file, not just Miami's: the server files a run under the
// region whose file lists the landmark, so an id may live in one file only.
describe('trivia ids across regions', () => {
  const dir = fileURLToPath(new URL('.', import.meta.url));
  const jsonFiles = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();

  it('every quiz file in this folder is listed in TRIVIA_REGION_FILES', () => {
    expect(jsonFiles).toEqual(Object.values(TRIVIA_REGION_FILES).sort());
  });

  it('no landmark id appears in more than one region file', () => {
    const seen = new Map();
    const dupes = [];
    for (const file of jsonFiles) {
      for (const id of Object.keys(JSON.parse(readFileSync(`${dir}/${file}`, 'utf8')))) {
        if (seen.has(id)) dupes.push(`${id} (${seen.get(id)}, ${file})`);
        else seen.set(id, file);
      }
    }
    expect(dupes).toEqual([]);
  });
});
