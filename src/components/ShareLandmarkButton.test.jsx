// @vitest-environment jsdom
// A place's Share icon: its /l/<city>/<id> link when the city is known
// (from the caller or the place), else the text alone, never ".../undefined/...".
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const shareLink = vi.hoisted(() => vi.fn(async () => ({ method: 'web' })));
vi.mock('../lib/share', () => ({ shareLink }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => null }));

import ShareLandmarkButton from './ShareLandmarkButton';

let container;
let root;
beforeEach(() => shareLink.mockClear());
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
});

async function tap(props) {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => (root = createRoot(container)).render(<ShareLandmarkButton {...props} />));
  await act(async () => container.querySelector('button').click());
  return shareLink.mock.calls[0][0];
}

describe('ShareLandmarkButton', () => {
  it('shares the /l/ link', async () => {
    const arg = await tap({ landmark: { id: 'vizcaya', name: 'Vizcaya' }, regionId: 'miami' });
    expect(arg.url).toBe('https://landmarkhunters.com/l/miami/vizcaya');
    expect(arg.title).toBe('Vizcaya');
  });

  it("takes the city from the place when the caller's is missing", async () => {
    const arg = await tap({ landmark: { id: 'vizcaya', name: 'Vizcaya', region: 'miami' }, regionId: undefined });
    expect(arg.url).toBe('https://landmarkhunters.com/l/miami/vizcaya');
  });

  it('shares the text alone when no city can be found', async () => {
    const arg = await tap({ landmark: { id: 'custom-1-nowhere', name: 'My Spot' }, regionId: undefined });
    expect(arg.url).toBeUndefined();
    expect(arg.text).toContain('My Spot');
    expect(JSON.stringify(arg)).not.toContain('undefined');
  });
});
