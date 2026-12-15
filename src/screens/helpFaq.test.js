import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { HELP_FAQ } from './helpFaq';

const here = (f) => new URL(f, import.meta.url);

// Guard for the Help screen's copy: every question has a real answer, and
// none of it (or the screen around it) uses an em dash.
describe('HELP_FAQ', () => {
  it('has 8 to 14 questions, each with a unique id', () => {
    expect(HELP_FAQ.length).toBeGreaterThanOrEqual(8);
    expect(HELP_FAQ.length).toBeLessThanOrEqual(14);
    expect(new Set(HELP_FAQ.map((f) => f.id)).size).toBe(HELP_FAQ.length);
  });

  it.each(HELP_FAQ.map((f) => [f.id, f]))('%s has a question and a non-empty answer', (_id, f) => {
    expect(f.q.trim().length).toBeGreaterThan(0);
    expect(f.q.trim().endsWith('?')).toBe(true);
    expect(Array.isArray(f.a)).toBe(true);
    expect(f.a.length).toBeGreaterThan(0);
    for (const p of f.a) expect(p.trim().length).toBeGreaterThan(20);
  });

  it('has no em dashes in the questions, answers or the Help screen', () => {
    const text = HELP_FAQ.flatMap((f) => [f.q, ...f.a]).join('\n');
    expect(text).not.toMatch(/—/);
    for (const f of ['./helpFaq.js', './Help.jsx']) expect(readFileSync(here(f), 'utf8')).not.toMatch(/—/);
  });

  it('spells Mapr as Mapr', () => {
    const text = HELP_FAQ.flatMap((f) => [f.q, ...f.a]).join('\n');
    expect(text).not.toMatch(/\bmapr\b|\bMAPR\b|\bMapR\b/);
  });
});
