// @vitest-environment jsdom
// shareLink (item 4): the iPhone app's share sheet, else the browser's, else
// the link copied with a "Link copied" toast, else copied by selecting it.
// Closing a sheet is not an error.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ native: false, nativeShare: null }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => h.native } }));
vi.mock('@capacitor/share', () => ({ Share: { share: (...a) => h.nativeShare(...a) } }));

import { shareLink, LINK_COPIED, TEXT_COPIED } from './share';

const URL = 'https://landmarkhunters.com/l/miami/vizcaya';
const abort = () => Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' });
let toast;

beforeEach(() => {
  h.native = false;
  h.nativeShare = vi.fn(async () => ({}));
  toast = { show: vi.fn() };
});
afterEach(() => {
  delete navigator.share;
  delete navigator.clipboard;
  delete document.execCommand;
});

describe('shareLink', () => {
  it('uses the app share sheet on the iPhone', async () => {
    h.native = true;
    navigator.share = vi.fn();
    const res = await shareLink({ title: 'Vizcaya', text: 'A bayfront estate.', url: URL, toast });
    expect(res).toEqual({ method: 'native' });
    expect(h.nativeShare).toHaveBeenCalledWith({ title: 'Vizcaya', text: 'A bayfront estate.', url: URL, dialogTitle: 'Vizcaya' });
    expect(navigator.share).not.toHaveBeenCalled();
    expect(toast.show).not.toHaveBeenCalled();
  });

  it('treats closing the app sheet as a cancel, not an error', async () => {
    h.native = true;
    h.nativeShare = vi.fn(async () => {
      throw new Error('Share canceled');
    });
    navigator.clipboard = { writeText: vi.fn() };
    const res = await shareLink({ title: 'Vizcaya', url: URL, toast });
    expect(res).toEqual({ method: 'native', cancelled: true });
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    expect(toast.show).not.toHaveBeenCalled();
  });

  it('uses the Web Share API on the web', async () => {
    navigator.share = vi.fn(async () => {});
    const res = await shareLink({ title: 'Vizcaya', text: 'A bayfront estate.', url: URL, toast });
    expect(res).toEqual({ method: 'web' });
    expect(navigator.share).toHaveBeenCalledWith({ title: 'Vizcaya', text: 'A bayfront estate.', url: URL });
    expect(h.nativeShare).not.toHaveBeenCalled();
  });

  it("doesn't count a cancelled web share as an error", async () => {
    navigator.share = vi.fn(async () => {
      throw abort();
    });
    navigator.clipboard = { writeText: vi.fn() };
    const res = await shareLink({ title: 'Vizcaya', url: URL, toast });
    expect(res).toEqual({ method: 'web', cancelled: true });
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    expect(toast.show).not.toHaveBeenCalled();
  });

  it('copies the link with a "Link copied" toast when there is no share sheet', async () => {
    navigator.clipboard = { writeText: vi.fn(async () => {}) };
    const res = await shareLink({ title: 'Vizcaya', text: 'A bayfront estate.', url: URL, toast });
    expect(res).toEqual({ method: 'clipboard' });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(URL);
    expect(toast.show).toHaveBeenCalledWith(LINK_COPIED, { tone: 'success' });
  });

  it('copies the link when the web share is refused (not a cancel)', async () => {
    navigator.share = vi.fn(async () => {
      throw Object.assign(new Error('no gesture'), { name: 'NotAllowedError' });
    });
    navigator.clipboard = { writeText: vi.fn(async () => {}) };
    const res = await shareLink({ title: 'Vizcaya', url: URL, toast });
    expect(res).toEqual({ method: 'clipboard' });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(URL);
  });

  it('copies the text when there is no link (a guest itinerary)', async () => {
    navigator.clipboard = { writeText: vi.fn(async () => {}) };
    await shareLink({ title: 'Trip', text: '1. Vizcaya', toast });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('1. Vizcaya');
    expect(toast.show).toHaveBeenCalledWith(TEXT_COPIED, { tone: 'success' });
  });

  it('selects and copies the link when there is no share or clipboard API', async () => {
    let selected = null;
    document.execCommand = vi.fn(() => {
      selected = document.querySelector('textarea')?.value;
      return true;
    });
    const res = await shareLink({ title: 'Vizcaya', url: URL, toast });
    expect(res).toEqual({ method: 'select' });
    expect(document.execCommand).toHaveBeenCalledWith('copy');
    expect(selected).toBe(URL);
    expect(document.querySelector('textarea')).toBeNull();
    expect(toast.show).toHaveBeenCalledWith(LINK_COPIED, { tone: 'success' });
  });

  it('shows the link itself when nothing can copy it', async () => {
    const res = await shareLink({ title: 'Vizcaya', url: URL, toast });
    expect(res).toEqual({ method: 'none' });
    expect(toast.show).toHaveBeenCalledWith(expect.stringContaining(URL));
  });
});
