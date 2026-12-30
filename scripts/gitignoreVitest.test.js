// Vitest's JSON reporter writes .vitest/json/output.json; it was committed
// once by accident (PR #1139 review). It stays ignored and out of git.
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

describe('.vitest/ output stays out of git', () => {
  it('is in .gitignore', () => {
    expect(readFileSync(new URL('../.gitignore', import.meta.url), 'utf8').split('\n').map((l) => l.trim())).toContain('.vitest/');
  });
  it('no file under .vitest/ is tracked', () => {
    let tracked = '';
    try {
      tracked = execFileSync('git', ['ls-files', '.vitest'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
    } catch {
      return; // not a git checkout (a deploy build): nothing to check
    }
    expect(tracked.trim()).toBe('');
  });
});
