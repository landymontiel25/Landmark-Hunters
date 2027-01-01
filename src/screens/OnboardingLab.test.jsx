// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
afterEach(() => {
  container?.remove();
  vi.resetModules();
});

// The Test tab opens on Rating slider; `tab: 'malls'` switches to Malls first.
async function renderAs(email, { tab = null, allowed = true } = {}) {
  // The real /test route: the lab inside TestTabGuard, with the server's
  // answer (useTestAccess) as given (owner, 2026-12-25).
  vi.doMock('../lib/useTestAccess', () => ({ default: () => ({ checking: false, allowed }) }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ({ myReviews: {} }) }));
  vi.doMock('../lib/TripContext', () => ({ useTrip: () => ({ trip: { savedInterests: [] } }) }));
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: email ? { uid: 'u', email } : null }) }));
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null, loading: false }) }));
  // The Landmarks tab has its own tests (LandmarkSelection.cards.test.jsx).
  vi.doMock('./LandmarkSelection', () => ({ default: ({ forMeLab }) => <p className="landmarks-stub">{forMeLab ? 'for me' : 'landmarks'}</p> }));
  vi.doMock('../components/PdfDropper', () => ({ default: () => <section className="pdfd-stub">PDF DROPPER</section> }));
  vi.doMock('../components/MaprHealthCard', () => ({ default: () => <section className="mhc-stub">Mapr provider</section> }));
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: () => '' }));
  const { default: OnboardingLab } = await import('./OnboardingLab.jsx');
  const { default: TestTabGuard } = await import('../components/TestTabGuard.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/test']}>
        <Routes>
          <Route path="/test" element={<TestTabGuard><OnboardingLab /></TestTabGuard>} />
          <Route path="/" element={<p>home</p>} />
        </Routes>
      </MemoryRouter>
    );
  });
  const bubble = tab && [...container.querySelectorAll('.lab-tabs [role="tab"]')].find((t) => t.textContent === { malls: 'Malls', pdf: 'PDF DROPPER', mapr: 'Mapr provider', animation: 'Animation' }[tab]);
  if (bubble) await act(async () => bubble.click());
  return container;
}

const click = (el) => act(async () => el.click());

describe('OnboardingLab', () => {
  it('opens on the Rating slider bubble, with Malls next to it', async () => {
    const el = await renderAs('landymontiel25@gmail.com', { tab: null });
    const tabs = [...el.querySelectorAll('.lab-tabs [role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(['Rating slider', 'Malls', 'Official Onboarding', 'Hometown Transition', 'Explorer Profile', 'Planner launch', 'Ranks', 'PDF DROPPER', 'Mapr provider', 'Animation', 'Crash reporting']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(el.querySelector('.rate-slider')).toBeTruthy();
  });

  it('PDF DROPPER is its own bubble, rendered only inside the guarded Test tab (owner, 2026-12-25)', async () => {
    const el = await renderAs('landymontiel25@gmail.com', { tab: 'pdf' });
    expect(el.querySelector('.pdfd-stub')).toBeTruthy();
    container.remove();
    vi.resetModules();
    const out = await renderAs('someone@example.com', { tab: 'pdf', allowed: false });
    expect(out.querySelector('.pdfd-stub')).toBeNull();
    expect(out.textContent).toBe('home');
  });

  it('Mapr provider is its own bubble, only inside the guarded Test tab (owner, 2026-12-29)', async () => {
    const el = await renderAs('landymontiel25@gmail.com', { tab: 'mapr' });
    expect(el.querySelector('.mhc-stub')).toBeTruthy();
    container.remove();
    vi.resetModules();
    const out = await renderAs('someone@example.com', { tab: 'mapr', allowed: false });
    expect(out.querySelector('.mhc-stub')).toBeNull();
    expect(out.textContent).toBe('home');
  });

  // The launch intro's exit and fade ending (jsdom runs no CSS animations).
  const endLaunchIntro = async () => {
    const fire = (target, animationName) => {
      const e = new Event('animationend', { bubbles: true });
      Object.defineProperty(e, 'animationName', { value: animationName });
      target.dispatchEvent(e);
    };
    const cover = document.querySelector('[data-testid="launch-intro"]');
    await act(async () => {
      fire(cover.querySelector('.li-exit-up'), 'li-shoot-up');
      fire(cover.querySelector('.li-exit-down'), 'li-shoot-down');
    });
    await act(async () => fire(cover, 'li-out'));
  };

  it('Animation plays the app open animation full screen, with a Replay (owner, 2026-12-30)', async () => {
    const el = await renderAs('landymontiel25@gmail.com', { tab: 'animation' });
    const btn = (text) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(text));
    expect(document.querySelector('[data-testid="launch-intro"]')).toBeNull();
    expect(btn('Replay')).toBeUndefined();
    await click(btn('Play app open animation'));
    // The same component as on app open, on <body> over the whole screen.
    const intro = document.querySelector('[data-testid="launch-intro"]');
    expect(intro).toBeTruthy();
    expect(intro.parentElement).toBe(document.body);
    expect(intro.getAttribute('aria-label')).toBe('Landmark Hunters');
    expect(intro.querySelector('img.li-mark').getAttribute('src')).toBe('/logo.png');
    expect(intro.querySelector('.li-name').textContent).toBe('Landmark Hunters');
    // A tap skips it (the fast exit, then the cover fade); once it fades
    // out it's gone, and Replay plays it again. jsdom runs no CSS, so the
    // animations' ends are fired here.
    await act(async () => intro.click());
    await endLaunchIntro();
    expect(document.querySelector('[data-testid="launch-intro"]')).toBeNull();
    await click(btn('Replay'));
    expect(document.querySelector('[data-testid="launch-intro"]')).toBeTruthy();
    await act(async () => document.querySelector('[data-testid="launch-intro"]').click());
    await endLaunchIntro();
    expect(document.querySelector('[data-testid="launch-intro"]')).toBeNull();
  });

  it("the removed sub-tabs (UI, New UI and the Planner, Game and Itinerary tutorials) can't be picked", async () => {
    const el = await renderAs('landymontiel25@gmail.com', { tab: null });
    const removed = ['UI', 'New UI', 'Planner tutorial', 'Game tutorial', 'Itinerary tutorial'];
    const names = () => [...el.querySelectorAll('.lab-tabs [role="tab"]')].map((t) => t.textContent);
    expect(names().filter((n) => removed.includes(n))).toEqual([]);
    // No bubble, whichever test is open, leads to one of them.
    for (const name of ['Malls', 'Planner launch', 'Rating slider']) {
      await click([...el.querySelectorAll('.lab-tabs [role="tab"]')].find((t) => t.textContent === name));
      expect(names().filter((n) => removed.includes(n))).toEqual([]);
      expect([...el.querySelectorAll('.lab-tabs [aria-selected="true"]')].map((t) => t.textContent)).toEqual([name]);
      expect(el.querySelector('.uil-frame, .nui-tabbar')).toBeNull();
      for (const gone of ['Planner tutorial test', 'Game tutorial test', 'Itinerary tutorial test']) expect(el.textContent).not.toContain(gone);
    }
  });

  it('the Rating slider bubble shows the slider', async () => {
    const el = await renderAs('landymontiel25@gmail.com', { tab: null });
    await click([...el.querySelectorAll('.lab-tabs [role="tab"]')].find((t) => t.textContent === 'Rating slider'));
    expect(el.querySelector('.rate-slider')).toBeTruthy();
  });

  it('the Malls bubble shows the mall map', async () => {
    const el = await renderAs('landymontiel25@gmail.com', { tab: 'malls' });
    expect(el.querySelector('.mall-lab-map .leaflet-container')).toBeTruthy();
  });

  it('mall check-in: the real check-in sheet, plus a store dropdown; check in again for more stores', async () => {
    vi.resetModules();
    const { MallCheckIn } = await import('./MallLab.jsx');
    const { storesOfPlace, applyStoreVote, makeStoreRating, VOTE_OF_TIER } = await import('../lib/malls.js');
    const mall = { key: 'miami/dolphin-mall', id: 'dolphin-mall', regionId: 'miami', name: 'Dolphin Mall', categories: ['local-life'], topic: 'mall' };
    const stores = storesOfPlace('miami', 'dolphin-mall');
    expect(stores.length).toBeGreaterThan(5);
    let ratings = [];
    const onPost = ({ storeRatings }) => {
      let taste = { scores: {}, at: {}, counts: {} };
      const saved = storeRatings.map(({ store, rating }) => {
        taste = applyStoreVote(taste, store, VOTE_OF_TIER[rating.tier]);
        return makeStoreRating({ userId: 'u', store, vote: VOTE_OF_TIER[rating.tier], tier: rating.tier });
      });
      ratings = [...ratings, ...saved];
      return { saved, before: {}, after: taste.scores, nextRatings: ratings };
    };
    const sheet = () => (
      <MemoryRouter>
        <MallCheckIn mall={mall} stores={stores} ratings={ratings} places={stores} onPost={onPost} onClose={() => {}} />
      </MemoryRouter>
    );
    container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(sheet()));
    const btn = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(text));
    expect(document.body.textContent).toContain('Check in to Dolphin Mall?');
    expect(btn('Post').disabled).toBe(true);
    await act(async () => btn('I loved it').click());
    expect(btn('Post').disabled).toBe(false);
    // The store dropdown: pick two.
    await act(async () => btn('Pick the stores you went into').click());
    const options = [...document.querySelectorAll('.mall-store-option')];
    await act(async () => options[0].click());
    await act(async () => options[1].click());
    await act(async () => [...document.querySelectorAll('.mall-store-picker-panel button')].find((b) => b.textContent === 'Done').click());
    const blocks = [...document.querySelectorAll('.mall-store-rating')];
    expect(blocks).toHaveLength(2);
    expect(btn('Post').disabled).toBe(true); // each picked store needs its rating
    const tierIn = (block, text) => [...block.querySelectorAll('button')].find((b) => b.textContent.includes(text));
    await act(async () => tierIn(blocks[0], 'I loved it').click());
    await act(async () => tierIn(blocks[1], 'Not for me').click());
    await act(async () => btn('Post').click());
    expect(document.body.textContent).toContain('Checked in!');
    expect(document.body.textContent).toContain('What Mapr learned');
    expect(ratings).toHaveLength(2);
    // Later: a new check-in at the same mall marks the stores rated before.
    await act(async () => root.render(<div />));
    await act(async () => root.render(sheet()));
    await act(async () => btn('Pick the stores you went into').click());
    expect([...document.querySelectorAll('.mall-store-option')].filter((o) => o.textContent.includes('rated before'))).toHaveLength(2);
  });

  it('runs the six mall checks on Palm Grove Plaza', async () => {
    const el = await renderAs('landymontiel25@gmail.com', { tab: 'malls' });
    const btn = (text) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(text));
    await act(async () => btn('Run checks').click());
    expect(el.querySelectorAll('.mall-lab-checks li.pass').length).toBe(6);
  });

  it('sends an account the server refuses away', async () => {
    const el = await renderAs('someone@example.com', { allowed: false });
    expect(el.textContent).toContain('home');
    expect(el.querySelector('.lab-tabs')).toBeNull();
  });

  it('opens the lab for a listed account that is not the owner (TEST_TAB_EMAILS)', async () => {
    const el = await renderAs('family@example.com', { allowed: true });
    expect(el.textContent).not.toContain('home');
    expect(el.querySelector('.lab-tabs')).toBeTruthy();
    expect(el.querySelector('.rate-slider')).toBeTruthy();
  });

  it('progressTier goes red, yellow, green, then done', async () => {
    const { progressTier } = await import('./OnboardingLab.jsx');
    expect(progressTier(0, 40)).toBe('red');
    expect(progressTier(13, 40)).toBe('red');
    expect(progressTier(14, 40)).toBe('yellow');
    expect(progressTier(26, 40)).toBe('yellow');
    expect(progressTier(27, 40)).toBe('green');
    expect(progressTier(39, 40)).toBe('green');
    expect(progressTier(40, 40)).toBe('done');
  });
});
