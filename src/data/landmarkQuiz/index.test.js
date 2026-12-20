import { describe, it, expect } from 'vitest';
import { TRIVIA_LANDMARK_IDS, buildTriviaIndex, getTriviaQuiz, hasTriviaQuiz, validTriviaQuiz } from './index.js';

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

describe('shipped trivia', () => {
  it('exposes only valid quizzes', () => {
    for (const id of TRIVIA_LANDMARK_IDS) {
      expect(hasTriviaQuiz(id)).toBe(true);
      expect(validTriviaQuiz(getTriviaQuiz(id))).toBe(true);
    }
  });

  it('has no quiz for an unknown landmark', () => {
    expect(hasTriviaQuiz('no-such-landmark')).toBe(false);
    expect(getTriviaQuiz('no-such-landmark')).toBeNull();
    expect(hasTriviaQuiz('__proto__')).toBe(false);
  });
});
