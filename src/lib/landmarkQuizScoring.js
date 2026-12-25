// Landmark quiz scoring (not city trivia, src/lib/trivia.js). Pure (no
// Firebase) so the app and the api/ functions score a run the same way.
// Question N is worth TRIVIA_POINTS[N]: the harder questions at the end
// are worth more, 100 for a perfect run.
export const TRIVIA_POINTS = Object.freeze([2, 3, 5, 7, 10, 13, 15, 15, 15, 15]);
export const TRIVIA_MAX_POINTS = 100;

// answers[i] is the chosen choice index for questions[i]; null or undefined
// is unanswered and counts as wrong. Extra answers are ignored.
// -> { score, results: [{ correct, chosenIndex, points }] }
export function scoreAnswers(questions, answers) {
  if (!Array.isArray(questions) || questions.length !== TRIVIA_POINTS.length) {
    throw new Error(`A trivia quiz has exactly ${TRIVIA_POINTS.length} questions.`);
  }
  const list = Array.isArray(answers) ? answers : [];
  let score = 0;
  const results = questions.map((q, i) => {
    const chosen = list[i];
    const chosenIndex = Number.isInteger(chosen) ? chosen : null;
    const correct = chosenIndex !== null && chosenIndex === q?.answerIndex;
    const points = correct ? TRIVIA_POINTS[i] : 0;
    score += points;
    return { correct, chosenIndex, points };
  });
  return { score, results };
}

const clampScore = (n) => {
  const v = Math.trunc(Number(n));
  return Number.isFinite(v) ? Math.min(TRIVIA_MAX_POINTS, Math.max(0, v)) : 0;
};

// The new best (and the improvement over the old one). Landmark quizzes
// keep only best from this; what a run pays is the 3 paid completions
// rule below (owner, 2026-12-25).
// -> { best, delta }
export function triviaImprovement(previousBest, newScore) {
  const prev = clampScore(previousBest);
  const next = clampScore(newScore);
  return { best: Math.max(prev, next), delta: Math.max(0, next - prev) };
}

// Three paid completions per landmark quiz (owner, 2026-12-25): runs 1, 2
// and 3 each pay that run's score; the 4th and later still play but pay 0.
// The server counts them in paidRuns on landmark_quiz_scores/{uid}_{landmarkId};
// the app reads the same doc to say before a run whether it will pay.
export const LANDMARK_QUIZ_PAID_RUNS = 3;

const wholeCount = (n) => {
  const v = Math.trunc(Number(n));
  return Number.isFinite(v) && v > 0 ? v : 0;
};

// How many paid completions a record has used, 0-3. A record from before
// paidRuns existed counts every past run as paid, capped at 3, so a legacy
// player never gets more than 3 paid runs in all (runs 1 -> 2 more paid
// runs, runs 5 -> none) (owner, 2026-12-25).
export function paidRunsUsed(record) {
  const used = record?.paidRuns != null ? wholeCount(record.paidRuns) : wholeCount(record?.runs);
  return Math.min(LANDMARK_QUIZ_PAID_RUNS, used);
}

export const paidRunsLeft = (record) => LANDMARK_QUIZ_PAID_RUNS - paidRunsUsed(record);
