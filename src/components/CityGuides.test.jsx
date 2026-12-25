// @vitest-environment jsdom
// The trip's guide buttons (CityGuides.jsx) look and behave exactly as they
// did before they read through useCityGuides (owner, 2026-12-25): the
// snapshot was taken from the component before that change.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ download: vi.fn() }));
vi.mock('../lib/guideDownload', async (orig) => ({ ...(await orig()), downloadGuide: (...a) => h.download(...a) }));

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  h.download.mockReset();
});

async function render(regionId) {
  const { default: CityGuides } = await import('./CityGuides.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => (root = createRoot(container)).render(<CityGuides regionId={regionId} />));
  return container;
}

describe('CityGuides under a trip', () => {
  it('Park City renders the same markup as before', async () => {
    await render('park-city');
    expect(container.innerHTML).toMatchInlineSnapshot(`"<section class="city-guides" aria-label="Park City guides"><p class="city-guides-label">Park City guides</p><div class="city-guides-buttons"><button type="button" class="city-guide-btn" aria-label="Download the Park City City Guide, PDF" aria-busy="false"><svg class="city-guide-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M12 11v6m0 0-2.5-2.5M12 17l2.5-2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg><span class="city-guide-text">Download City Guide</span><span class="city-guide-kind" aria-hidden="true">PDF</span></button><button type="button" class="city-guide-btn" aria-label="Download the Park City Ski Guide, PDF" aria-busy="false"><svg class="city-guide-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M12 11v6m0 0-2.5-2.5M12 17l2.5-2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg><span class="city-guide-text">Download Ski Guide</span><span class="city-guide-kind" aria-hidden="true">PDF</span></button></div></section>"`);
  });

  it('a city without guides renders nothing', async () => {
    await render('miami');
    expect(container.innerHTML).toBe('');
  });
});
