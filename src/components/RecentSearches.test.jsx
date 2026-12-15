// @vitest-environment jsdom
// Item 7: recent searches show under a focused, empty search field; typing
// hides them; tapping one runs it; Clear and the x remove them.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useRef, useState } from 'react';
import RecentSearches, { useFocusWithin } from './RecentSearches';
import { getRecent, recentKey, useRecentSearches } from '../lib/recentSearches';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const PLACES = ['Vizcaya', 'Wynwood Walls', 'Rocky steps', 'Pizzeria X'];

// A search field wired the way the screens wire theirs: a live filter, Enter
// or picking a result remembers the term.
function Field({ uid = 'me' }) {
  const [q, setQ] = useState('');
  const recent = useRecentSearches('test', uid);
  const [focused, focusProps] = useFocusWithin();
  const ref = useRef(null);
  const hits = q.trim() ? PLACES.filter((p) => p.toLowerCase().includes(q.trim().toLowerCase())) : [];
  return (
    <div>
      <div className="field" {...focusProps}>
        <input
          ref={ref}
          type="search"
          aria-label="Search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') recent.add(q);
          }}
        />
        {focused && !q.trim() && <RecentSearches items={recent.items} onPick={setQ} onRemove={recent.remove} onClear={recent.clear} inputRef={ref} />}
      </div>
      <ul className="hits">
        {hits.map((h) => (
          <li key={h}>
            <button type="button" onClick={() => recent.add(q)}>
              {h}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="elsewhere">
        Elsewhere
      </button>
    </div>
  );
}

let container;
let root;
beforeEach(() => localStorage.clear());
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  localStorage.clear();
});

async function render(uid) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<Field uid={uid} />));
  return container;
}
const input = () => container.querySelector('input[type="search"]');
const panel = () => container.querySelector('.recent-searches');
const rows = () => [...container.querySelectorAll('.recent-searches-term')].map((b) => b.textContent);
const hits = () => [...container.querySelectorAll('.hits button')].map((b) => b.textContent);
const seed = (list, uid = 'me') => localStorage.setItem(recentKey('test', uid), JSON.stringify(list));
async function type(value) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    set.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const focus = (el) => act(async () => el.focus());
const click = (el) => act(async () => el.click());

describe('RecentSearches', () => {
  it('shows recents only while the field is focused and empty', async () => {
    seed(['Vizcaya', 'pizza']);
    await render();
    expect(panel()).toBeNull();
    await focus(input());
    expect(panel()).not.toBeNull();
    expect(rows()).toEqual(['Vizcaya', 'pizza']);
    expect(panel().textContent).toContain('Recent');
    await type('w');
    expect(panel()).toBeNull();
    await type('');
    expect(rows()).toEqual(['Vizcaya', 'pizza']);
    await focus(container.querySelector('.elsewhere'));
    expect(panel()).toBeNull();
  });

  it('stays open while tabbing from the field to a recent', async () => {
    seed(['Vizcaya']);
    await render();
    await focus(input());
    await focus(container.querySelector('.recent-searches-term'));
    expect(panel()).not.toBeNull();
  });

  it('shows nothing when there are no recents', async () => {
    await render();
    await focus(input());
    expect(panel()).toBeNull();
  });

  it('tapping a recent fills the field and runs the search', async () => {
    seed(['pizz']);
    await render();
    await focus(input());
    const btn = container.querySelector('.recent-searches-term');
    // Pressing it keeps focus in the field (the keyboard stays up).
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    btn.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    await click(btn);
    expect(input().value).toBe('pizz');
    expect(hits()).toEqual(['Pizzeria X']);
    expect(panel()).toBeNull();
  });

  it('remembers on Enter and on picking a result, not per keystroke', async () => {
    await render();
    await focus(input());
    await type('viz');
    expect(getRecent('test', 'me')).toEqual([]);
    await act(async () => input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    expect(getRecent('test', 'me')).toEqual(['viz']);
    await type('rocky');
    await click(container.querySelector('.hits button'));
    expect(getRecent('test', 'me')).toEqual(['rocky', 'viz']);
  });

  it('the x removes one and Clear removes them all, and focus goes back to the field', async () => {
    seed(['Vizcaya', 'pizza', 'Wynwood']);
    await render();
    await focus(input());
    await click(container.querySelector('button[aria-label="Remove pizza"]'));
    expect(rows()).toEqual(['Vizcaya', 'Wynwood']);
    expect(getRecent('test', 'me')).toEqual(['Vizcaya', 'Wynwood']);
    expect(document.activeElement).toBe(input());
    await click(container.querySelector('.recent-searches-clear'));
    expect(panel()).toBeNull();
    expect(getRecent('test', 'me')).toEqual([]);
    expect(document.activeElement).toBe(input());
  });

  it("never shows another account's recents", async () => {
    seed(['their search'], 'someone-else');
    seed(['guest search'], 'anon');
    await render('me');
    await focus(input());
    expect(panel()).toBeNull();
  });
});
