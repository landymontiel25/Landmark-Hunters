import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { uuidV5, deriveAppAccountToken, sameAppAccountToken, APP_ACCOUNT_TOKEN_NAMESPACE } from './appAccountToken.js';

// Node's own SHA-1, to check the hand-written one in the app's copy.
function nodeV5(name, ns) {
  const h = createHash('sha1').update(Buffer.from(ns.replace(/-/g, ''), 'hex')).update(Buffer.from(name, 'utf8')).digest().subarray(0, 16);
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

describe('appAccountToken', () => {
  it('matches the RFC UUID v5 example (DNS namespace, www.example.com)', () => {
    expect(uuidV5('www.example.com', '6ba7b810-9dad-11d1-80b4-00c04fd430c8')).toBe('2ed6657d-e927-568b-95e1-2665a8aea6a2');
  });

  it('matches Node crypto for uids of every length, and is stable', () => {
    for (const uid of ['a', 'u1', 'Zx9AbCdEfGhIjKlMnOpQrStUvWx1', 'x'.repeat(55), 'y'.repeat(64), 'z'.repeat(130), 'ünïcødé']) {
      expect(deriveAppAccountToken(uid)).toBe(nodeV5(uid, APP_ACCOUNT_TOKEN_NAMESPACE));
      expect(deriveAppAccountToken(uid)).toBe(deriveAppAccountToken(uid));
    }
    expect(deriveAppAccountToken('a')).not.toBe(deriveAppAccountToken('b'));
    expect(deriveAppAccountToken('a')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('is null without a uid, and compares without case', () => {
    expect(deriveAppAccountToken('')).toBeNull();
    expect(deriveAppAccountToken(undefined)).toBeNull();
    const t = deriveAppAccountToken('u1');
    expect(sameAppAccountToken(t.toUpperCase(), t)).toBe(true);
    expect(sameAppAccountToken(t, deriveAppAccountToken('u2'))).toBe(false);
    expect(sameAppAccountToken(null, t)).toBe(false);
  });
});
