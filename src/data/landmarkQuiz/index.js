// Landmark trivia: ten questions about one landmark, easiest first. Each
// region's quizzes are one JSON file here, keyed by landmark id:
//   { "<landmarkId>": [ { prompt, choices: [4 strings], answerIndex: 0-3,
//                         explanation, source }, ...10 ] }
// A new landmark is a new key in its region's file; a new region is a new
// file, one line in TRIVIA_REGION_FILES (build.js) and its import here.
// This module is the app's: it bundles the JSON with an import attribute.
// The api/ functions read the same files from disk instead
// (api/_lib/landmarkQuiz.js) and share only build.js, so never import this
// file from api/.
//
// Unlike city trivia (src/lib/trivia.js, answers only on the server), these
// files carry their answers on purpose: the owner wants instant, offline
// grading. The server re-grades a run itself and pays only the first 3
// completions per account (paidRunsUsed), so reading the answers can't farm
// points (owner, 2026-12-25).
import MIAMI from './miami.json' with { type: 'json' };
import PARK_CITY from './parkcity.json' with { type: 'json' };
import { buildTriviaIndex } from './build.js';

export { TRIVIA_QUESTION_COUNT, TRIVIA_CHOICE_COUNT, validTriviaQuiz, buildTriviaIndex } from './build.js';

// By region id, matching TRIVIA_REGION_FILES.
export const REGION_QUIZZES = Object.freeze({ miami: MIAMI, 'park-city': PARK_CITY });

const QUIZZES = buildTriviaIndex(Object.values(REGION_QUIZZES));

export const TRIVIA_LANDMARK_IDS = Object.freeze(Object.keys(QUIZZES));

export const hasTriviaQuiz = (landmarkId) => Object.hasOwn(QUIZZES, String(landmarkId));

// The landmark's ten questions, or null when it has no (valid) quiz.
export const getTriviaQuiz = (landmarkId) => (hasTriviaQuiz(landmarkId) ? QUIZZES[String(landmarkId)] : null);
