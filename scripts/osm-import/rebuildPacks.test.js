import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLACE_PACKS } from '../../src/data/placePacks.manifest.js';
import { rebuildFromPack } from './transform.js';

// build-packs.mjs with no staged.json rebuilds from the current packs. That
// rebuild must be lossless (review, 2026-12-09): each Miami, Philly,
// Villanova, San Francisco and Silicon Valley pack comes back byte for
// byte, so the content hash in its file name stays the same (Philly,
// Villanova, San Francisco and Silicon Valley since their facts passes,
// 2026-12-09).
const webFacts = JSON.parse(readFileSync('scripts/osm-import/web-facts.json', 'utf8'));

describe('rebuild from packs', () => {
  for (const pack of PLACE_PACKS.filter((p) => ['miami', 'philly', 'villanova', 'san-francisco', 'silicon-valley'].includes(p.region)))
    it(`reproduces ${pack.file}`, () => {
      const body = readFileSync(`public/${pack.file}`, 'utf8');
      expect(JSON.stringify(JSON.parse(body).map((p) => rebuildFromPack(p, webFacts)))).toBe(body);
    });
});
