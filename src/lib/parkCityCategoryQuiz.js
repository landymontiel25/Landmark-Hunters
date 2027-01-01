import { INTERESTS } from '../data/regions';
import { PARK_CITY_CATEGORY_QUIZ_ID } from './trivia';

// Park City category quizzes (owner, 2026-12-26; docs/trivia.md). Park City
// only: Miami and the regular Park City city quiz are unchanged. The
// category bank is its own city-quiz bank (scripts/trivia/
// park-city-categories.questions.json), so it reuses the city quiz engine
// exactly (slots of 10, server-judged answers from Firestore, best score
// only per slot up to 100, finishing counts toward the day's streak) while
// keeping its own progress and paid bests, separate from the regular Park
// City slots.
//
// Categories are the app's existing ones (INTERESTS, src/data/regions.js),
// never a new system. A category gets a quiz only when Park City has enough
// places in it to ask 10 sourced questions about: at least 5 places, each
// question's fact copied from that place's catalog facts with its source.
// Included (Park City places, counted 2026-12-26): Art & Culture 19,
// Sports 34, Food 65, Parks & Nature 5, Attractions 7. Left out, with 0
// Park City places each: Nightlife, Stadiums, Formula 1 Circuits, Airports,
// 10/10 Benches, Shopping, Tech & Startups, Campus Life. Nightlife
// (local-life, its chip once read Drinks) has 7 hand-written places since
// 2026-12-31 (bars that are also restaurants, data/secondCategories.js) but
// no sourced questions, so it stays out: the list below is fixed, not picked
// by count.
//
// Slot order is the order below, and it is also the question file's order:
// Quiz 1 is questions 1-10, and so on. photoLandmarkId is a representative
// Park City place in the category whose stored catalog photo heads the card.
// The card names the category only, never the pictured place.
export { PARK_CITY_CATEGORY_QUIZ_ID };

const labelOf = (categoryId) => INTERESTS.find((i) => i.id === categoryId)?.label || categoryId;

// Card color themes in slot order (owner spec, 2026-12-26): pink to rose,
// green, orange to amber, brown to gold, then teal. The palette keeps
// cycling for any later quiz and never repeats on neighboring cards.
export const CATEGORY_CARD_THEMES = [
  { name: 'pink-rose', from: '#ec4899', to: '#f43f5e' },
  { name: 'green', from: '#15803d', to: '#22c55e' },
  { name: 'orange-amber', from: '#ea580c', to: '#f59e0b' },
  { name: 'brown-gold', from: '#92400e', to: '#d4a017' },
  { name: 'teal', from: '#0f766e', to: '#14b8a6' },
  { name: 'purple', from: '#7c3aed', to: '#a855f7' },
  { name: 'blue', from: '#1d4ed8', to: '#38bdf8' },
  { name: 'red', from: '#b91c1c', to: '#ef4444' },
];

export const categoryCardTheme = (slot) =>
  CATEGORY_CARD_THEMES[(Math.max(1, Number(slot) || 1) - 1) % CATEGORY_CARD_THEMES.length];

const CATEGORY_SLOTS = [
  { slot: 1, categoryId: 'history-culture', photoLandmarkId: 'historic-main-street-park-city' },
  { slot: 2, categoryId: 'sports', photoLandmarkId: 'town-lift-plaza' },
  { slot: 3, categoryId: 'food', photoLandmarkId: 'high-west-saloon' },
  { slot: 4, categoryId: 'parks-nature', photoLandmarkId: 'mcpolin-farm' },
  { slot: 5, categoryId: 'attractions', photoLandmarkId: 'ski-beach-canyons' },
];

export const PARK_CITY_CATEGORY_QUIZZES = CATEGORY_SLOTS.map((c) => ({
  ...c,
  label: labelOf(c.categoryId),
  theme: categoryCardTheme(c.slot),
}));

export const parkCityCategoryQuiz = (slot) =>
  PARK_CITY_CATEGORY_QUIZZES.find((c) => c.slot === Number(slot)) || null;

// How many Park City places sit in each existing category, in INTERESTS
// order. landmarks is the Park City catalog list. Used by the tests to pin
// the included and excluded categories to the real catalog.
export function parkCityCategoryCounts(landmarks) {
  return INTERESTS.map((interest) => ({
    categoryId: interest.id,
    label: interest.label,
    places: (landmarks || []).filter((l) => (l.categories || []).includes(interest.id)).length,
  }));
}

// The score card's numbers from the server's slot progress
// (trivia_progress, read-own): points earned is the sum of each category
// quiz's best score, total possible is 100 per category quiz, percent is
// earned over total possible, rounded. Real data only, never the example
// numbers from the design spec.
export function categoryQuizSummary(progress, quizCount = PARK_CITY_CATEGORY_QUIZZES.length) {
  const totalPossible = quizCount * 100;
  let earned = 0;
  let done = 0;
  for (let slot = 1; slot <= quizCount; slot++) {
    const p = progress?.[slot];
    if (p?.completions > 0) done += 1;
    earned += Math.min(100, Math.max(0, Number(p?.best) || 0));
  }
  return {
    earned,
    done,
    quizCount,
    totalPossible,
    percent: totalPossible ? Math.round((earned / totalPossible) * 100) : 0,
  };
}

// Filled stars of 5 for a completed quiz's best score out of 100.
export const starsForBest = (best) =>
  Math.min(5, Math.max(0, Math.round((Number(best) || 0) / 20)));
