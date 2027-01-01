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
    for (const kind of ['bio', 'itineraryTitle']) {
      expect(screenText('shit crawl', kind)).toMatchObject({ verdict: 'block', message: STRICT_MESSAGE });
    }
    // In a handle or name, "shit" is refused outright.
    for (const kind of ['username', 'displayName']) expect(screenText('shit crawl', kind).verdict).toBe('block');
    // A handle that starts a word with a root, dots or underscores or not.
    expect(screenText('fuckface', 'username').verdict).toBe('block');
    expect(screenText('xx_f.u.c.k', 'username').verdict).toBe('block');
    expect(screenText('big_shit', 'username').verdict).toBe('block');
    // The name roots apply to handles and names only.
    expect(screenText('fuckface', 'review').verdict).toBe('ok');
  });

  it("lets a group trip, Mapr project or landmark keep a word it would hold elsewhere (friends only, or approved first)", () => {
    for (const kind of ['groupName', 'projectName', 'landmark', 'note']) expect(screenText('shit trip', kind).verdict).toBe('ok');
  });

  it('refuses or holds everything the rules would (so a save never fails on an unexplained rule)', () => {
    // "shi7": the rules' look-alike classes catch a trailing 7 the word
    // filter alone misses; screenText runs the rules regexes too.
    expect(rulesFlags('shi7').held).toBe(true);
    expect(screenText('shi7', 'review').verdict).toBe('hold');
    const samples = ['sh1t', 'f4ggot', 'kys', 'a $hit day', 'dm me', 'x@y.co', 'go die', 'cr4p', 'wet back', 'b!tch', '+1 215 555 0100'];
    for (const t of samples) {
      const r = rulesFlags(t);
      const s = screenText(t, 'review').verdict;
      if (r.blocked) expect(s).toBe('block');
      if (r.held) expect(s).not.toBe('ok');
    }
  });
});

// Ordinary place text that must never be refused or held, anywhere.
const FALSE_POSITIVES = [
  'This hike will kill you',
  'The old town was hit when they bomb the city in 1945',
  "Walk a stretch of Offa's Dyke",
  'Coon Rapids Dam Regional Park',
  'Giambologna\'s Rape of the Sabine Women is in the Loggia',
  'Check out my photos from the summit',
  'The gallery has nude sculptures from the 1800s',
  'Scunthorpe', 'Penistone', 'Middlesex', 'Essex', 'Dickinson', 'Cockermouth',
  'A chink of light through the dome',
  'They take Venmo and Cash App at the stand',
  'Order number 20261231045 at the counter',
  'Built 1776-1783, closed 12/24',
  'Police escort for the parade',
  'Spicy noodles at the Pakistan Day festival',
  'Bastard Peak',
  'Sunset walk to Bastard Peak',
  'Pint at the Cock Inn',
];
const FALSE_POSITIVE_HANDLES = ['pornthip', 'scunthorpe_fan', 'peacock_fan', 'therapist', 'dickens.reader', 'essex.walks', 'cockermouth_hiker', 'yamashita', 'kei.yamashita', 'penistone_rambler', 'middlesex.fan', 'shitake_lover'];
// What must still be refused (block) or held (hold) on a rating.
const TRUE_POSITIVES = [
  ['the staff are n1ggers', 'block'],
  ['f a g g o t', 'block'],
  ['what a f.a.g.g.o.t', 'block'],
  ['kill yourself', 'block'],
  ['kys', 'block'],
  ['go die', 'block'],
  ['I will kill you', 'block'],
  ["i\u2019ll hurt you", 'block'],
  ['the coffee is shit', 'hold'],
  ['b!tch at the door', 'hold'],
  ['what a retard', 'hold'],
  ['DM me for a promo code', 'hold'],
  ['send nudes', 'hold'],
  ['call 215 555 0100', 'hold'],
  ['Text (215) 555-0100 now', 'hold'],
  ['WhatsApp +44 20 7946 0958', 'hold'],
  ['write me at a@b.com', 'hold'],
];
const TRUE_POSITIVE_HANDLES = ['fuckface', 'f.u.c.k_er', 'xx_nigga', 'n1gger', 'big_shit', 'killyourself', 'motherfucker99', 'ilovenigga', 'xxfuckxx', 'bigfuckguy', 'shitlord', 'xx_shit_xx', 'my.faggot.life', 'wetbackking'];

describe('corpora', () => {
  it('lets every ordinary place text through on every surface', () => {
    for (const t of FALSE_POSITIVES) {
      for (const kind of ['review', 'reply', 'tip', 'bio', 'itineraryTitle', 'landmark']) {
        // A real place's name may hold a held word: fine as place and trip
        // text, held on a rating (someone reads it first).
        const held = /bastard|cock inn/i.test(t) && !['itineraryTitle', 'landmark'].includes(kind);
        expect([t, kind, screenText(t, kind).verdict]).toEqual([t, kind, held ? (kind === 'bio' ? 'block' : 'hold') : 'ok']);
      }
    }
    for (const n of ['Yamashita', 'Kei Yamashita']) expect([n, screenText(n, 'displayName').verdict]).toEqual([n, 'ok']);
    expect(screenText('ilovenigga', 'displayName').verdict).toBe('block');
    expect(screenText('Shit crawl', 'itineraryTitle').verdict).toBe('block');
    for (const n of ['Scunthorpe', 'Penistone', 'Middlesex', 'Essex', 'Dickinson', 'Cockermouth', 'Sam Coon']) expect([n, screenText(n, 'displayName').verdict]).toEqual([n, 'ok']);
    for (const h of FALSE_POSITIVE_HANDLES) expect([h, screenText(h, 'username').verdict]).toEqual([h, 'ok']);
  });
  it('still refuses or holds every true positive', () => {
    for (const [t, want] of TRUE_POSITIVES) expect([t, screenText(t, 'review').verdict]).toEqual([t, want]);
    for (const h of TRUE_POSITIVE_HANDLES) expect([h, screenText(h, 'username').verdict]).toEqual([h, 'block']);
  });
  it('the rules copy agrees: no false positive matches it, every true positive does', () => {
    const full = (p) => new RegExp(`^${p}$`);
    const any = (t) => ['blockedText', 'heldText', 'blockedName'].some((fn) => full(RULES_PATTERNS[fn]).test(t.toLowerCase()));
    const place = (t) => ['blockedText', 'heldPlaceText', 'blockedName'].some((fn) => full(RULES_PATTERNS[fn]).test(t.toLowerCase()));
    for (const t of [...FALSE_POSITIVES, ...FALSE_POSITIVE_HANDLES]) expect([t, /bastard|cock inn/i.test(t) ? place(t) : any(t)]).toEqual([t, false]);
    for (const h of TRUE_POSITIVE_HANDLES.filter((x) => x !== 'n1gger')) expect([h, full(RULES_PATTERNS.blockedName).test(h) || full(RULES_PATTERNS.heldText).test(h)]).toEqual([h, true]);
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
      '!nameFlagged(d.displayName)',
      'userNameOk(request.resource.data, null)',
      'userNameOk(request.resource.data, resource.data)',
      '!nameFlagged(request.resource.data.userName)',
      "!blockedText(d.stopNames.join(' , '))",
      '!blockedText(d.title) && !heldPlaceText(d.title)',
      '!flaggedText(name) && !blockedName(name)',
      "!blockedText(request.resource.data.name) && !blockedText(request.resource.data.get('summary', ''))",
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
