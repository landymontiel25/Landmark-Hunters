// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';

const api = vi.hoisted(() => ({ postTip: vi.fn(), uploadTipPhoto: vi.fn(), discardTipPhoto: vi.fn(async () => ({ ok: true })), TIPS_CHANGED_EVENT: 'lh-tips-changed' }));
const photo = vi.hoisted(() => ({ pickPhoto: vi.fn() }));
vi.mock('../../lib/tipsApi', () => api);
vi.mock('../../lib/imageUtils', () => photo);

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import TipComposer from './TipComposer';

let container;
afterEach(() => document.body.removeChild(container));
async function mount(props = {}) {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => createRoot(container).render(<TipComposer uid="me" checkinId="me_bell" landmarkName="Liberty Bell" {...props} />));
}
const type = async (text) => {
  const ta = container.querySelector('textarea');
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  await act(async () => {
    set.call(ta, text);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const share = () => [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Share tip'));

describe('TipComposer', () => {
  it('needs 10 characters, then posts the tip with up to 3 tags', async () => {
    const onPosted = vi.fn();
    api.postTip.mockResolvedValue({ ok: true, status: 'live' });
    await mount({ onPosted });
    await type('short');
    expect(share().disabled).toBe(true);
    await type('Go early, the line wraps.');
    const chips = [...container.querySelectorAll('.chip')];
    for (const c of chips.slice(0, 4)) await act(async () => c.click());
    expect(container.querySelectorAll('.chip.selected')).toHaveLength(3);
    await act(async () => share().click());
    expect(api.postTip).toHaveBeenCalledWith({ checkinId: 'me_bell', text: 'Go early, the line wraps.', tags: ['go-early', 'quiet', 'busy'], photoURL: null });
    expect(onPosted).toHaveBeenCalledWith({ ok: true, status: 'live' });
  });
  it("shows the server's reason and discards an uploaded photo when the post is refused", async () => {
    photo.pickPhoto.mockResolvedValue(new File([new Uint8Array([1])], 'p.jpg', { type: 'image/jpeg' }));
    globalThis.URL.createObjectURL = () => 'blob:x';
    globalThis.URL.revokeObjectURL = () => {};
    api.uploadTipPhoto.mockResolvedValue('https://firebasestorage.googleapis.com/v0/b/b/o/tip_photos%2Fme%2Fp.jpg');
    api.postTip.mockRejectedValue(Object.assign(new Error('x'), { userMessage: 'That is a lot of tips in one hour. Try again later.' }));
    await mount();
    await type('Go early, the line wraps.');
    await act(async () => [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Add a photo')).click());
    await act(async () => share().click());
    expect(container.textContent).toContain('a lot of tips in one hour');
    expect(api.discardTipPhoto).toHaveBeenCalledWith('https://firebasestorage.googleapis.com/v0/b/b/o/tip_photos%2Fme%2Fp.jpg');
  });
});

describe('TipComposer keeps your words when the post fails (pre-launch, 2026-12-31)', () => {
  it('a failed post keeps the text and tags, on screen and on the phone, with Try again', async () => {
    localStorage.clear();
    api.postTip.mockReset();
    api.postTip.mockRejectedValueOnce(new Error('network'));
    await mount();
    await type('Go early, the line wraps.');
    await act(async () => container.querySelector('.chip').click());
    await act(async () => share().click());
    expect(container.querySelector('textarea').value).toBe('Go early, the line wraps.');
    expect(container.querySelectorAll('.chip.selected')).toHaveLength(1);
    const saved = JSON.parse(localStorage.getItem('lh.draft.v1.tip.me.me_bell')).v;
    expect(saved).toEqual({ text: 'Go early, the line wraps.', tags: ['go-early'] });
    // Try again sends the same tip, and a tip that's in clears the copy.
    api.postTip.mockResolvedValueOnce({ ok: true, status: 'live' });
    const retry = [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Try again'));
    await act(async () => retry.click());
    expect(api.postTip).toHaveBeenLastCalledWith({ checkinId: 'me_bell', text: 'Go early, the line wraps.', tags: ['go-early'], photoURL: null });
    await act(async () => new Promise((r) => setTimeout(r, 300)));
    expect(localStorage.getItem('lh.draft.v1.tip.me.me_bell')).toBeNull();
  });

  it('a closed composer comes back with the words typed before', async () => {
    localStorage.clear();
    await mount();
    await type('Bring water, no shade.');
    await act(async () => new Promise((r) => setTimeout(r, 300)));
    document.body.removeChild(container);
    await mount();
    expect(container.querySelector('textarea').value).toBe('Bring water, no shade.');
  });
});
