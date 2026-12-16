import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// The onboarding logo is the owner's own file, byte for byte (owner,
// 2026-12-16): never redrawn, re-encoded, resized, cropped or recoloured.
// OfficialOnboardingFlow.jsx shows it on every step and in the Test tab's
// simulation. A different file fails here, so it can't be swapped quietly.
const LOGO = 'public/brand/landmark-hunters-logo.png';
const LOGO_SHA256 = 'b3d31daaf364936b82e128259f5013a182f2f112582288963a98688f59dfae30';

describe('onboarding logo file', () => {
  it("is the owner's exact file", () => {
    const sha = createHash('sha256').update(readFileSync(LOGO)).digest('hex');
    expect(sha).toBe(LOGO_SHA256);
  });

  it('is the 272x90 PNG the img width and height say', () => {
    const png = readFileSync(LOGO);
    expect(png.subarray(1, 4).toString('ascii')).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(272);
    expect(png.readUInt32BE(20)).toBe(90);
  });

  it('is what the onboarding logo shows', () => {
    const jsx = readFileSync('src/screens/OfficialOnboardingFlow.jsx', 'utf8');
    expect(jsx).toContain(`'/${LOGO.replace(/^public\//, '')}'`);
  });
});
