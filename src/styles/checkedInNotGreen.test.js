// A checked-in place's picture and card are never green (owner,
// 2027-01-01): no green border, fill, tint, ring or shadow on a .visited
// card or its photo, in any stylesheet (the Itinerary, the Landmarks tab,
// group trip cards, every card). Only the words "Checked in", white on a
// green pill, say it. The itinerary number circle turning green is not a
// picture and stays (.route-step:has(.it-stop.visited) .route-num.found).
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('..', import.meta.url));

function cssFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return cssFiles(p);
    return name.endsWith('.css') ? [p] : [];
  });
}

// Innermost { } blocks: a @media wrapper's own line never reaches the selector.
function rules(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));
}

// Split a selector list on top-level commas (not the ones inside :is() or :has()).
function selectors(list) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of list) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const GREEN = /--success|--color-green|--ap-green|--nl-done|--green|#55c987|#30d158|#34d399|#176c3c|#1a7a44|#3f6a4c|rgba\(\s*(85,\s*201,\s*135|52,\s*211,\s*153|48,\s*209,\s*88|23,\s*108,\s*60)\b/i;
const PAINT = /^(border[\w-]*|background[\w-]*|box-shadow|outline[\w-]*|filter|backdrop-filter)$/;
const NUMBER_CIRCLE = /:has\([^)]*\.visited[^)]*\)\s*\.route-num/;

function greenOnVisited() {
  const hits = [];
  for (const file of cssFiles(SRC)) {
    for (const { selector, body } of rules(readFileSync(file, 'utf8'))) {
      const visited = selectors(selector).filter((s) => /\.visited\b/.test(s) && !NUMBER_CIRCLE.test(s));
      if (!visited.length) continue;
      for (const decl of body.split(';')) {
        const i = decl.indexOf(':');
        if (i < 0) continue;
        const prop = decl.slice(0, i).trim().toLowerCase();
        const value = decl.slice(i + 1);
        if ((PAINT.test(prop) || prop === 'content') && (GREEN.test(value) || (prop === 'filter' && /hue-rotate/.test(value)) || prop === 'content')) {
          hits.push(`${file.slice(SRC.length)}: ${visited.join(', ')} { ${prop}:${value.trim()} }`);
        }
      }
    }
  }
  return hits;
}

describe('a checked-in card and photo are never green', () => {
  it('no stylesheet paints a .visited card or photo green (border, fill, ring, shadow, tint)', () => {
    expect(greenOnVisited()).toEqual([]);
  });

  it('"Checked in" on a Landmarks card is a real pill, not a CSS ::after', () => {
    const live = readFileSync(join(SRC, 'styles/new-ui-live.css'), 'utf8');
    expect(live).not.toMatch(/content:\s*' · Checked in'/);
    const pill = rules(live).find((r) => r.selector === 'html body .landmark-row .lr-meta .lm-checked-in');
    expect(pill.body).toMatch(/background: var\(--nl-done-fill\);/);
    expect(pill.body).toMatch(/color: var\(--nl-done-on\);/);
    expect(pill.body).toMatch(/border-radius: 999px;/);
  });

  it('the itinerary "Checked in" line is the same white-on-green pill', () => {
    const live = readFileSync(join(SRC, 'styles/new-ui-live.css'), 'utf8');
    const line = rules(live).find((r) => r.selector === 'html[data-theme] body .route-step .card.it-stop .it-stop-done');
    expect(line.body).toMatch(/background: var\(--nl-done-fill\);/);
    expect(line.body).toMatch(/color: var\(--nl-done-on\);/);
    expect(line.body).toMatch(/border-radius: 999px;/);
  });

  // The Landmarks tab's "..." menu (owner, 2027-01-01): its outlined
  // buttons must not win over Check In Again's solid green.
  it('the "..." menu\'s Check In Again beats the outlined menu buttons', () => {
    const live = readFileSync(join(SRC, 'styles/new-ui-live.css'), 'utf8');
    const all = rules(live);
    const again = all.find((r) => selectors(r.selector).some((s) => /\.lr-actions \.btn\.btn-success\.checkin-again$/.test(s)));
    expect(again.body).toMatch(/background: var\(--nl-done-fill\);/);
    expect(again.body).toMatch(/color: var\(--nl-done-on\);/);
    const mine = specificity(selectors(again.selector).find((s) => /\.lr-actions/.test(s)));
    const outlined = all
      .filter((r) => /\.lr-actions/.test(r.selector) && !/checkin-again/.test(r.selector) && /(^|;)\s*(background|color)\s*:/.test(r.body))
      .flatMap((r) => selectors(r.selector));
    expect(outlined.length).toBeGreaterThan(0);
    for (const s of outlined) expect(compare(mine, specificity(s)), s).toBeGreaterThan(0);
  });
});

// [ids, classes + attributes + pseudo-classes, elements] for the plain
// selectors these rules use (no :is() or :where()).
function specificity(sel) {
  const ids = (sel.match(/#[\w-]+/g) || []).length;
  const classes = (sel.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+/g) || []).length;
  const elements = (sel.replace(/\[[^\]]*\]/g, '').match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length;
  return [ids, classes, elements];
}
function compare(a, b) {
  for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
