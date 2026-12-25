import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkAnswersFile } from './upload-answers.mjs';

// The upload script's checks (it never runs against production here): the
// private file stays outside the repo and must answer exactly the public
// questions. No `difficulty`: it is optional since the slots (owner,
// 2026-12-25).
const qs = Array.from({ length: 10 }, (_, i) => ({
  id: `tc-${i}`,
  landmarkId: `lm-${i}`,
  question: `Q${i}?`,
  options: ['a', 'b', 'c', 'd'],
  fact: 'A fact.',
  source: 'https://example.org',
}));
const answers = Object.fromEntries(qs.map((q, i) => [q.id, i % 4]));

let root;
let outside;
beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'repo-'));
  outside = mkdtempSync(path.join(tmpdir(), 'private-'));
  mkdirSync(path.join(root, 'scripts', 'trivia'), { recursive: true });
  writeFileSync(path.join(root, 'scripts', 'trivia', 'test-city.questions.json'), JSON.stringify({ cityId: 'test-city', questions: qs }));
});
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});
const write = (dir, name, data) => {
  const p = path.join(dir, name);
  writeFileSync(p, JSON.stringify(data));
  return p;
};

describe('upload-answers checkAnswersFile', () => {
  it('accepts a private file that answers every public question', () => {
    const f = write(outside, 'ok.answers.json', { cityId: 'test-city', answers });
    expect(checkAnswersFile(f, { repoRoot: root })).toEqual({ cityId: 'test-city', answers, count: 10 });
  });

  it('refuses a file inside the repo', () => {
    const f = write(path.join(root, 'scripts', 'trivia'), 'test-city.answers.json', { cityId: 'test-city', answers });
    expect(() => checkAnswersFile(f, { repoRoot: root })).toThrow(/inside the repo/);
    rmSync(f);
  });

  it('refuses a missing, extra or out-of-range answer, an unknown city, and no file', () => {
    const { 'tc-3': _gone, ...missing } = answers;
    expect(_gone).toBe(3);
    expect(() => checkAnswersFile(write(outside, 'a.json', { cityId: 'test-city', answers: missing }), { repoRoot: root })).toThrow(/tc-3: no answer/);
    expect(() => checkAnswersFile(write(outside, 'b.json', { cityId: 'test-city', answers: { ...answers, 'tc-x': 1 } }), { repoRoot: root })).toThrow(/tc-x: not a question/);
    expect(() => checkAnswersFile(write(outside, 'c.json', { cityId: 'test-city', answers: { ...answers, 'tc-0': 4 } }), { repoRoot: root })).toThrow(/tc-0/);
    expect(() => checkAnswersFile(write(outside, 'd.json', { cityId: 'elsewhere', answers }), { repoRoot: root })).toThrow(/No public questions/);
    expect(() => checkAnswersFile(path.join(outside, 'none.json'), { repoRoot: root })).toThrow(/No file/);
    expect(() => checkAnswersFile('', { repoRoot: root })).toThrow(/Pass the path/);
  });
});
