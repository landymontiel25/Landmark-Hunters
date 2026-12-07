import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Copy rule for the dashboard (owner): no em dashes anywhere in its text.
describe('dashboard copy', () => {
  it('has no em dash in any dashboard source file', () => {
    const EM_DASH = String.fromCharCode(0x2014);
    const dir = new URL('.', import.meta.url).pathname;
    const files = readdirSync(dir).filter((f) => /\.(jsx?|css)$/.test(f));
    expect(files.length).toBeGreaterThan(3);
    for (const f of files) expect([f, readFileSync(join(dir, f), 'utf8').includes(EM_DASH)]).toEqual([f, false]);
  });
});
