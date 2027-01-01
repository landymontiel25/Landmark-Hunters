import { describe, it, expect } from 'vitest';
import { APP_ACCOUNT_TOKEN_NAMESPACE, deriveAppAccountToken, uuidV5 } from './appAccountToken';

// The server (/api/store-verify) derives the same token, so these values
// are fixed: checked against Python's uuid.uuid5.
describe('appAccountToken', () => {
  it('is RFC 4122 UUID v5', () => {
    expect(uuidV5('python.org', '6ba7b810-9dad-11d1-80b4-00c04fd430c8')).toBe('886313e1-3b8a-5372-9b90-0c9aee199e5d');
  });

  it("is the uid's UUID v5 in the app's namespace, stable, and differs per uid", () => {
    expect(APP_ACCOUNT_TOKEN_NAMESPACE).toBe('6f1c3a52-8d1e-5b4a-9c7e-2f0d8a1b3c4d');
    expect(deriveAppAccountToken('abc123XYZ')).toBe('e16f0eeb-0a9a-56bd-ad9b-88124395200e');
    expect(deriveAppAccountToken('x'.repeat(70))).toBe('6168da24-d164-53ec-933c-a0bb1539dc9b');
    expect(deriveAppAccountToken('abc123XYZ')).toBe(deriveAppAccountToken('abc123XYZ'));
    expect(deriveAppAccountToken('u2')).not.toBe(deriveAppAccountToken('u1'));
    expect(deriveAppAccountToken('u1')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('null without a uid', () => {
    expect(deriveAppAccountToken(null)).toBeNull();
    expect(deriveAppAccountToken('')).toBeNull();
  });
});
