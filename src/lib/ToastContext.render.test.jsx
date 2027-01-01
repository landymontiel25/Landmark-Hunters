// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, memo } from 'react';
import { ToastProvider, useToast } from './ToastContext.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('ToastProvider', () => {
  it('showing a toast does not re-render useToast consumers', async () => {
    let renders = 0;
    let toast;
    const Consumer = memo(function Consumer() {
      toast = useToast();
      renders += 1;
      return null;
    });
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () => root.render(<ToastProvider><Consumer /></ToastProvider>));
    expect(renders).toBe(1);
    await act(async () => {
      toast.show('hello', { durationMs: 0 });
    });
    expect(host.textContent).toContain('hello');
    expect(renders).toBe(1);
    root.unmount();
  });
});

describe('ToastProvider: the same banner never stacks', () => {
  async function mount() {
    let toast;
    function Consumer() {
      toast = useToast();
      return null;
    }
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () => root.render(<ToastProvider><Consumer /></ToastProvider>));
    return { host, root, show: (...a) => toast.show(...a), dismiss: (id) => toast.dismiss(id) };
  }
  const count = (host) => host.querySelectorAll('.toast').length;

  it('an identical message already showing is not added again', async () => {
    const t = await mount();
    let a;
    let b;
    await act(async () => {
      a = t.show('Photo saved.', { durationMs: 0 });
      b = t.show('Photo saved.', { durationMs: 0 });
      t.show('Photo saved.', { durationMs: 0 });
    });
    expect(count(t.host)).toBe(1);
    expect(b).toBe(a);
    t.root.unmount();
  });

  it('a key dedupes different words for the same thing; once dismissed it can show again', async () => {
    const t = await mount();
    let id;
    await act(async () => {
      id = t.show('One', { key: 'k', durationMs: 0 });
      t.show('Two', { key: 'k', durationMs: 0 });
      t.show('Other', { durationMs: 0 });
    });
    expect(count(t.host)).toBe(2);
    expect(t.host.textContent).not.toContain('Two');
    await act(async () => t.dismiss(id));
    await act(async () => {
      t.show('Two', { key: 'k', durationMs: 0 });
    });
    expect(t.host.textContent).toContain('Two');
    t.root.unmount();
  });

  it('two failed changes each keep their own Retry (a toast with a button needs a key to dedupe)', async () => {
    const t = await mount();
    const retryA = () => {};
    const retryB = () => {};
    await act(async () => {
      t.show("Couldn't remove that photo, so we put it back.", { actionLabel: 'Retry', onAction: retryA, durationMs: 0 });
      t.show("Couldn't remove that photo, so we put it back.", { actionLabel: 'Retry', onAction: retryB, durationMs: 0 });
    });
    expect(count(t.host)).toBe(2);
    await act(async () => {
      t.show('Go to Settings', { key: 's', actionLabel: 'Settings', durationMs: 0 });
      t.show('Go to Settings', { key: 's', actionLabel: 'Settings', durationMs: 0 });
    });
    expect(count(t.host)).toBe(3);
    t.root.unmount();
  });

  it('a deduped show stretches the one on screen to the longer time', async () => {
    vi.useFakeTimers();
    try {
      const t = await mount();
      await act(async () => {
        t.show('Saved.', { durationMs: 1000 });
      });
      await act(async () => {
        vi.advanceTimersByTime(500);
        t.show('Saved.', { durationMs: 5000 });
      });
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(count(t.host)).toBe(1);
      // A shorter one never cuts it short.
      await act(async () => {
        t.show('Saved.', { durationMs: 100 });
        vi.advanceTimersByTime(200);
      });
      expect(count(t.host)).toBe(1);
      await act(async () => {
        vi.advanceTimersByTime(4000);
      });
      expect(count(t.host)).toBe(0);
      t.root.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('still keeps at most three different toasts', async () => {
    const t = await mount();
    await act(async () => {
      ['a', 'b', 'c', 'd'].forEach((m) => t.show(m, { durationMs: 0 }));
    });
    expect(count(t.host)).toBe(3);
    // The oldest one dropped off, so it can show again.
    await act(async () => {
      t.show('a', { durationMs: 0 });
    });
    expect([...t.host.querySelectorAll('.toast-text')].map((e) => e.textContent)).toEqual(['c', 'd', 'a']);
    t.root.unmount();
  });
});
