// Guards for item 11 (2026-12-15): the app's text follows the reader's
// size. maximum-scale in the viewport blocks browser zoom, and losing
// text-size-adjust on html lets iOS resize text on its own.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const indexHtml = readFileSync('index.html', 'utf8');
const themeCss = readFileSync('src/styles/theme.css', 'utf8');

describe('text size guards', () => {
  it('the viewport lets people zoom (no maximum-scale, no user-scalable=no)', () => {
    const meta = indexHtml.match(/<meta\s+name="viewport"\s+content="([^"]*)"/);
    expect(meta).not.toBeNull();
    const content = meta[1];
    expect(content).toContain('width=device-width');
    expect(content).toContain('viewport-fit=cover');
    expect(content).not.toMatch(/maximum-scale/i);
    expect(content).not.toMatch(/user-scalable\s*=\s*(no|0)/i);
  });

  it('html keeps text-size-adjust at 100%', () => {
    const rule = themeCss.match(/(^|\n)html\s*\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    expect(rule[2]).toMatch(/-webkit-text-size-adjust:\s*100%/);
    expect(rule[2]).toMatch(/(^|[^-])text-size-adjust:\s*100%/);
  });

  it('inputs stay at 16px on iOS so focusing one never zooms the page', () => {
    expect(themeCss).toMatch(/@supports \(-webkit-touch-callout: none\)\s*\{\s*input,\s*select,\s*textarea\s*\{\s*font-size: 16px !important;/);
  });

  it('main.jsx starts the iPhone text size sync', () => {
    const main = readFileSync('src/main.jsx', 'utf8');
    expect(main).toMatch(/startTextZoom\(\)/);
  });
});
