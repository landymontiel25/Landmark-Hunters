// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ fetchJson: vi.fn(), logged: [], saveVote: vi.fn(), landmarkForRating: vi.fn(), runMaprActions: vi.fn(), retryMaprAction: vi.fn(), initialBusy: false, setBusy: null, initialMessages: null, coords: null, startingCoords: null }));

const stub = () => () => null;
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1', displayName: 'Ann' }, resendVerification: () => {} }) }));
vi.mock('../lib/UnitsContext', () => ({ useUnits: () => ({ units: 'mi' }), formatDistance: () => '' }));
vi.mock('../lib/FriendsContext', () => ({
  useFriends: () => ({
    profileFresh: true,
    myUsername: 'ann',
    myProfile: { tasteIntro: 'I love tacos', tasteBaseline: {}, tagScores: { villanova: { food: 60 } } },
  }),
}));
vi.mock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => ({ myPhotos: [] }) }));
vi.mock('../lib/RatingsContext', () => ({
  useRatings: () => ({
    myReviews: { a: { landmarkId: 'a', landmarkName: 'Autana', ratingTier: 'highly-recommend', categories: ['food'], comment: 'great' } },
    // The app's own average for one catalog stop (the ratings line test).
    ratings: { 'elbow-reef-lighthouse': { avg: 4.25, count: 12 } },
  }),
}));
// Google's answer per catalog landmark (a stop card's Google line).
const googleAnswers = vi.hoisted(() => ({}));
// Every lookup asked, as [landmark, options] (a card's own line passes
// `detail`; the Top rated order's lookups (useTopRatings) pass only a signal).
const lookups = vi.hoisted(() => []);
vi.mock('../lib/landmarkRatings', () => ({
  LOOKUP_DELAY_MS: 0,
  loadLandmarkRatings: (l, opts) => {
    lookups.push([l, opts]);
    return Promise.resolve(googleAnswers[l.id] || { google: null, googleNoRating: true });
  },
}));
vi.mock('../lib/TripContext', () => ({ useTrip: () => ({ trip: { savedInterests: ['food'], activeRegion: null, startingCoords: h.startingCoords }, updateTrip: () => {} }) }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: h.coords, error: null }) }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => ({ show: () => {} }) }));
vi.mock('../lib/MaprChatContext', async () => {
  const React = await import('react');
  return {
    useMaprChat: () => {
      const [messages, setMessages] = React.useState(() => h.initialMessages || []);
      const [draft, setDraft] = React.useState('');
      const [regions, setRegions] = React.useState([]);
      const [busy, setBusyState] = React.useState(h.initialBusy);
      h.setBusy = setBusyState;
      const [showPlanner, setShowPlanner] = React.useState(false);
      return {
        messages,
        setMessages,
        setMessagesFor: (_id, u) => setMessages(u),
        activeChat: { id: 'c1' },
        activeProject: null,
        draft,
        setDraft,
        regions,
        setRegions,
        showPlanner,
        setShowPlanner,
        totalCost: 0,
        setTotalCost: () => {},
        busy,
        setBusy: setBusyState,
        restored: false,
        dismissRestored: () => {},
        discardChat: () => {},
        newChat: () => setMessages([]),
        renameChat: () => {},
      };
    },
  };
});
vi.mock('../lib/friendlyError', async (orig) => ({ ...(await orig()), fetchJson: (...a) => h.fetchJson(...a) }));
vi.mock('../lib/apiAuth', () => ({ authHeaders: async () => ({}) }));
vi.mock('../lib/geocode', () => ({ reverseLocality: async () => null }));
vi.mock('../lib/timeSaved', () => ({ logPlanningEvent: async () => {} }));
vi.mock('../lib/groupTrips', () => ({ listMyGroupTrips: async () => [] }));
vi.mock('../lib/pickFeedback', () => ({
  readLocalFeedback: () => ({}),
  getPickFeedback: async () => ({}),
  readPendingPickVotes: () => ({}),
  flushPendingPickVotes: async () => [],
  setPickFeedback: (...a) => h.saveVote(...a),
}));
vi.mock('../lib/useShownLogger', () => ({
  useShownLogger: () => (setId, stops, overrides) => h.logged.push({ setId, stops, ...overrides }),
}));
vi.mock('../lib/maprActions', () => ({
  runMaprActions: (...a) => h.runMaprActions(...a),
  retryMaprAction: (...a) => h.retryMaprAction(...a),
  itinerarySummary: () => [],
  registerUndo: () => {},
  getUndo: () => null,
  forgetUndo: () => {},
  registerConversationStops: () => {},
  getConversationStops: () => [],
}));
vi.mock('../lib/placeLandmarks', () => ({ landmarkForRating: (...a) => h.landmarkForRating(...a) }));
for (const f of [
  'LandmarkThumb',
  'MaprChatsPanel',
  'MultiRegionSearch',
  'DirectionsButton',
  'DiscoveryStatsCard',
  'TasteProfileCard',
  'TasteNudgeCard',
  'OnboardingBanner',
  'MaprRateCard',
]) {
  vi.doMock(`../components/${f}`, () => ({ default: stub() }));
}
vi.mock('../components/OnScreen', () => ({ default: ({ children }) => children }));
// Plan Your Trip, standing in: its one button sends the planner's message.
vi.mock('../components/TripPlannerCard', () => ({
  default: ({ onPlan }) => (
    <button type="button" className="planner-stub" onClick={() => onPlan('Plan a trip for me. In Hope Town.')}>
      Send plan
    </button>
  ),
}));

let Mapr;
let container;
let root;

beforeEach(async () => {
  window.HTMLElement.prototype.scrollIntoView = () => {};
  h.fetchJson.mockReset();
  h.saveVote.mockReset();
  h.landmarkForRating.mockReset();
  h.landmarkForRating.mockResolvedValue({});
  h.runMaprActions.mockReset();
  h.runMaprActions.mockResolvedValue([]);
  h.retryMaprAction.mockReset();
  h.retryMaprAction.mockResolvedValue({ ok: true, text: 'Added.' });
  h.saveVote.mockResolvedValue({ status: 'saved', entry: { landmarkId: 'a', verdict: 'yes' } });
  h.logged.length = 0;
  localStorage.clear();
  h.fetchJson.mockResolvedValue({ reply: 'Try Autana.', stops: [], quickReplies: [] });
  ({ default: Mapr } = await import('./Mapr.jsx'));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Mapr />
      </MemoryRouter>
    )
  );
});
afterEach(() => {
  h.initialBusy = false;
  h.initialMessages = null;
  h.coords = null;
  h.startingCoords = null;
  act(() => root.unmount());
  document.body.removeChild(container);
});

const setValue = async (value) => {
  const input = container.querySelector('input[name="mapr-message"]');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const submit = async () => act(async () => container.querySelector('form.chatlab-composer, form.mui-ask').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
const button = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const click = async (text) => {
  const b = button(text);
  if (!b) throw new Error(`No button ${text}`);
  await act(async () => b.dispatchEvent(new MouseEvent('click', { bubbles: true })));
};
const lastBody = () => JSON.parse(h.fetchJson.mock.calls.at(-1)[1].body);

describe('typed chat messages go straight out (Who is this for? is only asked by Plan Your Trip)', () => {
  it('sends immediately with no question', async () => {
    await setValue('somewhere fun');
    await submit();
    expect(container.querySelector('#request-for-label')).toBeNull();
    expect(button('Just me')).toBeUndefined();
    expect(button('A group')).toBeUndefined();
    expect(h.fetchJson).toHaveBeenCalledTimes(1);
  });

  it('uses your taste: the whole taste context is sent as a Just me request', async () => {
    await setValue('somewhere fun');
    await submit();
    const body = lastBody();
    expect(body.requestFor).toBe('solo');
    expect(body.reviews).toHaveLength(1);
    expect(body.interests).toEqual(['food']);
    expect(body.tasteIntro).toContain('I love tacos');
    expect(body.messages.at(-1)).toEqual({ role: 'user', content: 'somewhere fun' });
  });

  it('keeps the typed text out of the box after sending and shows the exchange', async () => {
    h.fetchJson.mockResolvedValue({ reply: 'Here you go.', stops: [], quickReplies: [] });
    await setValue('family bowling');
    await submit();
    expect(container.querySelector('input[name="mapr-message"]').value).toBe('');
    expect(container.textContent).toContain('family bowling');
    expect(container.textContent).toContain('Here you go.');
  });
});

describe('the three pick buttons on Mapr chat suggestion cards', () => {
  const stops = [
    { id: 'a', region: 'villanova', name: 'Autana', reason: 'Great food', categories: ['food'] },
    { id: 'b', region: 'villanova', name: 'Bistro', reason: 'Nice', categories: ['food'] },
  ];
  // Location is set after the reply (the next render reads it): sending
  // with a location runs code this file doesn't stub.
  const ask = async () => {
    h.fetchJson.mockResolvedValue({ reply: 'Try these.', stops, quickReplies: [] });
    await setValue('somewhere fun');
    await submit();
  };
  // OnScreen is stubbed away here, so a card is found through its button group.
  const card = (name) => container.querySelector(`[aria-label="Would you go to ${name}?"]`)?.closest('[data-pick-vote]') || undefined;
  const vbtn = (name, label) => [...card(name).querySelectorAll('.pick-vote-btn')].find((b) => b.textContent.includes(label));
  const tap = async (b) => act(async () => b.dispatchEvent(new MouseEvent('click', { bubbles: true })));

  it("shows Not for me, Not sure and I'd go on each card, and no 'ask me again' text", async () => {
    await ask();
    for (const n of ['Autana', 'Bistro']) {
      const labels = [...card(n).querySelectorAll('.pick-vote-btn')].map((b) => b.textContent.trim());
      expect(labels).toEqual(['✕ Not for me', '\u{1F937} Not sure', "✓ I'd go"]);
    }
    expect(container.textContent.toLowerCase()).not.toContain('ask me again');
  });

  it('saves first (the answer is selected only after the save lands) and sends requestFor', async () => {
    let done;
    h.saveVote.mockImplementation(() => new Promise((r) => (done = r)));
    await ask();
    await tap(vbtn('Autana', "I'd go"));
    expect(h.saveVote).toHaveBeenCalledWith(expect.objectContaining({ landmark: expect.objectContaining({ id: 'a' }), verdict: 'yes', requestFor: 'solo' }));
    expect(vbtn('Autana', "I'd go").getAttribute('aria-pressed')).toBe('false');
    await act(async () => done({ status: 'saved', entry: { landmarkId: 'a', verdict: 'yes' } }));
    expect(vbtn('Autana', "I'd go").getAttribute('aria-pressed')).toBe('true');
    expect(card('Autana')).toBeTruthy();
  });

  it('Not sure keeps the card; Not for me removes it', async () => {
    await ask();
    h.saveVote.mockResolvedValueOnce({ status: 'saved', entry: { landmarkId: 'a', verdict: 'unsure' } });
    await tap(vbtn('Autana', 'Not sure'));
    expect(vbtn('Autana', 'Not sure').getAttribute('aria-pressed')).toBe('true');
    h.saveVote.mockResolvedValueOnce({ status: 'saved', entry: { landmarkId: 'b', verdict: 'no' } });
    await tap(vbtn('Bistro', 'Not for me'));
    expect(card('Bistro')).toBeUndefined();
    expect(card('Autana')).toBeTruthy();
  });

  it('a failed save shows an error with Try again, and the card does not change', async () => {
    await ask();
    h.saveVote.mockRejectedValueOnce(new Error('down'));
    await tap(vbtn('Autana', 'Not for me'));
    expect(card('Autana')).toBeTruthy();
    expect(card('Autana').querySelector('[role="alert"]').textContent).toContain("Couldn't save");
    h.saveVote.mockResolvedValueOnce({ status: 'saved', entry: { landmarkId: 'a', verdict: 'no' } });
    await tap([...card('Autana').querySelectorAll('button')].find((b) => b.textContent === 'Try again'));
    expect(h.saveVote).toHaveBeenCalledTimes(2);
    expect(card('Autana')).toBeUndefined();
  });

  it("an offline tap shows 'Not saved yet' and is not selected", async () => {
    await ask();
    h.saveVote.mockResolvedValueOnce({ status: 'pending', entry: { landmarkId: 'a', verdict: 'yes' } });
    await tap(vbtn('Autana', "I'd go"));
    expect(card('Autana').textContent).toContain('Not saved yet');
    expect(vbtn('Autana', "I'd go").getAttribute('aria-pressed')).toBe('false');
  });
});

describe('ordering the places in a reply', () => {
  const stops = [
    { id: 'a', region: 'villanova', name: 'Autana', reason: 'Great food', categories: ['food'], rating: 4.1 },
    { id: 'b', region: 'villanova', name: 'Bistro', reason: 'Nice', categories: ['food'], rating: 4.8 },
  ];
  const names = () => [...container.querySelectorAll('.chatlab-stop-text strong')].map((n) => n.textContent);

  it("keeps Mapr's order for a general ask, and Top rated puts the best stars first", async () => {
    h.fetchJson.mockResolvedValue({ reply: 'Try these.', stops, quickReplies: [] });
    await setValue('somewhere fun');
    await submit();
    expect(names()).toEqual(['Autana', 'Bistro']);
    expect(button("Mapr's order").getAttribute('aria-pressed')).toBe('true');
    await click('Top rated');
    expect(names()).toEqual(['Bistro', 'Autana']);
    // The order uses Mapr's web rating, but an unlabeled star never shows
    // (owner, 2026-12-08): only Google's line and the Landmark Hunters average.
    expect(container.textContent).not.toContain('★');
    expect(container.textContent).not.toContain('4.8');
  });

  it('starts on Closest when they asked for places near them', async () => {
    h.fetchJson.mockResolvedValue({ reply: 'Here you go.', stops, quickReplies: [] });
    await setValue('arepas near me');
    await submit();
    expect(button('Closest').getAttribute('aria-pressed')).toBe('true');
  });
});

// Owner, 2026-12-15: Closest and Top rated must each reorder the cards. The
// fixture's three orders all differ: Mapr's (Alpha, Bravo, Charlie), nearest
// first (Charlie, Alpha, Bravo) and Google's stars with review count
// breaking the tie (Alpha, Bravo; Charlie has no Google rating, so last).
// The stops are real Villanova catalog places under made-up names and spots.
describe('Closest and Top rated reorder the cards (owner, 2026-12-15)', () => {
  const HERE = { lat: 40.0, lng: -75.0 };
  const stops = [
    { id: 'corr-hall-arch', region: 'villanova', name: 'Alpha', reason: 'A', categories: ['food'], lat: 40.01, lng: -75.0 },
    { id: 'riley-ellipse', region: 'villanova', name: 'Bravo', reason: 'B', categories: ['food'], lat: 40.05, lng: -75.0 },
    { id: 'the-villanova-grotto', region: 'villanova', name: 'Charlie', reason: 'C', categories: ['food'], lat: 40.001, lng: -75.0 },
  ];
  // The place names only (a card's Google line has its own <strong>).
  const names = () => [...container.querySelectorAll('.chatlab-stop-text strong')].map((n) => n.textContent).filter((t) => ['Alpha', 'Bravo', 'Charlie'].includes(t));
  const settle = () => act(async () => new Promise((r) => setTimeout(r, 20)));
  beforeEach(async () => {
    // Google's answers live in memory for the app session; each test starts fresh.
    (await import('../lib/useTopRatings'))._resetTopRatings();
    googleAnswers['corr-hall-arch'] = { google: { rating: 4.8, count: 2000 }, googleNoRating: false };
    googleAnswers['riley-ellipse'] = { google: { rating: 4.8, count: 500 }, googleNoRating: false };
  });
  afterEach(() => {
    delete googleAnswers['corr-hall-arch'];
    delete googleAnswers['riley-ellipse'];
  });
  // Location is set after the reply (the next render reads it): sending
  // with a location runs code this file doesn't stub.
  const ask = async () => {
    h.fetchJson.mockResolvedValue({ reply: 'Try these.', stops, quickReplies: [] });
    await setValue('somewhere fun');
    await submit();
    await settle();
  };
  // The Top rated order's lookups (a card's own Google line passes `detail`).
  const orderLookups = () => lookups.filter(([, opts]) => !opts || !('detail' in opts)).map(([l]) => l);

  it('asks Google for nothing until Top rated is picked, then only for that reply, with name and spot', async () => {
    lookups.length = 0;
    await ask();
    await click('Closest');
    await settle();
    expect(orderLookups()).toEqual([]);
    await click('Top rated');
    await settle();
    const asked = orderLookups();
    expect(asked.map((l) => l.id).sort()).toEqual(['corr-hall-arch', 'riley-ellipse', 'the-villanova-grotto']);
    for (const l of asked) {
      expect(l.regionId).toBe('villanova');
      expect(typeof l.name).toBe('string');
      expect(l.name.length).toBeGreaterThan(0);
      expect(Number.isFinite(l.lat) && Number.isFinite(l.lng)).toBe(true);
    }
  });

  it("Mapr's order, Closest and Top rated are three different orders", async () => {
    await ask();
    h.coords = HERE;
    expect(names()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    await click('Closest');
    expect(button('Closest').getAttribute('aria-pressed')).toBe('true');
    expect(button("Mapr's order").getAttribute('aria-pressed')).toBe('false');
    expect(names()).toEqual(['Charlie', 'Alpha', 'Bravo']);
    await click('Top rated');
    // Google answers after the tap (nothing is asked before it).
    await settle();
    expect(button('Top rated').getAttribute('aria-pressed')).toBe('true');
    expect(names()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    await click("Mapr's order");
    expect(names()).toEqual(['Alpha', 'Bravo', 'Charlie']);
  });

  it('Top rated: more stars beat more reviews, and it is not the distance order', async () => {
    googleAnswers['riley-ellipse'] = { google: { rating: 4.9, count: 10 }, googleNoRating: false };
    await ask();
    h.coords = HERE;
    await click('Top rated');
    // Google answers after the tap (nothing is asked before it).
    await settle();
    expect(names()).toEqual(['Bravo', 'Alpha', 'Charlie']);
  });

  it('Closest measures from the trip start when location is off', async () => {
    h.startingCoords = { lat: 40.06, lng: -75.0 };
    await ask();
    await click('Closest');
    expect(names()).toEqual(['Bravo', 'Alpha', 'Charlie']);
  });

  it('Closest with no location and no trip start says so', async () => {
    await ask();
    await click('Closest');
    expect(container.querySelector('.chatlab-stop-sort-note').textContent).toContain('Turn on location');
  });
});

describe('ratings on a reply\'s place cards (owner, 2026-12-08)', () => {
  const card = (name) => [...container.querySelectorAll('.chatlab-stop-card-main')].find((c) => c.querySelector('strong')?.textContent === name);

  it('shows Google\'s rating with its review count, or nothing when Google has none, and the Landmark Hunters average apart', async () => {
    googleAnswers['elbow-reef-lighthouse'] = { google: { rating: 4.62, count: 2340 }, googleNoRating: false };
    h.fetchJson.mockResolvedValue({
      reply: 'Try these.',
      stops: [
        { id: 'elbow-reef-lighthouse', region: 'abacos', name: 'Lighthouse', reason: 'A view', categories: ['history-culture'], rating: 3.1 },
        { id: 'hope-town-harbour', region: 'abacos', name: 'Harbour', reason: 'Boats', categories: ['history-culture'] },
        { id: 'web-1', external: true, name: 'Web Cafe', reason: 'Coffee', rating: 4.9 },
      ],
      quickReplies: [],
    });
    await setValue('somewhere fun');
    await submit();
    await act(async () => {});
    const lighthouse = card('Lighthouse');
    expect(lighthouse.querySelector('.chatlab-stop-google').textContent).toBe('⭐ 4.6 (2,340 reviews) Google Maps');
    expect(lighthouse.querySelector('[data-source="landmarkHunters"]').textContent).toBe('⭐ 4.3 · 12 Landmark Hunters ratings');
    expect(card('Harbour').querySelector('.chatlab-stop-google')).toBeNull();
    expect(card('Harbour').textContent).not.toContain('No Google reviews yet');
    // A place found on the web: no Google line, and its web star never shows.
    expect(card('Web Cafe').querySelector('.chatlab-stop-google')).toBeNull();
    expect(card('Web Cafe').textContent).not.toContain('4.9');
    expect(lighthouse.textContent).not.toContain('3.1');
    delete googleAnswers['elbow-reef-lighthouse'];
  });
});

describe('addresses in a reply', () => {
  it('shows the word address (the map-choices button), never the street text or the token', async () => {
    h.fetchJson.mockResolvedValue({
      reply: "Sure, here's the {{address:1}}.",
      stops: [{ id: 'a', region: 'villanova', name: 'Autana', reason: 'Great food', categories: ['food'], address: '1711 Coral Way' }],
      quickReplies: [],
    });
    await setValue('where is Autana');
    await submit();
    // DirectionsButton is stubbed in this file; the link itself is its trigger.
    expect(container.textContent).toContain("Sure, here's the");
    expect(container.textContent).not.toContain('{{address');
    expect(container.querySelector('p').textContent).not.toContain('1711');
  });
});

describe('places Mapr found on the web', () => {
  it('tries to set up a failing stop once on its own, and again only when tapped', async () => {
    h.landmarkForRating.mockRejectedValue(new Error('not on the map'));
    h.fetchJson.mockResolvedValue({ reply: 'Try this.', stops: [{ external: true, name: 'Autana Arepas', place: 'Miami', reason: 'Arepas' }], quickReplies: [] });
    await setValue('arepas');
    await submit();
    expect(h.landmarkForRating).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("I couldn't open this one");
    h.fetchJson.mockResolvedValue({ reply: 'Anything else?', stops: [], quickReplies: [] });
    await setValue('thanks');
    await submit();
    expect(h.landmarkForRating).toHaveBeenCalledTimes(1);
    await act(async () => container.querySelector('.chatlab-stop-card-main').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(h.landmarkForRating).toHaveBeenCalledTimes(2);
  });
});

describe('retrying a failed Mapr action', () => {
  it("resolves against the chat's saved stops when the in-memory list is gone (reopened chat)", async () => {
    const stops = [{ id: 'a', region: 'villanova', name: 'Autana', reason: 'Great food', categories: ['food'] }];
    h.runMaprActions.mockResolvedValue([{ ok: false, text: 'That failed.', action: { type: 'add_stop', stop: 'Autana' } }]);
    h.fetchJson.mockResolvedValue({ reply: 'Adding it.', stops, actions: [{ type: 'add_stop', stop: 'Autana' }], quickReplies: [] });
    await setValue('add autana');
    await submit();
    await click('Try again');
    expect(h.retryMaprAction).toHaveBeenCalledTimes(1);
    expect(h.retryMaprAction.mock.calls[0][1].conversationStops).toEqual([expect.objectContaining({ id: 'a', name: 'Autana' })]);
    expect(container.textContent).toContain('Added.');
  });
});

describe('"Ask Mapr about" from a landmark page', () => {
  it('waits for a reply already in flight instead of dropping the question', async () => {
    act(() => root.unmount());
    h.initialBusy = true;
    root = createRoot(container);
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={[{ pathname: '/mapr', state: { ask: 'Tell me about Autana' } }]}>
          <Mapr />
        </MemoryRouter>
      )
    );
    expect(h.fetchJson).not.toHaveBeenCalled();
    await act(async () => h.setBusy(false));
    expect(h.fetchJson).toHaveBeenCalledTimes(1);
    expect(lastBody().messages.at(-1)).toEqual({ role: 'user', content: 'Tell me about Autana' });
  });
});

describe("Mapr always opens on its home (owner, 2026-11-02)", () => {
  const remount = async () => {
    act(() => root.unmount());
    root = createRoot(container);
    await act(async () =>
      root.render(
        <MemoryRouter>
          <Mapr />
        </MemoryRouter>
      )
    );
  };

  it('opens on the home even with a conversation open; that chat is one tap away', async () => {
    h.initialMessages = [
      { role: 'user', text: 'old question' },
      { role: 'assistant', text: 'old answer', stops: [] },
    ];
    await remount();
    expect(container.querySelector('.mui')).toBeTruthy();
    expect(container.textContent).not.toContain('old answer');
    await act(async () => container.querySelector('.mui-row').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(container.querySelector('.mui')).toBeNull();
    expect(container.textContent).toContain('old answer');
  });

  it('asking from the home with a chat open starts a new chat', async () => {
    h.initialMessages = [
      { role: 'user', text: 'old question' },
      { role: 'assistant', text: 'old answer', stops: [] },
    ];
    await remount();
    await setValue('tacos tonight');
    await submit();
    expect(h.fetchJson).toHaveBeenCalledTimes(1);
    const sent = lastBody().messages.map((m) => m.content);
    expect(sent).toContain('tacos tonight');
    expect(sent).not.toContain('old question');
  });

  it('the chat header orb goes back to the home', async () => {
    await setValue('somewhere fun');
    await submit();
    expect(container.querySelector('.mui')).toBeNull();
    await act(async () => container.querySelector('.chatlab-orb-home').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(container.querySelector('.mui')).toBeTruthy();
  });
});

describe('the city guide download buttons (api/_lib/cityGuides.js)', () => {
  const LINE = 'For a more detailed overview, we also offer complimentary Park City guides, the City Guide and the Ski Guide, which you may download below.';
  const guide = {
    city: 'park-city',
    items: [
      { title: 'City Guide', url: 'https://landmarkhunters.com/guides/Park-City-Winter-2026-27-City-Guide.pdf' },
      { title: 'Ski Guide', url: 'https://landmarkhunters.com/guides/Park-City-Canyons-2026-Ski-Guide.pdf' },
    ],
  };
  const bubbles = () => [...container.querySelectorAll('.chatlab-msg.assistant')];

  it('show only under the reply that carries the recommendation, one per PDF', async () => {
    h.fetchJson
      .mockResolvedValueOnce({ reply: `Powder Monkey is a blue run.\n\n${LINE}`, stops: [], quickReplies: [], guide })
      .mockResolvedValueOnce({ reply: 'Mid-Mountain Lodge sits on Pioneer.', stops: [], quickReplies: [] });
    await setValue('how do I ski Powder Monkey?');
    await submit();
    await setValue('what is Mid-Mountain Lodge?');
    await submit();
    const withGuide = bubbles().find((b) => b.textContent.includes('Powder Monkey is a blue run.'));
    const without = bubbles().find((b) => b.textContent.includes('Mid-Mountain Lodge sits on Pioneer.'));
    expect([...withGuide.querySelectorAll('.mapr-guide-btn')].map((b) => b.textContent.trim())).toEqual(['City Guide', 'Ski Guide']);
    expect(withGuide.querySelector('.mapr-guide-btn').getAttribute('aria-label')).toBe('Download the Park City City Guide, PDF');
    expect(withGuide.querySelector('.mapr-guide-line').textContent).toBe(LINE);
    expect(without.querySelector('.mapr-guide-btn')).toBeNull();
    expect(without.querySelector('.mapr-guide-line')).toBeNull();
    expect(container.querySelectorAll('.mapr-guide-btn')).toHaveLength(2);
  });

  it('a reply with no guide field gets no buttons, even if it ends with a second paragraph', async () => {
    h.fetchJson.mockResolvedValue({ reply: 'Vizcaya is a villa.\n\nIt sits on Biscayne Bay.', stops: [], quickReplies: [] });
    await setValue('tell me about Vizcaya');
    await submit();
    expect(container.querySelector('.mapr-guides')).toBeNull();
    expect(container.querySelector('.mapr-guide-line')).toBeNull();
  });

  it('says it can show them, sends the cities already offered, and remembers the city', async () => {
    h.fetchJson.mockResolvedValueOnce({ reply: `Answer.\n\n${LINE}`, stops: [], quickReplies: [], guide });
    await setValue('how do I ski Powder Monkey?');
    await submit();
    expect(lastBody().caps).toEqual(['placeLinks', 'guideDownloads']);
    expect(lastBody().guidesShown).toEqual([]);
    expect(JSON.parse(localStorage.getItem('lh.guidesShown'))).toEqual(['park-city']);
    h.fetchJson.mockResolvedValueOnce({ reply: 'Again.', stops: [], quickReplies: [] });
    await setValue('and Mid-Mountain Lodge?');
    await submit();
    expect(lastBody().guidesShown).toEqual(['park-city']);
  });
});

describe('message length (security audit, 2026-12-18)', () => {
  const status = () => [...container.querySelectorAll('[role="status"]')].map((s) => s.textContent).join(' ');
  const counter = () => container.querySelector('.composer-limit-count')?.textContent || null;

  it('home composer: no counter under 400, a counter from 400, and the limit line when a paste is cut at 500', async () => {
    await setValue('a'.repeat(399));
    expect(counter()).toBeNull();
    await setValue('a'.repeat(450));
    expect(counter()).toBe('450 of 500');
    expect(status()).not.toContain("That's the 500 character limit.");
    await setValue('b'.repeat(2000));
    expect(container.querySelector('input[name="mapr-message"]').value).toHaveLength(500);
    expect(status()).toContain("That's the 500 character limit.");
    expect(counter()).toBe('500 of 500');
  });

  it('chat composer: the same limit line once a conversation is open', async () => {
    await setValue('tacos tonight');
    await submit();
    expect(container.querySelector('form.chatlab-composer')).toBeTruthy();
    await setValue('c'.repeat(800));
    expect(container.querySelector('form.chatlab-composer input[name="mapr-message"]').value).toHaveLength(500);
    expect(container.querySelector('form.chatlab-composer [role="status"]').textContent).toBe("That's the 500 character limit.");
  });

  it("a 413 from the server is Mapr's reply in its own words, not an error with Retry", async () => {
    const words = "That message is too long for me. Keep it under 500 characters and I'll take a look.";
    h.fetchJson.mockRejectedValue(Object.assign(new Error(words), { status: 413, userMessage: words, code: 'too-long' }));
    await setValue('tell me everything');
    await submit();
    const bubbles = [...container.querySelectorAll('.chatlab-msg.assistant .chatlab-bubble')];
    const last = bubbles.at(-1);
    expect(last.textContent).toContain(words);
    expect(last.classList.contains('error')).toBe(false);
    expect(container.textContent).not.toContain('413');
    expect(container.querySelector('.chatlab-error-actions')).toBeNull();
  });
});

// Owner, 2026-12-29: "If the user says plan my trip for me, automatically
// take them directly to Plan Your Trip in the app."
describe('plan my trip for me opens Plan Your Trip', () => {
  it('typed: opens the planner with one Mapr line and never asks the server', async () => {
    await setValue('plan my trip for me');
    await submit();
    expect(h.fetchJson).not.toHaveBeenCalled();
    expect(container.querySelector('.planner-stub')).not.toBeNull();
    expect(button('\u{1F9ED} Plan Your Trip')).toBeUndefined();
    const bubbles = [...container.querySelectorAll('.chatlab-msg')].map((m) => m.textContent);
    expect(bubbles.some((t) => t.includes('plan my trip for me'))).toBe(true);
    expect(bubbles.some((t) => t.includes('Opening Plan Your Trip for you.'))).toBe(true);
    expect(container.querySelector('input[name="mapr-message"]').value).toBe('');
  });

  it('plan my day still goes to Mapr and leaves the planner closed', async () => {
    await setValue('plan my day');
    await submit();
    expect(h.fetchJson).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.planner-stub')).toBeNull();
    expect(button('\u{1F9ED} Plan Your Trip')).toBeDefined();
  });

  it("Mapr's open_planner action opens it too, and isn't run as an itinerary action", async () => {
    h.fetchJson.mockResolvedValue({ reply: 'Opening Plan Your Trip for you.', stops: [], quickReplies: [], actions: [{ type: 'open_planner' }] });
    await setValue('set the whole thing up for me');
    await submit();
    expect(h.fetchJson).toHaveBeenCalledTimes(1);
    expect(h.runMaprActions).not.toHaveBeenCalled();
    expect(container.querySelector('.planner-stub')).not.toBeNull();
  });

  it("Plan Your Trip's own message ('Plan a trip for me. ...') goes to Mapr, never back to the planner", async () => {
    await setValue('hello');
    await submit();
    await click('\u{1F9ED} Plan Your Trip');
    h.fetchJson.mockResolvedValue({ reply: 'Here is your trip.', stops: [], quickReplies: [], actions: [{ type: 'open_planner' }] });
    await act(async () => container.querySelector('.planner-stub').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(h.fetchJson).toHaveBeenCalledTimes(2);
    expect(lastBody().messages.at(-1).content).toBe('Plan a trip for me. In Hope Town.');
    expect(container.querySelector('.planner-stub')).toBeNull();
  });

  it('a longer ask that mentions planning a trip goes to Mapr (PR #1139 review)', async () => {
    await setValue("help me plan my trip to Park City in March, what's the snow like?");
    await submit();
    expect(h.fetchJson).toHaveBeenCalledTimes(1);
    expect(container.querySelector('.planner-stub')).toBeNull();
  });

  it('an edited Plan Your Trip message goes to Mapr, never back to the planner (PR #1139 review)', async () => {
    await setValue('hello');
    await submit();
    await click('\u{1F9ED} Plan Your Trip');
    await act(async () => container.querySelector('.planner-stub').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(h.fetchJson).toHaveBeenCalledTimes(2);
    // Edit the planner's message down to just its first sentence and resend.
    const edits = [...container.querySelectorAll('.chatlab-edit-btn')];
    await act(async () => edits.at(-1).dispatchEvent(new MouseEvent('click', { bubbles: true })));
    const box = container.querySelector('.chatlab-msg textarea');
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    await act(async () => {
      setter.call(box, 'Plan a trip for me.');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click('Save & resend');
    expect(h.fetchJson).toHaveBeenCalledTimes(3);
    expect(lastBody().messages.at(-1).content).toBe('Plan a trip for me.');
    expect(container.textContent).not.toContain('Opening Plan Your Trip for you.');
  });
});

describe('Mapr AI consent and labels (2026-12-31)', () => {
  let consent;
  beforeEach(async () => {
    consent = await import('../lib/aiConsent');
  });
  afterEach(() => {
    consent._resetAiConsent();
    globalThis.__lhAiConsentDefault = 'granted';
    document.querySelectorAll('.glass-backdrop').forEach((n) => n.remove());
  });
  const inBody = (text) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === text);

  it("labels Mapr's replies as AI and names the app guides it read", async () => {
    h.fetchJson.mockResolvedValue({ reply: 'Ski Tycoon.', stops: [], quickReplies: [], guideSources: [{ city: 'Park City', title: 'Park City & Canyons Village Ski Guide' }] });
    await setValue('best run for me');
    await submit();
    const byline = container.querySelector('.chatlab-msg.assistant .mapr-ai-byline');
    expect(byline?.textContent.replace(/\s+/g, ' ').trim()).toBe('Mapr AI');
    expect(container.querySelector('.mapr-guide-source').textContent).toBe('Guides I read for this: Park City & Canyons Village Ski Guide (Park City)');
    expect(container.querySelector('.chatlab-title').textContent.replace(/\s+/g, ' ').trim()).toBe('Mapr AI');
  });

  it('with Mapr AI off nothing is sent; the sheet asks, and Allow sends the waiting question', async () => {
    await act(async () => consent.setAiConsent(false, { write: async () => {} }));
    expect(container.textContent).toContain('Mapr AI is off');
    await setValue('tacos near me');
    await submit();
    expect(h.fetchJson).not.toHaveBeenCalled();
    const sheet = document.body.querySelector('.ai-consent-sheet');
    expect(sheet).not.toBeNull();
    expect(sheet.textContent).toContain('Meta Platforms');
    expect(sheet.textContent).toContain('Anthropic');
    expect(sheet.textContent).toContain('location');
    expect(sheet.textContent).toContain('offline check-in');
    await act(async () => inBody('Allow').click());
    expect(consent.aiConsent()).toBe('granted');
    expect(h.fetchJson).toHaveBeenCalledTimes(1);
    expect(lastBody().messages.at(-1)).toEqual({ role: 'user', content: 'tacos near me' });
  });

  it('asks on first open, and Not now records the answer and sends nothing', async () => {
    delete globalThis.__lhAiConsentDefault;
    consent._resetAiConsent();
    await act(async () =>
      root.render(
        <MemoryRouter>
          <Mapr key="fresh" />
        </MemoryRouter>
      )
    );
    expect(document.body.querySelector('.ai-consent-sheet')).not.toBeNull();
    await act(async () => inBody('Not now').click());
    await vi.waitFor(() => expect(consent.aiConsent()).toBe('declined'));
    expect(h.fetchJson).not.toHaveBeenCalled();
  });
});
