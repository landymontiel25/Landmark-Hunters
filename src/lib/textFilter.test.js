import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { RULES_PATTERNS, rulesFlags, rulesLiteral, screenText, BLOCK_MESSAGE, HELD_MESSAGE, STRICT_MESSAGE } from './textFilter';

// The one word filter for text other people see (docs/moderation.md).
describe('screenText', () => {
  it('lets ordinary text through everywhere', () => {
    for (const kind of ['review', 'reply', 'tip', 'bio', 'username', 'displayName', 'itineraryTitle', 'groupName', 'projectName', 'landmark', 'note']) {
      expect(screenText('Go early, the line wraps the block by noon.', kind)).toEqual({ verdict: 'ok', reasons: [], message: null });
    }
    for (const t of ['raccoon spicy Pakistan', 'Scunthorpe', 'therapist', 'peacock_fan', 'The 1776-1783 war', 'I <3 it']) expect(screenText(t, 'bio').verdict).toBe('ok');
  });

  it('refuses slurs and threats outright, with a plain message, whatever the kind', () => {
    for (const kind of ['review', 'reply', 'tip', 'bio', 'groupName', 'landmark']) {
      for (const t of ['n1gger', 'what a f.a.g.g.o.t', 'I will kill you', 'go die', 'kill yourself']) {
        const out = screenText(t, kind);
        expect(out.verdict).toBe('block');
        expect(out.message).toBe(BLOCK_MESSAGE);
      }
    }
  });

  it('holds profanity, spam and contact details on reviews, replies and tips', () => {
    for (const kind of ['review', 'reply', 'tip']) {
      expect(screenText('the guards here are sh1t', kind)).toMatchObject({ verdict: 'hold', reasons: ['profanity'], message: HELD_MESSAGE });
      expect(screenText('DM me for a promo code', kind)).toMatchObject({ verdict: 'hold', reasons: ['spam'] });
      expect(screenText('call 215 555 0100', kind)).toMatchObject({ verdict: 'hold', reasons: ['contact'] });
    }
  });

  it('refuses anything flagged in a bio, @username, display name or shared trip title', () => {
    for (const kind of ['bio', 'username', 'displayName', 'itineraryTitle']) {
      expect(screenText('shit crawl', kind)).toMatchObject({ verdict: 'block', message: STRICT_MESSAGE });
    }
    // Squeezed into a handle with no spaces.
    expect(screenText('bigfuckguy', 'username').verdict).toBe('block');
    expect(screenText('big_shit', 'username').verdict).toBe('block');
    // The name roots apply to handles and names only.
    expect(screenText('bigfuckguy', 'review').verdict).toBe('ok');
  });

  it("lets a group trip, Mapr project or landmark keep a word it would hold elsewhere (friends only, or approved first)", () => {
    for (const kind of ['groupName', 'projectName', 'landmark', 'note']) expect(screenText('shit trip', kind).verdict).toBe('ok');
  });

  it('refuses or holds everything the rules would (so a save never fails on an unexplained rule)', () => {
    // "shi7": the rules' look-alike classes catch a trailing 7 the word
    // filter alone misses; screenText runs the rules regexes too.
    expect(rulesFlags('shi7').held).toBe(true);
    expect(screenText('shi7', 'review').verdict).toBe('hold');
    const samples = ['sh1t', 'f4ggot', 'kys', 'a $hit day', 'venmo me', 'x@y.co', 'go die', 'cr4p', 'wet back', 'b!tch'];
    for (const t of samples) {
      const r = rulesFlags(t);
      const s = screenText(t, 'review').verdict;
      if (r.blocked) expect(s).toBe('block');
      if (r.held) expect(s).not.toBe('ok');
    }
  });
});

describe('firestore.rules mirror', () => {
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  it('carries the generated patterns exactly (regenerate them from RULES_PATTERNS if this fails)', () => {
    for (const [fn, pattern] of Object.entries(RULES_PATTERNS)) {
      expect(rules).toContain(`function ${fn}(s) {\n      return s.lower().matches('${rulesLiteral(pattern)}');`);
    }
  });
  it('checks reviews, replies, bios, names, usernames, landmarks, shared trips, group trips and Mapr projects', () => {
    for (const bit of [
      'reviewCommentNewOk(request.resource.data)',
      'reviewCommentEditOk(request.resource.data)',
      '!flaggedText(request.resource.data.text)',
      '!flaggedText(d.bio)',
      '!(flaggedText(d.displayName) || blockedName(d.displayName))',
      '!flaggedText(name) && !blockedName(name)',
      "!blockedText(request.resource.data.name) && !blockedText(request.resource.data.get('summary', ''))",
      '!flaggedText(d.title)',
      '(plainText(d.name) && !blockedText(d.name))',
      "|| !blockedText(d.name))",
    ]) expect(rules).toContain(bit);
  });
  it('the rules patterns are valid full-match regexes', () => {
    for (const p of Object.values(RULES_PATTERNS)) expect(() => new RegExp(`^${p}$`)).not.toThrow();
    expect(new RegExp(`^${RULES_PATTERNS.blockedText}$`).test('you are a n1gger\nbye')).toBe(true);
    expect(new RegExp(`^${RULES_PATTERNS.heldText}$`).test('great tacos')).toBe(false);
  });
});
