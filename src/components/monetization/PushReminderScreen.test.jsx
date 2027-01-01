// @vitest-environment jsdom
// The trial reminder ask (2026-12-09): the exact words, the system prompt
// behind "Enable notifications" (then on, granted or not), no real prompt
// in the lab, and the X and "Not now" closing.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// The real prompt is never reached: every test passes its own.
vi.mock('../../lib/pushNotifications', () => ({ requestPushPermission: vi.fn(async () => true) }));

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

async function render(props = {}) {
  const { default: PushReminderScreen } = await import('./PushReminderScreen.jsx');
  const cb = { onContinue: vi.fn(), onClose: vi.fn(), requestPermission: vi.fn(async () => true) };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<PushReminderScreen {...cb} {...props} />));
  return { el: container, ...cb, ...props };
}
const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent === text);

describe('PushReminderScreen', () => {
  it('shows the exact words and a bell, with no dash or old names', async () => {
    const { el } = await render();
    expect(el.querySelector('h1').textContent).toBe("Don't lose your free trial");
    expect(el.querySelector('.mz-body').textContent).toBe(
      "We'll remind you 2 days before your trial ends, so you can decide with time to spare."
    );
    expect(el.querySelector('.mz-art svg')).toBeTruthy();
    expect(button('Enable notifications').className).toBe('oof-primary');
    expect(button('Not now')).toBeTruthy();
    expect(el.textContent).not.toMatch(/[\u2014\u2013]/);
    expect(el.textContent).not.toMatch(/Travel Personality|Taste Profile/);
  });

  it('the X and "Not now" close without asking', async () => {
    const { onClose, onContinue, requestPermission } = await render();
    await act(async () => container.querySelector('button[aria-label="Close"]').click());
    await act(async () => button('Not now').click());
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(requestPermission).not.toHaveBeenCalled();
    expect(onContinue).not.toHaveBeenCalled();
  });

  it('"Enable notifications" asks, waits with the button off, then continues', async () => {
    let answer;
    const requestPermission = vi.fn(() => new Promise((r) => (answer = r)));
    const { onContinue } = await render({ requestPermission });
    await act(async () => button('Enable notifications').click());
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(button('Enable notifications').disabled).toBe(true);
    expect(onContinue).not.toHaveBeenCalled();
    await act(async () => answer(true));
    expect(onContinue).toHaveBeenCalledWith({ granted: true });
    expect(button('Enable notifications').disabled).toBe(false);
  });

  it("a refusal or a failed prompt says we can't remind them, suggests a calendar reminder, then Continue moves on", async () => {
    const { el, onContinue } = await render({ requestPermission: vi.fn(async () => false) });
    await act(async () => button('Enable notifications').click());
    expect(onContinue).not.toHaveBeenCalled();
    expect(el.querySelector('.mz-body').textContent).toBe(
      "Notifications are off, so we can't remind you. Add a calendar reminder for 2 days before your trial ends."
    );
    expect(el.textContent).not.toContain("We'll remind you");
    await act(async () => button('Continue').click());
    expect(onContinue).toHaveBeenCalledWith({ granted: false });
    act(() => root.unmount());
    root = null;
    container.remove();

    const failing = await render({ requestPermission: vi.fn(async () => Promise.reject(new Error('no plugin'))) });
    await act(async () => button('Enable notifications').click());
    await act(async () => button('Continue').click());
    expect(failing.onContinue).toHaveBeenCalledWith({ granted: false });
  });

  it('the lab never shows the real prompt', async () => {
    const { requestPushPermission } = await import('../../lib/pushNotifications');
    const { onContinue, requestPermission } = await render({ lab: true });
    await act(async () => button('Enable notifications').click());
    expect(requestPermission).not.toHaveBeenCalled();
    expect(requestPushPermission).not.toHaveBeenCalled();
    expect(onContinue).toHaveBeenCalledWith({ granted: false });
  });
});
