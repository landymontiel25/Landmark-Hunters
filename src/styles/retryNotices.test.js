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
    expect(theme('.profile-menu .points-popover')).toMatch(/max-width:\s*calc\(100vw/);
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
