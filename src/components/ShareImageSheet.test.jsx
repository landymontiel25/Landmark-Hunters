// @vitest-environment jsdom
// The share image sheet (item 20): a preview, then one "Share image" button
// while STORIES_DIRECT is off; with it on in the iPhone app, a Stories
// button for each installed app.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ native: false, direct: false, appId: '', installed: {}, pluginShare: null, nativeShare: null }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => h.native },
  registerPlugin: () => ({
    available: async () => h.installed,
    share: (...a) => h.pluginShare(...a),
  }),
}));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: { writeFile: async () => ({ uri: 'file:///cache/x.png' }), deleteFile: async () => {} },
}));
vi.mock('@capacitor/share', () => ({ Share: { share: (...a) => h.nativeShare(...a) } }));
vi.mock('../lib/featureFlags', async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    get STORIES_DIRECT() {
      return h.direct ?? real.STORIES_DIRECT;
    },
    get META_APP_ID() {
      return h.appId;
    },
  };
});

import ShareImageSheet from './ShareImageSheet';
import * as realFlags from '../lib/featureFlags';

const PNG = new Blob(['png'], { type: 'image/png' });
let container;
let root;

beforeEach(() => {
  h.native = false;
  h.direct = null; // the real switch
  h.appId = '';
  h.installed = {};
  h.pluginShare = vi.fn(async () => ({ opened: true }));
  h.nativeShare = vi.fn(async () => ({}));
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
});

async function render(props = {}) {
  container = document.createElement('div');
  document.body.appendChild(container);
  const getImage = vi.fn(async () => PNG);
  await act(async () =>
    (root = createRoot(container)).render(
      <ShareImageSheet getImage={getImage} share={{ title: 'Landmark Hunters', text: 'I checked in at Vizcaya', url: 'https://landmarkhunters.com/l/miami/vizcaya' }} onClose={() => {}} {...props} />
    )
  );
  // Let the image and the Stories check settle.
  await act(async () => {});
  return { getImage };
}

const buttons = () => [...document.body.querySelectorAll('.share-image-sheet button')].map((b) => b.textContent);

describe('ShareImageSheet', () => {
  it('ships with STORIES_DIRECT off', () => {
    expect(realFlags.STORIES_DIRECT).toBe(false);
  });

  it('flag off: a preview and one "Share image" button, even in the app with both installed', async () => {
    h.native = true;
    h.appId = '123';
    h.installed = { instagram: true, facebook: true };
    const { getImage } = await render();
    expect(getImage).toHaveBeenCalledTimes(1);
    expect(document.body.querySelector('.share-image-preview').getAttribute('src')).toBe('blob:preview');
    expect(buttons()).toEqual(['Share image', 'Cancel']);
    // The share sheet, with the file.
    await act(async () => [...document.body.querySelectorAll('.share-image-sheet button')][0].click());
    // FileReader (the PNG as base64) answers on a later tick.
    await act(async () => vi.waitFor(() => expect(h.nativeShare).toHaveBeenCalled()));
    expect(h.nativeShare).toHaveBeenCalledWith(expect.objectContaining({ files: ['file:///cache/x.png'], url: 'https://landmarkhunters.com/l/miami/vizcaya' }));
  });

  it('flag on, in the app, Instagram and Facebook installed: both Stories buttons, then Share image', async () => {
    h.direct = true;
    h.native = true;
    h.appId = '123';
    h.installed = { instagram: true, facebook: true };
    await render();
    expect(buttons()).toEqual(['Share to Instagram Stories', 'Share to Facebook Stories', 'Share image', 'Cancel']);
    // Only the first is the gold button.
    expect(document.body.querySelectorAll('.share-image-sheet .btn-primary')).toHaveLength(1);
    await act(async () => [...document.body.querySelectorAll('.share-image-sheet button')][0].click());
    await act(async () => vi.waitFor(() => expect(h.pluginShare).toHaveBeenCalled()));
    expect(h.pluginShare).toHaveBeenCalledWith(expect.objectContaining({ target: 'instagram', appId: '123' }));
  });

  it('flag on, only Instagram installed: just its button', async () => {
    h.direct = true;
    h.native = true;
    h.appId = '123';
    h.installed = { instagram: true, facebook: false };
    await render();
    expect(buttons()).toEqual(['Share to Instagram Stories', 'Share image', 'Cancel']);
  });

  it('flag on, but on the website: "Share image" only', async () => {
    h.direct = true;
    h.appId = '123';
    h.installed = { instagram: true, facebook: true };
    await render();
    expect(buttons()).toEqual(['Share image', 'Cancel']);
  });

  it("says so when the image couldn't be made", async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => (root = createRoot(container)).render(<ShareImageSheet getImage={async () => Promise.reject(new Error('no canvas'))} onClose={() => {}} />));
    await act(async () => {});
    expect(document.body.querySelector('.share-image-wait').textContent).toMatch(/Couldn't make the image/);
    expect(document.body.querySelector('.share-image-sheet .btn-primary').disabled).toBe(true);
  });
});
