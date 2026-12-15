// @vitest-environment jsdom
// Sharing the share image (item 20): the iPhone app's share sheet with a
// cache file (deleted after), the browser's share sheet with the file, else
// a download plus the link; direct Stories only behind STORIES_DIRECT.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({
  native: false,
  direct: false,
  appId: '',
  writeFile: null,
  deleteFile: null,
  nativeShare: null,
  plugin: null,
  shareLink: null,
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => h.native },
  registerPlugin: () => ({
    available: (...a) => h.plugin.available(...a),
    share: (...a) => h.plugin.share(...a),
  }),
}));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: { writeFile: (...a) => h.writeFile(...a), deleteFile: (...a) => h.deleteFile(...a) },
}));
vi.mock('@capacitor/share', () => ({ Share: { share: (...a) => h.nativeShare(...a) } }));
vi.mock('./share', () => ({ shareLink: (...a) => h.shareLink(...a) }));
vi.mock('./featureFlags', () => ({
  get STORIES_DIRECT() {
    return h.direct;
  },
  get META_APP_ID() {
    return h.appId;
  },
}));

import { blobToBase64, shareImage, shareToStory, storiesTargets, SHARE_IMAGE_SAVED } from './shareStories';

const PNG = new Blob(['png-bytes'], { type: 'image/png' });
const LINK = 'https://landmarkhunters.com/l/miami/vizcaya';
const abort = () => Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' });
let toast;

beforeEach(() => {
  h.native = false;
  h.direct = false;
  h.appId = '';
  h.writeFile = vi.fn(async () => ({ uri: 'file:///cache/share.png' }));
  h.deleteFile = vi.fn(async () => {});
  h.nativeShare = vi.fn(async () => ({}));
  h.plugin = { available: vi.fn(async () => ({ instagram: true, facebook: true })), share: vi.fn(async () => ({ opened: true })) };
  h.shareLink = vi.fn(async () => ({ method: 'clipboard' }));
  toast = { show: vi.fn() };
});
afterEach(() => {
  delete navigator.share;
  delete navigator.canShare;
  vi.restoreAllMocks();
});

describe('shareImage', () => {
  it('iPhone app: writes the PNG to the cache, shares the file, then deletes it', async () => {
    h.native = true;
    navigator.share = vi.fn();
    const res = await shareImage({ blob: PNG, title: 'Landmark Hunters', text: 'I checked in at Vizcaya', url: LINK });
    expect(res).toEqual({ method: 'native' });
    const write = h.writeFile.mock.calls[0][0];
    expect(write.directory).toBe('CACHE');
    expect(write.path).toMatch(/\.png$/);
    expect(write.data).toBe(await blobToBase64(PNG));
    expect(h.nativeShare).toHaveBeenCalledWith({
      files: ['file:///cache/share.png'],
      title: 'Landmark Hunters',
      dialogTitle: 'Landmark Hunters',
      text: 'I checked in at Vizcaya',
      url: LINK,
    });
    expect(h.deleteFile).toHaveBeenCalledWith({ path: write.path, directory: 'CACHE' });
    expect(navigator.share).not.toHaveBeenCalled();
  });

  it('iPhone app: closing the sheet is a cancel, and the file still goes', async () => {
    h.native = true;
    h.nativeShare = vi.fn(async () => Promise.reject(new Error('Share canceled')));
    const res = await shareImage({ blob: PNG, title: 'LH' });
    expect(res).toEqual({ method: 'native', cancelled: true });
    expect(h.deleteFile).toHaveBeenCalledTimes(1);
    expect(h.shareLink).not.toHaveBeenCalled();
  });

  it('web: shares the PNG file when the browser can', async () => {
    navigator.canShare = vi.fn(() => true);
    navigator.share = vi.fn(async () => {});
    const res = await shareImage({ blob: PNG, title: 'Landmark Hunters', text: 'My Miami trip', url: LINK });
    expect(res).toEqual({ method: 'web' });
    const arg = navigator.share.mock.calls[0][0];
    expect(arg.files).toHaveLength(1);
    expect(arg.files[0]).toBeInstanceOf(File);
    expect(arg.files[0].type).toBe('image/png');
    expect(arg.text).toBe(`My Miami trip ${LINK}`);
    expect(h.writeFile).not.toHaveBeenCalled();
  });

  it('web: closing the sheet is a cancel, nothing downloads', async () => {
    navigator.canShare = vi.fn(() => true);
    navigator.share = vi.fn(async () => Promise.reject(abort()));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    expect(await shareImage({ blob: PNG, text: 'x' })).toEqual({ method: 'web', cancelled: true });
    expect(click).not.toHaveBeenCalled();
  });

  it('fallback: downloads the PNG and shares the link the usual way', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:share');
    URL.revokeObjectURL = vi.fn();
    navigator.canShare = vi.fn(() => false);
    navigator.share = vi.fn();
    let anchor;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      anchor = this;
    });
    const res = await shareImage({ blob: PNG, title: 'Landmark Hunters', text: 'My Miami trip', url: LINK, toast });
    expect(click).toHaveBeenCalledTimes(1);
    expect(anchor.download).toBe('landmark-hunters.png');
    expect(anchor.href).toBe('blob:share');
    expect(navigator.share).not.toHaveBeenCalled();
    expect(h.shareLink).toHaveBeenCalledWith({ title: 'Landmark Hunters', text: 'My Miami trip', url: LINK, toast });
    expect(res).toEqual({ method: 'download', link: 'clipboard' });
  });

  it('fallback without a link: says the image was saved', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:share');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const res = await shareImage({ blob: PNG, text: 'Find me', toast });
    expect(res).toEqual({ method: 'download' });
    expect(h.shareLink).not.toHaveBeenCalled();
    expect(toast.show).toHaveBeenCalledWith(SHARE_IMAGE_SAVED, { tone: 'success' });
  });

  it('nothing to share without an image', async () => {
    expect(await shareImage({ blob: null })).toEqual({ method: 'none' });
  });
});

describe('storiesTargets and shareToStory', () => {
  it('none while STORIES_DIRECT is off, even in the app with both installed', async () => {
    h.native = true;
    h.appId = '123';
    expect(await storiesTargets()).toEqual([]);
    expect(h.plugin.available).not.toHaveBeenCalled();
  });

  it('none without a Meta app ID, or outside the iPhone app', async () => {
    h.direct = true;
    h.native = true;
    expect(await storiesTargets()).toEqual([]);
    h.appId = '123';
    h.native = false;
    expect(await storiesTargets()).toEqual([]);
    expect(h.plugin.available).not.toHaveBeenCalled();
  });

  it('on, in the app: only the installed apps', async () => {
    h.direct = true;
    h.native = true;
    h.appId = '123';
    h.plugin.available = vi.fn(async () => ({ instagram: true, facebook: false }));
    expect(await storiesTargets()).toEqual(['instagram']);
    h.plugin.available = vi.fn(async () => Promise.reject(new Error('not implemented')));
    expect(await storiesTargets()).toEqual([]);
  });

  it('hands the PNG and the app ID to the plugin', async () => {
    h.appId = '123';
    await shareToStory({ target: 'facebook', blob: PNG });
    expect(h.plugin.share).toHaveBeenCalledWith({ target: 'facebook', image: await blobToBase64(PNG), appId: '123' });
    await expect(shareToStory({ target: 'tiktok', blob: PNG })).rejects.toThrow(/Unknown/);
  });
});
