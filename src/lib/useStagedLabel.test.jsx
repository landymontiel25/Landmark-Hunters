// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { stageAt, useStagedLabel } from './useStagedLabel';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const STAGES = [
  [0, 'Posting…'],
  [400, 'Checking…'],
  [3000, 'Almost there…'],
];

describe('stageAt', () => {
  it('picks the last stage whose time has passed', () => {
    expect(stageAt(STAGES, 0)).toBe('Posting…');
    expect(stageAt(STAGES, 399)).toBe('Posting…');
    expect(stageAt(STAGES, 400)).toBe('Checking…');
    expect(stageAt(STAGES, 2999)).toBe('Checking…');
    expect(stageAt(STAGES, 60000)).toBe('Almost there…');
    expect(stageAt([], 10)).toBe(null);
  });
});

describe('useStagedLabel', () => {
  let root;
  let container;
  let shown;
  function Probe({ active }) {
    shown = useStagedLabel(active, [...STAGES]);
    return null;
  }
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it('starts at the first label, moves on at each time, and starts over on the next wait', async () => {
    vi.useFakeTimers();
    container = document.createElement('div');
    root = createRoot(container);
    act(() => root.render(<Probe active={false} />));
    expect(shown).toBe(null);
    act(() => root.render(<Probe active />));
    expect(shown).toBe('Posting…');
    act(() => vi.advanceTimersByTime(399));
    expect(shown).toBe('Posting…');
    act(() => vi.advanceTimersByTime(1));
    expect(shown).toBe('Checking…');
    act(() => vi.advanceTimersByTime(2600));
    expect(shown).toBe('Almost there…');
    act(() => root.render(<Probe active={false} />));
    expect(shown).toBe(null);
    act(() => root.render(<Probe active />));
    expect(shown).toBe('Posting…');
    // A fresh array each render doesn't restart the clock.
    act(() => vi.advanceTimersByTime(200));
    act(() => root.render(<Probe active />));
    act(() => vi.advanceTimersByTime(200));
    expect(shown).toBe('Checking…');
  });
});
