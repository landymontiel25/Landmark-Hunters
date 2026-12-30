// @vitest-environment jsdom
//
// The open group trip shows its city's PDF guides under the header
// (CityGuides.jsx, src/data/cityGuides.js): Park City's two download buttons,
// and nothing at all for a city without guides.
import { describe, it, expect, vi, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const h = vi.hoisted(() => ({ download: vi.fn() }));

// QUIZZES_ON is off in the app (owner, 2026-12-29); these tests cover quizzes
// switched on, and one turns it off (flag.quizzesOn = false).
const flag = vi.hoisted(() => ({ quizzesOn: true }));
vi.mock('../lib/featureFlags', async (orig) => {
  const real = await orig();
  return {
    ...real,
    get QUIZZES_ON() {
      return flag.quizzesOn;
    },
  };
});

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.resetModules();
  vi.clearAllMocks();
  flag.quizzesOn = true;
});

const baseTrip = {
  id: 'g1',
  ownerUid: 'me',
  name: 'Ski crew',
  regionId: 'park-city',
  memberUids: ['me'],
  memberNames: { me: 'me' },
  landmarkIds: [],
  places: [],
};

async function render(regionId, extra = {}) {
  const trip = { ...baseTrip, regionId, ...extra };
  const addGroupMember = vi.fn();
  const show = vi.fn();
  const hapticSuccess = vi.fn();
  const pulse = vi.fn();
  const snapshot = {};
  vi.doMock('../lib/guideDownload', async (orig) => ({ ...(await orig()), downloadGuide: (...a) => h.download(...a) }));
  vi.doMock('../lib/haptics', () => ({ success: hapticSuccess }));
  vi.doMock('../lib/pulse', () => ({ pulse, usePulseOnChange: () => {} }));
  // The sheet reduced to its result: one tap picks Ana.
  vi.doMock('../components/AddMemberSheet', () => ({
    default: ({ onPick }) => (
      <button type="button" onClick={() => onPick({ uid: 'ana', name: 'Ana' })}>
        PICK ANA
      </button>
    ),
  }));
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'me', email: 'me@x.com' }, loading: false }) }));
  vi.doMock('../lib/ToastContext', async (orig) => ({ ...(await orig()), useToast: () => ({ show, dismiss: () => {} }) }));
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null }) }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ({ ratings: {} }) }));
  vi.doMock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'imperial' }), formatDistance: () => '' }));
  vi.doMock('../lib/groupTrips', async (orig) => ({
    ...(await orig()),
    subscribeGroupTrip: (id, onData) => {
      snapshot.push = onData;
      onData(trip);
      return () => {};
    },
    toggleGroupLandmark: vi.fn(),
    setGroupLandmarks: vi.fn(),
    reorderGroupLandmarks: vi.fn(),
    addGroupMember,
    removeGroupMember: vi.fn(),
    deleteGroupTrip: vi.fn(),
    renameGroupTrip: vi.fn(),
    removeGroupPlace: vi.fn(),
    MAX_GROUP_MEMBERS: 25,
  }));
  const { default: GroupTrip } = await import('./GroupTrip.jsx');
  const { TripProvider } = await import('../lib/TripContext');
  const { CheckInContext } = await import('../lib/CheckInContext');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <TripProvider>
        <CheckInContext.Provider value={{ claimedMap: {} }}>
          <MemoryRouter initialEntries={['/group/g1']}>
            <Routes>
              <Route path="/group/:tripId" element={<GroupTrip />} />
            </Routes>
          </MemoryRouter>
        </CheckInContext.Provider>
      </TripProvider>
    )
  );
  return { show, hapticSuccess, pulse, snapshot };
}

describe('GroupTrip city guides', () => {
  it('a Park City group trip shows both buttons, and a tap downloads that PDF', async () => {
    h.download.mockResolvedValue({ method: 'web' });
    await render('park-city');
    const section = container.querySelector('section.city-guides:not(.city-trivia)');
    expect(section.getAttribute('aria-label')).toBe('Park City guides');
    const btns = [...section.querySelectorAll('.city-guide-btn')];
    expect(btns.map((b) => b.querySelector('.city-guide-text').textContent)).toEqual(['Download City Guide', 'Download Ski Guide']);
    await act(async () => btns[1].click());
    expect(h.download).toHaveBeenCalledWith({ title: 'Ski Guide', url: 'https://landmarkhunters.com/guides/Park-City-Canyons-2026-Ski-Guide.pdf' });
  });

  it('a Miami group trip has no guides section', async () => {
    await render('miami');
    expect(container.textContent).toContain('a trip you\'re building together');
    expect(container.querySelector('.city-guides:not(.city-trivia)')).toBeNull();
  });
});

// "Test your knowledge" inside a group trip (owner, 2026-12-24): only the
// quizzes for its own landmarks, a cross-city place by its landmarkId.
describe('GroupTrip quizzes', () => {
  const rowNames = () => [...container.querySelectorAll('section.quiz-hub .quiz-hub-name')].map((n) => n.textContent).sort();

  it("lists only the trip's quizzed landmarks", async () => {
    await render('miami', {
      landmarkIds: ['venetian-pool', 'brickell-bay'],
      places: [{ id: 'lm:miami:wynwood-walls', landmarkId: 'wynwood-walls', fromRegion: 'miami', name: 'Wynwood Walls', lat: 25.8, lng: -80.2 }],
    });
    expect(container.querySelector('section.quiz-hub h2').textContent).toBe('Test your knowledge');
    expect(rowNames()).toEqual(['Venetian Pool', 'Wynwood Walls']);
  });

  it('while QUIZZES_ON is off: no city quiz button, no quiz section, the guides stay (owner, 2026-12-29)', async () => {
    flag.quizzesOn = false;
    await render('park-city');
    expect(container.querySelector('.city-trivia')).toBeNull();
    expect(container.querySelector('.quiz-hub')).toBeNull();
    expect(container.querySelector('section.city-guides:not(.city-trivia)')).not.toBeNull();
    act(() => root.unmount());
    container.remove();
    await render('miami', { landmarkIds: ['venetian-pool', 'brickell-bay'] });
    expect(container.querySelector('.quiz-hub')).toBeNull();
    expect(container.textContent).not.toMatch(/Test your knowledge|Take quiz/);
  });

  it('renders no quiz section when none of its landmarks has a quiz', async () => {
    await render('park-city', { landmarkIds: ['the-hirsch-goldener-hirsch'] });
    expect(container.querySelector('.quiz-hub')).toBeNull();
  });
});
