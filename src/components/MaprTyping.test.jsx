// @vitest-environment jsdom
// Mapr's typing dots (owner, 2026-12-31): they show while a reply is on its
// way, a progress line joins them after 8 s, and both go the moment the
// reply, an error or its Try again lands (Mapr.jsx shows MaprTyping only
// while busy). With Reduce Motion the dots keep pulsing instead of
// stopping after one bounce.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import MaprTyping, { PROGRESS_AFTER_MS, PROGRESS_TEXT } from './MaprTyping.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// The chat's own rule: the dots only while busy.
function Feed({ busy, reply }) {
  return (
    <div>
      {reply && <p className="reply">{reply}</p>}
      {busy && <MaprTyping />}
    </div>
  );
}

let host;
let root;
const render = (props) => act(() => root.render(<Feed {...props} />));
const dots = () => host.querySelectorAll('.chatlab-typing span').length;
const note = () => host.querySelector('.chatlab-typing-note')?.textContent || null;

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

describe('MaprTyping', () => {
  it('shows the dots at once and the progress line only after 8 s', () => {
    render({ busy: true });
    expect(dots()).toBe(3);
    expect(note()).toBeNull();
    expect(host.querySelector('[role="status"]').getAttribute('aria-label')).toBe('Mapr is working on a reply');
    act(() => vi.advanceTimersByTime(PROGRESS_AFTER_MS - 1));
    expect(note()).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(note()).toBe(PROGRESS_TEXT);
    expect(PROGRESS_TEXT).toMatch(/^I'm /);
  });

  it('clears the dots and the line when the reply lands', () => {
    render({ busy: true });
    act(() => vi.advanceTimersByTime(PROGRESS_AFTER_MS));
    render({ busy: false, reply: 'Here you go.' });
    expect(dots()).toBe(0);
    expect(note()).toBeNull();
  });

  it('clears on an error, and Try again starts the wait over', () => {
    render({ busy: true });
    act(() => vi.advanceTimersByTime(PROGRESS_AFTER_MS));
    render({ busy: false, reply: "I couldn't answer just now. Try again." });
    expect(dots()).toBe(0);
    expect(note()).toBeNull();
    // Try again: busy again, dots back, no line until another 8 s.
    render({ busy: true, reply: "I couldn't answer just now. Try again." });
    expect(dots()).toBe(3);
    expect(note()).toBeNull();
    act(() => vi.advanceTimersByTime(PROGRESS_AFTER_MS));
    expect(note()).toBe(PROGRESS_TEXT);
  });

  it('never leaves a timer running after it goes', () => {
    render({ busy: true });
    render({ busy: false });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the dots pulsing under Reduce Motion, past the one-run override', () => {
    const css = readFileSync('src/styles/theme.css', 'utf8');
    const block = css.match(/@media \(prefers-reduced-motion: reduce\) \{\s*\.chatlab-typing span \{([^}]*)\}/);
    expect(block).not.toBeNull();
    expect(block[1]).toMatch(/animation-name: chatlab-pulse !important/);
    expect(block[1]).toMatch(/animation-iteration-count: infinite !important/);
    expect(block[1]).toMatch(/animation-duration: 1\.6s !important/);
    expect(css).toMatch(/@keyframes chatlab-pulse \{[\s\S]*?opacity/);
  });
});
