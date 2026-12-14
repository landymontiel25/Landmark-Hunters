import { describe, it, expect } from 'vitest';
import { normalizeGoogle, GOOGLE_MAX_SNIPPETS, googleErrorDetail, GOOGLE_ERROR_MESSAGE_CHARS } from './ratingSources.js';

describe('normalizeGoogle', () => {
  it('keeps author attribution and trims long reviews', () => {
    const long = 'word '.repeat(100);
    const out = normalizeGoogle(
      { rating: 4, userRatingCount: 3, googleMapsUri: 'https://maps.google.com/?cid=2', reviews: [{ text: { text: long }, authorAttribution: { displayName: 'Bo' } }] },
      { detail: true }
    );
    expect(out.snippets[0].author).toBe('Bo');
    expect(out.snippets[0].text.length).toBeLessThanOrEqual(221);
    expect(out.snippets[0].text.endsWith('…')).toBe(true);
    // Falls back to the place link when the review has none.
    expect(out.snippets[0].url).toBe('https://maps.google.com/?cid=2');
  });
  it('returns at most 3 reviews, newest first by publishTime (owner, 2026-12-08)', () => {
    const review = (name, publishTime) => ({ text: { text: `By ${name}` }, rating: 5, authorAttribution: { displayName: name }, publishTime });
    const out = normalizeGoogle(
      {
        rating: 4.5,
        userRatingCount: 900,
        googleMapsUri: 'https://maps.google.com/?cid=3',
        reviews: [
          review('Old', '2024-01-02T10:00:00Z'),
          review('Undated'),
          review('Newest', '2026-11-30T10:00:00Z'),
          review('Middle', '2025-06-01T10:00:00Z'),
          review('Newer', '2026-10-01T10:00:00Z'),
        ],
      },
      { detail: true }
    );
    expect(GOOGLE_MAX_SNIPPETS).toBe(3);
    expect(out.snippets.map((s) => s.author)).toEqual(['Newest', 'Newer', 'Middle']);
  });
  it('keeps Google\'s order for reviews without a publishTime, after dated ones', () => {
    const out = normalizeGoogle(
      {
        rating: 4,
        userRatingCount: 3,
        googleMapsUri: 'https://maps.google.com/?cid=4',
        reviews: [
          { text: { text: 'a' }, authorAttribution: { displayName: 'A' } },
          { text: { text: 'b' }, authorAttribution: { displayName: 'B' }, publishTime: '2026-01-01T00:00:00Z' },
          { text: { text: 'c' }, authorAttribution: { displayName: 'C' } },
        ],
      },
      { detail: true }
    );
    expect(out.snippets.map((s) => s.author)).toEqual(['B', 'A', 'C']);
  });
  it('drops non-https links', () => {
    expect(normalizeGoogle({ rating: 4, userRatingCount: 3, googleMapsUri: 'javascript:alert(1)' })).toBeNull();
  });
});

describe('googleErrorDetail (the log line for a failed Google call)', () => {
  it("puts Google's status word first, then the start of its message", () => {
    const body = JSON.stringify({ error: { code: 429, message: 'x'.repeat(500), status: 'RESOURCE_EXHAUSTED', details: [{ reason: 'RATE_LIMIT_EXCEEDED' }] } });
    const d = googleErrorDetail(body);
    expect(d.startsWith('RESOURCE_EXHAUSTED: x')).toBe(true);
    expect(d.length).toBe('RESOURCE_EXHAUSTED: '.length + GOOGLE_ERROR_MESSAGE_CHARS);
  });
  it('copes with no message, no status, or a body that is not JSON', () => {
    expect(googleErrorDetail(JSON.stringify({ error: { code: 403, status: 'PERMISSION_DENIED' } }))).toBe('PERMISSION_DENIED');
    expect(googleErrorDetail(JSON.stringify({ error: { message: 'Bad  request\n here' } }))).toBe('Bad request here');
    expect(googleErrorDetail('<html>502 Bad Gateway</html>')).toBe('<html>502 Bad Gateway</html>');
    expect(googleErrorDetail('')).toBe('');
  });
});
