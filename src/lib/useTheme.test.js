// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// A stand-in for the phone's Light / Dark setting: `phone.set('dark')` flips
// it and fires 'change' like iOS does when you switch with the app open.
// `legacy` gives only addListener, like older WebKit.
function fakePhone(initial = 'light', { legacy = false } = {}) {
  const listeners = new Set();
  const mq = { media: '(prefers-color-scheme: dark)', matches: initial === 'dark' };
  if (legacy) {
    mq.addListener = (fn) => listeners.add(fn);
    mq.removeListener = (fn) => listeners.delete(fn);
  } else {
    mq.addEventListener = (type, fn) => type === 'change' && listeners.add(fn);
    mq.removeEventListener = (type, fn) => listeners.delete(fn);
  }
  window.matchMedia = vi.fn((query) => (query === mq.media ? mq : { media: query, matches: false }));
  return {
    set(theme) {
      mq.matches = theme === 'dark';
      listeners.forEach((fn) => fn({ matches: mq.matches, media: mq.media }));
    },
    listening: () => listeners.size,
  };
}

const page = () => document.documentElement.getAttribute('data-theme');
// index.html's pair of theme-color metas, one per phone appearance.
const chrome = () => [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute('content'));
const load = () => import('./useTheme');

const realMatchMedia = window.matchMedia;

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.style.colorScheme = '';
  document.head.innerHTML =
    '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#FFFFFF" />' +
    '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#000000" />';
});

afterEach(() => {
  window.matchMedia = realMatchMedia;
  document.head.innerHTML = '';
});

describe('theme follows the phone', () => {
  it('defaults to Match Phone: a light phone gives light, a dark phone gives dark', async () => {
    fakePhone('light');
    let theme = await load();
    theme.applyStoredTheme();
    expect(theme.getInitialTheme()).toBe('light');
    expect(page()).toBe('light');

    vi.resetModules();
    fakePhone('dark');
    theme = await load();
    theme.applyStoredTheme();
    expect(theme.getInitialTheme()).toBe('dark');
    expect(page()).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(chrome()).toEqual(['#000000', '#000000']);
  });

  it('switches live when the phone switches, with no reload', async () => {
    const phone = fakePhone('light');
    const theme = await load();
    theme.applyStoredTheme();
    expect(page()).toBe('light');
    expect(chrome()).toEqual(['#FFFFFF', '#FFFFFF']);

    phone.set('dark');
    expect(page()).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(chrome()).toEqual(['#000000', '#000000']);

    phone.set('light');
    expect(page()).toBe('light');
  });

  it('listens once, however many times startup runs', async () => {
    const phone = fakePhone('light');
    const theme = await load();
    theme.applyStoredTheme();
    theme.applyStoredTheme();
    expect(phone.listening()).toBe(1);
  });

  it('follows the phone on older WebKit too (addListener only)', async () => {
    const phone = fakePhone('light', { legacy: true });
    const theme = await load();
    theme.applyStoredTheme();
    phone.set('dark');
    expect(page()).toBe('dark');
  });

  it('re-renders useTheme readers when the phone switches', async () => {
    const phone = fakePhone('light');
    const theme = await load();
    theme.applyStoredTheme();
    const seen = [];
    function Reader() {
      const { pref, theme: showing } = theme.useTheme();
      seen.push(showing);
      return createElement('p', null, `${pref}:${showing}`);
    }
    const el = document.createElement('div');
    document.body.appendChild(el);
    const root = createRoot(el);
    await act(async () => root.render(createElement(Reader)));
    expect(el.textContent).toBe('system:light');

    await act(async () => phone.set('dark'));
    expect(el.textContent).toBe('system:dark');
    expect(seen.at(-1)).toBe('dark');

    await act(async () => theme.setThemePref('light'));
    expect(el.textContent).toBe('light:light');
    await act(async () => root.unmount());
    el.remove();
  });

  it('a picked Light or Dark ignores the phone; Match Phone follows it again', async () => {
    const phone = fakePhone('light');
    const theme = await load();
    theme.applyStoredTheme();

    theme.setThemePref('dark');
    expect(page()).toBe('dark');
    expect(localStorage.getItem('lh-theme-pref')).toBe('dark');
    phone.set('light');
    expect(page()).toBe('dark');
    // Both metas take the picked color, so the light phone's one can't win.
    expect(chrome()).toEqual(['#000000', '#000000']);

    theme.setThemePref('light');
    phone.set('dark');
    expect(page()).toBe('light');
    expect(chrome()).toEqual(['#FFFFFF', '#FFFFFF']);

    theme.setThemePref('system');
    expect(page()).toBe('dark');
    phone.set('light');
    expect(page()).toBe('light');
  });

  it('remembers a picked theme across launches', async () => {
    fakePhone('light');
    localStorage.setItem('lh-theme-pref', 'dark');
    const theme = await load();
    theme.applyStoredTheme();
    expect(page()).toBe('dark');
  });

  it("an old saved Dark Mode ('lh-theme-v2' or 'lh-theme') does not force dark on a light phone", async () => {
    fakePhone('light');
    localStorage.setItem('lh-theme-v2', 'dark');
    localStorage.setItem('lh-theme', 'dark');
    const theme = await load();
    theme.applyStoredTheme();
    expect(page()).toBe('light');
    expect(theme.getInitialTheme()).toBe('light');
    // Left in storage, untouched.
    expect(localStorage.getItem('lh-theme-v2')).toBe('dark');
  });

  it('light without matchMedia at all', async () => {
    delete window.matchMedia;
    const theme = await load();
    theme.applyStoredTheme();
    expect(page()).toBe('light');
  });

  it('a preview hold keeps its theme over a phone switch, then the phone wins when it lets go', async () => {
    const phone = fakePhone('light');
    const theme = await load();
    theme.applyStoredTheme();
    const release = theme.holdTheme('light');
    phone.set('dark');
    expect(page()).toBe('light');
    expect(theme.getInitialTheme()).toBe('light');
    release();
    expect(page()).toBe('dark');
    release();
    expect(page()).toBe('dark');
  });
});
