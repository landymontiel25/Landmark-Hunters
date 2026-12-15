// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { enterFields, onEnterAdvance } from './useEnterAdvance';

let scope;
afterEach(() => scope?.remove());

// The handler on `tag`'s element, as React's onKeyDown would put it.
function mount(html, tag = 'form') {
  scope = document.createElement(tag);
  scope.innerHTML = html;
  scope.addEventListener('keydown', onEnterAdvance);
  document.body.appendChild(scope);
  return scope;
}
const $ = (sel) => scope.querySelector(sel);

function enter(el, init = {}) {
  el.focus();
  const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(e);
  return e;
}

describe('onEnterAdvance', () => {
  it('Enter on a field that is not the last focuses the next one', () => {
    mount('<input id="a"><input id="b" type="email"><button>Go</button>');
    const e = enter($('#a'));
    expect(e.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe($('#b'));
  });

  it('walks into textareas and selects, skipping disabled, read-only, hidden and non-typed inputs', () => {
    mount(`
      <input id="a">
      <input id="off" disabled>
      <input id="ro" readonly>
      <input id="hid" type="hidden">
      <div hidden><input id="inHidden"></div>
      <input id="box" type="checkbox">
      <button type="button">Show</button>
      <textarea id="t"></textarea>
      <select id="s"><option>x</option></select>
      <button>Go</button>`);
    expect(enterFields(scope).map((el) => el.id)).toEqual(['a', 't', 's']);
    enter($('#a'));
    expect(document.activeElement).toBe($('#t'));
  });

  it('Enter on the last field submits through the submit button', () => {
    mount('<input id="a"><input id="b"><button type="button">Other</button><button id="go">Go</button>');
    const onSubmit = vi.fn((e) => e.preventDefault());
    scope.addEventListener('submit', onSubmit);
    const e = enter($('#b'));
    expect(e.defaultPrevented).toBe(true);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].submitter).toBe($('#go'));
  });

  it('keeps the form\'s validation: a required field left empty blocks the submit', () => {
    mount('<input id="a" required><input id="b"><button>Go</button>');
    const onSubmit = vi.fn((e) => e.preventDefault());
    scope.addEventListener('submit', onSubmit);
    enter($('#b'));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('does nothing on the last field while the submit button is off', () => {
    mount('<input id="a"><button disabled>Go</button>');
    const onSubmit = vi.fn((e) => e.preventDefault());
    scope.addEventListener('submit', onSubmit);
    const e = enter($('#a'));
    expect(e.defaultPrevented).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('closes the keyboard (blurs) on the last field when there is nothing to submit', () => {
    mount('<input id="a"><input id="b">', 'div');
    enter($('#a'));
    expect(document.activeElement).toBe($('#b'));
    enter($('#b'));
    expect(document.activeElement).not.toBe($('#b'));
  });

  it('leaves Enter in a textarea as a new line', () => {
    mount('<textarea id="t"></textarea><input id="b"><button>Go</button>');
    const e = enter($('#t'));
    expect(e.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe($('#t'));
  });

  it('advances from a textarea marked data-enter-advance', () => {
    mount('<textarea id="t" data-enter-advance></textarea><input id="b"><button>Go</button>');
    enter($('#t'));
    expect(document.activeElement).toBe($('#b'));
  });

  it('ignores Enter while an IME composition is in progress', () => {
    mount('<input id="a"><input id="b"><button>Go</button>');
    expect(enter($('#a'), { isComposing: true }).defaultPrevented).toBe(false);
    expect(enter($('#a'), { keyCode: 229 }).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe($('#a'));
  });

  it('ignores a key the field already handled, a search box, modifiers and other keys', () => {
    mount('<input id="a"><input id="q" enterkeyhint="search"><input id="b"><button>Go</button>');
    $('#a').addEventListener('keydown', (e) => e.preventDefault());
    enter($('#a'));
    expect(document.activeElement).toBe($('#a'));
    expect(enter($('#q')).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe($('#q'));
    expect(enter($('#b'), { shiftKey: true }).defaultPrevented).toBe(false);
    expect(enter($('#b'), { key: 'Tab' }).defaultPrevented).toBe(false);
  });
});
