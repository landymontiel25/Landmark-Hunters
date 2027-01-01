import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The header's profile button is a round picture with no name (owner,
// 2027-01-01). A long display name in the old pill made every screen 420px
// wide on a 390px phone (app simulation, probe overflow-sweep); a fixed
// 36px circle can't. jsdom has no layout, so this checks the CSS and the
// markup; `node scripts/app-sim/probe.mjs overflow-sweep` checks it in a
// browser.
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const theme = read('./theme.css');
const header = read('../components/Header.jsx');
const rule = (css, selector) => {
  const at = css.indexOf(`${selector} {`);
  return at === -1 ? '' : css.slice(at, css.indexOf('}', at));
};

describe('header profile picture', () => {
  it('is a fixed 36px circle', () => {
    const r = rule(theme, '.profile-menu-trigger');
    expect(r).toMatch(/width:\s*36px/);
    expect(r).toMatch(/height:\s*36px/);
    expect(r).toMatch(/border-radius:\s*50%/);
    expect(r).toMatch(/flex-shrink:\s*0/);
    expect(rule(theme, '.profile-menu-trigger .user-avatar')).toMatch(/border-radius:\s*50%/);
  });

  it('has a gray default in light and dark mode', () => {
    expect(rule(theme, '.profile-menu-trigger .user-avatar.is-default')).toMatch(/background:/);
    expect(rule(theme, "html[data-theme='dark'] .profile-menu-trigger .user-avatar.is-default")).toMatch(/background:/);
  });

  it('shows no name or caret in the trigger', () => {
    expect(header).not.toMatch(/profile-menu-caret/);
    expect(header).not.toMatch(/score-chip profile-menu-trigger/);
    expect(header).toMatch(/<UserAvatar url=\{myProfile\?\.avatarURL\} fallback="person" \/>/);
    expect(theme).not.toMatch(/\.profile-menu-trigger \.score-chip-pts/);
  });
});
