// City trivia (item 21, 2026-12-18; Park City first). Pure rules shared by
// the app (src/lib/triviaQuestions.js, src/screens/TriviaQuiz.jsx) and the
// server (api/_lib/triviaGame.js), so both cut the rounds the same way.
//
// A city's questions are public data, one file per city:
// scripts/trivia/<cityId>.questions.json. Each question is
//   { id, difficulty: 1-5 (or 'easy' | 'medium' | 'hard'), landmarkId,
//     image, question, options: [4 strings], fact, source }
// and never carries its answer: the answers live only in Firestore
// (trivia_answers/{cityId}, uploaded by scripts/trivia/upload-answers.mjs
// from a private file outside the repo), and the server sends the right one
// back only after the answer is recorded. See docs/trivia.md.

// Ten questions a round, in the file's order: set 1 is questions 1-10 (the
// easy ones), set 2 is 11-20, set 3 is 21-30 (the hard ones).
export const TRIVIA_ROUND_SIZE = 10;
export const TRIVIA_OPTION_COUNT = 4;
// Difficulty is 1 (easiest) to 5 (hardest); the words are accepted too.
const DIFFICULTY_WORDS = { easy: 1, medium: 3, hard: 5 };
export function difficultyRank(d) {
  if (Number.isInteger(d) && d >= 1 && d <= 5) return d;
  return DIFFICULTY_WORDS[d] || 0;
}
// 'easy' (1-2), 'medium' (3) or 'hard' (4-5), for labels; '' when unknown.
export function difficultyWord(d) {
  const r = difficultyRank(d);
  return !r ? '' : r <= 2 ? 'easy' : r === 3 ? 'medium' : 'hard';
}

// A question file may carry any of these only if it is leaking its answer.
export const ANSWER_KEYS = ['answer', 'answers', 'answerIndex', 'correct', 'correctIndex', 'correctAnswer', 'right'];

export const validTriviaCityId = (id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(id);
// No dots: an id is a field name in the round ledger (answers.<id>).
export const validTriviaQid = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id);

// The questions in a file's JSON: a bare array, or { questions: [...] }.
export function triviaQuestionsOf(json) {
  const list = Array.isArray(json) ? json : Array.isArray(json?.questions) ? json.questions : [];
  return list.filter((q) => q && typeof q === 'object');
}

// How many full rounds a city has.
export const triviaSetCount = (questions) => Math.floor((questions?.length || 0) / TRIVIA_ROUND_SIZE);

// The questions in round `set` (1-based), or null when there's no such round.
export function triviaRoundQuestions(questions, set) {
  const n = Number(set);
  if (!Number.isInteger(n) || n < 1 || n > triviaSetCount(questions)) return null;
  return questions.slice((n - 1) * TRIVIA_ROUND_SIZE, n * TRIVIA_ROUND_SIZE);
}

export const triviaRoundIds = (questions, set) => triviaRoundQuestions(questions, set)?.map((q) => q.id) || null;

// A source is a URL, or { url, title }.
export function triviaSourceOf(q) {
  const s = q?.source;
  if (typeof s === 'string') return { url: s, title: '' };
  if (s && typeof s === 'object' && typeof s.url === 'string') return { url: s.url, title: typeof s.title === 'string' ? s.title : '' };
  return null;
}

// What's wrong with a city's question list ([] when it's fine). Used by the
// tests and by upload-answers.mjs before it writes anything.
export function triviaProblems(questions) {
  const problems = [];
  const ids = new Set();
  if (!questions.length || questions.length % TRIVIA_ROUND_SIZE) problems.push(`needs a multiple of ${TRIVIA_ROUND_SIZE} questions, has ${questions.length}`);
  let lastRank = 0;
  questions.forEach((q, i) => {
    const at = `question ${i + 1} (${q?.id ?? 'no id'})`;
    if (!validTriviaQid(q.id)) problems.push(`${at}: bad id`);
    else if (ids.has(q.id)) problems.push(`${at}: duplicate id`);
    ids.add(q.id);
    for (const k of ANSWER_KEYS) if (Object.hasOwn(q, k)) problems.push(`${at}: carries "${k}"; answers never go in the public file`);
    const rank = difficultyRank(q.difficulty);
    if (!rank) problems.push(`${at}: difficulty must be 1-5 (or easy, medium, hard)`);
    else if (rank < lastRank) problems.push(`${at}: difficulty ${q.difficulty} after a harder question (easy to hard, in order)`);
    else lastRank = rank;
    if (typeof q.question !== 'string' || !q.question.trim()) problems.push(`${at}: no question`);
    if (!Array.isArray(q.options) || q.options.length !== TRIVIA_OPTION_COUNT || q.options.some((o) => typeof o !== 'string' || !o.trim())) {
      problems.push(`${at}: needs ${TRIVIA_OPTION_COUNT} options`);
    }
    if (typeof q.fact !== 'string' || !q.fact.trim()) problems.push(`${at}: no fact`);
    if (!/^https:\/\//.test(triviaSourceOf(q)?.url || '')) problems.push(`${at}: the source must be an https URL`);
  });
  return problems;
}

// What the answers file must hold for these questions: one index (0-3) for
// every question id, and nothing else. [] when it matches.
export function triviaAnswerProblems(questions, answers) {
  const problems = [];
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return ['answers must be an object of { questionId: index }'];
  const ids = new Set(questions.map((q) => q.id));
  for (const q of questions) {
    const a = answers[q.id];
    if (!Number.isInteger(a) || a < 0 || a >= (q.options?.length || 0)) problems.push(`${q.id}: no answer index 0-${(q.options?.length || 1) - 1}`);
  }
  for (const id of Object.keys(answers)) if (!ids.has(id)) problems.push(`${id}: not a question in the public file`);
  return problems;
}
