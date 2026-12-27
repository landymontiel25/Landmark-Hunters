// @vitest-environment jsdom
// The Test tab's PDF DROPPER (owner, 2026-12-25): nothing uploads that
// isn't a PDF under 25 MB, an upload can be retried, an unsure city keeps
// Publish off until one is picked, a duplicate needs "Publish anyway", and
// Replace and Remove sit behind a confirm step. The upload and the server
// routes are faked.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ live: [], posts: [], answers: {}, uploads: [], deleted: [] }));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'dad', email: 'dad@example.com' } }) }));
vi.mock('../lib/liveCityGuides', () => ({ useLiveCityGuides: () => h.live }));
vi.mock('../lib/guideDropper', async (orig) => ({
  ...(await orig()),
  startGuideUpload: (file, uid, on) => {
    let settle;
    const done = new Promise((resolve, reject) => (settle = { resolve, reject }));
    const ctl = { path: `guide_uploads/${uid}/up${h.uploads.length}.pdf`, done, on, settle, cancel: vi.fn(() => settle.reject({ code: 'canceled' })), retry: vi.fn(() => true) };
    h.uploads.push(ctl);
    return ctl;
  },
  postGuide: async (route, payload) => {
    h.posts.push([route, payload]);
    const a = h.answers[route];
    return typeof a === 'function' ? a(payload) : a;
  },
  deleteUpload: async (p) => h.deleted.push(p),
  refreshToken: async () => {},
}));
vi.mock('../lib/firebase', () => ({ auth: null, storage: {}, db: null }));

const { default: PdfDropper } = await import('./PdfDropper.jsx');

let container;
let root;
beforeEach(() => {
  h.live = [];
  h.posts = [];
  h.uploads = [];
  h.deleted = [];
  h.answers = {
    'guide-analyze': { ok: true, status: 200, body: { cityId: 'miami', cityConfidence: 0.95, cityReason: 'The cover says Miami.', title: 'Miami City Guide', type: 'city', pageCount: 12, sizeBytes: 3.4 * 1024 * 1024, duplicates: [] } },
    'guide-publish': (p) => ({ ok: true, status: 200, body: { guideId: 'g_new', cityId: p.cityId, title: p.title, type: p.type } }),
    'guide-remove': { ok: true, status: 200, body: { status: 'retired' } },
  };
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
});

async function render() {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => (root = createRoot(container)).render(<PdfDropper />));
  return container;
}
const $ = (sel) => container.querySelector(sel);
const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent === text);
const click = (el) => act(async () => el.click());
const flush = () => act(async () => new Promise((r) => setTimeout(r, 0)));

async function choose(file) {
  const input = $('input[type="file"]');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
  await flush();
}
const pdf = (name = 'Miami.pdf') => new File(['%PDF-1.4 x'], name, { type: 'application/pdf' });
const select = async (el, value) => {
  await act(async () => {
    el.value = value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
};
async function toPreview() {
  await choose(pdf());
  await act(async () => h.uploads[0].settle.resolve(h.uploads[0].path));
  await flush();
}

describe('PdfDropper', () => {
  it('shows its all-caps title, the limit in plain words and a PDF-only picker', async () => {
    await render();
    expect($('h1').textContent).toBe('PDF DROPPER');
    expect(container.textContent).toContain('PDF only, up to 25 MB');
    expect(button('Choose a PDF')).toBeTruthy();
    expect($('input[type="file"]').getAttribute('accept')).toBe('application/pdf');
  });

  it('a file that is not a PDF gets a plain message and nothing is uploaded', async () => {
    await render();
    await choose(new File(['hello'], 'notes.txt', { type: 'text/plain' }));
    expect($('[role="alert"]').textContent).toMatch(/isn't a PDF/);
    expect(h.uploads).toHaveLength(0);
  });

  it('uploads with a progress bar, Mapr reads it, and Publish sends what the person confirmed', async () => {
    await render();
    await choose(pdf());
    expect(h.uploads).toHaveLength(1);
    await act(async () => h.uploads[0].on.progress(0.4));
    expect($('[role="progressbar"]').getAttribute('aria-valuenow')).toBe('40');
    expect(button('Cancel')).toBeTruthy();
    await act(async () => h.uploads[0].settle.resolve(h.uploads[0].path));
    await flush();
    expect(h.posts[0]).toEqual(['guide-analyze', { uploadPath: 'guide_uploads/dad/up0.pdf' }]);
    expect($('select').value).toBe('miami');
    expect(container.textContent).toContain('12 pages · 3.4 MB');
    expect(button('Publish').disabled).toBe(false);
    await click(button('Publish'));
    await flush();
    expect(h.posts[1]).toEqual(['guide-publish', { uploadPath: 'guide_uploads/dad/up0.pdf', cityId: 'miami', title: 'Miami City Guide', type: 'city' }]);
    expect(container.textContent).toContain('Published Miami City Guide under Miami.');
  });

  it('an unsure city: empty, with Mapr\'s question, and Publish waits until a city is picked', async () => {
    h.answers['guide-analyze'].body = { ...h.answers['guide-analyze'].body, cityId: null, question: 'Which city is this guide for?' };
    await render();
    await toPreview();
    expect($('select').value).toBe('');
    expect(container.textContent).toContain('Which city is this guide for?');
    expect(button('Publish').disabled).toBe(true);
    await select($('select'), 'madrid');
    expect(button('Publish').disabled).toBe(false);
  });

  it('Global/World is a publish choice, and a guide published there says so', async () => {
    await render();
    await toPreview();
    expect([...$('select').options].map((o) => o.textContent)).toContain('Global/World');
    await select($('select'), 'global-world');
    await click(button('Publish'));
    await flush();
    expect(h.posts[1][1]).toMatchObject({ cityId: 'global-world' });
    expect(container.textContent).toContain('Published Miami City Guide under Global/World.');
  });

  it('a duplicate shows a warning and the only way on is an explicit Publish anyway', async () => {
    h.answers['guide-analyze'].body = { ...h.answers['guide-analyze'].body, duplicates: [{ guideId: 'g_old', cityId: 'miami', title: 'Miami City Guide', reason: 'same-title' }] };
    await render();
    await toPreview();
    expect(container.textContent).toContain('A live guide looks the same');
    expect(button('Publish')).toBeUndefined();
    await click(button('Publish anyway'));
    await flush();
    expect(h.posts[1][1]).toMatchObject({ confirmDuplicate: true });
  });

  it('Discard deletes the upload and publishes nothing', async () => {
    await render();
    await toPreview();
    await click(button('Discard'));
    expect(h.deleted).toEqual(['guide_uploads/dad/up0.pdf']);
    expect(h.posts.map((p) => p[0])).toEqual(['guide-analyze']);
    expect(button('Choose a PDF')).toBeTruthy();
  });

  it('a stalled upload says so with Retry, which resumes it; a failed one starts again', async () => {
    await render();
    await choose(pdf());
    await act(async () => h.uploads[0].on.stalled());
    expect($('[role="alert"]').textContent).toMatch(/stopped moving/);
    await click(button('Retry'));
    expect(h.uploads[0].retry).toHaveBeenCalled();
    await act(async () => h.uploads[0].settle.reject({ code: 'storage/retry-limit-exceeded' }));
    await flush();
    expect($('[role="alert"]').textContent).toMatch(/didn't finish/);
    await click(button('Retry'));
    expect(h.uploads).toHaveLength(2);
  });

  it('Cancel stops the upload and says nothing was saved', async () => {
    await render();
    await choose(pdf());
    await click(button('Cancel'));
    await flush();
    expect(h.uploads[0].cancel).toHaveBeenCalled();
    expect(container.textContent).toContain('Upload canceled. Nothing was saved.');
  });

  it('live guides by city; Remove asks first, then retires it', async () => {
    h.live = [
      { guideId: 'g_madrid', cityId: 'madrid', title: 'Madrid Walks', type: 'city', pageCount: 8, sizeBytes: 1024 * 1024 },
      { guideId: 'g_mia', cityId: 'miami', title: 'Miami City Guide', type: 'city', pageCount: 12, sizeBytes: 0 },
    ];
    await render();
    expect([...container.querySelectorAll('.pdfd-city-name')].map((n) => n.textContent)).toEqual(['Madrid', 'Miami']);
    await click(container.querySelectorAll('.pdfd-item')[0].querySelector('button:last-child'));
    expect(container.textContent).toContain('Remove Madrid Walks? It leaves Guides now and Mapr within minutes.');
    expect(h.posts).toEqual([]);
    await click(button('Remove'));
    await flush();
    expect(h.posts).toEqual([['guide-remove', { guideId: 'g_madrid' }]]);
  });

  it('Replace asks first, prefills the city and title, and publishes with replaceGuideId', async () => {
    h.live = [{ guideId: 'g_mia', cityId: 'miami', title: 'Miami Guide 2026', type: 'city' }];
    await render();
    await click(button('Replace'));
    const picker = vi.spyOn($('input[type="file"]'), 'click').mockImplementation(() => {});
    await click(button('Choose the new PDF'));
    expect(picker).toHaveBeenCalled();
    expect(container.textContent).toContain('Replacing Miami Guide 2026');
    h.answers['guide-analyze'].body = { ...h.answers['guide-analyze'].body, cityId: 'madrid', title: 'Something else' };
    await toPreview();
    expect($('select').value).toBe('miami');
    expect($('input:not([type])').value).toBe('Miami Guide 2026');
    await click(button('Publish'));
    await flush();
    expect(h.posts[1][1]).toMatchObject({ cityId: 'miami', replaceGuideId: 'g_mia' });
  });
});
