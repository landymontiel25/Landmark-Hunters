// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

const calls = [];
vi.mock('@capacitor/status-bar', () => ({
  StatusBar: {
    hide: vi.fn(async () => calls.push('hide')),
    show: vi.fn(async () => calls.push('show')),
  },
}));
let native = false;
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native } }));

const { useHideStatusBar, statusBarSettled } = await import('./statusBarHold');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function Holder({ active = true }) {
  useHideStatusBar(active);
  return null;
}

function mount(node) {
  const el = document.createElement('div');
  const root = createRoot(el);
  act(() => root.render(node));
  return {
    render: (next) => act(() => root.render(next)),
    unmount: () => act(() => root.unmount()),
  };
}

afterEach(() => {
  calls.length = 0;
  native = false;
});

describe('useHideStatusBar (the iPhone status bar during onboarding)', () => {
  it('hides the status bar on mount and shows it again on unmount in the app', async () => {
    native = true;
    const m = mount(<Holder />);
    await statusBarSettled();
    expect(calls).toEqual(['hide']);
    m.unmount();
    await statusBarSettled();
    expect(calls).toEqual(['hide', 'show']);
  });

  it('shows it again when the hold turns off without unmounting', async () => {
    native = true;
    const m = mount(<Holder active />);
    m.render(<Holder active={false} />);
    await statusBarSettled();
    expect(calls).toEqual(['hide', 'show']);
    m.unmount();
    await statusBarSettled();
    expect(calls).toEqual(['hide', 'show']);
  });

  it('keeps it hidden until the last of two holds lets go', async () => {
    native = true;
    const a = mount(<Holder />);
    const b = mount(<Holder />);
    a.unmount();
    await statusBarSettled();
    expect(calls).toEqual(['hide']);
    b.unmount();
    await statusBarSettled();
    expect(calls).toEqual(['hide', 'show']);
  });

  it('does nothing on the web', async () => {
    const m = mount(<Holder />);
    m.unmount();
    await statusBarSettled();
    expect(calls).toEqual([]);
  });
});
