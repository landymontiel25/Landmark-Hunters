#!/usr/bin/env node
// Uploads a city's trivia answers to Firestore (item 21; docs/trivia.md).
//
//   node scripts/trivia/upload-answers.mjs ~/.landmark-hunters/trivia-answers/park-city.answers.json
//   node scripts/trivia/upload-answers.mjs <file> --dry-run   (checks only, writes nothing)
//
// The answers file is private and lives OUTSIDE the repo (the repo is
// public): { "cityId": "park-city", "answers": { "<questionId>": <index 0-3> } }.
// It is checked against the public questions, scripts/trivia/<cityId>.questions.json
// (every question has exactly one answer, no extras), then written to
// trivia_answers/{cityId} as { answers, updatedAt }, replacing what was
// there. Only the server reads that doc (firestore.rules).
//
// Credentials: FIREBASE_SERVICE_ACCOUNT (the service account JSON, as the
// API functions use) or GOOGLE_APPLICATION_CREDENTIALS. With
// FIRESTORE_EMULATOR_HOST set it writes to the emulator instead. The project
// it is about to write to is printed first.
import { readFileSync, existsSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { triviaQuestionsOf, triviaProblems, triviaAnswerProblems, validTriviaCityId } from '../../src/lib/trivia.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(here, '..', '..');

// Pure-ish: reads and checks the answers file. { cityId, answers } or
// throws with every problem listed.
export function checkAnswersFile(answersPath, { repoRoot = REPO_ROOT, questionsDir = path.join(repoRoot, 'scripts', 'trivia') } = {}) {
  if (!answersPath) throw new Error('Pass the path to the private answers file.');
  const abs = path.resolve(answersPath);
  if (!existsSync(abs)) throw new Error(`No file at ${abs}.`);
  // The repo is public: an answers file inside it is one commit from a leak.
  const real = realpathSync(abs);
  const root = realpathSync(repoRoot);
  if (real === root || real.startsWith(root + path.sep)) throw new Error('The answers file is inside the repo. Keep it outside (e.g. ~/.landmark-hunters/trivia-answers/) and never commit it.');
  let json;
  try {
    json = JSON.parse(readFileSync(abs, 'utf8'));
  } catch (e) {
    throw new Error(`The answers file isn't valid JSON: ${e.message}`);
  }
  const { cityId, answers } = json || {};
  if (!validTriviaCityId(cityId)) throw new Error('The answers file needs a cityId like "park-city".');
  const qFile = path.join(questionsDir, `${cityId}.questions.json`);
  if (!existsSync(qFile)) throw new Error(`No public questions for ${cityId} (${path.relative(repoRoot, qFile)}).`);
  const questions = triviaQuestionsOf(JSON.parse(readFileSync(qFile, 'utf8')));
  const problems = [...triviaProblems(questions).map((p) => `questions: ${p}`), ...triviaAnswerProblems(questions, answers)];
  if (problems.length) throw new Error(`Not uploaded. Fix these first:\n  ${problems.join('\n  ')}`);
  return { cityId, answers, count: questions.length };
}

async function adminFirestore() {
  const { initializeApp, cert, applicationDefault } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  const sa = process.env.FIREBASE_SERVICE_ACCOUNT;
  const app = sa
    ? initializeApp({ credential: cert(JSON.parse(sa)) })
    : initializeApp(process.env.FIRESTORE_EMULATOR_HOST ? { projectId: process.env.GCLOUD_PROJECT || 'demo-lh' } : { credential: applicationDefault() });
  const projectId = app.options.projectId || (sa ? JSON.parse(sa).project_id : process.env.GCLOUD_PROJECT || '(from GOOGLE_APPLICATION_CREDENTIALS)');
  return { db: getFirestore(app), FieldValue, projectId };
}

async function main(argv) {
  const dry = argv.includes('--dry-run');
  const file = argv.find((a) => !a.startsWith('--'));
  const { cityId, answers, count } = checkAnswersFile(file);
  console.log(`${cityId}: ${count} answers match the public questions.`);
  if (dry) {
    console.log('Dry run: nothing written.');
    return;
  }
  const { db, FieldValue, projectId } = await adminFirestore();
  console.log(`Writing trivia_answers/${cityId} to ${process.env.FIRESTORE_EMULATOR_HOST ? `the emulator (${process.env.FIRESTORE_EMULATOR_HOST})` : `project ${projectId}`}...`);
  await db.collection('trivia_answers').doc(cityId).set({ answers, updatedAt: FieldValue.serverTimestamp() });
  console.log('Done. Running API functions pick it up on their next cold start.');
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  });
}
