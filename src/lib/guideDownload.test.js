// @vitest-environment jsdom
// A guide's download and share (pre-launch sweep, 2026-12-31): on the web
// the PDF downloads under its file name; in the iPhone app it is written to
// the cache and handed to the share sheet, and closing the sheet is not an
// error. The plugins and fetch are injected, so nothing leaves the test.
import { describe, it, expect, vi } from 'vitest';
import { downloadGuide } from './guideDownload.js';

const pdfResponse = () => ({
  ok: true,
  status: 200,
  headers: { get: () => 'application/pdf' },
  blob: async () => new Blob(['%PDF-1.7'], { type: 'application/pdf' }),
});

function nativePlugins({ shareError = null } = {}) {
  const calls = { write: [], share: [], del: [] };
  return {
    calls,
    plugins: async () => ({
      Directory: { Cache: 'CACHE' },
      Filesystem: {
        writeFile: async (o) => {
          calls.write.push(o);
          return { uri: `file:///cache/${o.path}` };
        },
        deleteFile: async (o) => {
          calls.del.push(o);
        },
      },
      Share: {
        share: async (o) => {
          calls.share.push(o);
          if (shareError) throw shareError;
        },
      },
    }),
  };
}

describe('downloadGuide', () => {
  it('web: downloads the PDF under its file name', async () => {
    const clicks = [];
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function click() {
      clicks.push({ href: this.href, download: this.download });
    };
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:guide');
    globalThis.URL.revokeObjectURL = vi.fn();
    try {
      const fetchImpl = vi.fn(async () => pdfResponse());
      const out = await downloadGuide({ title: 'City Guide', url: '/guides/Park-City-Winter-2026-27-City-Guide.pdf' }, { native: false, fetchImpl });
      expect(out).toEqual({ method: 'web' });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(clicks).toEqual([{ href: 'blob:guide', download: 'Park-City-Winter-2026-27-City-Guide.pdf' }]);
    } finally {
      HTMLAnchorElement.prototype.click = orig;
    }
  });

  it('iPhone: writes the PDF to the cache, opens the share sheet with it, then cleans up', async () => {
    const { calls, plugins } = nativePlugins();
    const out = await downloadGuide(
      { title: 'Ski Guide', url: '/guides/Park-City-Canyons-2026-Ski-Guide.pdf' },
      { native: true, fetchImpl: async () => pdfResponse(), plugins }
    );
    expect(out).toEqual({ method: 'native' });
    expect(calls.write[0]).toMatchObject({ path: 'Park-City-Canyons-2026-Ski-Guide.pdf', directory: 'CACHE' });
    expect(calls.share[0]).toMatchObject({ title: 'Ski Guide', files: ['file:///cache/Park-City-Canyons-2026-Ski-Guide.pdf'], dialogTitle: 'Save the Ski Guide' });
    await Promise.resolve();
    expect(calls.del[0]).toMatchObject({ path: 'Park-City-Canyons-2026-Ski-Guide.pdf' });
  });

  it('iPhone: closing the share sheet is not an error', async () => {
    const { plugins } = nativePlugins({ shareError: new Error('Share canceled') });
    const out = await downloadGuide({ title: 'Ski Guide', url: '/guides/x.pdf' }, { native: true, fetchImpl: async () => pdfResponse(), plugins });
    expect(out).toEqual({ method: 'native', cancelled: true });
  });

  it('a missing file fails plainly instead of downloading nothing', async () => {
    const fetchImpl = async () => ({ ok: false, status: 404, headers: { get: () => 'text/html' } });
    await expect(downloadGuide({ title: 'City Guide', url: '/guides/missing.pdf' }, { native: false, fetchImpl })).rejects.toThrow();
  });
});
