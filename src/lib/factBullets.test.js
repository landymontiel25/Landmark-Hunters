import { describe, it, expect } from 'vitest';
import { factBullets, isCleanFact } from './factBullets';

const FULL = {
  facts: [
    'The house was finished in 1916.',
    'It sits on Biscayne Bay.',
    'The gardens cover 10 acres.',
    'It became a museum in 1952.',
    'The estate has 34 decorated rooms.',
    'It was named a National Historic Landmark in 1994.',
  ],
};

describe('factBullets (owner, 2026-12-09)', () => {
  it('gives 5 bullets for a place with plenty of facts', () => {
    expect(factBullets(FULL, { min: 3, max: 5 })).toEqual(FULL.facts.slice(0, 5));
  });

  it('gives exactly the 2 facts a thin place has, never padding', () => {
    const thin = { facts: ['It opened in 1925.', 'It sits on the river.'] };
    expect(factBullets(thin, { min: 3, max: 5 })).toEqual(['It opened in 1925.', 'It sits on the river.']);
    expect(factBullets({})).toEqual([]);
    expect(factBullets(null)).toEqual([]);
  });

  it('skips facts that break the copy rules', () => {
    const bad = [
      'The most famous beach in town.',
      'An iconic must-see stop.',
      'A hidden gem for locals.',
      'The pier — built in 1920.',
      'The pier – built in 1920.',
      'Tickets cost $25.',
      'Address: 1 Main St',
      'Open daily from 9 to 5.',
      'Hours: 10 am to 6 pm.',
      "A local favorite since 1990.",
      'The best view of the bay.',
      'Open Sunday through Friday and closed on Saturdays.',
      'Closed on Mondays and most holidays.',
      'Holds a jazz night on Thursdays.',
      'Friday nights are salsa nights.',
      'Fishing and parking cost extra.',
      'Entry costs less for students.',
      'There is a small parking fee.',
    ];
    for (const f of bad) expect(isCleanFact(f), f).toBe(false);
    const out = factBullets({ facts: [...bad, 'It was built in 1920.'] });
    expect(out).toEqual(['It was built in 1920.']);
    for (const f of ['Admission is free.', 'Free admission on the first Sunday.', 'Part of the TGI Fridays chain', 'Brews its own coffee.'])
      expect(isCleanFact(f), f).toBe(true);
  });

  it('puts sourced facts first, keeps order within each group, and drops repeats', () => {
    const lm = {
      facts: ['A plain fact.', 'Sourced one.', 'Another plain fact.', 'Sourced two.', 'Sourced one.', 'a  plain fact.'],
      factSources: { 'Sourced one.': 'https://a.example', 'Sourced two.': 'https://b.example' },
    };
    expect(factBullets(lm)).toEqual(['Sourced one.', 'Sourced two.', 'A plain fact.', 'Another plain fact.']);
  });
});
