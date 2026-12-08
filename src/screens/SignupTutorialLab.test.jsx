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

// "Your tabs" (TutorialTabs), the tour the live onboarding uses. These
// moved here from the Test tab's Planner tutorial when it was removed
// (2026-12-07).
async function renderTabs({ tabScreens = {} } = {}) {
  // The real tab screens are too heavy for these tests; a stand-in (or none,
  // which shows the tab's icon and name) takes their place.
  vi.doMock('./tutorialTabScreens', () => ({ TAB_SCREENS: tabScreens }));
  const { TutorialTabs } = await import('./SignupTutorialLab.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/test']}>
        <Routes>
          <Route path="/test" element={<TutorialTabs onDone={() => {}} />} />
          <Route path="/" element={<p>home</p>} />
        </Routes>
      </MemoryRouter>
    );
  });
  return container;
}

const click = (el) => act(async () => el.click());

describe('TutorialTabs', () => {
  it('shows the real tab screen, at its own path, without letting you tap it', async () => {
    const { useLocation } = await import('react-router-dom');
    function FakeItinerary() {
      return <p className="fake-screen">screen at {useLocation().pathname}</p>;
    }
    const el = await renderTabs({ tabScreens: { '/itinerary': FakeItinerary } });
    expect(el.querySelector('.fake-screen')).toBeNull();
    await click([...el.querySelectorAll('.tut-nav-item')].find((b) => b.textContent.includes('Itinerary')));
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(el.querySelector('.tut-screen .fake-screen').textContent).toBe('screen at /itinerary');
    expect(el.querySelector('.tut-screen').hasAttribute('inert')).toBe(true);
  });

  it('the Map stop can be used (tap a pin), and nothing in it leaves the tutorial', async () => {
    const { useNavigate } = await import('react-router-dom');
    function FakeMap() {
      const navigate = useNavigate();
      return (
        <div className="fake-map">
          <button type="button" className="fake-pin" onClick={() => navigate('/landmarks/miami/x')}>
            pin
          </button>
          <a className="fake-link" href="#/feed">
            feed
          </a>
        </div>
      );
    }
    const el = await renderTabs({ tabScreens: { '/': FakeMap } });
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    const live = el.querySelector('.tut-screen');
    expect(live.classList.contains('live')).toBe(true);
    expect(live.hasAttribute('inert')).toBe(false);
    expect(el.textContent).toContain('Try it: tap a pin.');
    await click(el.querySelector('.fake-pin'));
    const link = new MouseEvent('click', { bubbles: true, cancelable: true });
    el.querySelector('.fake-link').dispatchEvent(link);
    expect(link.defaultPrevented).toBe(true);
    expect(el.textContent).toContain('Tab 1 of 5');
    expect(el.textContent).not.toContain('home');
  });

  it('tapping a tab in the drawn bar jumps to it', async () => {
    const el = await renderTabs();
    await click([...el.querySelectorAll('.tut-nav-item')].find((b) => b.textContent.includes('Itinerary')));
    expect(el.querySelector('.tut-count').textContent).toContain('Itinerary');
    expect(el.textContent).toContain('Plan a trip');
  });

  it('Back goes to the previous tab, and the first tab has none (sign-up comes before it)', async () => {
    const el = await renderTabs();
    const back = () => el.querySelector('button.tut-back');
    const nextTab = () => [...el.querySelectorAll('button')].find((b) => b.textContent.includes('Next tab'));
    expect(back()).toBeNull();
    expect(nextTab()).toBeTruthy();
    await click(nextTab());
    expect(el.querySelector('.tut-count').textContent).toBe('Tab 2 of 5: Landmarks');
    // Back sits on the left of Next tab, in the same row.
    const row = el.querySelector('.tut-row');
    expect(row.firstElementChild).toBe(back());
    expect(row.lastElementChild).toBe(nextTab());
    expect(back().textContent).toBe('\u{2190} Back');
    // Its name is the word it shows (WCAG 2.5.3); the arrow is decoration.
    expect(back().hasAttribute('aria-label')).toBe(false);
    expect(back().querySelector('[aria-hidden="true"]').textContent).toBe('\u{2190}');
    await click(nextTab());
    expect(el.querySelector('.tut-count').textContent).toBe('Tab 3 of 5: Mapr');
    await click(back());
    expect(el.querySelector('.tut-count').textContent).toBe('Tab 2 of 5: Landmarks');
    await click(back());
    expect(el.querySelector('.tut-count').textContent).toBe('Tab 1 of 5: Map');
    expect(back()).toBeNull();
  });

  it('the Back button keeps a 44 pt tap target', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/styles/ux-3.css', 'utf8');
    const rule = css.match(/\.tut-back \{[^}]*\}/)[0];
    expect(rule).toMatch(/min-width: 44px/);
    expect(rule).toMatch(/min-height: 44px/);
  });
});
