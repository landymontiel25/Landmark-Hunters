// Checks a city quiz file against the app's sourced data.
// Usage: node scripts/trivia/check-questions.mjs [questions.json]
// Defaults to scripts/trivia/park-city.questions.json. It reads the catalog
// of the file's cityId (CATALOGS below; owner, 2026-12-25).
//
// Checks: a multiple of 10 questions, at most 100 (slots of ten, owner,
// 2026-12-25), unique ids, difficulty 1-5 when given (optional), 4 distinct
// options, the fact is one of that landmark's facts word for word
// with that exact source, the image is one of that landmark's images and has
// a credit in imageCredits.js, and no em or en dashes anywhere. The answers
// live outside the repo; if the private answers file is there, each id must
// have an answer from 0 to 3.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IMAGE_CREDITS } from '../../src/data/imageCredits.js';
import { triviaProblems, triviaQuestionsOf } from '../../src/lib/trivia.js';

// The catalog each city's questions are checked against, by cityId.
const CATALOGS = {
  'park-city': async () => (await import('../../src/data/landmarks.parkcity.js')).PARK_CITY_LANDMARKS,
  // Park City's category quizzes (owner, 2026-12-26): same catalog, their
  // own bank and answers, so the city slots keep their progress and paid
  // bests. See docs/trivia.md.
  'park-city-categories': async () => (await import('../../src/data/landmarks.parkcity.js')).PARK_CITY_LANDMARKS,
  miami: async () => (await import('../../src/data/landmarks.miami.js')).MIAMI_LANDMARKS,
};

const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] || path.join(here, 'park-city.questions.json');
const quiz = JSON.parse(fs.readFileSync(file, 'utf8'));
const cityId = quiz.cityId || path.basename(file).replace(/\.questions\.json$/, '');
if (!CATALOGS[cityId]) {
  console.error(`FAIL ${path.basename(file)}: no catalog for city "${cityId}" (add it to CATALOGS in check-questions.mjs)`);
  process.exit(1);
}
const byId = new Map((await CATALOGS[cityId]()).map((l) => [l.id, l]));
const errors = [];
const fail = (id, msg) => errors.push(`${id}: ${msg}`);

const qs = triviaQuestionsOf(quiz);
// The app's own rules first (src/lib/trivia.js): a multiple of 10, at most
// 100, unique ids and question text, difficulty optional, no answers.
for (const p of triviaProblems(qs)) fail('quiz', p);
if (/[–—]/.test(JSON.stringify(quiz))) fail('quiz', 'contains an em or en dash');

const seen = new Set();
for (const q of qs) {
  const id = q.id || '(no id)';
  if (seen.has(id)) fail(id, 'duplicate id');
  seen.add(id);
  if ('answer' in q) fail(id, 'public file must not carry the answer');
  if (q.difficulty !== undefined && (!Number.isInteger(q.difficulty) || q.difficulty < 1 || q.difficulty > 5)) fail(id, `bad difficulty ${q.difficulty}`);
  if (!Array.isArray(q.options) || q.options.length !== 4) fail(id, 'needs exactly 4 options');
  else if (new Set(q.options.map((o) => o.trim().toLowerCase())).size !== 4) fail(id, 'options are not distinct');

  const l = byId.get(q.landmarkId);
  if (!l) { fail(id, `unknown landmark ${q.landmarkId}`); continue; }
  if (!(l.facts || []).includes(q.fact)) fail(id, `fact not found verbatim in ${q.landmarkId}`);
  else if ((l.factSources || {})[q.fact] !== q.source) fail(id, `source ${q.source} doesn't match ${l.factSources?.[q.fact]}`);
  if (q.image === undefined || q.image === '') continue;
  if (!(l.images || []).includes(q.image)) fail(id, `image not in ${q.landmarkId}'s images`);
  else if (!IMAGE_CREDITS[q.image] && !l.imageCredits?.[q.image]) fail(id, 'image has no credit in imageCredits.js or the landmark');
}

const answersFile = path.join(os.homedir(), '.landmark-hunters', 'trivia-answers', `${cityId}.answers.json`);
let answersNote = `answers file not found (${answersFile}), skipped`;
if (fs.existsSync(answersFile)) {
  const { answers = {} } = JSON.parse(fs.readFileSync(answersFile, 'utf8'));
  const dist = [0, 0, 0, 0];
  for (const q of qs) {
    const a = answers[q.id];
    if (!Number.isInteger(a) || a < 0 || a > 3) fail(q.id, `answer missing or out of range (${a})`);
    else dist[a]++;
  }
  answersNote = `answers checked, correct index spread ${dist.join('/')}`;
}

if (errors.length) {
  console.error(`FAIL ${path.basename(file)}: ${errors.length} problem(s)`);
  for (const e of errors) console.error(`  ${e}`);
  process.exit(1);
}
console.log(`OK ${path.basename(file)}: ${qs.length} questions, ${new Set(qs.map((q) => q.landmarkId)).size} places, ${answersNote}`);
