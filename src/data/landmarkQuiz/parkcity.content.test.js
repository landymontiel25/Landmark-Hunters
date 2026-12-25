import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import PARK from './parkcity.json' with { type: 'json' };
import { getTriviaQuiz, hasTriviaQuiz } from './index.js';
import { TRIVIA_REGION_FILES } from './build.js';
import { PARK_CITY_LANDMARKS } from '../landmarks.parkcity.js';
import { problems } from '../factRules.js';
import { scoreAnswers } from '../../lib/landmarkQuizScoring.js';

// Checks on the shipped Park City quizzes themselves, not the loader. Every
// key in parkcity.json is checked, and EXPECTED_IDS pins which landmarks have
// one: 25 of 27 (resort-center-ice-rink and snowed-inn-sleigh-company lack
// enough sourced facts).
const EXPECTED_IDS = [
  'alf-engen-ski-museum',
  'banksy-camera-man-and-flower',
  'bogan-boarding-house',
  'canyons-village-park-city',
  'deer-valley-snow-park-lodge',
  'ecker-hill-ski-jump',
  'egyptian-theatre-park-city',
  'franz-the-bear',
  'guardsman-pass-overlook',
  'historic-main-street-park-city',
  'jordanelle-state-park-hailstone',
  'kimball-art-center',
  'mcpolin-farm',
  'miners-park-park-city',
  'mountain-coaster-park-city',
  'park-city-ice-arena',
  'park-city-mountain-village',
  'park-city-museum',
  'round-valley-quinns-junction',
  'ski-beach-canyons',
  'swaner-preserve-ecocenter',
  'town-lift-plaza',
  'utah-olympic-park',
  'washington-school-house',
  'woodward-park-city',
];
const OPINION_WORDS = /\b(famous|famed|renowned|iconic|best|stunning|legendary|world-class)\b/i;
// Only these factRules labels fail a quiz line; prices, hours and the rest
// stay fair game for trivia.
const BLOCKED = ['opinion', 'ranking'];

const quizzes = Object.entries(PARK);
const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

describe('Park City trivia content', () => {
  it('ships a Park City quiz file', () => {
    expect(TRIVIA_REGION_FILES['park-city']).toBe('parkcity.json');
  });

  it('has quizzes for exactly the expected 25 Park City landmarks', () => {
    expect(Object.keys(PARK).sort()).toEqual(EXPECTED_IDS);
    const parkIds = new Set(PARK_CITY_LANDMARKS.map((l) => l.id));
    for (const id of EXPECTED_IDS) expect(parkIds.has(id), id).toBe(true);
  });

  it('keys every quiz to a real Park City landmark that shows trivia', () => {
    const parkIds = new Set(PARK_CITY_LANDMARKS.map((l) => l.id));
    for (const [id] of quizzes) {
      expect(parkIds.has(id), id).toBe(true);
      expect(hasTriviaQuiz(id), id).toBe(true);
    }
  });

  it('has ten questions per quiz, difficulty 1 to 10 in order', () => {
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
        expect(q.source.toLowerCase().includes('landmarkhunters'), where).toBe(false);
      });
    }
  });

  it('uses no dashes and no opinion words', () => {
    const text = readFileSync(fileURLToPath(new URL('./parkcity.json', import.meta.url)), 'utf8');
    expect(text.includes('\u2014')).toBe(false);
    expect(text.includes('\u2013')).toBe(false);
    for (const [id, qs] of quizzes) {
      qs.forEach((q, i) => {
        expect(q.prompt, `${id} #${i + 1} prompt`).not.toMatch(OPINION_WORDS);
        expect(q.explanation, `${id} #${i + 1} explanation`).not.toMatch(OPINION_WORDS);
      });
    }
  });

  it('breaks no opinion or ranking fact rule in prompts, choices or explanations', () => {
    const bad = [];
    for (const [id, qs] of quizzes) {
      qs.forEach((q, i) => {
        const lines = [['prompt', q.prompt], ['explanation', q.explanation], ...q.choices.map((c, j) => [`choice ${j + 1}`, c])];
        for (const [kind, text] of lines) {
          const hit = problems(text).filter((p) => BLOCKED.includes(p));
          if (hit.length) bad.push(`${id} #${i + 1} ${kind} [${hit.join(', ')}]: ${text}`);
        }
      });
    }
    expect(bad).toEqual([]);
  });

  it('names a 2025 or 2026 year with any award', () => {
    const bad = [];
    for (const [id, qs] of quizzes) {
      qs.forEach((q, i) => {
        for (const text of [q.prompt, q.explanation, ...q.choices]) {
          if (/\bawards?\b/i.test(text) && !/\b202[56]\b/.test(text)) bad.push(`${id} #${i + 1}: ${text}`);
        }
      });
    }
    expect(bad).toEqual([]);
  });

  it('asks no prompt twice', () => {
    const seen = new Map();
    const dupes = [];
    for (const [id, qs] of quizzes) {
      qs.forEach((q, i) => {
        const key = normalize(q.prompt);
        if (seen.has(key)) dupes.push(`${id} #${i + 1} repeats ${seen.get(key)}`);
        else seen.set(key, `${id} #${i + 1}`);
      });
    }
    expect(dupes).toEqual([]);
  });

  it('scores a perfect run at exactly 100', () => {
    for (const [id] of quizzes) {
      const qs = getTriviaQuiz(id);
      expect(scoreAnswers(qs, qs.map((q) => q.answerIndex)).score, id).toBe(100);
    }
  });
});
