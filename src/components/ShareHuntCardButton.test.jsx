// @vitest-environment jsdom
// The hunt card on a place's page: the image and the place's link go to the
// share sheet together. In the iPhone app that's @capacitor/share with the
// PNG as a file (files: [uri]) and the link as its url; "Share link only"
// sends the link alone.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ native: true, nativeShare: null, written: [], made: [] }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => h.native },
  registerPlugin: () => ({ available: async () => ({}), share: async () => ({}) }),
}));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: {
    writeFile: async (opts) => {
      h.written.push(opts);
      return { uri: 'file:///cache/hunt.png' };
    },
    deleteFile: async () => {},
  },
}));
vi.mock('@capacitor/share', () => ({ Share: { share: (...a) => h.nativeShare(...a) } }));
vi.mock('../lib/shareImage', async (importOriginal) => {
  const real = await importOriginal();
  return {
    ...real,
    createShareImage: async (data) => {
      h.made.push(data);
      return new Blob(['png'], { type: 'image/png' });
    },
  };
});

import ShareHuntCardButton, { huntCardPayload } from './ShareHuntCardButton';

let container;
let root;
beforeEach(() => {
  h.native = true;
  h.nativeShare = vi.fn(async () => ({}));
  h.written = [];
  h.made = [];
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  document.body.innerHTML = '';
});

const landmark = { id: 'south-beach', name: 'South Beach', lat: 25.78, lng: -80.13, images: [] };

async function mount() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<ShareHuntCardButton landmark={landmark} regionId="miami" />));
}
const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text);

describe('hunt card payload', () => {
  it("is the 'hunt' image with the place and its city, and the place's /l/ link", () => {
    const p = huntCardPayload(landmark, 'miami');
    expect(p.image).toMatchObject({ variant: 'hunt', title: 'South Beach', city: 'Miami' });
    // No stored credited photo here, so none: never a Google photo.
    expect(p.image.photo).toBeNull();
    expect(p.share).toEqual({
      title: 'South Beach',
      text: 'South Beach, Miami on Landmark Hunters',
      url: 'https://landmarkhunters.com/l/miami/south-beach',
    });
  });

  it('a place with no city to link to goes without a url', () => {
    const p = huntCardPayload({ id: 'nowhere-xyz', name: 'Nowhere' }, undefined);
    expect(p.share.url).toBeUndefined();
    expect(p.image.city).toBeUndefined();
  });
});

describe('ShareHuntCardButton in the iPhone app', () => {
  it('hands the share sheet the PNG as a file and the link as its url', async () => {
    await mount();
    const open = container.querySelector('button[aria-label="Share the hunt card for South Beach"]');
    expect(open).toBeTruthy();
    await act(async () => open.click());
    await vi.waitFor(() => expect(button('Share image').disabled).toBe(false));
    expect(h.made[0]).toMatchObject({ variant: 'hunt', title: 'South Beach', city: 'Miami' });
    await act(async () => button('Share image').click());
    await vi.waitFor(() => expect(h.nativeShare).toHaveBeenCalledTimes(1));
    const arg = h.nativeShare.mock.calls[0][0];
    expect(arg.files).toEqual(['file:///cache/hunt.png']);
    expect(arg.url).toBe('https://landmarkhunters.com/l/miami/south-beach');
    expect(arg.title).toBe('South Beach');
    expect(arg.text).toBe('South Beach, Miami on Landmark Hunters');
    // The file written was the PNG (base64 of the blob).
    expect(h.written).toHaveLength(1);
    expect(h.written[0].directory).toBe('CACHE');
  });

  it('Share link only sends the link without a file', async () => {
    await mount();
    await act(async () => container.querySelector('button[aria-haspopup="dialog"]').click());
    await act(async () => button('Share link only').click());
    await vi.waitFor(() => expect(h.nativeShare).toHaveBeenCalledTimes(1));
    const arg = h.nativeShare.mock.calls[0][0];
    expect(arg.files).toBeUndefined();
    expect(arg.url).toBe('https://landmarkhunters.com/l/miami/south-beach');
  });
});
