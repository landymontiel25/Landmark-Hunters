// Done green for a checked-in itinerary stop (owner, 2026-12-31, A16):
// the --nl-done tokens in new-ui-live.css meet WCAG AA (4.5:1 for text) in
// both themes, as text on the page, as text on the soft fill ("Check in
// again"), and as the number on the filled circle.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('./new-ui-live.css', import.meta.url), 'utf8');

// The token block for a theme: html[data-theme] (dark) or html[data-theme='light'].
function tokens(selector) {
  const start = css.indexOf(`${selector} {`);
  expect(start).toBeGreaterThanOrEqual(0);
  const block = css.slice(start, css.indexOf('\n}', start));
  const read = (name) => block.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim();
  return { bg: read('--nl-bg'), done: read('--nl-done'), soft: read('--nl-done-soft'), ink: read('--nl-done-ink') };
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgba = (s) => {
  const [r, g, b, a] = s.match(/[\d.]+/g).map(Number);
  return { rgb: [r, g, b], a };
};
const lin = (c) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const over = ({ rgb, a }, bg) => rgb.map((v, i) => v * a + bg[i] * (1 - a));

describe.each([
  ['light', "html[data-theme='light']"],
  ['dark', 'html[data-theme]'],
])('done green, %s', (_, selector) => {
  const t = tokens(selector);
  const bg = hex(t.bg);
  const done = hex(t.done);

  it('has every token', () => {
    expect(t.done).toMatch(/^#[0-9a-f]{6}$/i);
    expect(t.soft).toMatch(/^rgba\(/);
    expect(t.ink).toMatch(/^#[0-9a-f]{6}$/i);
  });
  it('"Checked in" text on the page is 4.5:1 or better', () => {
    expect(ratio(done, bg)).toBeGreaterThanOrEqual(4.5);
  });
  it('"Check in again" text on its soft fill is 4.5:1 or better', () => {
    expect(ratio(done, over(rgba(t.soft), bg))).toBeGreaterThanOrEqual(4.5);
  });
  it('the number on the green circle is 4.5:1 or better', () => {
    expect(ratio(hex(t.ink), done)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('where done green is used', () => {
  it('styles the checked-in stop, its number circle and Check in again', () => {
    expect(css).toMatch(/\.it-stop-actions \.btn-success \{[^}]*background: var\(--nl-done-soft\);[^}]*color: var\(--nl-done\);/);
    expect(css).toMatch(/\.it-stop \.it-stop-done \{[^}]*color: var\(--nl-done\);/);
    expect(css).toMatch(/\.route-step:has\(\.it-stop\.visited\) \.route-num\.found \{[^}]*background: var\(--nl-done\);[^}]*color: var\(--nl-done-ink\);/);
  });
});
