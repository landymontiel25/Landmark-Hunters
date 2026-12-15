// @vitest-environment jsdom
// Settings > "Export my data" (src/lib/exportData.js): the web saves the
// server's file as a download, the iPhone app writes it and opens the share
// sheet; a big export arrives as a signed Storage link instead. The native
// plugins (@capacitor/filesystem, @capacitor/share, CapacitorHttp) are
// mocked here.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer tok' }) }));
vi.mock('./apiBase', () => ({ API_BASE: '' }));
const httpGet = vi.fn(async () => ({ status: 200, data: '{"uid":"u1","big":true}' }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false }, CapacitorHttp: { get: (...a) => httpGet(...a) } }));
const writeFile = vi.fn(async () => ({ uri: 'file:///cache/landmark-hunters-export-2026-12-15.json' }));
const deleteFile = vi.fn(async () => {});
const share = vi.fn(async () => ({}));
vi.mock('@capacitor/filesystem', () => ({ Filesystem: { writeFile: (...a) => writeFile(...a), deleteFile: (...a) => deleteFile(...a) }, Directory: { Cache: 'CACHE' }, Encoding: { UTF8: 'utf8' } }));
vi.mock('@capacitor/share', () => ({ Share: { share: (...a) => share(...a) } }));
const { exportMyData, exportFileName, loadNativePlugins, EXPORT_LINK_TYPE } = await import('./exportData.js');

const NOW = new Date('2026-12-15T12:00:00Z');
const FILE = 'landmark-hunters-export-2026-12-15.json';
const okResponse = (text = '{"uid":"u1"}') => {
  const blob = new Blob([text], { type: 'application/json' });
  return { ok: true, status: 200, headers: new Headers({ 'Content-Disposition': `attachment; filename="${FILE}"` }), blob: async () => blob, json: async () => JSON.parse(text) };
};

// A big export: the server answers with a signed Storage link.
const LINK = 'https://storage.example/account_exports/u1/f.json?sig=1';
const linkResponse = () => ({
  ok: true,
  status: 200,
  headers: new Headers({ 'Content-Type': `${EXPORT_LINK_TYPE}; charset=utf-8` }),
  json: async () => ({ url: LINK, filename: FILE, expiresAt: '2026-12-15T12:15:00.000Z' }),
  blob: vi.fn(async () => {
    throw new Error('a link response is not the file');
  }),
});

beforeEach(() => {
  httpGet.mockClear();
  writeFile.mockClear();
  deleteFile.mockClear();
  share.mockReset();
  share.mockImplementation(async () => ({}));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('exportMyData', () => {
  it('asks the export endpoint with the ID token', async () => {
    const fetchImpl = vi.fn(async () => okResponse());
    await exportMyData({ fetchImpl, native: false, download: () => {}, now: NOW });
    expect(fetchImpl).toHaveBeenCalledWith('/api/account-export', expect.objectContaining({ headers: { Authorization: 'Bearer tok' } }));
  });

  it('web: downloads the response blob under the server file name', async () => {
    const res = okResponse();
    const blob = await res.blob();
    const download = vi.fn();
    const out = await exportMyData({ fetchImpl: async () => res, native: false, download, now: NOW });
    expect(download).toHaveBeenCalledWith(blob, FILE);
    expect(out).toEqual({ filename: FILE, via: 'download' });
    expect(share).not.toHaveBeenCalled();
  });

  it('web: the real download goes through an object URL and a link click', async () => {
    const create = vi.fn(() => 'blob:x');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await exportMyData({ fetchImpl: async () => okResponse(), native: false, now: NOW });
    expect(create).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalledTimes(1);
    expect(click.mock.contexts[0].download).toBe(FILE);
    click.mockRestore();
  });

  it('native: writes the file to the cache and opens the share sheet (plugins loaded by dynamic import)', async () => {
    const out = await exportMyData({ fetchImpl: async () => okResponse('{"uid":"u1"}'), native: true, now: NOW });
    expect(writeFile).toHaveBeenCalledWith({ path: FILE, data: '{"uid":"u1"}', directory: 'CACHE', encoding: 'utf8' });
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: 'file:///cache/landmark-hunters-export-2026-12-15.json' }));
    expect(out).toEqual({ filename: FILE, via: 'share' });
    // The cache copy goes once the sheet closes.
    expect(deleteFile).toHaveBeenCalledWith({ path: FILE, directory: 'CACHE' });
    expect(deleteFile.mock.invocationCallOrder[0]).toBeGreaterThan(share.mock.invocationCallOrder[0]);
  });

  it('native: closing the share sheet is not an error, and the cache copy still goes', async () => {
    share.mockImplementation(async () => {
      throw new Error('Share canceled');
    });
    expect(await exportMyData({ fetchImpl: async () => okResponse(), native: true, now: NOW })).toEqual({ filename: FILE, via: 'cancelled' });
    expect(deleteFile).toHaveBeenCalledTimes(1);
  });

  it('native: a failed share deletes the cache copy too', async () => {
    share.mockImplementation(async () => {
      throw new Error('boom');
    });
    await expect(exportMyData({ fetchImpl: async () => okResponse(), native: true, now: NOW })).rejects.toMatchObject({ userMessage: "Couldn't save the file. Try again." });
    expect(deleteFile).toHaveBeenCalledTimes(1);
  });

  it('native: a plugin that fails says so in plain words', async () => {
    const plugins = async () => {
      throw new Error('not implemented');
    };
    await expect(exportMyData({ fetchImpl: async () => okResponse(), native: true, plugins, now: NOW })).rejects.toMatchObject({ userMessage: "Couldn't save the file. Try again." });
  });

  it("a refused export passes on the server's message (rate limit)", async () => {
    const fetchImpl = async () => ({ ok: false, status: 429, json: async () => ({ error: "You've exported your data 3 times today. Try again tomorrow." }) });
    await expect(exportMyData({ fetchImpl, native: false, now: NOW })).rejects.toMatchObject({ status: 429, userMessage: expect.stringMatching(/tomorrow/) });
  });

  it('no connection: a plain message', async () => {
    const fetchImpl = async () => {
      throw new TypeError('Failed to fetch');
    };
    await expect(exportMyData({ fetchImpl, native: false, now: NOW })).rejects.toMatchObject({ userMessage: expect.stringMatching(/connection/) });
  });

  it('names the file by date when the header is missing', async () => {
    const res = { ...okResponse(), headers: new Headers() };
    const download = vi.fn();
    await exportMyData({ fetchImpl: async () => res, native: false, download, now: NOW });
    expect(download.mock.calls[0][1]).toBe(exportFileName(NOW));
  });

  it('loadNativePlugins returns the two plugins', async () => {
    const p = await loadNativePlugins();
    expect(typeof p.Filesystem.writeFile).toBe('function');
    expect(typeof p.Share.share).toBe('function');
  });

  it('big export, web: follows the signed link to download (no blob)', async () => {
    const res = linkResponse();
    const openUrl = vi.fn();
    const download = vi.fn();
    expect(await exportMyData({ fetchImpl: async () => res, native: false, openUrl, download, now: NOW })).toEqual({ filename: FILE, via: 'download' });
    expect(openUrl).toHaveBeenCalledWith(LINK, FILE);
    expect(download).not.toHaveBeenCalled();
    expect(res.blob).not.toHaveBeenCalled();
  });

  it('big export, web: the real link download clicks a link to the signed URL', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await exportMyData({ fetchImpl: async () => linkResponse(), native: false, now: NOW });
    expect(click.mock.contexts[0].href).toBe(LINK);
    expect(click.mock.contexts[0].download).toBe(FILE);
    click.mockRestore();
  });

  it('big export, native: fetches the link natively, writes that file and shares it', async () => {
    const out = await exportMyData({ fetchImpl: async () => linkResponse(), native: true, now: NOW });
    expect(httpGet).toHaveBeenCalledWith(expect.objectContaining({ url: LINK }));
    expect(writeFile).toHaveBeenCalledWith(expect.objectContaining({ path: FILE, data: '{"uid":"u1","big":true}' }));
    expect(share).toHaveBeenCalledTimes(1);
    expect(out).toEqual({ filename: FILE, via: 'share' });
  });

  it('big export, native: a link that has expired or fails says so', async () => {
    httpGet.mockImplementationOnce(async () => ({ status: 403, data: 'expired' }));
    await expect(exportMyData({ fetchImpl: async () => linkResponse(), native: true, now: NOW })).rejects.toMatchObject({ userMessage: "Couldn't save the file. Try again." });
    expect(share).not.toHaveBeenCalled();
  });
});
