// The pure half of landmark trivia: the shape checks and the index builder,
// with no file imports. Both the app (index.js, which bundles the JSON) and
// the server (api/_lib/landmarkQuiz.js, which reads the JSON from disk) use
// it, so the two always agree on which quizzes are whole.
import { TRIVIA_POINTS } from '../../lib/landmarkQuizScoring.js';

// Each region's quiz file in this folder, by region id. A new region is one
// line here plus its static import in index.js (index.test.js checks the two
// match).
export const TRIVIA_REGION_FILES = Object.freeze({
  miami: 'miami.json',
  'park-city': 'parkcity.json',
});

export const TRIVIA_QUESTION_COUNT = TRIVIA_POINTS.length;
export const TRIVIA_CHOICE_COUNT = 4;

const isText = (s) => typeof s === 'string' && s.trim() !== '';

function validQuestion(q) {
  return !!q && typeof q === 'object'
    && isText(q.prompt)
    && Array.isArray(q.choices) && q.choices.length === TRIVIA_CHOICE_COUNT && q.choices.every(isText)
    && Number.isInteger(q.answerIndex) && q.answerIndex >= 0 && q.answerIndex < TRIVIA_CHOICE_COUNT;
}

// A quiz shows only when it is whole: exactly ten valid questions. A broken
// one hides its landmark's Take quiz button instead of breaking the screen.
export function validTriviaQuiz(questions) {
  return Array.isArray(questions) && questions.length === TRIVIA_QUESTION_COUNT && questions.every(validQuestion);
}

// Merge region files into { landmarkId: questions }, keeping valid quizzes
// only. The first file to list a landmark wins.
export function buildTriviaIndex(regionFiles) {
  return buildTriviaRegionIndex((regionFiles || []).map((file) => [null, file])).quizzes;
}

// The same merge from [regionId, file] pairs, also noting each landmark's
// region: { quizzes: { landmarkId: questions }, regions: { landmarkId: regionId } }.
export function buildTriviaRegionIndex(entries) {
  const quizzes = {};
  const regions = {};
  for (const [regionId, file] of entries || []) {
    if (!file || typeof file !== 'object' || Array.isArray(file)) continue;
    for (const [id, questions] of Object.entries(file)) {
      if (!Object.hasOwn(quizzes, id) && validTriviaQuiz(questions)) {
        quizzes[id] = questions;
        regions[id] = regionId;
      }
    }
  }
  return { quizzes, regions };
}
