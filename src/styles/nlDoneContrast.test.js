// Done green for a checked-in place (owner, 2026-12-31, A16; 2027-01-01):
// the --nl-done tokens in new-ui-live.css meet WCAG AA in both themes: the
// number on the filled itinerary circle, and the white words on the solid
// fill of the "Checked in" pill and "Check in again" (4.5:1 for text), with
// the fill itself 3:1 on the page (a visible control edge).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('./new-ui-live.css', import.meta.url), 'utf8');

// The token block for a theme: html[data-theme] (dark) or html[data-theme='light'].
function tokens(selector) {
  const start = css.indexOf(`${selector} {`);
  expect(start).toBeGreaterThanOrEqual(0);
  const block = css.slice(start, css.indexOf('\n}', start));
  const read = (name) => block.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim();
  return { bg: read('--nl-bg'), done: read('--nl-done'), ink: read('--nl-done-ink'), fill: read('--nl-done-fill'), on: read('--nl-done-on') };
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

describe.each([
  ['light', "html[data-theme='light']"],
  ['dark', 'html[data-theme]'],
])('done green, %s', (_, selector) => {
  const t = tokens(selector);
  const bg = hex(t.bg);
  const done = hex(t.done);

  it('has every token', () => {
    for (const k of ['done', 'ink', 'fill', 'on']) expect(t[k]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(css).not.toMatch(/--nl-done-soft/);
  });
  it('the number on the green circle is 4.5:1 or better', () => {
    expect(ratio(hex(t.ink), done)).toBeGreaterThanOrEqual(4.5);
  });
  it('white words on the solid fill ("Checked in", "Check in again") are 4.5:1 or better', () => {
    expect(t.on.toLowerCase()).toBe('#ffffff');
    expect(ratio(hex(t.on), hex(t.fill))).toBeGreaterThanOrEqual(4.5);
  });
  it('the solid fill stands out from the page, 3:1 or better', () => {
    expect(ratio(hex(t.fill), bg)).toBeGreaterThanOrEqual(3);
  });
});

describe('where done green is used', () => {
  it('styles the Checked in pill, its number circle and Check in again', () => {
    expect(css).toMatch(/\.it-stop-actions \.btn-success\.checkin-again \{[^}]*background: var\(--nl-done-fill\);[^}]*color: var\(--nl-done-on\);/);
    expect(css).toMatch(/\.it-stop \.it-stop-done \{[^}]*background: var\(--nl-done-fill\);[^}]*color: var\(--nl-done-on\);/);
    expect(css).toMatch(/\.lr-meta \.lm-checked-in \{[^}]*background: var\(--nl-done-fill\);[^}]*color: var\(--nl-done-on\);/);
    expect(css).toMatch(/\.btn\.btn-success\.checkin-again,[^{]*\.lr-gold-btn\.checkin-again[^{]*\{[^}]*background: var\(--nl-done-fill\);[^}]*color: var\(--nl-done-on\);/);
    expect(css).toMatch(/\.route-step:has\(\.it-stop\.visited\) \.route-num\.found \{[^}]*background: var\(--nl-done\);[^}]*color: var\(--nl-done-ink\);/);
  });
});
