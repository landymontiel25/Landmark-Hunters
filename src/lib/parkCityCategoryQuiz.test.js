import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  PARK_CITY_CATEGORY_QUIZZES,
  categoryCardTheme,
  categoryQuizSummary,
  parkCityCategoryCounts,
  starsForBest,
} from './parkCityCategoryQuiz';
import { ANSWER_KEYS, triviaProblems, triviaQuestionsOf } from './trivia';
import { getRegion } from '../data/regions';

// Park City category quizzes (owner, 2026-12-26): existing categories only,
// a quiz only where Park City has enough places for 10 sourced questions,
// answers never in the public file (server-judged, docs/trivia.md).
const parkCity = getRegion('park-city');
const byId = new Map(parkCity.landmarks.map((l) => [l.id, l]));
const bank = JSON.parse(readFileSync('scripts/trivia/park-city-categories.questions.json', 'utf8'));
const questions = triviaQuestionsOf(bank);

describe('Park City category quizzes: categories', () => {
  it('uses the app categories exactly, in slot order, with the spec colors first', () => {
    expect(PARK_CITY_CATEGORY_QUIZZES.map((q) => [q.slot, q.categoryId, q.label])).toEqual([
      [1, 'history-culture', 'Art & Culture'],
      [2, 'sports', 'Sports'],
      [3, 'food', 'Food'],
      [4, 'parks-nature', 'Parks & Nature'],
      [5, 'attractions', 'Attractions'],
    ]);
    expect(PARK_CITY_CATEGORY_QUIZZES.map((q) => q.theme.name)).toEqual([
      'pink-rose',
      'green',
      'orange-amber',
      'brown-gold',
      'teal',
    ]);
    // The palette keeps cycling and neighbors never share a color.
    const themes = Array.from({ length: 12 }, (_, i) => categoryCardTheme(i + 1).name);
    for (let i = 1; i < themes.length; i++) expect(themes[i]).not.toBe(themes[i - 1]);
  });

  it('included categories have enough Park City places; excluded have too few', () => {
    const counts = Object.fromEntries(parkCityCategoryCounts(parkCity.landmarks).map((c) => [c.categoryId, c.places]));
    expect(counts).toEqual({
      'history-culture': 19,
      food: 65,
      // The 7 bars that are also restaurants (src/data/secondCategories.js,
      // 2026-12-31). Counting places does not add a quiz: the quizzes are the
      // fixed CATEGORY_SLOTS list, and the question bank has no Nightlife
      // questions, so no Nightlife quiz shows.
      'local-life': 7,
      'parks-nature': 5,
      stadiums: 0,
      'formula-1': 0,
      sports: 34,
      airports: 1,
      benches: 0,
      shopping: 0,
      attractions: 7,
      tech: 0,
      'campus-life': 0,
    });
    for (const quiz of PARK_CITY_CATEGORY_QUIZZES) expect(counts[quiz.categoryId]).toBeGreaterThanOrEqual(5);
    // Nightlife has enough places now but no sourced questions, so it stays out.
    expect(PARK_CITY_CATEGORY_QUIZZES.map((q) => q.categoryId)).not.toContain('local-life');
  });

  it('each card photo is a stored catalog photo of a place in that category', () => {
    for (const quiz of PARK_CITY_CATEGORY_QUIZZES) {
      const landmark = byId.get(quiz.photoLandmarkId);
      expect(landmark, quiz.photoLandmarkId).toBeTruthy();
      expect(landmark.categories).toContain(quiz.categoryId);
      expect(landmark.images?.length).toBeGreaterThan(0);
    }
  });
});

describe('Park City category quizzes: questions', () => {
  it('is 5 slots of 10, one category per slot, in slot order', () => {
    expect(bank.cityId).toBe('park-city-categories');
    expect(questions).toHaveLength(50);
    expect(triviaProblems(questions)).toEqual([]);
    PARK_CITY_CATEGORY_QUIZZES.forEach((quiz, i) => {
      const slot = questions.slice(i * 10, i * 10 + 10);
      expect(slot).toHaveLength(10);
      for (const q of slot) expect(q.category).toBe(quiz.categoryId);
    });
  });

  it('every question is about a Park City place in its category, fact and source verbatim from the catalog', () => {
    for (const q of questions) {
      const landmark = byId.get(q.landmarkId);
      expect(landmark, q.id).toBeTruthy();
      expect(landmark.categories, q.id).toContain(q.category);
      expect(landmark.facts, q.id).toContain(q.fact);
      expect(landmark.factSources[q.fact], q.id).toBe(q.source);
      expect(new Set(q.options.map((o) => o.trim().toLowerCase())).size, q.id).toBe(4);
      for (const k of ANSWER_KEYS) expect(Object.hasOwn(q, k), `${q.id} carries ${k}`).toBe(false);
    }
    expect(JSON.stringify(bank)).not.toMatch(/[\u2013\u2014]/);
  });
});

describe('Park City category quizzes: score card math', () => {
  it('earned is the sum of bests, total is 100 per quiz, percent is rounded', () => {
    expect(categoryQuizSummary(null)).toEqual({ earned: 0, done: 0, quizCount: 5, totalPossible: 500, percent: 0 });
    expect(
      categoryQuizSummary({ 1: { best: 63, completions: 1 }, 2: { best: 100, completions: 2 }, 3: { best: 0, completions: 0 } })
    ).toEqual({ earned: 163, done: 2, quizCount: 5, totalPossible: 500, percent: 33 });
    expect(categoryQuizSummary({ 1: { best: 140, completions: 1 } }).earned).toBe(100);
  });

  it('stars follow the best score out of 100', () => {
    expect([0, 9, 10, 63, 90, 100].map(starsForBest)).toEqual([0, 0, 1, 3, 5, 5]);
  });
});
