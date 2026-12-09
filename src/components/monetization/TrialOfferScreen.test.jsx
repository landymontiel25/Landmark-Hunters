// @vitest-environment jsdom
// The free trial's timeline screen (2026-12-09): the exact words, the three
// steps with no dash drawn between a day and its line, and the X, "Not now"
// and "Start my free trial" reaching the host.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import TrialOfferScreen from './TrialOfferScreen.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

function render() {
  const cb = { onContinue: vi.fn(), onClose: vi.fn() };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<TrialOfferScreen {...cb} />));
  return { el: container, ...cb };
}
const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent === text);

describe('TrialOfferScreen', () => {
  it('shows the exact words, with Mapr in gold', () => {
    const { el } = render();
    expect(el.querySelector('.oof-label').textContent).toBe('How your free trial works');
    expect(el.querySelector('h1').textContent).toBe('Try Mapr Pro free for 7 days');
    expect(el.querySelector('h1 .mz-mapr').textContent).toBe('Mapr');
    const steps = [...el.querySelectorAll('.mz-tl-item')].map((li) => [
      li.querySelector('strong').textContent,
      li.querySelector('strong + span').textContent,
    ]);
    expect(steps).toEqual([
      ['Today', 'You get full access right away.'],
      ['Day 5', "We'll remind you before your trial ends."],
      ['Day 7', "Your plan starts. Cancel before then and you won't pay."],
    ]);
    expect(el.querySelector('.mz-body').textContent).toBe(
      'Mapr Pro plans your whole day around you, remembers what you like, and gets better every trip.'
    );
    expect(button('Start my free trial').className).toBe('oof-primary');
    expect(button('Not now').className).toBe('oof-secondary');
  });

  it('draws no dash and none of the old names', () => {
    const { el } = render();
    expect(el.textContent).not.toMatch(/[\u2014\u2013]/);
    expect(el.textContent).not.toMatch(/Travel Personality|Taste Profile/);
  });

  it('the X and "Not now" close; "Start my free trial" continues', () => {
    const { onContinue, onClose } = render();
    act(() => container.querySelector('button[aria-label="Close"]').click());
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => button('Not now').click());
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onContinue).not.toHaveBeenCalled();
    act(() => button('Start my free trial').click());
    expect(onContinue).toHaveBeenCalledTimes(1);
  });
});
