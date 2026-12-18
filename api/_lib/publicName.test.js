import { describe, it, expect } from 'vitest';
import { looksPrivate, publicName } from './publicName.js';

describe('publicName (attack 13)', () => {
  it('keeps ordinary names and @handles', () => {
    expect(publicName('Landy M')).toBe('Landy M');
    expect(publicName('@landy')).toBe('@landy');
    expect(publicName('Route 66 fan')).toBe('Route 66 fan');
    expect(publicName('Class of 2026')).toBe('Class of 2026');
  });
  it('never shows an email or a phone number', () => {
    expect(publicName('someone@gmail.com')).toBe('Explorer');
    expect(publicName('Ana (ana.b@x.co)')).toBe('Explorer');
    expect(publicName('+1 305 555 0100')).toBe('Explorer');
    expect(publicName('call 305-555-0100')).toBe('Explorer');
    expect(publicName('someone@gmail.com', 'A verified visitor')).toBe('A verified visitor');
    expect(looksPrivate('3055550100')).toBe(true);
  });
  it('an empty or missing name reads as the fallback', () => {
    expect(publicName('')).toBe('Explorer');
    expect(publicName(null)).toBe('Explorer');
    expect(publicName('  ')).toBe('Explorer');
  });
});
