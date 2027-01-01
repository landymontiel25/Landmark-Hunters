// scripts/guides-fixup.mjs (owner, 2026-12-31): the diff it prints and
// writes for each title fix. No Firestore here; the script itself is only
// run by hand (dry run unless --apply).
import { describe, it, expect } from 'vitest';
import { fixupDiff } from './guides-fixup.mjs';
import { GUIDE_TITLE_FIXES } from '../src/data/cityGuides.js';

describe('guides-fixup', () => {
  it('renames "Most Photographed" to "Most Photographed Landmarks", with its download name', () => {
    const fix = GUIDE_TITLE_FIXES.g_e5f8172561bd0ed67d3d4139;
    expect(fixupDiff({ title: 'Most Photographed', fileName: 'Most-Photographed.pdf', url: 'https://x/mp.pdf' }, fix)).toEqual({
      title: ['Most Photographed', 'Most Photographed Landmarks'],
      fileName: ['Most-Photographed.pdf', 'Most-Photographed-Landmarks.pdf'],
    });
  });

  it('changes nothing on a doc that is already fixed', () => {
    expect(fixupDiff({ title: 'Most Photographed Landmarks', fileName: 'Most-Photographed-Landmarks.pdf' }, GUIDE_TITLE_FIXES.g_e5f8172561bd0ed67d3d4139)).toEqual({});
  });
});
