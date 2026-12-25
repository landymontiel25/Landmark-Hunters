// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const success = vi.fn();
vi.mock('../lib/haptics', () => ({ success: () => success() }));

import QuizPointsCircle from './QuizPointsCircle';

let root;
let container;
function render(el) {
  act(() => root.render(el));
}
const circle = () => container.querySelector('.qpc');
const number = () => container.querySelector('.qpc-number')?.textContent ?? null;
const line = () => container.querySelector('.qpc-line')?.textContent ?? null;
// What VoiceOver reads: everything not aria-hidden.
function spoken() {
  const copy = circle().cloneNode(true);
  copy.querySelectorAll('[aria-hidden="true"]').forEach((el) => el.remove());
  return copy.textContent;
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  success.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  delete window.matchMedia;
});

describe('QuizPointsCircle', () => {
  it('points: "+63" in the circle, a gold arc for 63 of 100, the congratulations, one haptic', () => {
    render(<QuizPointsCircle points={63} />);
    expect(circle().dataset.state).toBe('earned');
    expect(number()).toBe('+63');
    expect(line()).toBe('Congratulations, you scored an extra 63 points today.');
    expect(line()).not.toContain('!');
    expect(spoken()).toBe('Plus 63 points.Congratulations, you scored an extra 63 points today.');
    const arc = container.querySelector('.qpc-arc');
    const full = Number(arc.getAttribute('stroke-dasharray'));
    expect(parseFloat(arc.style.getPropertyValue('--qpc-arc-from'))).toBeCloseTo(full, 1);
    expect(parseFloat(arc.style.getPropertyValue('--qpc-arc-to'))).toBeCloseTo(full * 0.37, 1);
    expect(success).toHaveBeenCalledTimes(1);
    // A re-render with the same points never buzzes again.
    render(<QuizPointsCircle points={63} />);
    expect(success).toHaveBeenCalledTimes(1);
  });

  it('one point: "+1", "1 point" in the line and for VoiceOver, never "1 points"', () => {
    render(<QuizPointsCircle points={1} />);
    expect(number()).toBe('+1');
    expect(line()).toBe('Congratulations, you scored an extra 1 point today.');
    expect(spoken()).toBe('Plus 1 point.Congratulations, you scored an extra 1 point today.');
    expect(container.textContent).not.toContain('1 points');
    expect(success).toHaveBeenCalledTimes(1);
  });

  it('the empty circle\'s track is a visible ring: the text color at half strength, never the hairline token', () => {
    const file = './QuizPointsCircle.css';
    const css = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
    const track = css.match(/\.qpc-track \{([^}]*)\}/)[1];
    expect(track).toContain('stroke: currentColor');
    expect(track).toContain('stroke-opacity: 0.5');
    expect(track).not.toContain('--nl-line');
    // Half of #0A0A0A over white and of #F5F5F5 over black, against the page.
    const lum = (v) => {
      const c = v / 255;
      const l = c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      return l;
    };
    const light = (1.05) / (lum(0.5 * 10 + 0.5 * 255) + 0.05);
    const dark = (lum(0.5 * 245) + 0.05) / 0.05;
    expect(light).toBeGreaterThanOrEqual(3);
    expect(dark).toBeGreaterThanOrEqual(3);
  });

  it('zero: "0" plainly, no arc, no congratulations, the reason, no haptic', () => {
    render(<QuizPointsCircle points={0} zeroNote="No points this time." />);
    expect(circle().dataset.state).toBe('zero');
    expect(number()).toBe('0');
    expect(container.querySelector('.qpc-arc')).toBeNull();
    expect(line()).toBe('No points this time.');
    expect(container.textContent).not.toContain('Congratulations');
    expect(circle().hasAttribute('data-calm')).toBe(false);
    expect(success).not.toHaveBeenCalled();
  });

  it('saving: an empty circle and "Saving your score...", never a digit; the haptic waits for the server', () => {
    render(<QuizPointsCircle points={null} />);
    expect(circle().dataset.state).toBe('saving');
    expect(number()).toBeNull();
    expect(container.textContent).toBe('Saving your score...');
    expect(container.textContent).not.toMatch(/\d/);
    expect(success).not.toHaveBeenCalled();
    // The server answers: the same circle fills in and buzzes once.
    render(<QuizPointsCircle points={40} />);
    expect(number()).toBe('+40');
    expect(success).toHaveBeenCalledTimes(1);
  });

  it('Reduce Motion marks the circle calm (no scale, no draw, a 150 ms fade)', () => {
    window.matchMedia = vi.fn((q) => ({ matches: q.includes('reduce'), addEventListener() {}, removeEventListener() {} }));
    render(<QuizPointsCircle points={20} />);
    expect(circle().hasAttribute('data-calm')).toBe(true);
    // No spring easing is handed to the stylesheet when calm.
    expect(circle().style.getPropertyValue('--qpc-spring')).toBe('');
    // The haptic still confirms the points.
    expect(success).toHaveBeenCalledTimes(1);
  });

  it('without Reduce Motion the circle is not calm', () => {
    render(<QuizPointsCircle points={20} reduceMotion={false} />);
    expect(circle().hasAttribute('data-calm')).toBe(false);
  });

  it('the stylesheet animates only transform, opacity and stroke-dashoffset, and keeps the calm fade at 150 ms', () => {
    const file = './QuizPointsCircle.css';
    const css = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
    const frames = [...css.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\n\}/g)].map((m) => m[1]);
    expect(frames.length).toBe(3);
    const props = new Set(frames.flatMap((f) => [...f.matchAll(/^\s*([a-z-]+):/gm)].map((m) => m[1])));
    expect([...props].sort()).toEqual(['opacity', 'stroke-dashoffset', 'transform']);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation-duration: 150ms !important/);
  });
});
