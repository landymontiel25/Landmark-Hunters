import { describe, it, expect } from 'vitest';
import { noDashes } from './maprVoice.js';

describe('Mapr never writes a dash between clauses (owner, 2026-11-14)', () => {
  it('turns em dashes and double hyphens into commas', () => {
    expect(noDashes('Sure -- tap how it sounds.')).toBe('Sure, tap how it sounds.');
    expect(noDashes('Try Joe’s — it’s close.')).toBe('Try Joe’s, it’s close.');
    expect(noDashes('Open late – great for tonight')).toBe('Open late, great for tonight');
    expect(noDashes('Go now —')).toBe('Go now');
  });
  it('leaves hyphenated words and plain text alone', () => {
    expect(noDashes('A well-known spot, 5-minute walk.')).toBe('A well-known spot, 5-minute walk.');
    expect(noDashes(null)).toBe(null);
  });
  it('keeps line breaks, so a list keeps its layout (PR #1139 review)', () => {
    expect(noDashes('Pick one --\n- A\n- B')).toBe('Pick one\n- A\n- B');
    expect(noDashes('Two picks:\n1. Joe\u2019s \u2014 pizza\n2. Sushi Ko --\n3. Bar')).toBe('Two picks:\n1. Joe\u2019s, pizza\n2. Sushi Ko\n3. Bar');
    expect(noDashes('Open 9\n\u2014\n5 daily')).toBe('Open 9\n\n5 daily');
  });
});
