// Frequency of use (docs/design-language.md §8): the more often something
// happens, the less it moves. These read the CSS so the key values can't
// drift back.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = (name) => readFileSync(join(__dirname, name), 'utf8');
const theme = css('theme.css');
const live = css('new-ui-live.css');
const ux3 = css('ux-3.css');
const picks = readFileSync(join(__dirname, '..', 'components', 'nearbyPicks', 'nearbyPicks.css'), 'utf8');

// The declarations of every rule whose selector is exactly `selector`,
// joined (a selector can appear in more than one block).
function rule(text, selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const all = [...text.matchAll(new RegExp(`(?:^|\\n)${esc}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1]);
  if (!all.length) throw new Error(`no rule for ${selector}`);
  return all.join('\n');
}

describe('frequency of use', () => {
  it('tab switch is instant: the tab label and icon color do not fade', () => {
    expect(rule(live, 'html[data-theme] body .bottom-nav a')).toMatch(/transition:\s*none;/);
    expect(rule(theme, '.bottom-nav a')).toMatch(/transition:\s*none;/);
  });

  it('the tab press scale stays (90 ms in, 220 ms out)', () => {
    expect(rule(live, 'html[data-theme] body .bottom-nav-track > a > span')).toMatch(/transform 220ms/);
    expect(rule(live, 'html[data-theme] body .bottom-nav-track > a[data-pressed] > span')).toMatch(/transition-duration:\s*90ms/);
  });

  it('the header streak flame is still', () => {
    expect(rule(theme, '.header-streak.active .header-streak-flame')).not.toMatch(/animation/);
    expect(theme).not.toMatch(/header-flame-flicker/);
  });

  it('nothing pulses forever on the map or in the check-in and level-up moments', () => {
    expect(rule(theme, '.map-pin-focus')).toMatch(/focus-pulse 1\.6s ease-in-out 3;/);
    expect(rule(ux3, '.map-cat-bar.needs-pick .map-cat-chip.map-cat-all')).toMatch(/map-cat-pulse 1\.6s ease-in-out 3;/);
    expect(rule(live, 'html[data-theme] body .map-cat-bar.needs-pick-loud .map-cat-chip.map-cat-all')).toMatch(/ease-in-out 3;/);
    for (const sel of ['.blast-pin', '.blast-title', '.celebration-float', '.celebration-icon.flame']) {
      expect(rule(theme, sel)).not.toMatch(/infinite/);
    }
  });

  it('category and sort tabs and chat bubbles are near-instant (100 ms)', () => {
    expect(rule(theme, '.tab-btn')).toMatch(/background 100ms/);
    expect(theme).toMatch(/animation: bubble-in 100ms/);
  });

  it('the picks sheet no longer animates height, and the radius menu rides a transform', () => {
    expect(rule(picks, '.mpp-sheet')).not.toMatch(/transition:/);
    expect(picks).not.toMatch(/transition: bottom/);
    expect(rule(picks, '.map-fullscreen.has-picks .map-fab-bar')).toMatch(/transition: transform 200ms/);
  });

  it('list rows change their highlight at once; only the transform eases', () => {
    expect(rule(theme, '.card')).toMatch(/transition: transform 0\.18s var\(--ease\);/);
  });

  it('Reduce Motion runs each animation once and turns smooth scrolling off', () => {
    const m = theme.match(/@media \(prefers-reduced-motion: reduce\) \{\s*\*,\s*\*::before,\s*\*::after \{([^}]*)\}/);
    expect(m).toBeTruthy();
    expect(m[1]).toMatch(/animation-iteration-count: 1 !important;/);
    expect(m[1]).toMatch(/scroll-behavior: auto !important;/);
  });
});
