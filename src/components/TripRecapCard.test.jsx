// @vitest-environment jsdom
// The finished trip's recap card (item 4): Share goes through lib/share.js
// with the recap text, plus the trip's /i/<id> link when one can be made
// (signed in), else just the text.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const shareLink = vi.hoisted(() => vi.fn(async () => ({ method: 'web' })));
vi.mock('../lib/share', () => ({ shareLink }));
const img = vi.hoisted(() => ({
  createShareImage: vi.fn(async () => new Blob(['png'], { type: 'image/png' })),
  storedPhoto: vi.fn((l) => (l?.images?.[0] ? { urls: [l.images[0]], credit: { author: 'Ana', license: 'CC BY 4.0' } } : null)),
}));
vi.mock('../lib/shareImage', () => img);

// jsdom has no Web Animations API: a spy stands in and records what pulsed.
const pulsed = vi.hoisted(() => []);
Element.prototype.animate = function animate() {
  pulsed.push(this);
  return { cancel() {} };
};

import TripRecapCard from './TripRecapCard';

let container;
let root;
beforeEach(() => shareLink.mockClear());
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
});

const VISITED = [{ id: 'vizcaya', name: 'Vizcaya' }, { id: 'wynwood-walls', name: 'Wynwood Walls' }];

async function render(props) {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => (root = createRoot(container)).render(<TripRecapCard regionName="Miami" visitedLandmarks={VISITED} onClose={() => {}} {...props} />));
  return [...container.querySelectorAll('button')].find((b) => /Share/.test(b.textContent));
}

describe('TripRecapCard share', () => {
  it('shares the recap with the trip link when signed in', async () => {
    const getLink = vi.fn(async () => 'https://landmarkhunters.com/i/abc123');
    const btn = await render({ getLink });
    await act(async () => btn.click());
    expect(getLink).toHaveBeenCalledTimes(1);
    const arg = shareLink.mock.calls[0][0];
    expect(arg.url).toBe('https://landmarkhunters.com/i/abc123');
    expect(arg.text).toContain('My Miami trip on Landmark Hunters: 2 landmarks visited!');
    expect(arg.text).toContain('Vizcaya, Wynwood Walls');
  });

  it('shares just the text without a link (guest, signed out)', async () => {
    const btn = await render();
    await act(async () => btn.click());
    expect(shareLink).toHaveBeenCalledTimes(1);
    expect(shareLink.mock.calls[0][0].url).toBeUndefined();
    expect(shareLink.mock.calls[0][0].text).toContain('2 landmarks visited!');
  });

  it('still shares the text when the link fails', async () => {
    const btn = await render({ getLink: vi.fn(async () => Promise.reject(new Error('offline'))) });
    await act(async () => btn.click());
    expect(shareLink.mock.calls[0][0].url).toBeUndefined();
  });

  it('shows a copied message inside the card', async () => {
    shareLink.mockImplementationOnce(async ({ toast }) => {
      toast.show('Copied. Paste it in a text, email or anywhere.', { tone: 'success' });
      return { method: 'clipboard' };
    });
    const btn = await render();
    await act(async () => btn.click());
    expect(container.textContent).toContain('Copied. Paste it in a text, email or anywhere.');
  });
});

describe('TripRecapCard share image (item 20)', () => {
  it('opens the sheet with the trip, its real stop counts and the first visited stop with a stored photo', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();
    const visited = [VISITED[1], { id: 'vizcaya', name: 'Vizcaya', images: ['https://upload.example/vizcaya.jpg'] }];
    await render({ visitedLandmarks: visited, stopCount: 5 });
    const open = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Share image');
    await act(async () => open.click());
    await act(async () => {});
    expect(img.createShareImage).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'trip', title: 'Miami', visited: 2, stops: 5, photo: { urls: ['https://upload.example/vizcaya.jpg'], credit: { author: 'Ana', license: 'CC BY 4.0' } } })
    );
    // No points figure on a trip (see TripRecapCard).
    expect(img.createShareImage.mock.calls[0][0].points).toBeUndefined();
    const sheet = document.body.querySelector('.share-image-sheet');
    expect(sheet.querySelector('.share-image-preview')).not.toBeNull();
    expect([...sheet.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Share image', 'Cancel']);
  });

  it('has no Share image button before any stop is visited', async () => {
    await render({ visitedLandmarks: [] });
    expect([...container.querySelectorAll('button')].some((b) => b.textContent === 'Share image')).toBe(false);
  });
});

describe('TripRecapCard finished-trip pulse', () => {
  it('pulses the visited count once as it opens when every stop was visited', async () => {
    pulsed.length = 0;
    await render({ stopCount: 2 });
    expect(pulsed).toHaveLength(1);
    expect(pulsed[0].textContent).toBe('2');
    await act(async () => root.render(<TripRecapCard regionName="Miami" visitedLandmarks={VISITED} stopCount={2} onClose={() => {}} />));
    expect(pulsed).toHaveLength(1);
  });

  it('stays still for a trip with stops still to go', async () => {
    pulsed.length = 0;
    await render({ stopCount: 5 });
    expect(pulsed).toHaveLength(0);
  });

  it('stays still without a stop count', async () => {
    pulsed.length = 0;
    await render({});
    expect(pulsed).toHaveLength(0);
  });
});
