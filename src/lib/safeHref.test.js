import { describe, expect, it } from 'vitest';
import { safeHref } from './safeHref';

describe('safeHref: only web, mail and phone links open', () => {
  it('keeps http(s), mailto and tel links', () => {
    expect(safeHref('https://maps.google.com/?q=1')).toBe('https://maps.google.com/?q=1');
    expect(safeHref(' http://example.com/a ')).toBe('http://example.com/a');
    expect(safeHref('mailto:hi@example.com')).toBe('mailto:hi@example.com');
    expect(safeHref('tel:+15555550100')).toBe('tel:+15555550100');
  });
  it('drops script, data and other links, and junk', () => {
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\tscript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'vbscript:x', 'file:///etc/passwd', '/relative', 'not a url', '', null, undefined, 42]) {
      expect(safeHref(bad), String(bad)).toBeUndefined();
    }
  });
});
