import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

const state = vi.hoisted(() => ({ sets: [], homeCity: [] }));
vi.mock('./firebase', () => ({ db: {} }));
vi.mock('./reviews', () => ({ syncMyReviewVisibility: async () => {} }));
vi.mock('./offlineWrite', () => ({ settleWrite: (p) => p }));
vi.mock('./homeCity', () => ({
  saveHomeCity: async (uid, id) => {
    state.homeCity.push([uid, id]);
  },
}));
vi.mock('firebase/firestore', async (orig) => ({
  ...(await orig()),
  doc: (_db, ...p) => ({ path: p.join('/') }),
  setDoc: async (ref, data, opts) => {
    state.sets.push({ path: ref.path, data, opts });
  },
  deleteField: () => 'DELETE',
  serverTimestamp: () => 'ts',
}));

const {
  normalizeLink,
  linkProblem,
  bioProblem,
  displayNameProblem,
  changedDetails,
  profileDetailsFrom,
  saveProfileDetails,
} = await import('./editProfile');
const { INTERESTS } = await import('../data/regions');

beforeEach(() => {
  state.sets = [];
  state.homeCity = [];
});

describe('links', () => {
  it('adds https:// when missing and moves http:// to https://', () => {
    expect(normalizeLink('  mysite.com/trips ')).toBe('https://mysite.com/trips');
    expect(normalizeLink('http://mysite.com')).toBe('https://mysite.com');
    expect(normalizeLink('HTTPS://mysite.com')).toBe('https://mysite.com');
    expect(normalizeLink('')).toBe('');
  });

  it('turns down things that are not links', () => {
    expect(linkProblem('mysite.com')).toBe('');
    expect(linkProblem('not a link')).toMatch(/link/);
    expect(linkProblem('localhost')).toMatch(/link/);
    expect(linkProblem(`a.com/${'x'.repeat(200)}`)).toMatch(/200/);
  });
});

describe('name and bio', () => {
  it('needs a name of at most 30', () => {
    expect(displayNameProblem('  ')).toMatch(/Add a name/);
    expect(displayNameProblem('x'.repeat(31))).toMatch(/30/);
    expect(displayNameProblem('Ann')).toBe('');
  });

  it('keeps a bio to 150 characters of plain text', () => {
    expect(bioProblem('x'.repeat(150))).toBe('');
    expect(bioProblem('x'.repeat(151))).toMatch(/150/);
    expect(bioProblem('hi <b>there</b>')).toMatch(/HTML/);
    expect(bioProblem('2 < 3')).toBe('');
  });

  it('refuses a bio or name the word filter flags, either tier (docs/moderation.md)', () => {
    for (const bad of ['Love this shit', 'text me at 215 555 0100', 'kill yourself', 'DM me for promo code']) expect(bioProblem(bad)).toMatch(/don't allow/);
    expect(displayNameProblem('Big Fuckguy')).toMatch(/don't allow/);
    expect(displayNameProblem('n1gger')).toMatch(/don't allow/);
    expect(bioProblem('Therapist in Scunthorpe, peacock fan')).toBe('');
  });
});

describe('changedDetails', () => {
  const before = profileDetailsFrom({ displayName: 'Ann', bio: 'Hi', link: 'https://a.com', homeCity: 'miami', travelPrefs: ['food', 'tech'] });

  it('is empty when nothing changed (list order aside)', () => {
    expect(changedDetails(before, { ...before, travelPrefs: ['tech', 'food'], bio: 'Hi ' })).toEqual({});
  });

  it('holds only what changed, link normalized, cleared fields as empty', () => {
    expect(changedDetails(before, { ...before, displayName: ' Ann Lee ', link: 'b.com', homeCity: '', travelPrefs: [] })).toEqual({
      displayName: 'Ann Lee',
      link: 'https://b.com',
      homeCity: '',
      travelPrefs: [],
    });
  });
});

describe('saveProfileDetails', () => {
  it('merges the changes into the public doc, removing emptied fields', async () => {
    await saveProfileDetails('u1', { bio: 'New bio', link: '', travelPrefs: ['food'] });
    expect(state.sets).toEqual([
      { path: 'users/u1', data: { bio: 'New bio', link: 'DELETE', travelPrefs: ['food'], updatedAt: 'ts' }, opts: { merge: true } },
    ]);
    expect(state.homeCity).toEqual([]);
  });

  it('mirrors a picked home city to the private doc', async () => {
    await saveProfileDetails('u1', { homeCity: 'philly' });
    expect(state.sets[0].data.homeCity).toBe('philly');
    expect(state.homeCity).toEqual([['u1', 'philly']]);
  });

  it('writes nothing with no changes', async () => {
    await saveProfileDetails('u1', {});
    expect(state.sets).toEqual([]);
  });
});

describe('firestore.rules travelPrefs list', () => {
  it('allows every category id in INTERESTS', () => {
    const rules = readFileSync('firestore.rules', 'utf8');
    const block = rules.slice(rules.indexOf('d.travelPrefs.hasOnly(['));
    const ids = block.slice(block.indexOf('[') + 1, block.indexOf(']')).match(/'([^']+)'/g).map((s) => s.slice(1, -1));
    expect(new Set(ids)).toEqual(new Set(INTERESTS.map((i) => i.id)));
  });
});
