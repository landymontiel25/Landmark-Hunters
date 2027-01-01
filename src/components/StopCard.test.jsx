// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { costLine, timeLine } from '../lib/stopCard';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Each Google lookup is billed: count them.
const load = vi.fn((l, opts) => Promise.resolve(opts?.detail ? { google: null } : { google: { rating: 4.62, count: 1234 }, googleNoRating: false }));
vi.mock('../lib/landmarkRatings', () => ({ loadLandmarkRatings: (...a) => load(...a) }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null }) }));
// Layout only: the GPS gate (on since 2026-11-23) is tested in checkinRules.test.js.
vi.mock('../lib/checkinRules', async (orig) => ({ ...(await orig()), checkinBlockReason: () => null }));
// Take quiz opens LandmarkQuiz: signed out, no saves.
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: null, isGuest: false, firebaseEnabled: false }) }));
vi.mock('../lib/landmarkQuizApi.js', () => ({ submitLandmarkQuiz: vi.fn(), fetchLandmarkQuizBest: vi.fn(async () => null) }));
vi.mock('../lib/leaderboard', () => ({ getUserStats: vi.fn(async () => null) }));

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
afterEach(() => {
  container?.remove();
  load.mockClear();
  flag.quizzesOn = true;
});

const FACTS = ['The house was finished in 1916.', 'It sits on Biscayne Bay.', 'The gardens cover 10 acres.', 'It became a museum in 1952.', 'The estate has 34 decorated rooms.', 'It was named a National Historic Landmark in 1994.'];
const STOP = { id: 'vizcaya', regionId: 'miami', name: 'Vizcaya Museum', lat: 25.74, lng: -80.21, categories: ['history-culture'], free: false, typicalMinutes: 90, images: [], summary: 'A waterfront estate with formal gardens.', facts: FACTS };
const detailCalls = () => load.mock.calls.filter(([, o]) => o?.detail).length;

async function render(stop = STOP, props = {}) {
  const { default: StopCard } = await import('./StopCard.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  const onRemove = vi.fn();
  await act(async () =>
    createRoot(container).render(
      <MemoryRouter>
        <StopCard stop={stop} onOpen={() => {}} onRemove={onRemove} checkIn={{ user: { uid: 'u' }, firebaseEnabled: true, claimedMap: {}, checkingIn: null, onCheckIn: () => {} }} {...props} />
      </MemoryRouter>,
    ),
  );
  return { el: container, onRemove };
}

describe('Itinerary stop card (owner, 2026-11-14)', () => {
  it('checked in: a "Checked in" pill with a check, Check in again in the done state, nothing hidden (A16)', async () => {
    const { el } = await render(STOP, { visited: true, checkIn: { user: { uid: 'u' }, firebaseEnabled: true, claimedMap: { vizcaya: true }, checkingIn: null, onCheckIn: () => {} } });
    const card = el.querySelector('.card.it-stop');
    expect(card.classList.contains('visited')).toBe(true);
    const done = card.querySelector('.it-stop-done');
    expect(done.textContent).toBe('Checked in');
    expect(done.querySelector('svg[aria-hidden="true"]')).toBeTruthy();
    const again = [...card.querySelectorAll('.it-stop-actions button')].find((b) => b.textContent === 'Check in again');
    expect(again.classList.contains('btn-success')).toBe(true);
    expect(again.classList.contains('checkin-again')).toBe(true);
    // Name, rating line and actions stay.
    expect(card.querySelector('.it-stop-name').textContent).toBe('Vizcaya Museum');
    expect(card.querySelector('.it-stop-head').children.length).toBeGreaterThanOrEqual(2);
    expect(card.textContent).toContain('Directions');
    expect(card.textContent).toContain('Info');
  });

  it('not checked in: no done line, Check in stays the gold primary (A16)', async () => {
    const { el } = await render();
    const card = el.querySelector('.card.it-stop');
    expect(card.classList.contains('visited')).toBe(false);
    expect(card.querySelector('.it-stop-done')).toBeNull();
    const btn = [...card.querySelectorAll('.it-stop-actions button')].find((b) => b.textContent === 'Check in');
    expect(btn.classList.contains('btn-primary')).toBe(true);
  });

  it('shows only the photo, the name, Directions, Check in and Info, and Show more, in that order', async () => {
    const { el } = await render();
    const card = el.querySelector('.it-stop');
    const kids = [...card.children].map((c) => c.className.split(' ')[0]);
    expect(kids).toEqual(['it-stop-photo', 'it-stop-head', 'it-stop-desc', 'it-stop-actions', 'it-stop-more', 'it-stop-panel']);
    // Google's line sits under the name: the rating, rounded, with its
    // review count and Google's credit (owner, 2026-12-08).
    await act(async () => {});
    expect(card.querySelector('.it-stop-head .it-stop-name').textContent).toBe('Vizcaya Museum');
    expect(card.querySelector('.it-stop-head .it-stop-rating').textContent).toBe('⭐ 4.6 (1,234 reviews) Google Maps');
    expect(card.querySelector('.it-stop-desc').textContent).toBe('A waterfront estate with formal gardens.');
    // No Book now (owner, 2026-11-16).
    expect([...card.querySelectorAll('.it-stop-actions > *')].map((b) => b.textContent)).toEqual(['Directions', 'Check in', 'Info']);
    expect(card.textContent).not.toContain('Book now');
    expect(card.querySelector('.it-stop-more').textContent).toBe('Show more');
    // Nothing else: no address, no rating tag, no time tag, no trash.
    expect(card.querySelector('.route-address, .tag, .btn-icon-trash')).toBeNull();
  });

  it('loads Google reviews only when Show more opens, then lists Free / Needs a ticket, then Time Spent', async () => {
    const { el, onRemove } = await render();
    expect(detailCalls()).toBe(0);
    const more = el.querySelector('.it-stop-more');
    expect(more.getAttribute('aria-expanded')).toBe('false');
    await act(async () => more.click());
    expect(more.getAttribute('aria-expanded')).toBe('true');
    expect(detailCalls()).toBe(1);
    expect([...el.querySelectorAll('.it-stop-facts li')].map((li) => li.textContent)).toEqual(['Needs a ticket', 'Time Spent: ~1 hr 30 min']);
    // Then the place's facts as bullets, no heading (owner, 2026-12-09).
    const panel = el.querySelector('.it-stop-panel-inner');
    const order = [...panel.children].map((c) => c.className.split(' ')[0]);
    expect(order.indexOf('it-stop-facts')).toBe(0);
    expect(order.indexOf('it-stop-bullets')).toBe(1);
    expect(order[order.length - 1]).toBe('it-stop-remove');
    // Closing and opening again doesn't look anything up twice.
    await act(async () => more.click());
    await act(async () => more.click());
    expect(detailCalls()).toBe(1);
    await act(async () => el.querySelector('.it-stop-remove').click());
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it('shows nothing for Google when it has no rating or the lookup failed, never "New" or an error line (owner, 2026-12-14)', async () => {
    load.mockImplementation((l, o) => Promise.resolve(o?.detail ? { google: null } : { google: null, googleNoRating: true }));
    let { el } = await render();
    await act(async () => {});
    expect(el.querySelector('.it-stop-rating')).toBeNull();
    container.remove();
    load.mockImplementation(() => Promise.resolve({ google: null, googleNoRating: false, failed: true }));
    ({ el } = await render());
    await act(async () => {});
    expect(el.querySelector('.it-stop-rating')).toBeNull();
    expect(el.textContent).not.toMatch(/couldn.t load|could not load|failed to load|No Google reviews yet/i);
  });

  it('holds the line with a placeholder while Google loads, and has no line for a place found on the web', async () => {
    load.mockImplementation(() => new Promise(() => {}));
    let { el } = await render();
    expect(el.querySelector('.it-stop-rating[data-source="pending"] .skeleton')).toBeTruthy();
    container.remove();
    ({ el } = await render({ ...STOP, id: 'web-1', external: true }));
    expect(el.querySelector('.it-stop-rating')).toBeNull();
    expect(load.mock.calls.filter(([l]) => l.id === 'web-1')).toHaveLength(0);
  });

  // Owner, 2026-12-08: Show more's Ratings section always shows, with the
  // Landmark Hunters average the trip screen passes in.
  it('Show more\'s Ratings section shows the Landmark Hunters average, and no section at all when there is nothing to show (owner, 2026-12-14)', async () => {
    load.mockImplementation(() => Promise.resolve({ google: null, googleNoRating: true }));
    let { el } = await render(STOP, { community: { avg: 4.5, count: 6 } });
    await act(async () => el.querySelector('.it-stop-more').click());
    await act(async () => {});
    expect(el.querySelector('.ratings-section [data-source="landmarkHunters"]').textContent).toContain('(6 ratings)');
    container.remove();
    ({ el } = await render());
    await act(async () => el.querySelector('.it-stop-more').click());
    await act(async () => {});
    // No average and Google has none: nothing, not an empty line.
    expect(el.querySelector('.ratings-section')).toBeNull();
    expect(el.textContent).not.toContain('No Google reviews yet');
  });

  it('says Free or Needs a ticket, never "costs money" or a price, and Time Spent: ~x', () => {
    expect(costLine({ free: true })).toBe('Free');
    expect(costLine({ free: false })).toBe('Needs a ticket');
    expect(costLine({ categories: ['food'] })).toBe('No ticket needed');
    expect(costLine({})).toBe('Might need a ticket');
    for (const s of [costLine({}), costLine({ free: false }), costLine({ categories: ['food'] })]) expect(s).not.toMatch(/costs? money|\$/i);
    expect(timeLine({ typicalMinutes: 45 })).toBe('Time Spent: ~45 min');
    expect(timeLine({ typicalMinutes: 120 })).toBe('Time Spent: ~2 hr');
    expect(timeLine({ typicalMinutes: 90 })).toBe('Time Spent: ~1 hr 30 min');
    expect(timeLine({})).toBeNull();
  });

});

describe('every landmark in the app (owner, 2026-11-15)', () => {
  it('has a description and 3 honest "Why you need to go" lines, in Mapr\'s voice', async () => {
    const { ALL_LANDMARKS } = await import('../data/regions');
    const { descriptionLine, fallbackWhy } = await import('../lib/stopCard');
    expect(ALL_LANDMARKS.length).toBeGreaterThan(1000);
    for (const l of [...ALL_LANDMARKS, { external: true, name: 'Found', address: '1 Main St' }, { categories: ['food'] }]) {
      const d = descriptionLine(l);
      expect(d.length, l.id).toBeGreaterThan(3);
      const why = fallbackWhy(l);
      expect(why).toHaveLength(3);
      // The description is the place's real summary, so a sourced figure
      // (Loudcloud's "$1.65 billion sale") stays; Mapr's own lines never
      // mention money.
      for (const line of why) expect(line).not.toMatch(/\$/);
      for (const line of [d, ...why]) {
        expect(line).not.toMatch(/[—–]|Mapr /);
        expect(line).not.toMatch(/\b(I am|You are|It is|I will|You will|do not|is not)\b/);
      }
    }
  });
});

describe('StopCard Info button (owner, 2026-11-19)', () => {
  it('opens the place from Info', async () => {
    const onOpen = vi.fn();
    const { el } = await render(STOP, { onOpen });
    const info = [...el.querySelectorAll('.it-stop-actions button')].find((b) => b.textContent === 'Info');
    await act(async () => info.click());
    expect(onOpen).toHaveBeenCalled();
  });
});

// Owner, 2026-12-09: Show more lists 3 to 5 of the place's own facts as
// plain bullets with no heading, in place of "Why you need to go".
describe('StopCard fact bullets (owner, 2026-12-09)', () => {
  const open = async (stop) => {
    const { el } = await render(stop);
    await act(async () => el.querySelector('.it-stop-more').click());
    return el;
  };
  const bullets = (el) => [...el.querySelectorAll('.it-stop-bullets li')].map((li) => li.textContent);

  it('shows 5 bullets for a place with plenty of facts, and no heading', async () => {
    const el = await open(STOP);
    expect(bullets(el)).toEqual(FACTS.slice(0, 5));
    expect(el.querySelector('.it-stop-bullets').previousElementSibling).toBe(el.querySelector('.it-stop-facts'));
    expect(el.querySelector('.it-stop-bullets h5, .it-stop-why')).toBeNull();
  });

  it('shows only the clean facts a thin place has, sourced first, never padded', async () => {
    const el = await open({
      ...STOP,
      facts: ['The most famous estate in Miami.', 'The house was finished in 1916.', 'Tours cost $25.', 'It sits on Biscayne Bay.'],
      factSources: { 'It sits on Biscayne Bay.': 'https://vizcaya.org' },
    });
    expect(bullets(el)).toEqual(['It sits on Biscayne Bay.', 'The house was finished in 1916.']);
  });

  it('renders no list for a place with no facts', async () => {
    const el = await open({ ...STOP, facts: [] });
    expect(el.querySelector('.it-stop-bullets')).toBeNull();
  });

  it('never says "Why you need to go" anywhere on the card', async () => {
    for (const stop of [STOP, { ...STOP, facts: [] }, { ...STOP, id: 'web-1', external: true, facts: undefined }]) {
      const el = await open(stop);
      expect(el.textContent).not.toMatch(/why you (need|should) go/i);
      expect(el.querySelector('[aria-label="Why you need to go"]')).toBeNull();
      container.remove();
    }
  });
});

describe('StopCard Show more order, icons and the add list (owner, 2026-11-19)', () => {
  const MISSION_STOP = { ...STOP, mission: { type: 'photo', text: 'Photograph the gardens.' } };
  it('puts the fact bullets before Mission, and Mission has an icon', async () => {
    const { el } = await render(MISSION_STOP);
    await act(async () => el.querySelector('.it-stop-more').click());
    const inner = el.querySelector('.it-stop-panel-inner');
    const facts = inner.querySelector('.it-stop-bullets');
    const mission = inner.querySelector('.it-stop-mission');
    expect(facts.compareDocumentPosition(mission) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(mission.querySelector('h5 svg')).toBeTruthy();
    expect(mission.querySelector('h5').textContent.trim()).toBe('Mission:');
  });

  it('shows no "Remove from trip" for a place that is not on the trip (no onRemove)', async () => {
    const { el } = await render(STOP, { onRemove: undefined });
    await act(async () => el.querySelector('.it-stop-more').click());
    expect(el.querySelector('.it-stop-remove')).toBeNull();
  });
});

// Take quiz directly under Directions (owner, 2026-12-24), only for a place
// with a landmark quiz; its tap opens the quiz and nothing else on the card.
describe('StopCard Take quiz under Directions', () => {
  const QUIZ_STOP = { ...STOP, id: 'venetian-pool', name: 'Venetian Pool' };
  const quizButton = (el) => el.querySelector('.it-stop-dir button[aria-haspopup="dialog"]');

  it('sits right under Directions for a quiz landmark and opens its quiz alone', async () => {
    const onOpen = vi.fn();
    const { el } = await render(QUIZ_STOP, { onOpen });
    const dir = el.querySelector('.it-stop-actions > .it-stop-dir');
    const kids = [...dir.children];
    expect(kids).toHaveLength(2);
    expect(kids[0].textContent).toBe('Directions');
    expect(kids[1]).toBe(quizButton(el));
    expect(kids[1].textContent).toBe('Take quiz');
    expect(kids[1].getAttribute('aria-label')).toBe('Take quiz for Venetian Pool');
    // The gold pill (take-quiz-btn), not the grey outlined .btn (owner, 2026-12-25).
    expect(kids[1].classList.contains('take-quiz-btn')).toBe(true);
    expect(kids[1].classList.contains('it-stop-quiz')).toBe(true);
    expect(kids[1].classList.contains('btn')).toBe(false);
    expect(kids[1].classList.contains('btn-ghost')).toBe(false);
    await act(async () => kids[1].click());
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toMatch(/Venetian Pool/);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("a catalog place saved into another city's trip quizzes by its landmarkId", async () => {
    const { el } = await render({ ...QUIZ_STOP, id: 'lm:miami:venetian-pool', landmarkId: 'venetian-pool', external: true, fromRegion: 'miami' });
    expect(quizButton(el).textContent).toBe('Take quiz');
    await act(async () => quizButton(el).click());
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toMatch(/Venetian Pool/);
  });

  it('a web place with no catalog landmark has no Take quiz', async () => {
    const { el } = await render({ ...QUIZ_STOP, id: 'venetian-pool', external: true });
    expect(quizButton(el)).toBeNull();
  });

  it('shows no Take quiz and no gap under Directions while QUIZZES_ON is off (owner, 2026-12-29)', async () => {
    flag.quizzesOn = false;
    const { el } = await render(QUIZ_STOP);
    expect(quizButton(el)).toBeNull();
    expect(el.textContent).not.toContain('Take quiz');
    expect([...el.querySelector('.it-stop-dir').children].map((b) => b.textContent)).toEqual(['Directions']);
  });

  it('renders nothing extra for a place with no quiz', async () => {
    const { el } = await render();
    expect(quizButton(el)).toBeNull();
    expect([...el.querySelector('.it-stop-dir').children].map((b) => b.textContent)).toEqual(['Directions']);
  });
});
