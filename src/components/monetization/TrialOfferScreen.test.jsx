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

function render(props = {}) {
  const cb = { onContinue: vi.fn(), onClose: vi.fn() };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<TrialOfferScreen {...cb} {...props} />));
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
    // A 7 day trial: the reminder 2 days before it ends, on day 5.
    expect(steps).toEqual([
      ['Today', 'You get unlimited offline check-ins right away.'],
      ['Day 5', "We'll remind you 2 days before your trial ends."],
      ['Day 7', "Your trial ends and your plan starts. Cancel before then and you won't pay."],
    ]);
    // What Pro adds: proFeatures.js, nothing more.
    expect([...el.querySelectorAll('.mz-feature')].map((f) => f.textContent)).toEqual(['Unlimited offline check-insFree accounts get 5 a day.']);
    expect(el.textContent).not.toMatch(/plans your whole day|remembers what you like|full access/);
    expect(button('Start my free trial').className).toBe('oof-primary');
    expect(button('Not now').className).toBe('oof-secondary');
  });

  it("notifications turned down: no reminder promise, a calendar reminder instead", () => {
    const { el } = render({ pushDenied: true });
    const day5 = [...el.querySelectorAll('.mz-tl-item')][1].querySelector('strong + span').textContent;
    expect(day5).toBe("Notifications are off, so we can't remind you. Add a calendar reminder for 2 days before your trial ends.");
    expect(el.textContent).not.toContain("We'll remind you");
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
