// The rows of "Test your knowledge" (QuizHub.jsx; owner, 2026-12-24): each
// landmark with a valid quiz (TRIVIA_LANDMARK_IDS) that the catalog knows,
// with its region and where it is. Built from the quiz data, so a new quiz
// shows up on its own.
import { REGION_QUIZZES, TRIVIA_LANDMARK_IDS } from '../data/landmarkQuiz/index.js';
import { buildTriviaRegionIndex } from '../data/landmarkQuiz/build.js';
import { getLandmark, getRegion } from '../data/regions';

// The region whose quiz file holds each id, the same merge the server
// grades by (buildTriviaRegionIndex: the first valid quiz wins).
const QUIZ_REGION = new Map(Object.entries(buildTriviaRegionIndex(Object.entries(REGION_QUIZZES)).regions));

// The region a quizzed landmark belongs to, for a stop that doesn't carry
// its own (StopCard's Take quiz).
export const quizRegionOf = (landmarkId) => QUIZ_REGION.get(String(landmarkId)) ?? null;

// A stop's catalog landmark id: a catalog place saved into another city's
// trip is external, id "lm:<region>:<landmarkId>", and carries landmarkId.
export const stopLandmarkId = (stop) => stop?.landmarkId ?? stop?.id;

export const foldQuizText = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

// onlyIds: just these landmarks (an itinerary's); null for every quiz.
export function quizEntries(onlyIds) {
  const only = onlyIds ? new Set(onlyIds.map(String)) : null;
  const out = [];
  for (const id of TRIVIA_LANDMARK_IDS) {
    if (only && !only.has(id)) continue;
    const regionId = QUIZ_REGION.get(id);
    const lm = regionId && getLandmark(regionId, id);
    if (!lm) continue;
    const region = getRegion(regionId);
    const city = region?.city || region?.name || '';
    // "Coral Gables · Miami"; a neighborhood already naming the city stands
    // alone ("Downtown Miami").
    const where = !lm.neighborhood ? city : lm.neighborhood.includes(city) ? lm.neighborhood : `${lm.neighborhood} · ${city}`;
    out.push({ id, regionId, landmark: { ...lm, regionId }, where, text: foldQuizText([lm.name, lm.neighborhood, city, region?.name].join(' ')) });
  }
  return out;
}
