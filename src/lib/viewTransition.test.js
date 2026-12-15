// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { navigateWithTransition, pendingHeroName, useHeroTarget, HERO_NAME, RUNNING_CLASS } from './viewTransition';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const reduce = (on) => {
  window.matchMedia = vi.fn(() => ({ matches: on }));
};

// A stand-in for the browser's API: captures the old screen (records the
// names on it), runs the update, then finishes.
function fakeTransitions() {
  const seen = [];
  let resolveFinished;
  document.startViewTransition = vi.fn((update) => {
    seen.push([...document.querySelectorAll('*')].filter((n) => n.style?.viewTransitionName).map((n) => n.id));
    let updateDone;
    try {
      update();
      updateDone = Promise.resolve();
    } catch (err) {
      updateDone = Promise.reject(err);
    }
    const finished = new Promise((r) => {
      resolveFinished = r;
    });
    return { updateCallbackDone: updateDone, finished };
  });
  return { seen, finish: () => resolveFinished() };
}

afterEach(() => {
  delete document.startViewTransition;
  delete window.matchMedia;
  document.body.innerHTML = '';
  document.documentElement.classList.remove(RUNNING_CLASS);
});

const card = () => {
  const el = document.createElement('button');
  el.id = 'card';
  document.body.appendChild(el);
  return el;
};

describe('navigateWithTransition', () => {
  it('navigates plainly when the browser has no View Transitions', () => {
    const navigate = vi.fn();
    const el = card();
    navigateWithTransition(navigate, '/landmarks/miami/a', { el });
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/landmarks/miami/a');
    expect(el.style.viewTransitionName).toBe('');
  });

  it('navigates plainly with Reduce Motion on', () => {
    fakeTransitions();
    reduce(true);
    const navigate = vi.fn();
    navigateWithTransition(navigate, '/x', { el: card(), options: { state: { a: 1 } } });
    expect(document.startViewTransition).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/x', { state: { a: 1 } });
  });

  it('navigates plainly with no tapped photo to grow from', () => {
    fakeTransitions();
    const navigate = vi.fn();
    navigateWithTransition(navigate, '/x', {});
    expect(document.startViewTransition).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('falls back to one plain navigate when startViewTransition throws', () => {
    document.startViewTransition = vi.fn(() => {
      throw new Error('InvalidStateError: duplicate view-transition-name');
    });
    const navigate = vi.fn();
    const el = card();
    navigateWithTransition(navigate, '/x', { el });
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(el.style.viewTransitionName).toBe('');
    expect(pendingHeroName()).toBe(null);
    expect(document.documentElement.classList.contains(RUNNING_CLASS)).toBe(false);
  });

  it('navigates exactly once when the update itself fails', async () => {
    fakeTransitions();
    const navigate = vi.fn(() => {
      throw new Error('boom');
    });
    navigateWithTransition(navigate, '/x', { el: card() });
    await Promise.resolve();
    await Promise.resolve();
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('names only the tapped photo for the capture, then clears it', async () => {
    const t = fakeTransitions();
    const navigate = vi.fn(() => {
      // By the time the new screen renders, the card has given up the name.
      expect(el.style.viewTransitionName).toBe('');
      expect(pendingHeroName()).toBe(HERO_NAME);
    });
    const el = card();
    navigateWithTransition(navigate, '/x', { el });
    expect(t.seen).toEqual([['card']]);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(document.documentElement.classList.contains(RUNNING_CLASS)).toBe(true);
    t.finish();
    await new Promise((r) => setTimeout(r, 0));
    expect(el.style.viewTransitionName).toBe('');
    expect(pendingHeroName()).toBe(null);
    expect(document.documentElement.classList.contains(RUNNING_CLASS)).toBe(false);
  });
});

describe('useHeroTarget', () => {
  function Hero() {
    const ref = useRef(null);
    useHeroTarget(ref);
    return createElement('div', { ref, id: 'hero' });
  }

  it('takes the name while a transition runs, and lets it go after', async () => {
    const t = fakeTransitions();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const el = card();
    let heroNameAtCapture = null;
    const navigate = () => {
      act(() => root.render(createElement(Hero)));
      heroNameAtCapture = document.getElementById('hero').style.viewTransitionName;
    };
    navigateWithTransition(navigate, '/x', { el });
    expect(heroNameAtCapture).toBe(HERO_NAME);
    // Never two elements with the name at once.
    expect(el.style.viewTransitionName).toBe('');
    t.finish();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.getElementById('hero').style.viewTransitionName).toBe('');
    act(() => root.unmount());
  });

  it('stays unnamed when nothing is pending', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(createElement(Hero)));
    expect(document.getElementById('hero').style.viewTransitionName).toBe('');
    act(() => root.unmount());
  });
});
