import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Try again notices in tight or dark places (item 6). jsdom has no layout or
// cascade, so these check the CSS rules that keep them readable and on screen.
const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
// The rule whose selector starts a line (so `.error-notice-text` doesn't
// match `.points-popover-error .error-notice-text`).
const ruleIn = (css) => (selector) => {
  const at = `\n${css}`.indexOf(`\n${selector} {`);
  return at === -1 ? '' : css.slice(at, css.indexOf('}', at));
};
const theme = ruleIn(read('./theme.css'));
const ux2 = ruleIn(read('./ux-2.css'));

describe('Lightbox "photo couldn\'t load"', () => {
  it('sets its paragraph white itself, so the light theme\'s black p color never lands on the black viewer', () => {
    // theme.css's bare `p { color }` is black in the light theme; a class + p
    // selector outranks it only if it sets the color itself.
    expect(theme('p')).toMatch(/color:/);
    expect(ux2('.lightbox-error p')).toMatch(/color:\s*#fff\b/);
  });

  it('has a white Try again button', () => {
    const r = ux2('.lightbox-retry');
    expect(r).toMatch(/[^-]color:\s*#fff\b/);
    expect(r).toMatch(/min-height:\s*44px/);
  });
});

describe("profile menu's This Week rank error", () => {
  it('keeps the menu inside the screen', () => {
    // 40px, not 24: the menu's right edge is ~27px in from the screen's, so
    // a 24px cap still let wide content cross the left edge by 3px at 390.
    expect(theme('.profile-menu .points-popover')).toMatch(/max-width:\s*calc\(100vw - 40px\)/);
  });

  it('gives the error the full first row, with Notifications wrapping under it', () => {
    expect(theme('.points-popover-top.has-error')).toMatch(/flex-wrap:\s*wrap/);
    expect(theme('.points-popover-top.has-error > .points-popover-week')).toMatch(/flex:\s*1 1 100%/);
  });

  it('wraps inside its cell instead of stretching the one-line popover', () => {
    const cell = theme('.points-popover-error');
    expect(cell).toMatch(/white-space:\s*normal/);
    expect(cell).toMatch(/min-width:\s*0/);
    expect(cell).toMatch(/max-width:\s*100%/);
    const notice = theme('.points-popover-error .error-notice');
    expect(notice).toMatch(/min-width:\s*0/);
    expect(notice).toMatch(/max-width:\s*100%/);
    // The notice text's own 180px floor is what pushed the menu off screen.
    expect(theme('.error-notice-text')).toMatch(/min-width:\s*180px/);
    expect(theme('.points-popover-error .error-notice-text')).toMatch(/min-width:\s*0/);
  });
});
