// Tap targets (docs/design-language.md §5, UI feel principle 8): every
// fixed control hits at least 44 x 44. These read motion-targets.css and
// do the arithmetic, so an inset can't drift below 44 unnoticed. The hit
// areas themselves are pure CSS (jsdom has no layout); they were measured
// in a browser at 390 px when they were set.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = (...p) => readFileSync(join(__dirname, '..', ...p), 'utf8');
const css = src('styles', 'motion-targets.css');

// selector -> its declarations (every block that lists it, joined).
function rules(text) {
  const map = new Map();
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of clean.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    for (const sel of m[1].split(',').map((s) => s.trim().replace(/\s+/g, ' '))) {
      map.set(sel, `${map.get(sel) || ''}\n${m[2]}`);
    }
  }
  return map;
}
const all = rules(css);
function decl(selector) {
  const d = all.get(selector);
  if (!d) throw new Error(`no rule for ${selector}`);
  return d;
}

// The inset shorthand (1-4 px values) as { top, right, bottom, left }.
function inset(selector) {
  const m = decl(selector).match(/inset:\s*([^;]+);/);
  if (!m) throw new Error(`no inset on ${selector}`);
  const v = m[1].trim().split(/\s+/).map((x) => parseFloat(x));
  const [t, r = t, b = t, l = r] = v;
  return { top: t, right: r, bottom: b, left: l };
}

// The overlay is placed from the padding box: a border eats that much of
// each inset. Hit = visual + overflow on both sides.
const hit = (size, a, b, border = 0) => size + (-a - border) + (-b - border);

// [selector, visual width, visual height, border] for each overlay.
const OVERLAYS = [
  ['html .app-header-logo::after', 26, 34, 0],
  ['html .score-chip-join::after', 64, 28, 1],
  ['html .header-streak::after', 55, 27, 1],
  // 0.5px hairline on the Apple tabs; counted as 1 to stay on the safe side.
  ['html .profile-menu-trigger::after', 36, 36, 1],
  ['html .where-am-i::after', 255, 36, 1],
  ['html .share-icon-btn::after', 36, 36, 1],
  ['html .it-signin-link::after', 48, 19, 0],
  ['html .rename-btn::after', 34, 34, 1],
  ['html .remove-dash::after', 30, 30, 0],
  ['html .drag-handle::after', 30, 30, 1],
  ['html .plan-bar-trash::after', 30, 30, 0],
  ['html .leaflet-container a.leaflet-popup-close-button::after', 24, 24, 0],
  ['html .mui-send::after', 39, 39, 0],
  ['html .mui-city::after', 84, 30, 1],
  ['html .mui-avatar::after', 29, 29, 1],
  ['html .mui-chip::after', 98, 33, 1],
  ['html .mui-see-all::after', 56, 13, 0],
  ['html .signin-legal-link::after', 198, 15, 0],
  ['html .st-seg-btn::after', 103, 40, 1],
  ['html .member-add-row::after', 318, 37, 0],
];

describe('tap targets: hit areas', () => {
  it('main.jsx loads motion-targets.css', () => {
    expect(src('main.jsx')).toMatch(/import '\.\/styles\/motion-targets\.css';/);
  });

  it.each(OVERLAYS)('%s reaches 44 x 44', (selector, w, h, border) => {
    const d = decl(selector);
    const i = inset(selector);
    expect(hit(w, i.left, i.right, border)).toBeGreaterThanOrEqual(44);
    expect(hit(h, i.top, i.bottom, border)).toBeGreaterThanOrEqual(44);
    // Every overlay is positioned against its own control. (score-chip,
    // header-streak and the Mapr buttons get content and position from
    // ux-3.css / MaprHome.css; the rest set them here.)
    if (/^html \.(it-signin-link|rename-btn|where-am-i|share-icon-btn|app-header-logo|profile-menu-trigger|remove-dash|drag-handle|plan-bar-trash|mui-send|signin-legal-link|st-seg-btn|member-add-row)::after$/.test(selector)) {
      expect(d).toMatch(/content:\s*'';/);
      expect(d).toMatch(/position:\s*absolute;/);
      expect(decl(selector.replace('::after', ''))).toMatch(/position:\s*relative;/);
    }
  });

  it('Save and Share split the 6px between them (3px each), never more', () => {
    expect(inset('html .share-icon-btn::after').left).toBe(-8);
    // -4 with a 1px border = 3px into the gap.
    expect(decl('html .share-icon-btn:has(+ *)::after')).toMatch(/right:\s*-4px;/);
    expect(decl('html * + .share-icon-btn::after')).toMatch(/left:\s*-4px;/);
  });

  it('city and profile on Mapr share their 7px gap', () => {
    const city = inset('html .mui-city::after');
    const avatar = inset('html .mui-avatar::after');
    // Each border is 1px: overflow = -inset - 1.
    expect(-city.right - 1 + (-avatar.left - 1)).toBeLessThanOrEqual(7);
    // The profile photo clips itself, so the button can let its overlay out.
    expect(decl('html .mui-avatar')).toMatch(/overflow:\s*visible;/);
  });

  it("Mapr's chip rows sit 12px apart and their overlays meet without overlapping", () => {
    expect(decl('html .mui-chips')).toMatch(/gap:\s*12px;/);
    const chip = inset('html .mui-chip::after');
    expect(-chip.top - 1 + (-chip.bottom - 1)).toBeLessThanOrEqual(12);
  });

  it('the drag handle overlay keeps touch-action: none (a drag stays a drag)', () => {
    expect(decl('html .drag-handle::after')).toMatch(/touch-action:\s*none;/);
  });

  it('the trash rows (6px apart) each take at most 3px of the gap', () => {
    const t = inset('html .plan-bar-trash::after');
    // 30px button centred in a 40px row: 5px to the row's edge, then 3px.
    expect(-t.top).toBeLessThanOrEqual(5 + 3);
    expect(-t.bottom).toBeLessThanOrEqual(5 + 3);
    // The scrolling list makes room for the first and last overlays and
    // takes it back, so it looks the same.
    const list = decl('html .plan-bar-list');
    expect(list).toMatch(/padding:\s*3px 0;/);
    expect(list).toMatch(/margin:\s*-3px 0;/);
    expect(list).toMatch(/max-height:\s*124px;/);
  });

  it("segmented controls grow 34 -> 38 and fill their track's padding", () => {
    const seg = "html body[data-apple='landmarks'] .aps .lm-subtab";
    const sort = "html body[data-apple='landmarks'] .aps .lm-sort-tabs .tab-btn";
    for (const s of [seg, sort]) {
      expect(decl(s)).toMatch(/min-height:\s*38px;/);
      // 38 + 2 x (4 - 1px border) = 44.
      expect(decl(`${s}::after`)).toMatch(/top:\s*-4px;[\s\S]*bottom:\s*-4px;/);
    }
  });
});

describe('tap targets: visible resizes', () => {
  it('Check In (block) and the where-am-i check-in are 44 tall', () => {
    expect(decl('html .checkin-btn.btn-block')).toMatch(/min-height:\s*44px;/);
    expect(decl('html .where-am-i-checkin')).toMatch(/min-height:\s*44px;/);
  });

  it('the zoom radius select is 44 tall', () => {
    expect(decl('html body[data-apple] .map-fullscreen .radius-select')).toMatch(/height:\s*44px;/);
  });
});

describe('tap targets: the classes the CSS hangs on', () => {
  it('each component still carries its class', () => {
    expect(src('components', 'Header.jsx')).toMatch(/<Link to="\/" className="app-header-logo"/);
    expect(src('screens', 'Itinerary.jsx')).toMatch(/className="it-signin-link">Sign in<\/Link>/);
    expect(src('components', 'SignInForm.jsx')).toMatch(/className="signin-legal-link"/);
    expect(src('components', 'CheckInButton.jsx')).toMatch(/btn btn-sm checkin-btn/);
    // The show-password eye inside the field: 37 -> 44 wide.
    expect(src('components', 'SignInForm.jsx')).toMatch(/padding: 8,\s*minWidth: 44,/);
  });
});
