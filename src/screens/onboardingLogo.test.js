import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// The onboarding logo is the owner's own file, byte for byte (owner,
// 2026-12-16): never redrawn, re-encoded, resized, cropped or recoloured.
// OfficialOnboardingFlow.jsx shows it on every step and in the Test tab's
// simulation. A different file fails here, so it can't be swapped quietly.
const LOGO = 'public/brand/landmark-hunters-logo.png';
const LOGO_SHA256 = 'b3d31daaf364936b82e128259f5013a182f2f112582288963a98688f59dfae30';
// Its dark-mode twin (2026-12-16): made from the owner's file, black
// background, #F5F5F5 text, the same gold pin, the same 272x90. Pinned the
// same way, so it can't drift from what was checked.
const LOGO_DARK = 'public/brand/landmark-hunters-logo-dark.png';
const LOGO_DARK_SHA256 = 'b6ca0b967f06eaa4eb089c37bf20486a12cb0e71942fab47af8aa7a5303c0e1c';

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

describe('onboarding logo file', () => {
  it("is the owner's exact file", () => {
    expect(sha256(LOGO)).toBe(LOGO_SHA256);
  });

  it('has its pinned dark-mode twin', () => {
    expect(sha256(LOGO_DARK)).toBe(LOGO_DARK_SHA256);
  });

  for (const file of [LOGO, LOGO_DARK]) {
    it(`${file} is the 272x90 PNG the img width and height say`, () => {
      const png = readFileSync(file);
      expect(png.subarray(1, 4).toString('ascii')).toBe('PNG');
      expect(png.readUInt32BE(16)).toBe(272);
      expect(png.readUInt32BE(20)).toBe(90);
    });
  }

  it('is what the onboarding logo shows, the light file and its dark twin', () => {
    const jsx = readFileSync('src/screens/OfficialOnboardingFlow.jsx', 'utf8');
    expect(jsx).toContain(`'/${LOGO.replace(/^public\//, '')}'`);
    expect(jsx).toContain(`'/${LOGO_DARK.replace(/^public\//, '')}'`);
  });
});
