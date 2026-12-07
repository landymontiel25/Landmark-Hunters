// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { cityById } from './officialOnboardingSteps';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
afterEach(() => {
  container?.remove();
  vi.resetModules();
});

async function render() {
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null, loading: false }) }));
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: (m) => `${Math.round(m)} m` }));
  const { default: HometownTransitionLab } = await import('./HometownTransitionLab.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    createRoot(container).render(
      <MemoryRouter initialEntries={['/test']}>
        <HometownTransitionLab />
      </MemoryRouter>
    );
  });
  return container;
}

const click = (el) => act(async () => el.click());
const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(text));

// The Test tab "Hometown Transition" subtab (owner, 2026-12-02): the pieces
// moved out of Official Onboarding, on their own. Official Onboarding
// already asks where home is, so it starts at the back-home notification
// (owner, 2026-12-07), then the transition screen.
describe('Hometown Transition (Test tab)', () => {
  it('says plainly that it is a simulation that saves nothing, and walks the notification -> the transition screen', async () => {
    const el = await render();
    expect(el.textContent).toContain('Hometown Transition test');
    expect(el.textContent.toLowerCase()).toContain('nothing here is saved');

    // Starts on the lock screen with the back-home notification, Miami by default.
    expect(el.querySelector('.oo-lock')).toBeTruthy();
    const notif = el.querySelector('.oo-notif');
    expect(notif).toBeTruthy();
    expect(notif.querySelector('.oo-notif-text').textContent.startsWith("You're back home in Miami.")).toBe(true);
    expect(el.textContent).not.toContain("Where's home?");
    expect(button(el, 'Finish')).toBeUndefined();
    await click(notif);

    expect(el.querySelector('.oo-notif')).toBeNull();
    expect(el.querySelector('.oo-home-map')).toBeTruthy();
    expect(el.textContent).toContain('Hometown Transition');
    expect(el.textContent).not.toContain('Official Onboarding');
    expect(el.textContent).not.toContain("Where's home?");
    const picks = [...el.querySelectorAll('.oo-home-pick-row')];
    expect(picks).toHaveLength(3);
    await click(button(el, 'Show me my city'));
    expect(el.textContent).toContain('Preview finished');
    expect(el.textContent).not.toContain("Where's home?");
  });

  it('never asks where home is, in the source or on screen', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/screens/HometownTransitionLab.jsx', 'utf8');
    expect(src).not.toMatch(/HomeAsk|Where's home/);
  });

  it('a restart button resets the preview back to the notification, from the transition screen and from the end', async () => {
    const el = await render();
    await click(el.querySelector('.oo-notif'));
    expect(el.querySelector('.oo-home-map')).toBeTruthy();
    await click(button(el, 'Restart'));
    expect(el.querySelector('.oo-lock')).toBeTruthy();
    expect(el.querySelector('.oo-notif').textContent).toMatch(/^.*You're back home in Miami\./);
    expect(el.querySelector('.oo-home-map')).toBeNull();
    expect(el.textContent).not.toContain("Where's home?");

    await click(el.querySelector('.oo-notif'));
    await click(button(el, 'Show me my city'));
    expect(el.textContent).toContain('Preview finished');
    const restarts = [...el.querySelectorAll('button')].filter((b) => b.textContent.includes('Restart'));
    await click(restarts[restarts.length - 1]);
    expect(el.textContent).not.toContain('Preview finished');
    expect(el.querySelector('.oo-notif')).toBeTruthy();
  });

  it('the lab controls preview another hometown without a question step', async () => {
    const el = await render();
    const select = el.querySelector('.lab-controls select');
    expect(select.value).toBe('miami');
    await act(async () => {
      select.value = 'park-city';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(el.querySelector('.oo-notif-text').textContent.startsWith("You're back home in Park City.")).toBe(true);
    await click(button(el, 'Restart'));
    expect(el.querySelector('.oo-notif-text').textContent.startsWith("You're back home in Park City.")).toBe(true);
  });

  it('never imports firebase or any saving code', async () => {
    const { readFileSync } = await import('node:fs');
    for (const f of ['src/screens/HometownTransitionLab.jsx', 'src/screens/HometownTransition.jsx']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/firebase|setDoc|updateDoc|addDoc|saveHeardFrom|from '\.\.\/lib\/friends'/);
    }
  });

  it('never writes Firestore during the full walk', async () => {
    const firestoreWrites = vi.fn();
    vi.doMock('firebase/firestore', async (orig) => {
      const real = await orig();
      const spy = (name) => (...a) => (firestoreWrites(name, ...a), Promise.resolve());
      return { ...real, setDoc: spy('setDoc'), addDoc: spy('addDoc'), updateDoc: spy('updateDoc'), deleteDoc: spy('deleteDoc'), writeBatch: () => ({ set: spy('batch.set'), update: spy('batch.update'), commit: async () => {} }) };
    });
    const el = await render();
    await click(el.querySelector('.oo-notif'));
    await click(button(el, 'Save to Tomorrow in Miami'));
    await click(button(el, 'Show me my city'));
    await click(button(el, 'Restart'));
    expect(firestoreWrites).not.toHaveBeenCalled();
  });
});

// Moved from OfficialOnboardingLab.test.jsx (owner, 2026-12-02): the same
// functions, now tested alongside the screen that uses them.
describe('Hometown Transition pieces', () => {
  it('picks a restaurant, a bar, then one of their kinds, all unvisited (owner, 2026-11-14)', async () => {
    const { cityPlaces, visitedSample, hometownPicks, shockStat, homeAnchor, isBar } = await import('./officialOnboardingHometown');
    const miami = cityById('miami');
    const places = cityPlaces(miami);
    const visited = visitedSample(places);
    expect(visited).toHaveLength(12);
    const picks = hometownPicks(places, visited, ['food', 'parks-nature'], homeAnchor(places, visited, null));
    expect(picks).toHaveLength(3);
    expect(picks.map((p) => p.kind)).toEqual(['food', 'bar', 'parks-nature']);
    expect(picks[0].place.categories).toContain('food');
    // A real restaurant, never a chain like Starbucks.
    const { isRestaurant, chainNames } = await import('./officialOnboardingHometown');
    expect(isRestaurant(picks[0].place)).toBe(true);
    expect(isRestaurant({ categories: ['food'], topic: 'café' })).toBe(false);
    expect(chainNames([{ name: 'Starbucks' }, { name: 'Starbucks' }, { name: 'Starbucks' }, { name: "Joe's" }]).has('Starbucks')).toBe(true);
    const chains = chainNames(places);
    expect(picks.some((p) => chains.has(p.place.name))).toBe(false);
    expect(isBar(picks[1].place)).toBe(true);
    expect(picks[2].place.categories).toContain('parks-nature');
    const seen = new Set(visited.map((l) => l.id));
    expect(picks.some((p) => seen.has(p.place.id))).toBe(false);
    expect(shockStat(miami, 12, 1059)).toBe('12 of 1,059 places in Miami');
  });
});
