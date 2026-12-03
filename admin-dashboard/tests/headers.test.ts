import { describe, it, expect } from 'vitest';
import nextConfig, { buildCsp } from '../next.config';

// Security pass 7: the dashboard sends a CSP and COOP next to its other
// security headers, on every path.
describe('next.config security headers', () => {
  it('sends CSP and COOP on every path', async () => {
    const [rule] = await nextConfig.headers!();
    expect(rule.source).toBe('/:path*');
    const h = Object.fromEntries(rule.headers.map((x) => [x.key, x.value]));
    expect(h['Cross-Origin-Opener-Policy']).toBe('same-origin');
    expect(h['Content-Security-Policy']).toContain("default-src 'self'");
    expect(h['X-Frame-Options']).toBe('DENY');
  });

  it('the production policy has every directive and no unsafe-eval', () => {
    const csp = buildCsp(false);
    expect(csp).toBe(
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
    );
    expect(csp).not.toContain('unsafe-eval');
  });

  it('only next dev gets unsafe-eval', () => {
    expect(buildCsp(true)).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
  });
});
