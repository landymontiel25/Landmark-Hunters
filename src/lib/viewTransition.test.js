// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { navigateWithTransition, pendingHeroName, useHeroName, resetViewTransitionState, HERO_NAME, RUNNING_CLASS, REPEAT_MS } from './viewTransition';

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
  resetViewTransitionState();
  vi.useRealTimers();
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

describe('a double tap opens the page once', () => {
  it('ignores a second tap while a transition is in flight', async () => {
    const t = fakeTransitions();
    const navigate = vi.fn();
    const el = card();
    navigateWithTransition(navigate, '/x', { el });
    navigateWithTransition(navigate, '/x', { el });
    expect(document.startViewTransition).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
    t.finish();
    await new Promise((r) => setTimeout(r, 0));
    // Once it's done, the next tap works again.
    navigateWithTransition(navigate, '/y', { el });
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it('plain path: the same place twice within the window is one navigate', () => {
    vi.useFakeTimers();
    const navigate = vi.fn();
    navigateWithTransition(navigate, '/x', {});
    navigateWithTransition(navigate, '/x', {});
    expect(navigate).toHaveBeenCalledTimes(1);
    // A different place is a new tap.
    navigateWithTransition(navigate, '/y', {});
    expect(navigate).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(REPEAT_MS + 10);
    navigateWithTransition(navigate, '/y', {});
    expect(navigate).toHaveBeenCalledTimes(3);
  });

  it('never stays locked if a transition never reports back', () => {
    vi.useFakeTimers();
    fakeTransitions();
    const navigate = vi.fn();
    const el = card();
    navigateWithTransition(navigate, '/x', { el });
    vi.advanceTimersByTime(2100);
    navigateWithTransition(navigate, '/y', { el });
    expect(navigate).toHaveBeenCalledTimes(2);
  });
});

describe('useHeroName', () => {
  function Hero() {
    const name = useHeroName();
    return createElement('div', { id: 'hero', style: name ? { viewTransitionName: name } : undefined });
  }

  it('renders the name in the same flush as the navigate, and drops it after', async () => {
    const t = fakeTransitions();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const el = card();
    let heroNameAtCapture = null;
    const navigate = () => {
      act(() => root.render(createElement(Hero)));
      // No effect has to run first: it's in the DOM right away.
      heroNameAtCapture = document.getElementById('hero').style.viewTransitionName;
    };
    navigateWithTransition(navigate, '/x', { el });
    expect(heroNameAtCapture).toBe(HERO_NAME);
    // Never two elements with the name at once.
    expect(el.style.viewTransitionName).toBe('');
    t.finish();
    await act(async () => new Promise((r) => setTimeout(r, 0)));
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
