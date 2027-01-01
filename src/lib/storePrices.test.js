import { describe, it, expect } from 'vitest';
import { annualEquivalent, billedEvery, money, perPeriod, trialDays, trialLength, trialWords } from './storePrices';

describe('store price words', () => {
  it('periods in words', () => {
    expect(perPeriod({ unit: 'month', value: 1 })).toBe('a month');
    expect(perPeriod({ unit: 'month', value: 3 })).toBe('every 3 months');
    expect(perPeriod(null, 'month')).toBe('a month');
    expect(billedEvery({ unit: 'year', value: 1 })).toBe('billed yearly');
    expect(billedEvery(null, 'year')).toBe('billed yearly');
    expect(billedEvery({ unit: 'month', value: 6 })).toBe('billed every 6 months');
  });

  it('the trial length from the store, in days up to a week', () => {
    expect(trialWords({ unit: 'week', value: 1 })).toBe('7 days free');
    expect(trialWords({ unit: 'day', value: 3 })).toBe('3 days free');
    expect(trialWords({ unit: 'month', value: 1 })).toBe('1 month free');
    expect(trialWords(null)).toBeNull();
    expect(trialDays({ unit: 'week', value: 1 })).toBe(7);
    expect(trialDays({ unit: 'month', value: 1 })).toBeNull();
    expect(trialLength({ unit: 'day', value: 1 })).toBe('1 day');
    expect(trialLength({ unit: 'year', value: 2 })).toBe('2 years');
    expect(trialLength(undefined)).toBeNull();
  });

  it("about-a-month and the saving, only from the store's own numbers", () => {
    const annual = { price: 59.99, currencyCode: 'USD', period: { unit: 'year', value: 1 } };
    const monthly = { price: 9.99, currencyCode: 'USD', period: { unit: 'month', value: 1 } };
    expect(annualEquivalent(annual, monthly, 'en-US')).toBe('About $5.00 a month, 49% less than monthly');
    expect(annualEquivalent(annual, null, 'en-US')).toBe('About $5.00 a month');
    // Different currencies: no saving claimed.
    expect(annualEquivalent(annual, { ...monthly, currencyCode: 'EUR' }, 'en-US')).toBe('About $5.00 a month');
    // No plain price from the store (an older build): nothing.
    expect(annualEquivalent({ displayPrice: '$59.99' }, monthly, 'en-US')).toBeNull();
    expect(money(5, null)).toBeNull();
  });
});
