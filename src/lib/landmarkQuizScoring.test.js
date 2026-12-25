import { describe, it, expect } from 'vitest';
import { TRIVIA_MAX_POINTS, TRIVIA_POINTS, scoreAnswers, triviaImprovement, paidRunsUsed, paidRunsLeft, LANDMARK_QUIZ_PAID_RUNS } from './landmarkQuizScoring.js';

// Ten questions whose right answer is choice (i % 4).
const QUIZ = TRIVIA_POINTS.map((_, i) => ({ prompt: `Q${i + 1}`, choices: ['a', 'b', 'c', 'd'], answerIndex: i % 4 }));
const RIGHT = QUIZ.map((q) => q.answerIndex);
const WRONG = QUIZ.map((q) => (q.answerIndex + 1) % 4);

describe('trivia points', () => {
  it('are ten values that sum to 100', () => {
    expect(TRIVIA_POINTS).toHaveLength(10);
    expect(TRIVIA_POINTS.reduce((a, b) => a + b, 0)).toBe(100);
    expect(TRIVIA_MAX_POINTS).toBe(100);
  });
});

describe('scoreAnswers', () => {
  it('scores a perfect run 100', () => {
    const { score, results } = scoreAnswers(QUIZ, RIGHT);
    expect(score).toBe(100);
    expect(results.every((r) => r.correct)).toBe(true);
    expect(results.map((r) => r.points)).toEqual(TRIVIA_POINTS);
  });

  it('scores all wrong 0', () => {
    const { score, results } = scoreAnswers(QUIZ, WRONG);
    expect(score).toBe(0);
    expect(results.every((r) => !r.correct && r.points === 0)).toBe(true);
  });

  it('scores a mixed run exactly', () => {
    // Right on questions 1, 3, 5, 9 and 10: 2 + 5 + 10 + 15 + 15.
    const answers = RIGHT.map((a, i) => ([0, 2, 4, 8, 9].includes(i) ? a : WRONG[i]));
    const { score, results } = scoreAnswers(QUIZ, answers);
    expect(score).toBe(47);
    expect(results[1]).toEqual({ correct: false, chosenIndex: WRONG[1], points: 0 });
    expect(results[9]).toEqual({ correct: true, chosenIndex: RIGHT[9], points: 15 });
  });

  it('counts unanswered as wrong and ignores extra answers', () => {
    const answers = [...RIGHT.slice(0, 8), null, undefined, 0, 1, 2];
    const { score, results } = scoreAnswers(QUIZ, answers);
    expect(score).toBe(70);
    expect(results).toHaveLength(10);
    expect(results[8]).toEqual({ correct: false, chosenIndex: null, points: 0 });
    expect(scoreAnswers(QUIZ, []).score).toBe(0);
  });

  it('rejects a quiz that is not ten questions', () => {
    expect(() => scoreAnswers(QUIZ.slice(0, 9), RIGHT)).toThrow();
    expect(() => scoreAnswers(null, RIGHT)).toThrow();
  });
});

describe('triviaImprovement', () => {
  it('pays 100 for a first perfect run, then 0 for a second', () => {
    const first = triviaImprovement(undefined, 100);
    expect(first).toEqual({ best: 100, delta: 100 });
    expect(triviaImprovement(first.best, 100)).toEqual({ best: 100, delta: 0 });
  });

  it('pays nothing and keeps the best for a worse run', () => {
    expect(triviaImprovement(75, 40)).toEqual({ best: 75, delta: 0 });
  });

  it('pays the difference for a better run', () => {
    const first = triviaImprovement(null, 40);
    expect(first).toEqual({ best: 40, delta: 40 });
    expect(triviaImprovement(first.best, 75)).toEqual({ best: 75, delta: 35 });
  });

  it('clamps inputs to whole numbers in 0-100', () => {
    expect(triviaImprovement(-20, 250)).toEqual({ best: 100, delta: 100 });
    expect(triviaImprovement(40.9, 75.5)).toEqual({ best: 75, delta: 35 });
    expect(triviaImprovement('abc', NaN)).toEqual({ best: 0, delta: 0 });
  });
});

// Three paid completions per quiz (owner, 2026-12-25).
describe('paidRunsUsed / paidRunsLeft', () => {
  it('no record: 0 used, 3 left', () => {
    expect(LANDMARK_QUIZ_PAID_RUNS).toBe(3);
    expect(paidRunsUsed(null)).toBe(0);
    expect(paidRunsLeft(undefined)).toBe(3);
  });

  it('reads paidRuns when it is there, capped at 3', () => {
    expect(paidRunsUsed({ runs: 7, paidRuns: 2 })).toBe(2);
    expect(paidRunsLeft({ runs: 7, paidRuns: 2 })).toBe(1);
    expect(paidRunsUsed({ paidRuns: 9 })).toBe(3);
  });

  it('a legacy record counts its runs as paid, capped at 3', () => {
    expect(paidRunsLeft({ runs: 1 })).toBe(2);
    expect(paidRunsLeft({ runs: 5 })).toBe(0);
    expect(paidRunsLeft({ runs: 'x' })).toBe(3);
  });
});
