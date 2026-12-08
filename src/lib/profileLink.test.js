import { describe, it, expect } from 'vitest';
import { BIO_MAX, bioText, homeCityLabel, safeExternalUrl, travelPrefChips } from './profileLink';

describe('profile bio and link', () => {
  it('trims the bio and never shows past 150 characters', () => {
    expect(bioText('  Hi there  ')).toBe('Hi there');
    expect(bioText('x'.repeat(200))).toHaveLength(BIO_MAX);
    expect(bioText(null)).toBe('');
  });

  it('turns a bare address into https and labels it without the scheme', () => {
    expect(safeExternalUrl('example.com/me')).toEqual({ href: 'https://example.com/me', label: 'example.com/me' });
    expect(safeExternalUrl('https://www.example.com/')).toEqual({ href: 'https://www.example.com/', label: 'example.com' });
    expect(safeExternalUrl('http://example.com/a')?.href).toBe('http://example.com/a');
  });

  it('refuses anything that is not a plain web address', () => {
    for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,hi', 'mailto:a@b.com', 'ftp://example.com', 'https://user:pw@example.com', 'localhost', '', '   ', null, 42]) {
      expect(safeExternalUrl(bad), String(bad)).toBeNull();
    }
  });

  it('shortens a long label', () => {
    expect(safeExternalUrl(`example.com/${'a'.repeat(80)}`).label).toHaveLength(40);
  });

  it('shows the home city by its short name, and only cities the app knows', () => {
    expect(homeCityLabel('miami')).toBe('Miami');
    expect(homeCityLabel('philly')).toBe('Philly');
    expect(homeCityLabel('123 Main St')).toBe('');
    expect(homeCityLabel('')).toBe('');
  });

  it('labels travel preferences from the interests list, skipping unknown ones', () => {
    const chips = travelPrefChips(['parks-nature', 'nope', 'food']);
    expect(chips.map((c) => c.id)).toEqual(expect.arrayContaining(['food', 'parks-nature']));
    expect(chips).toHaveLength(2);
    expect(travelPrefChips(null)).toEqual([]);
  });
});
