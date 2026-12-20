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

// A replay only pays what it beats the old best by.
// -> { best, delta }
export function triviaImprovement(previousBest, newScore) {
  const prev = clampScore(previousBest);
  const next = clampScore(newScore);
  return { best: Math.max(prev, next), delta: Math.max(0, next - prev) };
}
