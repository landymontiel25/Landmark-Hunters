import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { REGION_QUIZZES, TRIVIA_LANDMARK_IDS, buildTriviaIndex, getTriviaQuiz, hasTriviaQuiz, validTriviaQuiz } from './index.js';
import { TRIVIA_REGION_FILES, buildTriviaRegionIndex } from './build.js';

const question = (i) => ({
  prompt: `Question ${i + 1}?`,
  choices: ['One', 'Two', 'Three', 'Four'],
  answerIndex: i % 4,
  explanation: 'Because.',
  source: 'https://example.com/',
});
const goodQuiz = () => Array.from({ length: 10 }, (_, i) => question(i));
const withQuestion = (i, patch) => goodQuiz().map((q, j) => (j === i ? { ...q, ...patch } : q));

describe('validTriviaQuiz', () => {
  it('accepts ten whole questions', () => {
    expect(validTriviaQuiz(goodQuiz())).toBe(true);
  });

  it('rejects a malformed quiz', () => {
    expect(validTriviaQuiz(goodQuiz().slice(0, 9))).toBe(false);
    expect(validTriviaQuiz([...goodQuiz(), question(10)])).toBe(false);
    expect(validTriviaQuiz(withQuestion(3, { choices: ['a', 'b', 'c'] }))).toBe(false);
    expect(validTriviaQuiz(withQuestion(3, { choices: ['a', 'b', ' ', 'd'] }))).toBe(false);
    expect(validTriviaQuiz(withQuestion(3, { answerIndex: 4 }))).toBe(false);
    expect(validTriviaQuiz(withQuestion(3, { answerIndex: '1' }))).toBe(false);
    expect(validTriviaQuiz(withQuestion(3, { prompt: '' }))).toBe(false);
    expect(validTriviaQuiz(null)).toBe(false);
  });
});

describe('buildTriviaIndex', () => {
  it('keeps valid quizzes, drops malformed ones, merges regions', () => {
    const index = buildTriviaIndex([
      { 'good-one': goodQuiz(), 'broken-one': withQuestion(0, { answerIndex: -1 }) },
      { 'good-two': goodQuiz(), 'good-one': withQuestion(0, { prompt: 'Later file' }) },
      null,
    ]);
    expect(Object.keys(index).sort()).toEqual(['good-one', 'good-two']);
    expect(index['good-one'][0].prompt).toBe('Question 1?');
  });
});

describe('buildTriviaRegionIndex', () => {
  it('notes the region of the file that wins each landmark', () => {
    const { quizzes, regions } = buildTriviaRegionIndex([
      ['miami', { 'good-one': goodQuiz(), 'broken-one': withQuestion(0, { answerIndex: -1 }) }],
      ['philly', { 'good-two': goodQuiz(), 'good-one': goodQuiz() }],
    ]);
    expect(Object.keys(quizzes).sort()).toEqual(['good-one', 'good-two']);
    expect(regions).toEqual({ 'good-one': 'miami', 'good-two': 'philly' });
  });
});

describe('shipped trivia', () => {
  it('the app bundles exactly the region files the server reads', () => {
    expect(Object.keys(REGION_QUIZZES).sort()).toEqual(Object.keys(TRIVIA_REGION_FILES).sort());
  });

  it('exposes only valid quizzes', () => {
    for (const id of TRIVIA_LANDMARK_IDS) {
      expect(hasTriviaQuiz(id)).toBe(true);
      expect(validTriviaQuiz(getTriviaQuiz(id))).toBe(true);
    }
  });

  it('asks no prompt in two different landmark quizzes, across every region file', () => {
    const dir = fileURLToPath(new URL('.', import.meta.url));
    const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const seen = new Map();
    const dupes = [];
    for (const file of Object.values(TRIVIA_REGION_FILES)) {
      for (const [id, qs] of Object.entries(JSON.parse(readFileSync(`${dir}/${file}`, 'utf8')))) {
        for (const q of Array.isArray(qs) ? qs : []) {
          const key = normalize(String(q?.prompt ?? ''));
          if (!key) continue;
          const first = seen.get(key);
          if (first === undefined) seen.set(key, id);
          else if (first !== id) dupes.push(`${id} repeats ${first}: ${q.prompt}`);
        }
      }
    }
    expect(dupes).toEqual([]);
  });

  it('has no quiz for an unknown landmark', () => {
    expect(hasTriviaQuiz('no-such-landmark')).toBe(false);
    expect(getTriviaQuiz('no-such-landmark')).toBeNull();
    expect(hasTriviaQuiz('__proto__')).toBe(false);
  });
});
