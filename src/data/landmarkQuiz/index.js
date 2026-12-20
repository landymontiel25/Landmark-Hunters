// Landmark trivia: ten questions about one landmark, easiest first. Each
// region's quizzes are one JSON file here, keyed by landmark id:
//   { "<landmarkId>": [ { prompt, choices: [4 strings], answerIndex: 0-3,
//                         explanation, source }, ...10 ] }
// A new landmark is a new key in its region's file; a new region is a new
// file plus one line in REGION_FILES. Plain JSON imports (no import.meta.glob)
// so the api/ functions can import this too.
//
// Unlike city trivia (src/lib/trivia.js, answers only on the server), these
// files carry their answers on purpose: the owner wants instant, offline
// grading. The server re-grades a run itself and pays only past the best
// score (triviaImprovement), so reading the answers can't farm points.
import MIAMI from './miami.json' with { type: 'json' };
import { TRIVIA_POINTS } from '../../lib/landmarkQuizScoring.js';

const REGION_FILES = [MIAMI];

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
// one hides its landmark's trivia icon instead of breaking the screen.
export function validTriviaQuiz(questions) {
  return Array.isArray(questions) && questions.length === TRIVIA_QUESTION_COUNT && questions.every(validQuestion);
}

// Merge region files into { landmarkId: questions }, keeping valid quizzes
// only. The first file to list a landmark wins.
export function buildTriviaIndex(regionFiles) {
  const out = {};
  for (const file of regionFiles || []) {
    if (!file || typeof file !== 'object' || Array.isArray(file)) continue;
    for (const [id, questions] of Object.entries(file)) {
      if (!Object.hasOwn(out, id) && validTriviaQuiz(questions)) out[id] = questions;
    }
  }
  return out;
}

const QUIZZES = buildTriviaIndex(REGION_FILES);

export const TRIVIA_LANDMARK_IDS = Object.freeze(Object.keys(QUIZZES));

export const hasTriviaQuiz = (landmarkId) => Object.hasOwn(QUIZZES, String(landmarkId));

// The landmark's ten questions, or null when it has no (valid) quiz.
export const getTriviaQuiz = (landmarkId) => (hasTriviaQuiz(landmarkId) ? QUIZZES[String(landmarkId)] : null);
