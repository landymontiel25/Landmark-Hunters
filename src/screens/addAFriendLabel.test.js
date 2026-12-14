// Owner, 2026-12-14: adding a person to a trip is labelled "Add a friend",
// never "Add a user". Scans every source file under src/ and api/ so the old
// label can't come back in a button, a comment or Mapr's app help.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(__dirname, '..', '..');
const SOURCE = /\.(jsx?|mjs|cjs|tsx?|css|html)$/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (SOURCE.test(name) && path !== __filename) out.push(path);
  }
  return out;
}

describe('"Add a friend" label', () => {
  it('no src/ or api/ file says "Add a user"', () => {
    const files = [...walk(join(root, 'src')), ...walk(join(root, 'api'))];
    expect(files.length).toBeGreaterThan(0);
    const hits = files.filter((f) => /add[ -]a[ -]user/i.test(readFileSync(f, 'utf8'))).map((f) => relative(root, f));
    expect(hits).toEqual([]);
  });

  it("Mapr's app help calls the Members card row Add a friend", async () => {
    const { APP_HELP } = await import('../../api/_lib/appHelp.js');
    expect(APP_HELP).toContain('"➕ Add a friend"');
  });
});
