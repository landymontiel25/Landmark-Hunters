// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// The planner is the real one (five steps with withCheckin); its search,
// photos and map are stand-ins, as in its own tests.
vi.mock('../lib/smartSearch', () => ({ useSmartCitySearch: () => ({ cities: [], loading: false }) }));
vi.mock('../components/LandmarkThumb', () => ({ default: ({ landmark }) => <span className="thumb">{landmark?.name}</span> }));
vi.mock('../components/planBuilder/PlanMap', () => ({ default: ({ stops }) => <div data-testid="plan-map">{stops.length} pins</div> }));
// No location fix: the planner keeps its usual stop order.
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null, loading: false }) }));
// The start field: a stand-in whose onSelect toPlan calls (Start Your Visit
// waits for a starting point; owner, 2026-12-16).
const startField = vi.hoisted(() => ({ last: null }));
vi.mock('../components/LocationAutocomplete', () => ({
  default: (p) => {
    startField.last = p;
    return <input id={p.id} name={p.name} value={p.value} onChange={(e) => p.onChange(e.target.value)} />;
  },
}));
const checkin = vi.hoisted(() => ({ last: null }));
vi.mock('../components/planBuilder/TripCheckinStep', () => ({
  default: (props) => {
    checkin.last = props;
    return (
      <div data-testid="trip-checkin">
        <h1>Check in</h1>
        <button type="button" onClick={() => props.onDone?.({ win: null, why: 'Done', leaderboard: false })}>
          Done
        </button>
        <button type="button" onClick={() => props.onDone?.({ win: null, why: 'Compete on the Leaderboard', leaderboard: true })}>
          Compete on the Leaderboard
        </button>
      </div>
    );
  },
}));

// The preview saves nothing: the real coach, the trip store, Firestore and
// navigation are all spies that must stay untouched.
const coach = vi.hoisted(() => ({
  getCoachStage: vi.fn(() => 'off'),
  startItineraryCoach: vi.fn(),
  coachOpenedItinerary: vi.fn(),
  coachBuiltTrip: vi.fn(),
  subscribeItineraryCoach: vi.fn(() => () => {}),
  useItineraryCoach: vi.fn(() => 'off'),
}));
vi.mock('../lib/itineraryCoach', () => coach);
vi.mock('../lib/TripContext', () => ({
  useTrip: () => {
    throw new Error('the coach preview must not save a trip');
  },
}));
const firestoreWrites = vi.hoisted(() => vi.fn());
vi.mock('firebase/firestore', async (orig) => {
  const real = await orig();
  const spy = (name) => (...a) => (firestoreWrites(name, ...a), Promise.resolve());
  return { ...real, setDoc: spy('setDoc'), addDoc: spy('addDoc'), updateDoc: spy('updateDoc'), writeBatch: () => ({ set: spy('batch.set'), update: spy('batch.update'), commit: async () => {} }) };
});
const navigate = vi.hoisted(() => vi.fn());
vi.mock('react-router-dom', async (orig) => ({ ...(await orig()), useNavigate: () => navigate }));

let container;
let root;
let setItem;
beforeEach(() => {
  localStorage.clear();
  setItem = vi.spyOn(Storage.prototype, 'setItem');
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  checkin.last = null;
  setItem.mockRestore();
  firestoreWrites.mockClear();
  navigate.mockClear();
  Object.values(coach).forEach((f) => f.mockClear());
});

async function render(props = {}) {
  const { default: LabCoachPreview } = await import('./LabCoachPreview.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const note = vi.fn();
  const onRestart = vi.fn();
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={['/test']}>
        <LabCoachPreview note={note} onRestart={onRestart} {...props} />
      </MemoryRouter>
    )
  );
  return { el: container, note, onRestart };
}

const $ = (sel) => container.querySelector(sel);
const $$ = (sel) => [...container.querySelectorAll(sel)];
const click = (node) => act(async () => node.click());
const button = (text) => $$('button').find((b) => b.textContent.trim() === text);
const tab = (label) => $$('.lcp-tab').find((b) => b.textContent.includes(label));
const plus = () => $('.lcp-phone .itin-plus');
const settle = () => act(async () => new Promise((r) => setTimeout(r, 0)));

// Through the real planner to its plan screen: Miami, a category, two
// places, and where you're starting from.
async function toPlan() {
  await click($$('.pb-city').find((b) => b.textContent.includes('Miami')));
  await click($('.pb-cat'));
  await click($('.pb-next'));
  const boxes = $$('[role="checkbox"]');
  await click(boxes[0]);
  await click(boxes[1]);
  await click($('.pb-next'));
  await settle();
  await act(async () => startField.last.onSelect({ primary: 'My hotel', lat: 25.79, lng: -80.13, how: 'tap' }));
}

function expectNothingSaved() {
  for (const f of Object.values(coach)) expect(f).not.toHaveBeenCalled();
  expect(Object.keys(localStorage).filter((k) => k.startsWith('itineraryCoach'))).toEqual([]);
  expect(setItem.mock.calls.filter(([k]) => String(k).startsWith('itineraryCoach'))).toEqual([]);
  expect(firestoreWrites).not.toHaveBeenCalled();
  expect(navigate).not.toHaveBeenCalled();
}

describe('LabCoachPreview (Test tab, Official Onboarding)', () => {
  it('opens on the map with a preview tab bar and the gold ring on Itinerary only', async () => {
    const { note } = await render();
    expect($('.lcp-map')).not.toBeNull();
    expect($$('.lcp-tab').map((b) => b.textContent)).toEqual(['\u{1F310}Map', '\u{1F4CD}Landmarks', 'Mapr', '\u{1F5FA}\u{FE0F}Itinerary', '\u{1F3C6}Profile']);
    // Buttons, not the real NavLink bar: no links anywhere in the preview.
    expect($$('.lcp-phone a')).toHaveLength(0);
    expect($$('.itin-coach-tab-ring')).toHaveLength(1);
    expect(tab('Itinerary').querySelector('.itin-coach-tab-ring')).not.toBeNull();
    expect($('.itin-coach-ring')).toBeNull();
    expect(note).toHaveBeenCalledWith('Coach: tab');
    expect(container.textContent).toContain('Nothing here is saved.');
    expectNothingSaved();
  });

  it('nothing is forced: other tabs show their own preview and keep the ring on Itinerary', async () => {
    await render();
    await click(tab('Landmarks'));
    expect($('.lcp-map')).toBeNull();
    expect(container.querySelector('.lcp-screen-title').textContent).toBe('Landmarks');
    expect(tab('Itinerary').querySelector('.itin-coach-tab-ring')).not.toBeNull();
    await click(tab('Map'));
    expect($('.lcp-map')).not.toBeNull();
    expectNothingSaved();
  });

  it('tapping Itinerary moves the coach to the +: its ring, three arrows and "You can build"', async () => {
    const { note } = await render();
    await click(tab('Itinerary'));
    expect($('.itin-coach-tab-ring')).toBeNull();
    expect(container.querySelector('.lcp-screen-title').textContent).toBe('Itinerary');
    expect(plus().getAttribute('aria-label')).toBe('Build a trip');
    expect(plus().querySelector('.itin-coach-ring')).not.toBeNull();
    expect($$('.itin-coach-arrow')).toHaveLength(3);
    expect($('.itin-coach-label').textContent).toBe('You can build');
    expect(note).toHaveBeenCalledWith('Coach: plus');
    expectNothingSaved();
  });

  it('+ opens the five-step planner (with the check-in); Start Your Visit ends the coach and saves nothing', async () => {
    const { note } = await render({ pretendHere: true });
    await click(tab('Itinerary'));
    await click(plus());
    const bar = $('[role="progressbar"]');
    expect(bar.getAttribute('aria-valuemax')).toBe('5');
    expect($$('.pb-progress-seg')).toHaveLength(5);
    expect($('.pb').getAttribute('data-mode')).toBe('lab');
    // The planner covers the preview: no tab bar under it.
    expect($('.lcp-tabbar')).toBeNull();
    await toPlan();
    await click(button('Start Your Visit'));
    // The fifth step, the check-in, in lab mode with the lab's pretend toggle.
    expect($('[data-testid="trip-checkin"]')).not.toBeNull();
    expect(checkin.last).toMatchObject({ mode: 'lab', pretendAtPlace: true, uid: null });
    expect(note).toHaveBeenCalledWith('Coach: done (nothing saved)');
    await click($('.pb-close'));
    // Back on the Itinerary preview: no pulse, the trip in the list (memory only).
    expect($('.itin-coach-ring')).toBeNull();
    expect($('.itin-coach-hint')).toBeNull();
    expect($('.itin-coach-tab-ring')).toBeNull();
    expect($$('.lcp-trip')).toHaveLength(1);
    expect($('.lcp-trip').textContent).toContain('Miami');
    expectNothingSaved();
  });

  it('Back from the check-in and Start Your Visit again lists the trip once; a new planner session can add it again', async () => {
    const { note } = await render();
    await click(tab('Itinerary'));
    await click(plus());
    await toPlan();
    await click(button('Start Your Visit'));
    await click($('.pb-back'));
    await click(button('Start Your Visit'));
    expect($('[data-testid="trip-checkin"]')).not.toBeNull();
    expect(note.mock.calls.filter(([t]) => t.startsWith('Start Your Visit'))).toHaveLength(1);
    expect(note.mock.calls.filter(([t]) => t === 'Coach: done (nothing saved)')).toHaveLength(1);
    await click($('.pb-close'));
    expect($$('.lcp-trip')).toHaveLength(1);
    await click(plus());
    await toPlan();
    await click(button('Start Your Visit'));
    await click($('.pb-close'));
    expect($$('.lcp-trip')).toHaveLength(2);
    expectNothingSaved();
  });

  it("the check-in's Done and Leaderboard close the planner, never navigate", async () => {
    const { note } = await render();
    await click(tab('Itinerary'));
    await click(plus());
    await toPlan();
    await click(button('Start Your Visit'));
    await click(button('Compete on the Leaderboard'));
    expect($('.pb')).toBeNull();
    expect(note).toHaveBeenCalledWith(expect.stringContaining('Leaderboard'));
    expect($$('.lcp-trip')).toHaveLength(1);
    expectNothingSaved();
  });

  it('closing the planner before Start Your Visit keeps the coach on the +', async () => {
    await render();
    await click(tab('Itinerary'));
    await click(plus());
    await click($('.pb-close'));
    expect($('.pb')).toBeNull();
    expect(plus().querySelector('.itin-coach-ring')).not.toBeNull();
    expect($$('.lcp-trip')).toHaveLength(0);
    expectNothingSaved();
  });

  it('Restart hands over to the lab', async () => {
    const { onRestart } = await render();
    await click(button('Restart'));
    expect(onRestart).toHaveBeenCalledOnce();
  });

  it('never imports the real coach, the trip store or Firestore, and has no em dashes', () => {
    const src = readFileSync('src/screens/LabCoachPreview.jsx', 'utf8');
    expect(src).not.toMatch(/lib\/itineraryCoach|TripContext|firebase|localStorage|useNavigate|NavLink/);
    expect(src).not.toContain('\u{2014}');
    expect(readFileSync('src/screens/LabCoachPreview.css', 'utf8')).not.toContain('\u{2014}');
  });
});
