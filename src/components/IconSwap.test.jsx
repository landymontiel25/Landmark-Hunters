// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import IconSwap from './IconSwap';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const mount = (ui) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(ui));
};
const box = () => container.querySelector('.icon-swap');
const items = () => [...container.querySelectorAll('.icon-swap-item')];

describe('IconSwap', () => {
  it('renders every state stacked, with only the active one shown', () => {
    mount(<IconSwap state="off" icons={{ off: '+', on: '\u{2713}' }} />);
    expect(items().map((i) => i.textContent)).toEqual(['+', '\u{2713}']);
    expect(box().dataset.state).toBe('off');
    expect(items().map((i) => i.dataset.active)).toEqual(['true', 'false']);
  });

  it('does not animate on first mount', () => {
    mount(<IconSwap state="on" icons={{ off: '+', on: '\u{2713}' }} />);
    expect(box().hasAttribute('data-animate')).toBe(false);
  });

  it('flips data-state and turns transitions on once the state changes', () => {
    mount(<IconSwap state="off" icons={{ off: '+', on: '\u{2713}' }} />);
    act(() => root.render(<IconSwap state="on" icons={{ off: '+', on: '\u{2713}' }} />));
    expect(box().dataset.state).toBe('on');
    expect(box().dataset.animate).toBe('true');
    expect(items().map((i) => i.dataset.active)).toEqual(['false', 'true']);
    // And back again, still animating.
    act(() => root.render(<IconSwap state="off" icons={{ off: '+', on: '\u{2713}' }} />));
    expect(box().dataset.state).toBe('off');
    expect(box().dataset.animate).toBe('true');
  });

  it('exposes only the active icon to assistive tech', () => {
    mount(<IconSwap state="on" icons={{ off: '\u{2B50}', on: '\u{2705}' }} />);
    const [off, on] = items();
    expect(off.getAttribute('aria-hidden')).toBe('true');
    expect(on.hasAttribute('aria-hidden')).toBe(false);
    expect(box().hasAttribute('aria-hidden')).toBe(false);
  });

  it('hides the whole swap when decorative', () => {
    mount(<IconSwap decorative state="a" icons={{ a: 'A', b: 'B' }} />);
    expect(box().getAttribute('aria-hidden')).toBe('true');
  });

  it('leaves a button name reading the visible icon and words, as before', () => {
    mount(
      <button type="button">
        <IconSwap state="rate" icons={{ rate: '\u{2B50}', rated: '\u{2713}' }} />
        {' Rate'}
      </button>
    );
    // Accessible name = text minus aria-hidden subtrees.
    const name = (el) =>
      [...el.childNodes]
        .map((n) => (n.nodeType === 3 ? n.textContent : n.getAttribute('aria-hidden') === 'true' ? '' : name(n)))
        .join('');
    expect(name(container.querySelector('button'))).toBe('\u{2B50} Rate');
  });
});
