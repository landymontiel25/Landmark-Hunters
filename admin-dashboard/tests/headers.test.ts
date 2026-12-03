import { describe, it, expect } from 'vitest';
import nextConfig from '../next.config';

// Security pass 7: the dashboard sends a CSP and COOP next to its other
// security headers, on every path.
describe('next.config security headers', () => {
  it('sends CSP and COOP on every path', async () => {
    const [rule] = await nextConfig.headers!();
    expect(rule.source).toBe('/:path*');
    const h = Object.fromEntries(rule.headers.map((x) => [x.key, x.value]));
    expect(h['Cross-Origin-Opener-Policy']).toBe('same-origin');
    const csp = h['Content-Security-Policy'];
    for (const d of ["default-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'"]) expect(csp).toContain(d);
    expect(h['X-Frame-Options']).toBe('DENY');
  });
});
