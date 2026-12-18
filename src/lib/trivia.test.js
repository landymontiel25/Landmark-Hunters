import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import {
  ANSWER_KEYS,
  TRIVIA_ROUND_SIZE,
  difficultyRank,
  difficultyWord,
  triviaAnswerProblems,
  triviaProblems,
  triviaQuestionsOf,
  triviaRoundIds,
  triviaSetCount,
  validTriviaQid,
} from './trivia';

// City trivia (item 21). The repo is public, so a city's answers must never
// be in it: not in the question files, not anywhere the app is built from,
// not in the built app. They live only in Firestore (docs/trivia.md).
const TRIVIA_DIR = 'scripts/trivia';
const questionFiles = existsSync(TRIVIA_DIR) ? readdirSync(TRIVIA_DIR).filter((f) => f.endsWith('.questions.json')) : [];

const walk = (dir) =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((f) => {
        const p = path.join(dir, f);
        return statSync(p).isDirectory() ? walk(p) : [p];
      })
    : [];

const q = (i, difficulty) => ({
  id: `q${i}`,
  difficulty,
  question: `Q${i}?`,
  options: ['a', 'b', 'c', 'd'],
  fact: 'A fact.',
  source: 'https://example.org',
});
const thirty = Array.from({ length: 30 }, (_, i) => q(i + 1, i < 10 ? 'easy' : i < 20 ? 'medium' : 'hard'));

describe('round sets', () => {
  it('cuts 10 a round in file order: set 1 is questions 1-10, set 3 is 21-30', () => {
    expect(TRIVIA_ROUND_SIZE).toBe(10);
    expect(triviaSetCount(thirty)).toBe(3);
    expect(triviaRoundIds(thirty, 1)).toEqual(thirty.slice(0, 10).map((x) => x.id));
    expect(triviaRoundIds(thirty, 3)).toEqual(thirty.slice(20).map((x) => x.id));
    expect(triviaRoundIds(thirty, 4)).toBeNull();
    expect(triviaRoundIds(thirty, 0)).toBeNull();
    expect(triviaRoundIds(thirty, '1x')).toBeNull();
  });

  it('a file must go easy to hard; a harder question before an easier one is a problem', () => {
    expect(triviaProblems(thirty)).toEqual([]);
    const swapped = [...thirty];
    [swapped[9], swapped[10]] = [swapped[10], swapped[9]];
    expect(triviaProblems(swapped).join('\n')).toMatch(/difficulty easy after a harder question/);
  });

  it('difficulty is 1-5 (the words count as 1, 3 and 5), never going down', () => {
    const nums = thirty.map((x, i) => ({ ...x, difficulty: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5][Math.floor(i / 3)] }));
    expect(triviaProblems(nums)).toEqual([]);
    expect(difficultyRank('medium')).toBe(3);
    expect(difficultyRank(6)).toBe(0);
    expect([1, 2, 3, 4, 5].map(difficultyWord)).toEqual(['easy', 'easy', 'medium', 'hard', 'hard']);
    const down = nums.map((x, i) => (i === 29 ? { ...x, difficulty: 4 } : x));
    expect(triviaProblems(down)).toHaveLength(1);
    expect(triviaProblems(nums.map((x, i) => (i === 0 ? { ...x, difficulty: 0 } : x)))).toHaveLength(1);
  });

  it('a question carrying its answer is a problem', () => {
    for (const k of ANSWER_KEYS) {
      const bad = thirty.map((x, i) => (i === 4 ? { ...x, [k]: 1 } : x));
      expect(triviaProblems(bad).join('\n')).toMatch(new RegExp(`carries "${k}"`));
    }
  });

  it('an answers file must answer every question once, 0-3, and nothing else', () => {
    const all = Object.fromEntries(thirty.map((x) => [x.id, 0]));
    expect(triviaAnswerProblems(thirty, all)).toEqual([]);
    expect(triviaAnswerProblems(thirty, { ...all, q1: 4 })).toHaveLength(1);
    expect(triviaAnswerProblems(thirty, { ...all, extra: 1 })).toHaveLength(1);
    const { q2, ...missing } = all;
    expect(q2).toBe(0);
    expect(triviaAnswerProblems(thirty, missing)).toHaveLength(1);
  });

  it('question ids are plain (no dots: they are field names in the round ledger)', () => {
    expect(validTriviaQid('pc-01')).toBe(true);
    expect(validTriviaQid('pc.01')).toBe(false);
    expect(validTriviaQid('')).toBe(false);
  });
});

describe.each(questionFiles.map((f) => [f]))('%s', (file) => {
  const questions = triviaQuestionsOf(JSON.parse(readFileSync(path.join(TRIVIA_DIR, file), 'utf8')));
  it('is a valid public question file: easy to hard, 4 options, a fact and an https source each, and no answers', () => {
    expect(triviaProblems(questions)).toEqual([]);
  });
});

describe('answers never ship', () => {
  it('no answers file is in the repo', () => {
    const files = [...walk('scripts'), ...walk('src'), ...walk('public'), ...walk('api'), ...walk('docs')];
    expect(files.filter((f) => /\.answers\.json$/i.test(f))).toEqual([]);
  });

  it('no file under src/, public/ or scripts/trivia/ holds a trivia answers map', () => {
    const offenders = [];
    // scripts/trivia/: the data only (upload-answers.mjs documents the private file's shape).
    for (const f of [...walk('src'), ...walk('public'), ...walk(TRIVIA_DIR).filter((x) => x.endsWith('.json'))]) {
      if (!/\.(js|jsx|mjs|json)$/.test(f) || /\.test\.[jt]sx?$/.test(f)) continue;
      const text = readFileSync(f, 'utf8');
      if (!/trivia/i.test(text) && !f.startsWith(TRIVIA_DIR)) continue;
      // { "answers": { ... } } or answers: { ... }, the shape of an answer key.
      if (/["']?\banswers["']?\s*:\s*\{/.test(text)) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });

  // After `npm run build`: the built app has no answer key, and the question
  // chunks carry no answer field. (Skipped when there's no build.)
  it.skipIf(!existsSync('dist'))('the built app (dist/) has no trivia answer key', () => {
    const offenders = [];
    for (const f of walk('dist')) {
      if (!/\.(js|json|html)$/.test(f)) continue;
      const text = readFileSync(f, 'utf8');
      if (/trivia_answers|\.answers\.json/.test(text)) offenders.push(`${f}: names the answer key`);
      // A question chunk: a question with options. None may carry an answer field.
      if (/["']?options["']?\s*:\s*\[/.test(text) && /["']?difficulty["']?\s*:/.test(text)) {
        for (const k of ['answer', 'answerIndex', 'correctIndex', 'correctAnswer']) {
          if (new RegExp(`["']?\\b${k}["']?\\s*:\\s*\\d`).test(text)) offenders.push(`${f}: ${k}`);
        }
        if (/["']?\banswers["']?\s*:\s*\{/.test(text)) offenders.push(`${f}: answers map`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
