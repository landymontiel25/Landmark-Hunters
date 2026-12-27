// City trivia (item 21, 2026-12-18; Park City first). Pure rules shared by
// the app (src/lib/triviaQuestions.js, src/screens/TriviaQuiz.jsx) and the
// server (api/_lib/triviaGame.js), so both cut the slots the same way.
//
// A city's questions are public data, one file per city:
// scripts/trivia/<cityId>.questions.json. Each question is
//   { id, landmarkId, image?, question, options: [4 strings], fact, source,
//     difficulty? }
// and never carries its answer: the answers live only in Firestore
// (trivia_answers/{cityId}, uploaded by scripts/trivia/upload-answers.mjs
// from a private file outside the repo), and the server sends the right one
// back only after the answer is recorded. See docs/trivia.md.

// One regular quiz per city, no Easy or Hard (owner, 2026-12-25): the bank
// (up to 100 questions) splits into slots of ten in the file's order, "Quiz
// 1" is questions 1-10, "Quiz 2" 11-20, and so on. A slot is a round (`set`
// on the server).
// Park City's category quizzes (owner, 2026-12-26) are their own bank in
// this same engine: scripts/trivia/park-city-categories.questions.json,
// answers in trivia_answers/park-city-categories, progress in
// trivia_progress/{uid}_park-city-categories. It is not a city, so it never
// joins the city list (QuizHub gives it its own row), and its questions are
// about Park City places, so its catalog city is park-city.
export const PARK_CITY_CATEGORY_QUIZ_ID = 'park-city-categories';

export const TRIVIA_ROUND_SIZE = 10;
export const TRIVIA_MAX_QUESTIONS = 100;
export const TRIVIA_OPTION_COUNT = 4;
// `difficulty` is optional and shown nowhere (owner, 2026-12-25). When a
// file still has it, it must be 1-5 or one of the words.
const DIFFICULTY_WORDS = { easy: 1, medium: 3, hard: 5 };
export function difficultyRank(d) {
  if (Number.isInteger(d) && d >= 1 && d <= 5) return d;
  return DIFFICULTY_WORDS[d] || 0;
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

// How many slots (full rounds of ten) a city has: never an empty one, and
// never more than ten.
export const triviaSetCount = (questions) => Math.floor(Math.min(questions?.length || 0, TRIVIA_MAX_QUESTIONS) / TRIVIA_ROUND_SIZE);
export const triviaSlotCount = triviaSetCount;

// The questions in slot (round) `set` (1-based), or null when there's no such round.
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
  const texts = new Set();
  if (!questions.length || questions.length % TRIVIA_ROUND_SIZE) problems.push(`needs a multiple of ${TRIVIA_ROUND_SIZE} questions, has ${questions.length}`);
  if (questions.length > TRIVIA_MAX_QUESTIONS) problems.push(`has ${questions.length} questions, at most ${TRIVIA_MAX_QUESTIONS}`);
  questions.forEach((q, i) => {
    const at = `question ${i + 1} (${q?.id ?? 'no id'})`;
    if (!validTriviaQid(q.id)) problems.push(`${at}: bad id`);
    else if (ids.has(q.id)) problems.push(`${at}: duplicate id`);
    ids.add(q.id);
    for (const k of ANSWER_KEYS) if (Object.hasOwn(q, k)) problems.push(`${at}: carries "${k}"; answers never go in the public file`);
    if (q.difficulty !== undefined && !difficultyRank(q.difficulty)) problems.push(`${at}: difficulty, when given, must be 1-5 (or easy, medium, hard)`);
    if (typeof q.landmarkId !== 'string' || !q.landmarkId.trim()) problems.push(`${at}: no landmarkId`);
    if (typeof q.question !== 'string' || !q.question.trim()) problems.push(`${at}: no question`);
    else {
      // No question twice in a city, so no slot repeats another's.
      const text = q.question.trim().toLowerCase().replace(/\s+/g, ' ');
      if (texts.has(text)) problems.push(`${at}: the same question is already in this city`);
      texts.add(text);
    }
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
