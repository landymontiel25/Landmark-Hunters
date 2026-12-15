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
