// Landmarks tab row (live test, 2027-01-01): "Check in again" wrapped to two
// lines, the "..." menu cut "Check In Again" to "Check In Agai...", a lone
// search result's "..." line sat under the "Plan your visit" bar, and a
// toast's button could sit under a celebration. These pin the fixes.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const cards = read('../screens/LandmarkCards.css');
const live = read('./new-ui-live.css');
const ux3 = read('./ux-3.css');
const theme = read('./theme.css');
const apple = read('./apple-live.css');

// The declarations of every rule whose selector is exactly `selector`,
// in file order (later ones win).
function rule(css, selector) {
  const out = [];
  for (let at = css.indexOf(`${selector} {`); at >= 0; at = css.indexOf(`${selector} {`, at + 1)) {
    const before = css[at - 1];
    if (at > 0 && before !== '\n') continue;
    out.push(css.slice(at + selector.length + 2, css.indexOf('}', at)));
  }
  expect(out.length, selector).toBeGreaterThan(0);
  return out.join('\n');
}

// Specificity of a simple selector list item: [ids, classes/attrs/pseudo-classes, types].
function specificity(sel) {
  const s = sel.replace(/\[[^\]]*\]/g, ' .a ');
  const classes = (s.match(/\.[\w-]+/g) || []).length + (s.match(/:(?!:)[\w-]+(\([^)]*\))?/g) || []).length;
  const types = (s.replace(/\.[\w-]+|:[\w-]+(\([^)]*\))?|[>+~*]/g, ' ').match(/\b[a-z][\w-]*\b/g) || []).length;
  return classes * 100 + types;
}

describe('Landmarks tab row fits', () => {
  it('the gold "Check in again" never wraps, and its column sizes to it', () => {
    const btn = rule(cards, 'html body .lm-card .lr-rate-row .lr-gold-col .lr-gold-btn.checkin-again');
    expect(btn).toMatch(/white-space: nowrap;/);
    expect(btn).toMatch(/padding: 0 10px;/);
    const col = rule(cards, '.lm-card .lr-rate-row .lr-gold-col:has(.checkin-again)');
    expect(col).toMatch(/max-width: none;/);
    expect(col).toMatch(/flex-shrink: 0;/);
    // No room beside it for "Rated · Edit": the rest goes under, never into the + column.
    expect(rule(cards, 'html body .landmark-row.lm-card .lr-main .lr-meta.lr-rate-row:has(.checkin-again)')).toMatch(/flex-wrap: wrap;/);
    expect(rule(cards, '.lm-card .lr-rate-row:has(.checkin-again) .lr-rate-rest')).toMatch(/min-width: min-content;/);
    // Still 32 tall with the 6 overlay all round: a 44 tap target.
    const base = rule(cards, 'html body .lm-card .lr-rate-row .lr-gold-col .lr-gold-btn');
    expect(base).toMatch(/min-height: 32px;/);
    expect(rule(cards, 'html body .lm-card .lr-rate-row .lr-gold-col .lr-gold-btn::after')).toMatch(/inset: -6px;/);
  });

  it('the "..." line keeps every button whole on one line, wrapping the line instead', () => {
    const sel = "html body[data-apple='landmarks'] .aps-live .lm-card .lr-actions > :nth-child(n)";
    const kids = rule(live, sel);
    expect(kids).toMatch(/flex: 1 0 auto;/);
    expect(kids).toMatch(/min-width: auto;/);
    expect(kids).toMatch(/white-space: nowrap;/);
    expect(rule(live, "html body[data-apple='landmarks'] .aps-live .lm-card .lr-actions")).toMatch(/flex-wrap: wrap;/);
    // Beats the fixed shares (and min-width: 0) in apple-live.css.
    const shares = 'body[data-apple] .aps-live .lm-card .lr-actions > :nth-child(3)';
    expect(apple).toContain(`${shares} {`);
    expect(specificity(sel)).toBeGreaterThan(specificity(shares));
    expect(specificity(sel)).toBeGreaterThan(specificity('body[data-apple] .aps-live .lm-card .lr-actions > *'));
    // The menu buttons keep their height.
    expect(rule(live, "html body[data-apple='landmarks'] .aps-live .lm-card .lr-actions .btn,\nhtml body[data-apple='landmarks'] .aps-live .lm-card .lr-actions > *")).toMatch(/height: 36px;/);
  });

  it('the space under the list is at least the room the "Plan your visit" bar takes', () => {
    expect(rule(ux3, '.action-bar-spacer.tall')).toMatch(/height: max\(190px, var\(--plan-bar-room, 0px\)\);/);
  });

  it('toasts sit above the full-screen celebrations, even in the trip planner', () => {
    const z = Number(rule(theme, '.toast-stack').match(/z-index: (\d+);/)[1]);
    const ach = Number(read('../components/AchievementCelebration.css').match(/\.ach \{[^}]*z-index: (\d+);/)[1]);
    expect(z).toBeGreaterThan(ach);
    expect(z).toBeGreaterThan(4200);
    // No lower z-index for the toasts while the planner is open.
    expect(live).not.toMatch(/body\.itin-building \.toast-stack/);
  });
});
