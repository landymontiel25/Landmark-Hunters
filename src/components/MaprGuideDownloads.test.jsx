// @vitest-environment jsdom
// The city guide download buttons (MaprGuideDownloads.jsx) and how a guide
// is downloaded (src/lib/guideDownload.js): the share sheet on the iPhone,
// an <a download> on the web, and a message when it fails.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ download: vi.fn() }));
vi.mock('../lib/guideDownload', async (orig) => ({ ...(await orig()), downloadGuide: (...a) => h.download(...a) }));

const { default: MaprGuideDownloads } = await import('./MaprGuideDownloads.jsx');
const { downloadGuide, guideFileName, guidePath, markGuideShown, openUrl, readGuidesShown, splitGuideLine } = await vi.importActual('../lib/guideDownload');

const CITY = { title: 'City Guide', url: 'https://landmarkhunters.com/guides/Park-City-Winter-2026-27-City-Guide.pdf' };
const SKI = { title: 'Ski Guide', url: 'https://landmarkhunters.com/guides/Park-City-Canyons-2026-Ski-Guide.pdf' };
const guide = { city: 'park-city', items: [CITY, SKI] };

let container;
let root;
beforeEach(() => {
  h.download.mockReset();
  localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const render = (props) => act(async () => root.render(<MaprGuideDownloads {...props} />));
const btns = () => [...container.querySelectorAll('.mapr-guide-btn')];
const tap = (b) => act(async () => b.dispatchEvent(new MouseEvent('click', { bubbles: true })));

describe('MaprGuideDownloads', () => {
  it('one labeled button per PDF', async () => {
    await render({ guide });
    expect(btns().map((b) => b.textContent.trim())).toEqual(['City Guide', 'Ski Guide']);
    expect(btns().map((b) => b.getAttribute('aria-label'))).toEqual(['Download the Park City City Guide, PDF', 'Download the Park City Ski Guide, PDF']);
    expect(btns().every((b) => b.type === 'button')).toBe(true);
    expect(container.querySelector('[role="group"]').getAttribute('aria-label')).toBe('Park City guides');
  });

  it('nothing without guides', async () => {
    await render({ guide: null });
    expect(container.innerHTML).toBe('');
    await render({ guide: { city: 'park-city', items: [] } });
    expect(container.innerHTML).toBe('');
  });

  it('downloads the tapped guide', async () => {
    h.download.mockResolvedValue({ method: 'web' });
    await render({ guide });
    await tap(btns()[1]);
    expect(h.download).toHaveBeenCalledWith(SKI);
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('while a guide downloads its icon swaps to a still progress ring; no "Download" or "Downloading" text shows', async () => {
    let finish;
    h.download.mockImplementation(() => new Promise((r) => (finish = r)));
    await render({ guide });
    await tap(btns()[0]);
    const b = btns()[0];
    expect(b.getAttribute('aria-busy')).toBe('true');
    expect(b.querySelector('.icon-swap').getAttribute('data-state')).toBe('busy');
    expect(b.querySelector('.icon-swap-item[data-active="true"] .mapr-guide-busy')).not.toBeNull();
    expect(btns().map((x) => x.textContent.trim())).toEqual(['City Guide', 'Ski Guide']);
    expect(container.textContent).not.toMatch(/download/i);
    await act(async () => finish());
    expect(b.querySelector('.icon-swap').getAttribute('data-state')).toBe('idle');
    expect(b.getAttribute('aria-busy')).toBe('false');
  });

  it('says so when a download fails, never silently', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    h.download.mockRejectedValue(new Error('guide 404'));
    await render({ guide });
    await tap(btns()[0]);
    expect(container.querySelector('[role="alert"]').textContent).toBe("Couldn't download the City Guide. Check your connection and try again.");
    expect(btns().every((b) => !b.disabled)).toBe(true);
  });
});

const pdfResponse = (type = 'application/pdf') => ({ ok: true, status: 200, headers: { get: () => type }, blob: async () => new Blob(['%PDF-1.7'], { type }) });

describe('downloadGuide', () => {
  it('reads this origin\'s copy and names the file after the PDF', () => {
    expect(guidePath(CITY.url)).toBe('/guides/Park-City-Winter-2026-27-City-Guide.pdf');
    expect(guideFileName(SKI.url)).toBe('Park-City-Canyons-2026-Ski-Guide.pdf');
  });

  it('web: fetches the PDF and downloads it with an <a download>', async () => {
    const fetchImpl = vi.fn(async () => pdfResponse());
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    let clicked = null;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      clicked = { href: this.getAttribute('href'), download: this.download };
    });
    expect(await downloadGuide(CITY, { native: false, fetchImpl })).toEqual({ method: 'web' });
    expect(fetchImpl).toHaveBeenCalledWith('/guides/Park-City-Winter-2026-27-City-Guide.pdf');
    expect(clicked).toEqual({ href: 'blob:x', download: 'Park-City-Winter-2026-27-City-Guide.pdf' });
    click.mockRestore();
  });

  it('web: a missing file or a page that is not a PDF throws', async () => {
    await expect(downloadGuide(CITY, { native: false, fetchImpl: async () => ({ ok: false, status: 404, headers: { get: () => '' } }) })).rejects.toThrow('guide 404');
    await expect(downloadGuide(CITY, { native: false, fetchImpl: async () => pdfResponse('text/html') })).rejects.toThrow(/text\/html/);
  });

  it('iPhone: writes the PDF to the cache, opens the share sheet, then removes the copy', async () => {
    const calls = [];
    const plugins = async () => ({
      Directory: { Cache: 'CACHE' },
      Filesystem: {
        writeFile: async (o) => (calls.push(['write', o.path, o.directory, typeof o.data]), { uri: 'file:///cache/x.pdf' }),
        deleteFile: async (o) => calls.push(['delete', o.path]),
      },
      Share: { share: async (o) => calls.push(['share', o.files, o.title]) },
    });
    expect(await downloadGuide(SKI, { native: true, fetchImpl: async () => pdfResponse(), plugins })).toEqual({ method: 'native' });
    expect(calls).toEqual([
      ['write', 'Park-City-Canyons-2026-Ski-Guide.pdf', 'CACHE', 'string'],
      ['share', ['file:///cache/x.pdf'], 'Ski Guide'],
      ['delete', 'Park-City-Canyons-2026-Ski-Guide.pdf'],
    ]);
  });

  it('iPhone: falls back to a native GET of the full URL; closing the sheet is not an error; a failure throws', async () => {
    const http = { get: vi.fn(async () => ({ status: 200, data: 'JVBERi0=' })) };
    const share = vi.fn(async () => {
      throw new Error('Share canceled');
    });
    const plugins = async () => ({ Directory: { Cache: 'CACHE' }, Filesystem: { writeFile: async () => ({ uri: 'file:///x' }), deleteFile: async () => {} }, Share: { share } });
    expect(await downloadGuide(SKI, { native: true, fetchImpl: async () => { throw new Error('offline'); }, plugins, http })).toEqual({ method: 'native', cancelled: true });
    expect(http.get).toHaveBeenCalledWith({ url: SKI.url, responseType: 'blob' });
    const failing = { get: async () => ({ status: 500, data: '' }) };
    await expect(downloadGuide(SKI, { native: true, fetchImpl: async () => { throw new Error('offline'); }, plugins, http: failing })).rejects.toThrow('guide 500');
  });

  // A guide published from the PDF DROPPER (owner, 2026-12-25) lives at an
  // absolute Firebase Storage URL.
  const PUBLISHED = { title: 'Miami City Guide', url: 'https://firebasestorage.googleapis.com/v0/b/b/o/guides%2Fmiami%2Fg_1.pdf?alt=media', fileName: 'Miami-City-Guide.pdf' };
  it('published guide: saves under its own name, never the encoded path or the query', () => {
    expect(guideFileName(PUBLISHED.url)).toBe('g_1.pdf');
    expect(guidePath(PUBLISHED.url)).toBe(PUBLISHED.url);
  });

  it('published guide, web: fetched and saved by its name; a refused cross-origin fetch opens the URL; a 404 still throws', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:y');
    URL.revokeObjectURL = vi.fn();
    let clicked = null;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      clicked = { href: this.getAttribute('href'), download: this.download };
    });
    expect(await downloadGuide(PUBLISHED, { native: false, fetchImpl: async () => pdfResponse() })).toEqual({ method: 'web' });
    expect(clicked).toEqual({ href: 'blob:y', download: 'Miami-City-Guide.pdf' });
    const open = vi.fn(() => true);
    expect(await downloadGuide(PUBLISHED, { native: false, fetchImpl: async () => { throw new TypeError('Failed to fetch'); }, open })).toEqual({ method: 'web', opened: true });
    expect(open).toHaveBeenCalledWith(PUBLISHED.url);
    await expect(downloadGuide(PUBLISHED, { native: false, fetchImpl: async () => ({ ok: false, status: 404, headers: { get: () => '' } }), open })).rejects.toThrow('guide 404');
    await expect(downloadGuide(CITY, { native: false, fetchImpl: async () => { throw new TypeError('Failed to fetch'); }, open })).rejects.toThrow('Failed to fetch');
    expect(open).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it('published guide, web: a 401 or 403 from Storage (App Check) opens the URL in this tab; a same-origin static guide never falls back', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:z');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const open = vi.fn(() => true);
    const refused = (status) => async () => ({ ok: false, status, headers: { get: () => 'application/json' } });
    const TOKENED = { ...PUBLISHED, url: `${PUBLISHED.url}&token=abc-123` };
    expect(await downloadGuide(TOKENED, { native: false, fetchImpl: refused(401), open })).toEqual({ method: 'web', opened: true });
    expect(open).toHaveBeenLastCalledWith(TOKENED.url);
    expect(await downloadGuide(PUBLISHED, { native: false, fetchImpl: refused(403), open })).toEqual({ method: 'web', opened: true });
    await expect(downloadGuide(PUBLISHED, { native: false, fetchImpl: refused(401), open: () => false })).rejects.toThrow('could not be opened');
    // Static guides are same-origin: still the blob path, and a 401 is a failure.
    const fetchImpl = vi.fn(async () => pdfResponse());
    expect(await downloadGuide(CITY, { native: false, fetchImpl, open })).toEqual({ method: 'web' });
    expect(fetchImpl).toHaveBeenCalledWith('/guides/Park-City-Winter-2026-27-City-Guide.pdf');
    await expect(downloadGuide(CITY, { native: false, fetchImpl: refused(401), open })).rejects.toThrow('guide 401');
    expect(open).toHaveBeenCalledTimes(2);
    click.mockRestore();
  });

  it('published guide, iPhone: a 401 in the WebView hands the native GET the stored URL with its token', async () => {
    const http = { get: vi.fn(async () => ({ status: 200, data: 'JVBERi0=' })) };
    const plugins = async () => ({ Directory: { Cache: 'CACHE' }, Filesystem: { writeFile: async () => ({ uri: 'file:///x' }), deleteFile: async () => {} }, Share: { share: async () => {} } });
    const TOKENED = { ...PUBLISHED, url: `${PUBLISHED.url}&token=abc-123` };
    const fetchImpl = async () => ({ ok: false, status: 401, headers: { get: () => '' } });
    expect(await downloadGuide(TOKENED, { native: true, fetchImpl, plugins, http })).toEqual({ method: 'native' });
    expect(http.get).toHaveBeenCalledWith({ url: TOKENED.url, responseType: 'blob' });
  });

  it('published guide, web fallback: this tab goes to the URL (no new tab Safari would block); nothing opened is a failure, not a success', async () => {
    const refused = async () => {
      throw new TypeError('Load failed');
    };
    await expect(downloadGuide(PUBLISHED, { native: false, fetchImpl: refused, open: () => false })).rejects.toThrow('could not be opened');
    const assign = vi.fn();
    expect(openUrl(PUBLISHED.url, { win: { location: { assign } } })).toBe(true);
    expect(assign).toHaveBeenCalledWith(PUBLISHED.url);
    expect(openUrl(PUBLISHED.url, { win: null })).toBe(false);
    expect(openUrl(PUBLISHED.url, { win: { location: { assign: () => { throw new Error('blocked'); } } } })).toBe(false);
    const anchors = vi.spyOn(document, 'createElement');
    await downloadGuide(PUBLISHED, { native: false, fetchImpl: refused, open: (u) => openUrl(u, { win: { location: { assign } } }) });
    expect(anchors.mock.calls.filter(([t]) => t === 'a')).toEqual([]);
    anchors.mockRestore();
  });

  it('published guide, iPhone: the WebView fetch is refused, the native GET takes the full URL, saved by its name', async () => {
    const http = { get: vi.fn(async () => ({ status: 200, data: 'JVBERi0=' })) };
    const writes = [];
    const plugins = async () => ({ Directory: { Cache: 'CACHE' }, Filesystem: { writeFile: async (o) => (writes.push(o.path), { uri: 'file:///x' }), deleteFile: async () => {} }, Share: { share: async () => {} } });
    expect(await downloadGuide(PUBLISHED, { native: true, fetchImpl: async () => { throw new TypeError('Load failed'); }, plugins, http })).toEqual({ method: 'native' });
    expect(http.get).toHaveBeenCalledWith({ url: PUBLISHED.url, responseType: 'blob' });
    expect(writes).toEqual(['Miami-City-Guide.pdf']);
  });

  it('remembers the cities offered on this device, and splits the line off the answer', () => {
    expect(readGuidesShown()).toEqual([]);
    markGuideShown('park-city');
    markGuideShown('park-city');
    expect(readGuidesShown()).toEqual(['park-city']);
    expect(splitGuideLine('Answer.\n\nThe line.')).toEqual(['Answer.', 'The line.']);
    expect(splitGuideLine('Answer only.')).toEqual(['Answer only.', null]);
  });
});
