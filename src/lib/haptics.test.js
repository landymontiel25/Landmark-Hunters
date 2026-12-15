// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const impact = vi.fn(async () => {});
const notification = vi.fn(async () => {});
const selectionChanged = vi.fn(async () => {});
vi.mock('@capacitor/haptics', () => ({
  Haptics: { impact: (o) => impact(o), notification: (o) => notification(o), selectionChanged: () => selectionChanged() },
  ImpactStyle: { Light: 'LIGHT', Medium: 'MEDIUM' },
  NotificationType: { Success: 'SUCCESS' },
}));
let native = false;
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native } }));

let h;
let uninstall = () => {};
let now = 1_000_000;
beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  native = false;
  now += 10_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  h = await import('./haptics');
});
afterEach(() => {
  uninstall();
  uninstall = () => {};
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  impact.mockClear();
  notification.mockClear();
  selectionChanged.mockClear();
});

describe('haptics calls', () => {
  it('does nothing on the web', async () => {
    expect(await h.tap()).toBe(false);
    expect(await h.success()).toBe(false);
    expect(await h.selection()).toBe(false);
    expect(impact).not.toHaveBeenCalled();
    expect(notification).not.toHaveBeenCalled();
  });

  it('taps light and buzzes success in the iOS app', async () => {
    native = true;
    expect(await h.tap()).toBe(true);
    expect(impact).toHaveBeenCalledWith({ style: 'LIGHT' });
    expect(await h.success()).toBe(true);
    expect(notification).toHaveBeenCalledWith({ type: 'SUCCESS' });
    now += 100;
    expect(await h.selection()).toBe(true);
    expect(selectionChanged).toHaveBeenCalledOnce();
  });

  it('is on by default and the switch turns everything off at once', async () => {
    native = true;
    expect(h.hapticsOn()).toBe(true);
    h.setHapticsOn(false);
    expect(localStorage.getItem('lh.haptics')).toBe('0');
    expect(await h.tap()).toBe(false);
    expect(await h.success()).toBe(false);
    expect(impact).not.toHaveBeenCalled();
    expect(notification).not.toHaveBeenCalled();
    h.setHapticsOn(true);
    expect(await h.tap()).toBe(true);
  });

  it('allows at most one tap per 60 ms', async () => {
    native = true;
    expect(await h.tap()).toBe(true);
    now += 30;
    expect(await h.tap()).toBe(false);
    now += h.TAP_THROTTLE_MS;
    expect(await h.tap()).toBe(true);
    expect(impact).toHaveBeenCalledTimes(2);
  });

  it('never throws when the plugin fails', async () => {
    native = true;
    impact.mockRejectedValueOnce(new Error('no engine'));
    expect(await h.tap()).toBe(false);
  });
});

describe('the one click listener', () => {
  const click = (el, init = { detail: 1 }) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }));
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const install = () => {
    uninstall = h.installHapticTaps();
  };

  it('taps on a button press, even one that stops the click', async () => {
    native = true;
    install();
    document.body.innerHTML = '<button type="button"><span id="inner">Go</span></button>';
    document.querySelector('button').addEventListener('click', (e) => e.stopPropagation());
    click(document.getElementById('inner'));
    await settle();
    expect(impact).toHaveBeenCalledOnce();
  });

  it('taps on tabs, links, switches and marked rows', async () => {
    native = true;
    install();
    document.body.innerHTML = `
      <div role="tab" id="t">Tab</div>
      <a href="#/x" id="a">Link</a>
      <input type="checkbox" role="switch" id="s" />
      <div data-haptic id="row">Row</div>`;
    for (const id of ['t', 'a', 's', 'row']) {
      now += 100;
      click(document.getElementById(id));
      await settle();
    }
    expect(impact).toHaveBeenCalledTimes(4);
  });

  it('counts a tap on a switch row label once', async () => {
    native = true;
    install();
    document.body.innerHTML = '<label><span id="title">Haptics</span><input type="checkbox" role="switch" /></label>';
    click(document.getElementById('title'));
    await settle();
    expect(impact).toHaveBeenCalledOnce();
  });

  it('stays quiet on scroll, pointer moves and plain text', async () => {
    native = true;
    install();
    document.body.innerHTML = '<div id="list"><p id="text">Hello</p><button id="b">Go</button></div>';
    const b = document.getElementById('b');
    b.dispatchEvent(new Event('scroll', { bubbles: true }));
    b.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }));
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    document.getElementById('list').dispatchEvent(new Event('touchmove', { bubbles: true }));
    click(document.getElementById('text'));
    await settle();
    expect(impact).not.toHaveBeenCalled();
  });

  it('skips data-haptic="off", disabled controls and script clicks', async () => {
    native = true;
    install();
    document.body.innerHTML = `
      <div data-haptic="off"><button id="quiet">Quiet</button></div>
      <button id="dis" disabled>No</button>
      <div role="button" aria-disabled="true" id="adis">No</div>
      <button id="scripted">Go</button>`;
    click(document.getElementById('quiet'));
    click(document.getElementById('dis'));
    click(document.getElementById('adis'));
    document.getElementById('scripted').click();
    await settle();
    expect(impact).not.toHaveBeenCalled();
  });

  it('adds no listener on the web', async () => {
    install();
    document.body.innerHTML = '<button id="b">Go</button>';
    native = true; // even if a later check said native, nothing is listening
    click(document.getElementById('b'));
    await settle();
    expect(impact).not.toHaveBeenCalled();
  });
});
