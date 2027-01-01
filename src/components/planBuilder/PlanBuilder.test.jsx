// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { readFileSync } from 'node:fs';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../lib/smartSearch', () => ({ useSmartCitySearch: () => ({ cities: [], loading: false }) }));
vi.mock('../LandmarkThumb', () => ({
  default: ({ landmark, creditPlacement, size, width, height }) => (
    <span className="thumb" data-credit-placement={creditPlacement} data-size={`${width ?? size}x${height ?? size}`}>
      {landmark?.name}
    </span>
  ),
}));
vi.mock('./PlanMap', () => ({
  default: ({ stops, start, focusStart, focusStop, claimedMap }) => (
    <div
      className="pb-map"
      data-testid="plan-map"
      data-claimed={claimedMap ? Object.keys(claimedMap).filter((k) => claimedMap[k]).join(',') : ''}
      data-start={start?.name || ''}
      data-focus={focusStart ? `${focusStart.lat},${focusStart.lng}` : ''}
      data-stop-focus={focusStop ? `${focusStop.lat},${focusStop.lng}#${focusStop.seq}` : ''}
    >
      {stops.length} pins
    </div>
  ),
}));
// Where you are (GeoContext): no fix unless a test sets one.
const geo = vi.hoisted(() => ({ coords: null, loading: false }));
vi.mock('../../lib/GeoContext', () => ({ useGeo: () => geo }));
// The address field: a stand-in whose onSelect a test calls.
const auto = vi.hoisted(() => ({ last: null }));
vi.mock('../LocationAutocomplete', () => ({
  default: (props) => {
    auto.last = props;
    return (
      <input
        id={props.id}
        name={props.name}
        value={props.value}
        aria-required={props.required ? 'true' : undefined}
        aria-invalid={props.invalid ? 'true' : undefined}
        aria-describedby={props.describedBy || undefined}
        onChange={(e) => props.onChange(e.target.value)}
      />
    );
  },
}));
// Google's answers (useListGoogleRatings looks the options up at once):
// `rate(landmark)` decides each one. No rating unless a test says so. A test
// that sets `hold` (a promise) keeps every answer back until it resolves.
// Reviews asks for every option in one batch (loadLandmarkRatingsBatch):
// `batches` keeps each batch's ids, `message` is what a limit would say.
const google = vi.hoisted(() => ({ rate: () => ({ google: null, googleNoRating: true }), calls: [], batches: [], hold: null, message: '' }));
vi.mock('../../lib/landmarkRatings', () => ({
  LOOKUP_DELAY_MS: 0,
  RATING_PRIORITY: { page: 0, nextPage: 1, normal: 2 },
  loadLandmarkRatings: (l) => {
    google.calls.push(l.id);
    return Promise.resolve(google.hold).then(() => google.rate(l));
  },
  loadLandmarkRatingsBatch: (list) => {
    google.batches.push(list.map((l) => l.id));
    return Promise.resolve(google.hold).then(() => {
      const answers = {};
      let signedOut = false;
      for (const l of list) {
        google.calls.push(l.id);
        const a = google.rate(l);
        if (a?.signedOut) signedOut = true;
        else if (a?.google || a?.googleNoRating) answers[l.id] = a;
      }
      return { answers: signedOut ? {} : answers, signedOut, message: google.message };
    });
  },
}));
const checkinProps = vi.hoisted(() => ({ last: null }));
vi.mock('./TripCheckinStep', () => ({
  default: (props) => {
    checkinProps.last = props;
    return (
      <div data-testid="trip-checkin">
        <h1 ref={props.titleRef}>Check in</h1>
        {props.trip?.name} · {props.mode}
      </div>
    );
  },
}));
const hapticSuccess = vi.hoisted(() => vi.fn());
vi.mock('../../lib/haptics', () => ({ success: () => hapticSuccess() }));
// jsdom has no Web Animations API: a spy stands in and records what pulsed
// (only the success pulse's scale keyframes, not a sheet's slide).
const pulsed = vi.hoisted(() => []);
Element.prototype.animate = function animate(keyframes) {
  if (keyframes?.some?.((k) => 'scale' in k)) pulsed.push(this);
  return { cancel() {}, finished: Promise.resolve() };
};

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  checkinProps.last = null;
  hapticSuccess.mockClear();
  pulsed.length = 0;
  geo.coords = null;
  geo.loading = false;
  auto.last = null;
  google.rate = () => ({ google: null, googleNoRating: true });
  google.calls.length = 0;
  google.batches.length = 0;
  google.hold = null;
  google.message = '';
});

async function render(props = {}) {
  const { default: PlanBuilder } = await import('./PlanBuilder.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const onStart = vi.fn();
  const onStepChange = vi.fn();
  await act(async () => root.render(<PlanBuilder mode="onboarding" onStart={onStart} onStepChange={onStepChange} {...props} />));
  // The plan screen's map is lazy; let it settle.
  return { el: container, onStart, onStepChange };
}

const $ = (sel) => container.querySelector(sel);
const $$ = (sel) => [...container.querySelectorAll(sel)];
const title = () => $('h1').textContent;
const click = (node) => act(async () => node.click());
// The summary sheet slides out before it unmounts (lib/glassMotion.js).
const sheetGone = () => act(() => new Promise((r) => setTimeout(r, 800)));
const next = () => $('.pb-next');
const startVisit = () => [...container.querySelectorAll('button')].find((b) => b.textContent === 'Start Your Visit');
const progress = () => $('[role="progressbar"]');
// Polls `check` (inside act, so effects and timers settle between tries)
// until it stops throwing, or fails with its last error after `timeout` ms.
async function waitFor(check, { timeout = 5000, interval = 10 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    try {
      return check();
    } catch (err) {
      if (Date.now() > end) throw err;
    }
    await act(async () => {
      await new Promise((r) => setTimeout(r, interval));
    });
  }
}

async function toPick() {
  await click($$('.pb-city').find((b) => b.textContent.includes('Miami')));
  await click($('.pb-cat'));
  await click(next());
}

async function toPlan() {
  await toPick();
  const boxes = $$('[role="checkbox"]');
  await click(boxes[0]);
  await click(boxes[1]);
  await click(next());
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

// Where you're starting from, picked from the field's suggestions (Start
// Your Visit waits for one). By default a home in Philadelphia, far from
// the Miami trip: it counts as your answer but isn't a stop, so the trip
// is the one the picks make.
const FAR_HOME = { primary: 'Home', lat: 39.9526, lng: -75.1652, how: 'tap' };
async function giveStart(place = FAR_HOME) {
  await act(async () => auto.last.onSelect(place));
}

describe('PlanBuilder', () => {
  it('opens on the city screen with the six cities, a search box and Mapr', async () => {
    const { onStepChange } = await render();
    expect(title()).toBe('Where are you going?');
    expect($$('.pb-city').map((b) => b.textContent)).toEqual([...['Miami', 'Villanova / Philly', 'Milan / Monza', 'Lake Como', 'Abacos', 'Park City'].map((c) => expect.stringContaining(c)), 'Pick another city']);
    expect($('input[name="region-search"]')).not.toBeNull();
    expect($('.nl-mapr').textContent).toContain("I'll help you plan it");
    expect(onStepChange).toHaveBeenLastCalledWith('city');
    expect($('[role="progressbar"]').getAttribute('aria-valuenow')).toBe('1');
    expect($('.pb-back')).toBeNull();
  });

  it("the city tiles put the photo credit in the top corner, clear of the city's name", async () => {
    await render();
    const thumbs = $$('.pb-city .thumb');
    expect(thumbs.length).toBeGreaterThan(0);
    for (const t of thumbs) expect(t.dataset.creditPlacement).toBe('badge-top');
  });

  it('"Pick another city", after the six cities, opens the city search', async () => {
    await render();
    const other = $$('.pb-city').at(-1);
    expect(other.textContent).toBe('Pick another city');
    expect(other.classList.contains('pb-city-other')).toBe(true);
    await click(other);
    expect(document.activeElement).toBe($('input[name="region-search"]'));
    // Still on the city screen.
    expect(title()).toBe('Where are you going?');
  });

  it('goes city, categories, pick, plan in order and gates Next', async () => {
    const { onStepChange } = await render();
    await click($$('.pb-city').find((b) => b.textContent.includes('Miami')));
    expect(title()).toBe('What do you want to explore in Miami?');
    expect(container.textContent).toContain('Choose one or more.');
    expect(next().disabled).toBe(true);
    await click($('.pb-cat'));
    expect($('.pb-cat').getAttribute('aria-pressed')).toBe('true');
    expect(next().disabled).toBe(false);
    await click(next());

    expect(title()).toBe('Pick the landmarks you want to visit.');
    expect(container.textContent).toContain('Recommended for Miami');
    expect(next().disabled).toBe(true);
    const boxes = $$('[role="checkbox"]');
    expect(boxes.length).toBeGreaterThan(1);
    expect($('.pb-pick-open').textContent).toMatch(/~\d+(\.5)? (min|h)/);
    await click(boxes[0]);
    expect(boxes[0].getAttribute('aria-checked')).toBe('true');
    expect(next().disabled).toBe(false);
    await click(boxes[1]);
    await click(next());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(title()).toBe('Your First Trip');
    expect(container.textContent).toMatch(/1 day · 2 stops · ~/);
    expect($$('.pb-stop')).toHaveLength(2);
    expect($('.pb-stop').textContent).toMatch(/\d{1,2}:\d\d (AM|PM) · /);
    expect(onStepChange.mock.calls.map((c) => c[0])).toEqual(['city', 'categories', 'pick', 'plan']);
    expect($('[role="progressbar"]').getAttribute('aria-valuenow')).toBe('4');
  });

  // Owner, 2026-12-16: Next works the moment the step's choice is made, and
  // while it's off the screen says why, right beside it, in a line that's
  // always there (so it never moves Next).
  it('Next works the moment a choice is made; while it is off, the reason shows beside it (onboarding)', async () => {
    await render({ steady: true });
    await click($$('.pb-city').find((b) => b.textContent.includes('Miami')));
    const why = () => $('.pb-foot .pb-next-why');
    const line = why();
    expect(next().disabled).toBe(true);
    expect(line.textContent).toBe('Choose at least one to go on.');
    expect(next().getAttribute('aria-describedby')).toBe(line.id);
    await click($('.pb-cat'));
    expect(next().disabled).toBe(false);
    expect(why()).toBe(line);
    expect(line.textContent).toBe('');
    expect(next().style.pointerEvents).not.toBe('none');
    await click(next());

    expect(next().disabled).toBe(true);
    expect(why().textContent).toBe('Pick at least one landmark to go on.');
    await click($$('[role="checkbox"]')[0]);
    expect(next().disabled).toBe(false);
    expect(why().textContent).toBe('');
    // Unpicked again: off, and it says why again.
    await click($$('[role="checkbox"]')[0]);
    expect(next().disabled).toBe(true);
    expect(why().textContent).toBe('Pick at least one landmark to go on.');
  });

  // The Itinerary's planner doesn't pass `steady`: no reason line, as before.
  it('without steady (the Itinerary), Next has no reason line', async () => {
    await render({ mode: 'itinerary' });
    await click($$('.pb-city').find((b) => b.textContent.includes('Miami')));
    expect(next().disabled).toBe(true);
    expect($('.pb-next-why')).toBeNull();
    expect($('.oo-why')).toBeNull();
    expect(next().hasAttribute('aria-describedby')).toBe(false);
  });

  it('Back steps back and keeps what was picked', async () => {
    await render();
    await toPick();
    await click($('.pb-back'));
    expect(title()).toBe('What do you want to explore in Miami?');
    expect($('.pb-cat').getAttribute('aria-pressed')).toBe('true');
    await click($('.pb-back'));
    expect(title()).toBe('Where are you going?');
  });

  it('Start Your Visit hands the trip to the host', async () => {
    const { onStart } = await render();
    await toPlan();
    const start = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Start Your Visit');
    expect(start.className).toContain('pb-primary');
    await giveStart();
    await click(start);
    expect(onStart).toHaveBeenCalledTimes(1);
    const trip = onStart.mock.calls[0][0];
    expect(trip).toMatchObject({ cityId: 'miami', regionId: 'miami', cityLabel: 'Miami', name: 'Miami' });
    expect(trip.categoryIds).toHaveLength(1);
    expect(trip.stops).toHaveLength(2);
    expect(trip.schedule).toHaveLength(2);
    expect(trip.schedule[0].startLabel).toMatch(/^\d{1,2}:\d\d (AM|PM)$/);
    expect(trip.totalMinutes).toBeGreaterThan(0);
    for (const s of trip.stops) expect(Object.keys(s).sort()).toEqual(['id', 'image', 'lat', 'lng', 'name', 'regionId', 'typicalMinutes']);
  });

  it('in the itinerary the plan is headed "{city} trip" and the trip is named for the city', async () => {
    const { onStart } = await render({ mode: 'itinerary' });
    await toPlan();
    expect(title()).toBe('Miami trip');
    // No start needed in the Itinerary's planner.
    await click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Start Your Visit'));
    expect(onStart.mock.calls[0][0].name).toBe('Miami');
  });

  it('opens on categories for an initial city, and Close calls onClose', async () => {
    const onClose = vi.fn();
    await render({ initialCityId: 'philly', onClose });
    expect(title()).toBe('What do you want to explore in Villanova / Philly?');
    await click($('.pb-close'));
    expect(onClose).toHaveBeenCalled();
  });

  it('with onClose, the X sits top right on every step, the check-in too, opposite Back, and quits at once', async () => {
    const onClose = vi.fn();
    const { onStart } = await render({ mode: 'itinerary', withCheckin: true, onClose });
    // The X is the top bar's last item, Back (or its spacer) the first.
    const xOnTop = () => {
      const top = $('.pb-top');
      const x = top.lastElementChild;
      expect(x.matches('button.pb-close')).toBe(true);
      expect(x.getAttribute('aria-label')).toBe('Close');
      expect($$('.pb-close')).toHaveLength(1);
      expect(top.firstElementChild.matches('.pb-back, .pb-top-spacer')).toBe(true);
    };
    xOnTop();
    expect($('.pb-back')).toBeNull();
    await click($$('.pb-city').find((b) => b.textContent.includes('Miami')));
    xOnTop();
    expect($('.pb-top').firstElementChild.matches('.pb-back')).toBe(true);
    await click($('.pb-cat'));
    await click(next());
    xOnTop();
    const boxes = $$('[role="checkbox"]');
    await click(boxes[0]);
    await click(next());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(title()).toBe('Miami trip');
    xOnTop();
    await giveStart();
    await click(startVisit());
    expect($('[data-testid="trip-checkin"]')).not.toBeNull();
    xOnTop();
    expect(onClose).not.toHaveBeenCalled();
    // No confirmation: one tap is the quit.
    await click($('.pb-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[role="dialog"], [role="alertdialog"]')).toBeNull();
  });

  it('Start Your Visit buzzes once and pulses the check-in title as it shows', async () => {
    await render({ mode: 'itinerary', withCheckin: true });
    await toPlan();
    expect(hapticSuccess).not.toHaveBeenCalled();
    expect(pulsed).toHaveLength(0);
    await giveStart();
    await click(startVisit());
    expect(hapticSuccess).toHaveBeenCalledTimes(1);
    expect(pulsed).toHaveLength(1);
    expect(pulsed[0].textContent).toBe('Check in');
  });

  it('an X before Start Your Visit hands nothing over', async () => {
    const onClose = vi.fn();
    const { onStart } = await render({ onClose });
    await toPlan();
    await click($('.pb-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onStart).not.toHaveBeenCalled();
    expect(hapticSuccess).not.toHaveBeenCalled();
  });

  it('without onClose there is no X', async () => {
    await render();
    expect($('.pb-close')).toBeNull();
    await toPick();
    expect($('.pb-close')).toBeNull();
  });

  it('with onGoBack (onboarding): Go Back left of the main button on every step; the city step\'s goes to the host', async () => {
    const onGoBack = vi.fn();
    await render({ onGoBack });
    const goBack = () => $('.pb-foot .go-back');
    const row = () => [...goBack().parentElement.children].map((b) => b.textContent);
    // The city step has no main button: Go Back alone, and it's the host's.
    expect(title()).toBe('Where are you going?');
    expect($$('.pb-foot button').map((b) => b.textContent)).toEqual(['Go Back']);
    await click(goBack());
    expect(onGoBack).toHaveBeenCalledTimes(1);
    expect(title()).toBe('Where are you going?');
    await toPick();
    expect(row()).toEqual(['Go Back', 'Next']);
    // The pick step's Go Back: the categories, still picked.
    await click(goBack());
    expect(title()).toBe('What do you want to explore in Miami?');
    expect($('.pb-cat').getAttribute('aria-pressed')).toBe('true');
    expect(row()).toEqual(['Go Back', 'Next']);
    await click(goBack());
    expect(title()).toBe('Where are you going?');
    expect(onGoBack).toHaveBeenCalledTimes(1);
    // The same city again: its categories are still picked.
    await click($$('.pb-city').find((b) => b.textContent.includes('Miami')));
    expect($('.pb-cat').getAttribute('aria-pressed')).toBe('true');
    await click(next());
    const boxes = $$('[role="checkbox"]');
    await click(boxes[0]);
    await click(boxes[1]);
    await click(next());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(row()).toEqual(['Go Back', 'Start Your Visit']);
    await click(goBack());
    expect(title()).toBe('Pick the landmarks you want to visit.');
    expect($$('[role="checkbox"]').filter((b) => b.getAttribute('aria-checked') === 'true')).toHaveLength(2);
  });

  it('without onGoBack (the Itinerary) there is no Go Back', async () => {
    await render();
    expect($('.go-back')).toBeNull();
    expect($('.pb-foot')).toBeNull();
    await toPlan();
    expect($('.go-back')).toBeNull();
  });

  it('four steps by default: Start Your Visit hands the trip over and stays on the plan', async () => {
    const { onStart, onStepChange } = await render();
    expect(progress().getAttribute('aria-valuemax')).toBe('4');
    expect(progress().getAttribute('aria-label')).toBe('Step 1 of 4');
    expect($$('.pb-progress-seg')).toHaveLength(4);
    await toPlan();
    await giveStart();
    await click(startVisit());
    expect(onStart).toHaveBeenCalledTimes(1);
    expect($('[data-testid="trip-checkin"]')).toBeNull();
    expect(onStepChange.mock.calls.map((c) => c[0])).not.toContain('checkin');
  });

  it('withCheckin: five steps, and Start Your Visit goes on to the check-in with the trip', async () => {
    const onSkip = vi.fn();
    const { onStart, onStepChange } = await render({ mode: 'itinerary', withCheckin: true, checkinProps: { mode: 'real', uid: 'me', onSkip } });
    expect(progress().getAttribute('aria-valuemax')).toBe('5');
    expect(progress().getAttribute('aria-label')).toBe('Step 1 of 5');
    expect($$('.pb-progress-seg')).toHaveLength(5);
    await toPlan();
    expect(progress().getAttribute('aria-valuenow')).toBe('4');
    await giveStart();
    await click(startVisit());
    expect(onStart).toHaveBeenCalledTimes(1);
    const trip = onStart.mock.calls[0][0];
    // Step 5: the check-in, with the trip that was just started.
    expect($('[data-testid="trip-checkin"]')).not.toBeNull();
    expect(progress().getAttribute('aria-valuenow')).toBe('5');
    expect(progress().getAttribute('aria-label')).toBe('Step 5 of 5');
    expect($$('.pb-progress-seg.is-on')).toHaveLength(5);
    expect(checkinProps.last.trip).toBe(trip);
    expect(checkinProps.last).toMatchObject({ mode: 'real', uid: 'me', onSkip });
    expect(onStepChange).toHaveBeenLastCalledWith('checkin');
    // No Next or Start Your Visit under the check-in: it has its own buttons.
    expect($('.pb-foot')).toBeNull();
    // Back returns to the plan.
    await click($('.pb-back'));
    expect(title()).toBe('Miami trip');
    expect($('[data-testid="trip-checkin"]')).toBeNull();
    expect(startVisit()).toBeTruthy();
  });

  it('the pick banner shows the LH logo; every other Mapr line keeps the spark', async () => {
    await render();
    expect($('.nl-mapr .nl-spark')).not.toBeNull();
    expect($('.nl-mapr-logo')).toBeNull();
    await toPick();
    const logo = $('.nl-mapr .nl-mapr-logo');
    expect(logo.getAttribute('src')).toBe('/logo.png');
    expect(logo.getAttribute('alt')).toBe('');
    expect($('.nl-mapr .nl-spark')).toBeNull();
    expect($('.nl-mapr').textContent).toContain("I put the places I'd start with at the top.");
    await click($$('[role="checkbox"]')[0]);
    await click(next());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect($('.nl-mapr .nl-spark')).not.toBeNull();
    expect($('.nl-mapr-logo')).toBeNull();
  });

  it('a row opens the quick summary; its own check box picks', async () => {
    await render();
    await toPick();
    const row = $('.pb-pick');
    const name = row.querySelector('.pb-pick-name').textContent;
    const box = row.querySelector('[role="checkbox"]');
    expect(box.tagName).toBe('BUTTON');
    expect(box.getAttribute('aria-label')).toBe(`Add ${name}`);
    expect(box.getAttribute('aria-checked')).toBe('false');
    expect(row.querySelector('.pb-pick-open').contains(box)).toBe(false);

    // The box picks without opening anything.
    await click(box);
    expect(box.getAttribute('aria-checked')).toBe('true');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await click(box);
    expect(box.getAttribute('aria-checked')).toBe('false');

    // The row opens the summary, without picking.
    const open = row.querySelector('.pb-pick-open');
    open.focus();
    await click(open);
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(box.getAttribute('aria-checked')).toBe('false');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent).toBe(name);
    expect(document.activeElement).toBe(dialog);
    expect(dialog.querySelector('.thumb').textContent).toBe(name);
    expect(dialog.querySelector('.pb-sheet-summary').textContent.length).toBeGreaterThan(0);
    expect(dialog.querySelector('.pb-sheet-meta').textContent).toMatch(/^Typical visit: ~\d+(\.5)? (min|h)$/);
    expect(dialog.textContent).not.toMatch(/best|famous|iconic|must-see|\$|★|stars?\b/i);

    // Add to my plan picks it, and the button turns into Remove.
    const toggleBtn = () => [...dialog.querySelectorAll('button')].find((b) => /my plan/.test(b.textContent));
    expect(toggleBtn().textContent).toBe('Add to my plan');
    await click(toggleBtn());
    expect(box.getAttribute('aria-checked')).toBe('true');
    expect(toggleBtn().textContent).toBe('Remove from my plan');
    await click(toggleBtn());
    expect(box.getAttribute('aria-checked')).toBe('false');
    await click(toggleBtn());

    // Escape closes it, and focus goes back to the row.
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await sheetGone();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(open);
    expect(box.getAttribute('aria-checked')).toBe('true');
    expect(next().disabled).toBe(false);

    // The backdrop and Close close it too.
    await click(open);
    await click(document.querySelector('.modal-backdrop'));
    await sheetGone();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await click(open);
    await click([...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === 'Close'));
    await sheetGone();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('a tap on a row while the summary is still sliding out opens it, and stays open', async () => {
    await render();
    await toPick();
    const rows = [...document.querySelectorAll('.pb-pick')];
    const nameOf = (r) => r.querySelector('.pb-pick-name').textContent;
    const shown = () => document.querySelectorAll('[role="dialog"]');
    const closeBtn = () => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === 'Close');

    // The same row, re-tapped mid-exit.
    await click(rows[0].querySelector('.pb-pick-open'));
    await click(closeBtn());
    expect(shown()).toHaveLength(0);
    await click(rows[0].querySelector('.pb-pick-open'));
    expect(shown()).toHaveLength(1);
    await sheetGone();
    expect(shown()).toHaveLength(1);
    expect(shown()[0].textContent).toContain(nameOf(rows[0]));
    expect(document.querySelectorAll('.modal-backdrop')).toHaveLength(1);

    // Another row, tapped mid-exit.
    await click(closeBtn());
    await click(rows[1].querySelector('.pb-pick-open'));
    await sheetGone();
    expect(shown()).toHaveLength(1);
    expect(shown()[0].textContent).toContain(nameOf(rows[1]));
  });

  it('with a location fix, the first stop is the pick nearest you; the field and "Use My Current Location" are there', async () => {
    const { categoriesFor, planCityFor, recommendedLandmarks } = await import('../../lib/planBuilder');
    const miami = planCityFor('miami');
    const options = recommendedLandmarks(miami, [categoriesFor(miami)[0].id]);
    // Standing at the second pick.
    geo.coords = { lat: options[1].lat, lng: options[1].lng, accuracy: 10 };
    const { onStart } = await render();
    await toPlan();
    expect($('#pb-start')).not.toBeNull();
    expect($('.pb-stop-name').textContent).toBe(options[1].name);
    // A fix is not a start you picked: the map doesn't zoom to it, and
    // Start Your Visit still waits.
    expect($('[data-testid="plan-map"]').dataset.focus).toBe('');
    expect(startVisit().getAttribute('aria-disabled')).toBe('true');
    await click(startVisit());
    expect(onStart).not.toHaveBeenCalled();
    // "Use My Current Location" is the answer. As on the Itinerary, where
    // you are is never a numbered stop and the map doesn't zoom to it; the
    // stops are ordered from there.
    const here = $('.pb-start-gps');
    expect(here.textContent).toBe('Use My Current Location');
    expect(here.getAttribute('aria-pressed')).toBe('false');
    await click(here);
    expect(here.getAttribute('aria-pressed')).toBe('true');
    expect($('#pb-start').value).toBe('Your Current Location');
    expect($('.pb-stop-start')).toBeNull();
    expect($$('.pb-stop-num').map((n) => n.textContent)).toEqual(['1', '2']);
    expect($('[data-testid="plan-map"]').dataset.focus).toBe('');
    expect(startVisit().hasAttribute('aria-disabled')).toBe(false);
    await click(startVisit());
    const trip = onStart.mock.calls[0][0];
    expect(trip.start).toBeNull();
    expect(trip.stops[0].id).toBe(options[1].id);
    expect(trip.schedule[0].travelMinutesFromPrev).toBe(0);
  });

  it('no fix, or one far from the trip: no "Use My Current Location"', async () => {
    await render();
    await toPlan();
    expect($('#pb-start')).not.toBeNull();
    expect($('.pb-start-gps')).toBeNull();
    act(() => root.unmount());
    container.remove();
    geo.coords = { lat: 39.9526, lng: -75.1652, accuracy: 10 };
    await render();
    await toPlan();
    expect($('.pb-start-gps')).toBeNull();
  });

  // Owner, 2026-12-16: "stays blocked until the user has put where they are
  // starting from".
  it('Start Your Visit is off until a starting point is picked, says why under it, and a tap goes to the field', async () => {
    const { onStart } = await render({ steady: true });
    await toPlan();
    const btn = startVisit();
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    expect(btn.disabled).toBe(false);
    expect(btn.getAttribute('aria-describedby')).toBe('pb-start-why');
    const why = $('#pb-start-why');
    expect(why.textContent).toBe("Add where you're starting from to start your visit.");
    // Under the button.
    expect(btn.closest('.pb-foot').lastElementChild).toBe(why);
    await click(btn);
    expect(onStart).not.toHaveBeenCalled();
    expect(hapticSuccess).not.toHaveBeenCalled();
    expect(document.activeElement).toBe($('#pb-start'));
    // Typing alone isn't a start: only a picked suggestion is.
    await act(async () => auto.last.onChange('My hot'));
    expect(startVisit().getAttribute('aria-disabled')).toBe('true');
    expect($('#pb-start-why').textContent).toBe('Pick an address from the list to start your visit.');
    await giveStart({ primary: 'My hotel', lat: 25.79, lng: -80.13, how: 'tap' });
    expect(startVisit().hasAttribute('aria-disabled')).toBe(false);
    expect(startVisit().hasAttribute('aria-describedby')).toBe(false);
    expect($('#pb-start-why').textContent).toBe('');
    await click(startVisit());
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart.mock.calls[0][0].start).toMatchObject({ name: 'My hotel', lat: 25.79, lng: -80.13 });
    // Typing again clears the start, and it's off again.
    await act(async () => auto.last.onChange('My hotel 2'));
    expect(startVisit().getAttribute('aria-disabled')).toBe('true');
  });

  // Owner, 2026-12-16: the map fills most of Your First Trip as it opens,
  // so it comes right after the title, the start field under it.
  it('Your First Trip: title, map, start field, then the summary and stops; the Itinerary keeps field then map', async () => {
    const order = () => {
      const all = [...$('.pb-body').querySelectorAll('.pb-title, .pb-map, .pb-start, .pb-summary, .nl-mapr, .pb-stops')];
      return all.map((n) => ['pb-title', 'pb-map', 'pb-start', 'pb-summary', 'nl-mapr', 'pb-stops'].find((c) => n.classList.contains(c)));
    };
    await render({ steady: true });
    await toPlan();
    await waitFor(() => expect($('.pb-map')).not.toBeNull());
    expect(order()).toEqual(['pb-title', 'pb-map', 'pb-start', 'pb-summary', 'nl-mapr', 'pb-stops']);
    act(() => root.unmount());
    container.remove();
    await render({ mode: 'itinerary' });
    await toPlan();
    await waitFor(() => expect($('.pb-map')).not.toBeNull());
    expect(order()).toEqual(['pb-title', 'pb-summary', 'nl-mapr', 'pb-start', 'pb-map', 'pb-stops']);
  });

  it("the map's height: the step's room less the title and the foot, 280px at least (onboarding)", () => {
    const css = readFileSync('src/components/planBuilder/PlanBuilder.css', 'utf8');
    const at = css.indexOf('.oof-plan .pb-map {');
    const rule = css.slice(at, css.indexOf('}', at));
    expect(rule).toMatch(/height: max\(280px, calc\(var\(--oo-avail-h, calc\(100dvh - 40px\)\) - 184px\)\)/);
  });

  // Tester, 2026-12-16: typing "Bayside" and leaving the field took the top
  // suggestion for you (LocationAutocomplete's blur pick) and unblocked Start.
  it("Your First Trip: the top row taken when the field loses focus isn't a pick; a tap or Enter is. The Itinerary keeps the blur pick", async () => {
    await render({ steady: true });
    await toPlan();
    await act(async () => auto.last.onChange('Bayside'));
    await act(async () => auto.last.onSelect({ primary: 'Bayside Marketplace', lat: 25.778, lng: -80.186, how: 'blur' }));
    expect(startVisit().getAttribute('aria-disabled')).toBe('true');
    expect($('#pb-start').value).toBe('Bayside');
    expect($('#pb-start-why').textContent).toBe('Pick an address from the list to start your visit.');
    await act(async () => auto.last.onSelect({ primary: 'Bayside Marketplace', lat: 25.778, lng: -80.186, how: 'enter' }));
    expect(startVisit().hasAttribute('aria-disabled')).toBe(false);
    expect($('#pb-start').value).toBe('Bayside Marketplace');
    act(() => root.unmount());
    container.remove();
    const { onStart } = await render({ mode: 'itinerary' });
    await toPlan();
    await act(async () => auto.last.onSelect({ primary: 'Bayside Marketplace', lat: 25.778, lng: -80.186, how: 'blur' }));
    expect($('#pb-start').value).toBe('Bayside Marketplace');
    await click(startVisit());
    expect(onStart.mock.calls[0][0].start).toMatchObject({ name: 'Bayside Marketplace' });
  });

  // Owner, 2026-12-16: no location and an address search that finds
  // nothing must never strand you.
  it('"Start at my first stop" (no location needed) counts as a starting point: stop 1 stays first, unnumbered', async () => {
    const { onStart } = await render({ steady: true });
    await toPlan();
    expect($('.pb-start-gps')).toBeNull();
    const first = $$('.pb-stop-name').map((n) => n.textContent);
    // A search that went nowhere: typed, nothing picked.
    await act(async () => auto.last.onChange('Nowhere Hotel'));
    expect($('#pb-start-why').textContent).toBe('Pick an address from the list to start your visit.');
    const btn = $('.pb-start-first');
    expect(btn.textContent).toBe('Start at my first stop');
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    await click(btn);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect($('#pb-start').value).toBe(`Starting point: ${first[0]}`);
    expect($$('.pb-stop-name').map((n) => n.textContent)).toEqual(first);
    expect($('.pb-stop-start')).toBeNull();
    expect($('[data-testid="plan-map"]').dataset.focus).toBe('');
    expect(startVisit().hasAttribute('aria-disabled')).toBe(false);
    expect($('#pb-start-why').textContent).toBe('');
    await click(startVisit());
    const trip = onStart.mock.calls[0][0];
    expect(trip.start).toBeNull();
    expect(trip.stops[0].name).toBe(first[0]);
  });

  // Item 18 (owner, 2026-12-18): the start field is required on Your First
  // Trip and looks it (red ring, "Required" in red) until a start is set.
  describe('Your First Trip: the start field reads as required until a start is set', () => {
    const field = () => $('#pb-start');
    const box = () => $('.pb-start');
    const isRed = () => {
      expect(box().classList.contains('pb-start-missing')).toBe(true);
      expect(field().getAttribute('aria-required')).toBe('true');
      expect(field().getAttribute('aria-invalid')).toBe('true');
      expect(field().getAttribute('aria-describedby')).toBe('pb-start-why');
      expect($('.pb-start-req').textContent).toBe('Required');
    };
    const isClear = () => {
      expect(box().classList.contains('pb-start-missing')).toBe(false);
      expect(box().classList.contains('pb-start-required')).toBe(true);
      expect(field().getAttribute('aria-required')).toBe('true');
      expect(field().hasAttribute('aria-invalid')).toBe(false);
      expect(field().hasAttribute('aria-describedby')).toBe(false);
    };

    it('red when empty and with typed-not-picked text; clear after a pick, and red again on typing', async () => {
      await render({ steady: true });
      await toPlan();
      isRed();
      // The label stays the question; "Required" sits beside it, not in it.
      expect($('label[for="pb-start"]').textContent).toBe('Where are you starting from?');
      expect($('.pb-start-req').getAttribute('aria-hidden')).toBe('true');
      await act(async () => auto.last.onChange('Bayside'));
      isRed();
      // The blur pick isn't a pick: still red.
      await act(async () => auto.last.onSelect({ primary: 'Bayside Marketplace', lat: 25.778, lng: -80.186, how: 'blur' }));
      isRed();
      await giveStart({ primary: 'Bayside Marketplace', lat: 25.778, lng: -80.186, how: 'tap' });
      isClear();
      await act(async () => auto.last.onChange('Bayside M'));
      isRed();
    });

    it('clear after "Use My Current Location"', async () => {
      const { categoriesFor, planCityFor, recommendedLandmarks } = await import('../../lib/planBuilder');
      const miami = planCityFor('miami');
      const options = recommendedLandmarks(miami, [categoriesFor(miami)[0].id]);
      geo.coords = { lat: options[1].lat, lng: options[1].lng, accuracy: 10 };
      await render({ steady: true });
      await toPlan();
      isRed();
      await click($('.pb-start-gps'));
      isClear();
    });

    it('clear after "Start at my first stop"', async () => {
      await render({ steady: true });
      await toPlan();
      isRed();
      await click($('.pb-start-first'));
      isClear();
    });

    it("the Itinerary's planner is never red or required", async () => {
      await render({ mode: 'itinerary' });
      await toPlan();
      expect(box().classList.contains('pb-start-required')).toBe(false);
      expect(box().classList.contains('pb-start-missing')).toBe(false);
      expect($('.pb-start-req')).toBeNull();
      expect(field().hasAttribute('aria-required')).toBe(false);
      expect(field().hasAttribute('aria-invalid')).toBe(false);
      expect(field().hasAttribute('aria-describedby')).toBe(false);
      await act(async () => auto.last.onChange('Bayside'));
      expect(box().classList.contains('pb-start-missing')).toBe(false);
      expect(field().hasAttribute('aria-invalid')).toBe(false);
    });

    it('the red is a color change only (no shake), light and dark tokens set', () => {
      const css = readFileSync('src/components/planBuilder/PlanBuilder.css', 'utf8');
      expect(css).toMatch(/--pb-required: #d70015;/);
      expect(css).toMatch(/--pb-required: #ff6961;/);
      const at = css.indexOf('.pb .pb-start-missing .autocomplete > input {');
      expect(css.slice(at, css.indexOf('}', at))).toMatch(/box-shadow: inset 0 0 0 2px var\(--pb-required\)/);
      expect(css).not.toMatch(/pb-start[^{]*\{[^}]*animation/);
    });
  });

  it("the Itinerary's planner has no \"Start at my first stop\"", async () => {
    await render({ mode: 'itinerary' });
    await toPlan();
    expect($('.pb-start-first')).toBeNull();
  });

  it('a tap on a stop in the list flies the map to it, again on a second tap', async () => {
    await render();
    await toPlan();
    const map = () => $('[data-testid="plan-map"]').dataset.stopFocus;
    expect(map()).toBe('');
    const trip = () => $$('.pb-stop-name').map((n) => n.textContent);
    const { categoriesFor, planCityFor, recommendedLandmarks } = await import('../../lib/planBuilder');
    const miami = planCityFor('miami');
    const options = recommendedLandmarks(miami, [categoriesFor(miami)[0].id]);
    const second = options.find((l) => l.name === trip()[1]);
    const rows = $$('.pb-stop-go');
    expect(rows).toHaveLength(2);
    expect(rows[1].tagName).toBe('BUTTON');
    expect(rows[1].textContent).toContain('show on the map');
    await click(rows[1]);
    expect(map()).toBe(`${second.lat},${second.lng}#1`);
    await click(rows[1]);
    expect(map()).toBe(`${second.lat},${second.lng}#2`);
    // The start row too.
    await giveStart({ primary: 'My hotel', lat: second.lat + 0.01, lng: second.lng, how: 'tap' });
    await click($('.pb-stop-start .pb-stop-go'));
    expect(map()).toBe(`${second.lat + 0.01},${second.lng}#3`);
  });

  it('with no location, asks where you start, keeps the usual order until then, then orders from there', async () => {
    const { buildTrip, categoriesFor, planCityFor, recommendedLandmarks } = await import('../../lib/planBuilder');
    const miami = planCityFor('miami');
    const options = recommendedLandmarks(miami, [categoriesFor(miami)[0].id]);
    const usual = buildTrip({ mode: 'onboarding', city: miami, picks: options.slice(0, 2) }).stops.map((s) => s.name);
    const { onStart } = await render();
    await toPlan();
    expect($('label[for="pb-start"]').textContent).toBe('Where are you starting from?');
    expect($('#pb-start')).not.toBeNull();
    expect($$('.pb-stop-name').map((n) => n.textContent)).toEqual(usual);

    // Start next to the stop that's second today: it moves to first, after
    // the start itself (stop 1).
    const other = options.slice(0, 2).find((l) => l.name === usual[1]);
    await act(async () => auto.last.onSelect({ primary: 'My hotel', lat: other.lat, lng: other.lng, how: 'tap' }));
    expect($$('.pb-stop-name').map((n) => n.textContent)).toEqual(['My hotel', usual[1], usual[0]]);
    expect($('#pb-start').value).toBe('My hotel');
    await click(startVisit());
    expect(onStart.mock.calls[0][0].stops[0].id).toBe(other.id);
  });

  it('a fix far from the city (Philadelphia, planning Miami) counts as none: it asks where you start', async () => {
    const { buildTrip, categoriesFor, planCityFor, recommendedLandmarks } = await import('../../lib/planBuilder');
    const miami = planCityFor('miami');
    const options = recommendedLandmarks(miami, [categoriesFor(miami)[0].id]);
    const usual = buildTrip({ mode: 'onboarding', city: miami, picks: options.slice(0, 2) }).stops.map((s) => s.name);
    geo.coords = { lat: 39.9526, lng: -75.1652, accuracy: 10 };
    await render();
    await toPlan();
    expect($('label[for="pb-start"]').textContent).toBe('Where are you starting from?');
    expect($$('.pb-stop-name').map((n) => n.textContent)).toEqual(usual);
    const other = options.slice(0, 2).find((l) => l.name === usual[1]);
    await act(async () => auto.last.onSelect({ primary: 'My hotel', lat: other.lat, lng: other.lng, how: 'tap' }));
    expect($$('.pb-stop-name').map((n) => n.textContent).slice(0, 2)).toEqual(['My hotel', usual[1]]);
  });

  // Owner, 2026-12-14: a start you entered is stop 1, the landmarks count on
  // from 2, and the header counts it.
  it('a start you picked is stop 1 in the list and on the map, and the header counts it', async () => {
    const { categoriesFor, planCityFor, recommendedLandmarks } = await import('../../lib/planBuilder');
    const miami = planCityFor('miami');
    const options = recommendedLandmarks(miami, [categoriesFor(miami)[0].id]);
    const { onStart } = await render();
    await toPlan();
    // No start yet: the landmarks are 1 and 2.
    expect($$('.pb-stop-num').map((n) => n.textContent)).toEqual(['1', '2']);
    expect($('.pb-summary').textContent).toMatch(/ · 2 stops · /);
    expect($('[data-testid="plan-map"]').dataset.start).toBe('');
    expect($('[data-testid="plan-map"]').dataset.focus).toBe('');
    expect($('.pb-stop-start')).toBeNull();

    // A start about 2 km from the first pick.
    await act(async () => auto.last.onSelect({ primary: 'My hotel', lat: options[0].lat + 0.018, lng: options[0].lng, how: 'tap' }));
    expect($$('.pb-stop-num').map((n) => n.textContent)).toEqual(['1', '2', '3']);
    expect($('.pb-stop-start .pb-stop-name').textContent).toBe('My hotel');
    expect($('.pb-stop-start .pb-stop-time').textContent).toMatch(/^Starting point · \d{1,2}:\d\d (AM|PM)$/);
    expect($('.pb-summary').textContent).toMatch(/ · 3 stops · /);
    expect($('[data-testid="plan-map"]').dataset.start).toBe('My hotel');
    // The map zooms into the start you picked (PlanMap's focusStart).
    expect($('[data-testid="plan-map"]').dataset.focus).toBe(`${options[0].lat + 0.018},${options[0].lng}`);
    // The travel from the start to the first landmark sits between 1 and 2.
    const rows = $$('.pb-stops > li');
    expect(rows[0].className).toContain('pb-stop-start');
    expect(rows[1].className).toBe('pb-leg');
    expect(rows[1].textContent).toMatch(/min/);

    await click(startVisit());
    const trip = onStart.mock.calls[0][0];
    expect(trip.start).toMatchObject({ name: 'My hotel', lat: options[0].lat + 0.018, lng: options[0].lng });
    // The saved stops stay the landmarks only.
    expect(trip.stops).toHaveLength(2);
    expect(trip.schedule[0].travelMinutesFromPrev).toBeGreaterThan(0);
  });

  it('the start field shows while the location is still loading, and a start typed then stays when a near fix lands', async () => {
    const { default: PlanBuilder } = await import('./PlanBuilder.jsx');
    const { categoriesFor, planCityFor, recommendedLandmarks } = await import('../../lib/planBuilder');
    const miami = planCityFor('miami');
    const options = recommendedLandmarks(miami, [categoriesFor(miami)[0].id]);
    geo.loading = true;
    await render();
    await toPlan();
    expect($('label[for="pb-start"]').textContent).toBe('Where are you starting from?');
    expect($$('.pb-stop')).toHaveLength(2);
    await act(async () => auto.last.onChange('My hot'));
    geo.coords = { lat: options[1].lat, lng: options[1].lng, accuracy: 10 };
    geo.loading = false;
    await act(async () => root.render(<PlanBuilder mode="onboarding" />));
    expect($('#pb-start').value).toBe('My hot');
    // The fix orders the stops, and offers itself as the start.
    expect($('.pb-stop-name').textContent).toBe(options[1].name);
    expect($('.pb-start-gps')).not.toBeNull();
  });

  // The Itinerary's + planner keeps its old behavior (owner, 2026-12-16):
  // no start gate, no "Use My Current Location", and the start field's
  // location rules with the 4 s grace.
  describe("the Itinerary's planner (mode 'itinerary')", () => {
    it('Start Your Visit works with no start: no aria-disabled, no reason line', async () => {
      const { onStart } = await render({ mode: 'itinerary' });
      await toPlan();
      expect(startVisit().hasAttribute('aria-disabled')).toBe(false);
      expect($('#pb-start-why')).toBeNull();
      await click(startVisit());
      expect(onStart).toHaveBeenCalledTimes(1);
    });

    it('with a near fix: no start field and no "Use My Current Location"', async () => {
      const { categoriesFor, planCityFor, recommendedLandmarks } = await import('../../lib/planBuilder');
      const miami = planCityFor('miami');
      const options = recommendedLandmarks(miami, [categoriesFor(miami)[0].id]);
      geo.coords = { lat: options[1].lat, lng: options[1].lng, accuracy: 10 };
      await render({ mode: 'itinerary' });
      await toPlan();
      expect($('#pb-start')).toBeNull();
      expect($('.pb-start-gps')).toBeNull();
      expect($('.pb-stop-name').textContent).toBe(options[1].name);
    });

    it('a location that stays loading: after 4 s it asks where you start; a near fix later takes over', async () => {
      const { default: PlanBuilder } = await import('./PlanBuilder.jsx');
      const { categoriesFor, planCityFor, recommendedLandmarks } = await import('../../lib/planBuilder');
      const miami = planCityFor('miami');
      const options = recommendedLandmarks(miami, [categoriesFor(miami)[0].id]);
      geo.loading = true;
      await render({ mode: 'itinerary' });
      try {
        await toPick();
        const boxes = $$('[role="checkbox"]');
        await click(boxes[0]);
        await click(boxes[1]);
        vi.useFakeTimers();
        await click(next());
        await act(async () => {});
        expect($('#pb-start')).toBeNull();
        await act(async () => vi.advanceTimersByTime(3999));
        expect($('#pb-start')).toBeNull();
        await act(async () => vi.advanceTimersByTime(1));
        expect($('label[for="pb-start"]').textContent).toBe('Where are you starting from?');
        geo.coords = { lat: options[1].lat, lng: options[1].lng, accuracy: 10 };
        await act(async () => root.render(<PlanBuilder mode="itinerary" />));
        expect($('#pb-start')).toBeNull();
        expect($('.pb-stop-name').textContent).toBe(options[1].name);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('lead: a short line above "Where are you going?", on the city screen only', async () => {
    await render({ lead: 'Start a new trip.' });
    const lead = $('.pb-lead');
    expect(lead.textContent).toBe('Start a new trip.');
    expect(lead.nextElementSibling).toBe($('h1'));
    expect(title()).toBe('Where are you going?');
    await click($$('.pb-city').find((b) => b.textContent.includes('Miami')));
    expect($('.pb-lead')).toBeNull();
  });

  it('no lead line without the prop', async () => {
    await render();
    expect($('.pb-lead')).toBeNull();
  });

  it('Google\'s line on every pick, its summary and the plan\'s stops: rating and review count, or nothing when Google has none, all at once', async () => {
    const { _resetTopRatings } = await import('../../lib/useTopRatings');
    _resetTopRatings();
    const rated = (l) => l.name.length % 2 === 0;
    google.rate = (l) => (rated(l) ? { google: { rating: 4.62, count: 2340 }, googleNoRating: false } : { google: null, googleNoRating: true });
    const expected = (name) => (rated({ name }) ? '⭐ 4.6 (2,340 reviews) Google Maps' : null);
    // Google's answers wait for the test, so the placeholders are there to see
    // however fast or slow the run is.
    let answer;
    google.hold = new Promise((r) => {
      answer = r;
    });
    await render();
    await toPick();
    const rows = $$('.pb-pick');
    expect(rows.length).toBeGreaterThan(1);
    // Until the list's answers are in, every tile holds its line with a placeholder.
    rows.forEach((r) => expect(r.querySelector('.pb-pick-rating[data-source="pending"] .skeleton')).toBeTruthy());
    // The row is photo | text (name, time, Google's line) | check: the line
    // sits in the text column under the time, and the check comes last.
    rows.forEach((r) => {
      expect([...r.children].map((c) => c.className)).toEqual(['pb-pick-open', 'pb-pick-check']);
      const text = r.querySelector('.pb-pick-text');
      const order = ['pb-pick-name', 'pb-pick-meta', 'pb-pick-rating'];
      expect([...text.children].map((c) => order.find((k) => c.classList.contains(k)))).toEqual(order);
      expect(r.lastElementChild.getAttribute('role')).toBe('checkbox');
    });
    await act(async () => answer());
    // Every line turns at once, when the last answer is in.
    const lines = await waitFor(() => {
      const now = rows.map((r) => [r.querySelector('.pb-pick-name').textContent, r.querySelector('.pb-pick-rating')?.textContent ?? null]);
      now.forEach(([name, line]) => expect(line).toBe(expected(name)));
      return now;
    });
    // One lookup per option, for the whole list at once.
    expect(google.calls).toHaveLength(rows.length);
    expect(new Set(google.calls).size).toBe(rows.length);
    expect(lines.some(([, line]) => line?.startsWith('⭐'))).toBe(true);
    expect(lines.some(([, line]) => line === null)).toBe(true);

    // The quick summary shows the same line, with no second lookup.
    await click(rows[0].querySelector('.pb-pick-open'));
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog.querySelector('.pb-sheet-rating')?.textContent ?? null).toBe(expected(rows[0].querySelector('.pb-pick-name').textContent));
    await click([...dialog.querySelectorAll('button')].find((b) => b.textContent === 'Close'));

    // The plan's stops too, still no second lookup.
    const calls = google.calls.length;
    await click(rows[0].querySelector('[role="checkbox"]'));
    await click(rows[1].querySelector('[role="checkbox"]'));
    await click(next());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    const stops = $$('.pb-stop');
    expect(stops).toHaveLength(2);
    stops.forEach((st) => expect(st.querySelector('.pb-stop-rating')?.textContent ?? null).toBe(expected(st.querySelector('.pb-stop-name').textContent)));
    expect(google.calls).toHaveLength(calls);
  });

  // Owner, 2027-01-01: the plan's map colors its numbers like every
  // itinerary map, green for a place you've checked in, so it gets the
  // check-in state; with no check-in provider it opens with none.
  it("hands the places you've checked in to the plan's map", async () => {
    const { CheckInContext } = await import('../../lib/CheckInContext');
    const { default: PlanBuilder } = await import('./PlanBuilder.jsx');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
      root.render(
        <CheckInContext.Provider value={{ claimedMap: { 'some-place': true } }}>
          <PlanBuilder mode="itinerary" onStart={() => {}} />
        </CheckInContext.Provider>
      )
    );
    await toPlan();
    const map = await waitFor(() => {
      const m = $('[data-testid="plan-map"]');
      if (!m) throw new Error('no map yet');
      return m;
    });
    expect(map.dataset.claimed).toBe('some-place');
  });

  // Owner, 2027-01-01: the itinerary's own order lost "By reviews", but
  // creating an itinerary keeps reviews: every pick card still shows
  // Google's rating line, and the pick list still orders by Reviews.
  it('creating an itinerary still shows reviews: a rating on every pick card, and the Reviews order', async () => {
    const { _resetTopRatings } = await import('../../lib/useTopRatings');
    _resetTopRatings();
    google.rate = () => ({ google: { rating: 4.4, count: 812 }, googleNoRating: false });
    await render();
    await toPick();
    const rows = $$('.pb-pick');
    expect(rows.length).toBeGreaterThan(1);
    await waitFor(() => rows.forEach((r) => expect(r.querySelector('.pb-pick-rating')?.textContent).toBe('⭐ 4.4 (812 reviews) Google Maps')));
    expect($$('.pb-order [role="radio"]').map((x) => x.textContent)).toContain('Reviews');
  });

  it('new files have no em dashes and never say "Your Mapr Pick"', () => {
    for (const f of [
      'src/components/planBuilder/PlanBuilder.jsx',
      'src/components/planBuilder/LandmarkSummarySheet.jsx',
      'src/components/planBuilder/PlanMap.jsx',
      'src/components/planBuilder/PlanBuilder.css',
      'src/components/planBuilder/TripCheckinStep.jsx',
      'src/components/ratings/GoogleRatingLine.jsx',
      'src/components/ratings/GoogleRatingLine.css',
      'src/lib/useListGoogleRatings.js',
      'src/components/itineraryCoach/CoachVisuals.jsx',
      'src/lib/planBuilder.js',
      'src/lib/pickerSearch.js',
      'src/lib/pickerOrder.js',
      'src/components/GoBack.jsx',
      'src/components/GoBack.css',
      'src/components/FullScreenMap.jsx',
      'src/components/FullScreenMap.css',
      'src/lib/fullScreenMap.js',
    ]) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toContain('—');
      expect(text, f).not.toMatch(/Your Mapr Pick/i);
    }
  });
});

// Onboarding's Go Back unmounts the builder (2026-12-14): it reports its
// choices and, opened again with them, picks up where it was.
describe('PlanBuilder: kept choices (initialState, onStateChange)', () => {
  it('reports city, step, categories, picks and start time, and reopens on the plan with the same trip', async () => {
    const onStateChange = vi.fn();
    await render({ onStateChange });
    await toPlan();
    const state = onStateChange.mock.calls.at(-1)[0];
    expect(state.city.id).toBe('miami');
    expect(state.step).toBe(3);
    expect(state.categoryIds).toHaveLength(1);
    expect(state.pickedIds).toHaveLength(2);
    expect(Number.isFinite(new Date(state.startAt).getTime())).toBe(true);
    const stops = $$('.pb-stop').map((li) => li.textContent);
    expect(stops).toHaveLength(2);
    act(() => root.unmount());
    container.remove();
    const again = await render({ initialState: state });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(again.onStepChange).toHaveBeenCalledWith('plan');
    expect($$('.pb-stop').map((li) => li.textContent)).toEqual(stops);
    // Back a step: the picks still ticked.
    await click($('.pb-back'));
    expect($$('[role="checkbox"][aria-checked="true"]')).toHaveLength(2);
  });

  it('reopened on an earlier step (the city), the choices stay for the same city', async () => {
    const onStateChange = vi.fn();
    await render({ onStateChange });
    await toPick();
    const state = { ...onStateChange.mock.calls.at(-1)[0], step: 0 };
    act(() => root.unmount());
    container.remove();
    await render({ initialState: state });
    expect(title()).toBe('Where are you going?');
    await click($$('.pb-city').find((b) => b.textContent.includes('Miami')));
    expect($$('.pb-cat[aria-pressed="true"]')).toHaveLength(1);
  });
});

// The pick step lists every landmark, with a search (owner, 2026-12-16).
describe('PlanBuilder: every landmark, and the search', () => {
  const names = () => $$('.pb-pick-name').map((n) => n.textContent);
  const field = () => $('.pb-find input');
  async function type(value) {
    const input = field();
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    await act(async () => {
      set.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  const boxFor = (name) => $$('.pb-pick').find((r) => r.querySelector('.pb-pick-name').textContent === name)?.querySelector('[role="checkbox"]');
  async function everyOption() {
    const { categoriesFor, planCityFor, recommendedLandmarks } = await import('../../lib/planBuilder');
    const miami = planCityFor('miami');
    return recommendedLandmarks(miami, [categoriesFor(miami)[0].id], { limit: Infinity });
  }
  const pageBtn = (label) => $$('.pb-pages button').find((x) => x.getAttribute('aria-label') === label);
  const orderBtn = (label) => $$('.pb-order [role="radio"]').find((x) => x.textContent === label);
  const why = () => $('.pb-order-why')?.textContent ?? null;
  // The same builder again with no interaction (a new fix, say): its state stays.
  async function rerender() {
    const { default: PlanBuilder } = await import('./PlanBuilder.jsx');
    await act(async () => root.render(<PlanBuilder mode="onboarding" onStart={() => {}} onStepChange={() => {}} />));
  }
  const rounded = (p) => ({ lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 });

  it('20 to a page with numbered pages under the list; page 2 is the next 20, and every one by the last page', async () => {
    const all = await everyOption();
    expect(all.length).toBeGreaterThan(40);
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    try {
      await render();
      await toPick();
      expect($('.pb-more')).toBeNull();
      expect(names()).toEqual(all.slice(0, 20).map((l) => l.name));
      // Previous, 1 2 …, Next, after the list.
      const nav = $('nav.pb-pages');
      expect(nav.getAttribute('aria-label')).toBe('Pages');
      expect($('.pb-picks').compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(nav.firstElementChild.textContent).toBe('Previous');
      expect(nav.lastElementChild.textContent).toBe('Next');
      expect(pageBtn('Previous page').disabled).toBe(true);
      expect(pageBtn('Page 1').getAttribute('aria-current')).toBe('page');
      await click(pageBtn('Page 2'));
      expect(names()).toEqual(all.slice(20, 40).map((l) => l.name));
      expect(pageBtn('Page 2').getAttribute('aria-current')).toBe('page');
      expect(pageBtn('Page 1').hasAttribute('aria-current')).toBe(false);
      // The new page starts at the list's top.
      expect(scrolled).toHaveBeenCalledTimes(1);
      expect(scrolled.mock.instances[0]).toBe($('.pb-picks'));
      await click(pageBtn('Previous page'));
      expect(names()).toEqual(all.slice(0, 20).map((l) => l.name));
      // Next to the end: every option, once, in order.
      const seen = [...names()];
      while (!pageBtn('Next page').disabled) {
        await click(pageBtn('Next page'));
        seen.push(...names());
      }
      expect(seen).toEqual(all.map((l) => l.name));
      // A search starts again on page 1.
      const { filterPicker } = await import('../../lib/pickerSearch');
      await type('a');
      expect(names()).toEqual(filterPicker(all, 'a').slice(0, 20).map((l) => l.name));
    } finally {
      delete Element.prototype.scrollIntoView;
    }
  });

  it('Near Me is the default: with a fix near the city, nearest first, and Mapr says so', async () => {
    const all = await everyOption();
    const { orderPicker } = await import('../../lib/pickerOrder');
    const here = all[all.length - 1];
    geo.coords = { lat: here.lat + 0.0001, lng: here.lng, accuracy: 10 };
    const want = orderPicker(all, 'near', { origin: rounded(geo.coords) }).map((l) => l.name);
    expect(want.slice(0, 20)).not.toEqual(all.slice(0, 20).map((l) => l.name));
    await render();
    await toPick();
    expect($('.pb-order').getAttribute('role')).toBe('radiogroup');
    expect(orderBtn('Near Me').getAttribute('aria-checked')).toBe('true');
    expect(orderBtn('Reviews').getAttribute('aria-checked')).toBe('false');
    expect(names()).toEqual(want.slice(0, 20));
    expect(names()[0]).toBe(here.name);
    expect(why()).toBe('');
    expect($('.nl-mapr').textContent).toContain('I put the places closest to you at the top.');
    // GPS jitter of a few meters never reshuffles it.
    geo.coords = { lat: here.lat + 0.0002, lng: here.lng + 0.0001, accuracy: 12 };
    await rerender();
    expect(names()).toEqual(want.slice(0, 20));
  });

  it('Near Me with no fix keeps the recommended order and says why; a far fix says so too; while locating, no line', async () => {
    const all = await everyOption();
    const first = all.slice(0, 20).map((l) => l.name);
    await render();
    await toPick();
    expect(names()).toEqual(first);
    const line = $('.pb-order-why');
    expect(line.getAttribute('role')).toBe('status');
    expect(line.textContent).toBe("Location's off, so these are in the recommended order.");
    expect($('.nl-mapr').textContent).toContain("I put the places I'd start with at the top.");
    act(() => root.unmount());
    container.remove();
    // Philadelphia, planning Miami.
    geo.coords = { lat: 39.9526, lng: -75.1652, accuracy: 10 };
    await render();
    await toPick();
    expect(names()).toEqual(first);
    expect(why()).toBe("You're not near Miami, so these are in the recommended order.");
    act(() => root.unmount());
    container.remove();
    geo.coords = null;
    geo.loading = true;
    await render();
    await toPick();
    expect(names()).toEqual(first);
    expect(why()).toBe('');
    for (const t of [first.join(), "Location's off, so these are in the recommended order.", "You're not near Miami, so these are in the recommended order."]) {
      expect(t).not.toMatch(/[—!]/);
    }
  });

  it("Reviews: most Google reviews first (stars break a tie), the rest A to Z after, and back to Near Me", async () => {
    const { _resetTopRatings, topCandidates, PICKER_RANK_MAX } = await import('../../lib/useTopRatings');
    const { orderPicker } = await import('../../lib/pickerOrder');
    _resetTopRatings();
    const all = await everyOption();
    // Later options have more reviews, so the order turns around.
    const at = new Map(all.map((l, i) => [l.id, i]));
    const answer = (l) => ({ google: { rating: 4.5, count: 100 + (at.get(l.id) ?? 0) * 10 }, googleNoRating: false });
    google.rate = answer;
    const counts = Object.fromEntries(topCandidates(all, PICKER_RANK_MAX).map((l) => [l.id, answer(l)]));
    const want = orderPicker(all, 'reviews', { google: counts }).map((l) => l.name);
    expect(want.slice(0, 20)).not.toEqual(all.slice(0, 20).map((l) => l.name));
    await render();
    await toPick();
    await click(orderBtn('Reviews'));
    expect(orderBtn('Reviews').getAttribute('aria-checked')).toBe('true');
    await waitFor(() => expect(names()).toEqual(want.slice(0, 20)));
    expect(why()).toBe('');
    expect($('.nl-mapr').textContent).toContain('I put the places with the most Google reviews at the top.');
    await click(orderBtn('Near Me'));
    expect(names()).toEqual(all.slice(0, 20).map((l) => l.name));
  });

  it('a late fix before you touch the list puts page 1 nearest first, silently', async () => {
    const all = await everyOption();
    const { orderPicker } = await import('../../lib/pickerOrder');
    geo.loading = true;
    await render();
    await toPick();
    expect(names()).toEqual(all.slice(0, 20).map((l) => l.name));
    const here = all[all.length - 1];
    geo.coords = { lat: here.lat, lng: here.lng, accuracy: 10 };
    geo.loading = false;
    await rerender();
    expect(names()).toEqual(orderPicker(all, 'near', { origin: rounded(geo.coords) }).slice(0, 20).map((l) => l.name));
    expect(why()).toBe('');
  });

  it('once you use the list, a late fix never reshuffles it or resets the page; tapping Near Me applies it', async () => {
    const all = await everyOption();
    const { orderPicker } = await import('../../lib/pickerOrder');
    await render();
    await toPick();
    await click(pageBtn('Page 3'));
    const third = all.slice(40, 60).map((l) => l.name);
    expect(names()).toEqual(third);
    const here = all[0];
    geo.coords = { lat: here.lat, lng: here.lng, accuracy: 10 };
    await rerender();
    expect(pageBtn('Page 3').getAttribute('aria-current')).toBe('page');
    expect(names()).toEqual(third);
    expect(why()).toBe("Your location's on now. Tap Near Me to put the closest first.");
    expect($('.nl-mapr').textContent).toContain("I put the places I'd start with at the top.");
    // A pick changes nothing either.
    await click(boxFor(third[0]));
    expect(names()).toEqual(third);
    await click(orderBtn('Near Me'));
    expect(pageBtn('Page 1').getAttribute('aria-current')).toBe('page');
    expect(names()).toEqual(orderPicker(all, 'near', { origin: rounded(geo.coords) }).slice(0, 20).map((l) => l.name));
    expect(why()).toBe('');
    // The pick is still there.
    expect(next().disabled).toBe(false);
  });

  it("Reviews that land after you've used the list wait for a tap on Reviews", async () => {
    const { _resetTopRatings, topCandidates, PICKER_RANK_MAX } = await import('../../lib/useTopRatings');
    const { orderPicker } = await import('../../lib/pickerOrder');
    _resetTopRatings();
    const all = await everyOption();
    const at = new Map(all.map((l, i) => [l.id, i]));
    const answer = (l) => ({ google: { rating: 4.5, count: 100 + (at.get(l.id) ?? 0) * 10 }, googleNoRating: false });
    google.rate = answer;
    let release;
    google.hold = new Promise((r) => {
      release = r;
    });
    await render();
    await toPick();
    await click(orderBtn('Reviews'));
    expect(why()).toBe('Ordering by Google reviews…');
    await click(pageBtn('Page 2'));
    const second = all.slice(20, 40).map((l) => l.name);
    expect(names()).toEqual(second);
    await act(async () => release());
    await waitFor(() => expect(why()).toBe("Google's review counts are in. Tap Reviews to sort by them."));
    expect(names()).toEqual(second);
    expect(pageBtn('Page 2').getAttribute('aria-current')).toBe('page');
    await click(orderBtn('Reviews'));
    const counts = Object.fromEntries(topCandidates(all, PICKER_RANK_MAX).map((l) => [l.id, answer(l)]));
    expect(names()).toEqual(orderPicker(all, 'reviews', { google: counts }).slice(0, 20).map((l) => l.name));
    expect(why()).toBe('');
  });

  it("Reviews ranks every option, not just the first 50: Park City Food's most-reviewed place, #60 of 65, comes first", async () => {
    const { _resetTopRatings } = await import('../../lib/useTopRatings');
    _resetTopRatings();
    const { categoriesFor, planCityFor, recommendedLandmarks } = await import('../../lib/planBuilder');
    const pc = planCityFor('park-city');
    const food = categoriesFor(pc).find((c) => c.id === 'food');
    const all = recommendedLandmarks(pc, [food.id], { limit: Infinity });
    expect(all).toHaveLength(65);
    const top = all[59];
    const at = new Map(all.map((l, i) => [l.id, i]));
    google.rate = (l) => ({ google: { rating: 4.4, count: l.id === top.id ? 3862 : 100 + (at.get(l.id) ?? 0) }, googleNoRating: false });
    await render({ initialCityId: 'park-city' });
    await click($$('.pb-cat').find((b) => b.textContent.includes(food.label)));
    await click(next());
    expect(names()).not.toContain(top.name);
    await click(orderBtn('Reviews'));
    await waitFor(() => expect(names()[0]).toBe(top.name));
    // Every one of the 65 was asked, once, in one batch.
    expect(new Set(google.calls).size).toBe(65);
    expect(new Set(google.calls)).toEqual(new Set(all.map((l) => l.id)));
    expect(google.batches).toHaveLength(1);
    expect(new Set(google.batches[0])).toEqual(new Set(all.map((l) => l.id)));
    // The top 3 are the true top 3 by review count.
    const byCount = [...all].sort((a, b) => google.rate(b).google.count - google.rate(a).google.count).slice(0, 3);
    expect(names().slice(0, 3)).toEqual(byCount.map((l) => l.name));
  });

  it('Reviews shows "Ordering by Google reviews…" on the current list, then applies the order once, and times it for testers', async () => {
    const { _resetTopRatings } = await import('../../lib/useTopRatings');
    const { orderPicker } = await import('../../lib/pickerOrder');
    _resetTopRatings();
    const all = await everyOption();
    const at = new Map(all.map((l, i) => [l.id, i]));
    google.rate = (l) => ({ google: { rating: 4.5, count: 100 + (at.get(l.id) ?? 0) * 10 }, googleNoRating: false });
    let release;
    google.hold = new Promise((r) => {
      release = r;
    });
    await render();
    await toPick();
    await click(orderBtn('Reviews'));
    expect(why()).toBe('Ordering by Google reviews…');
    expect(names()).toEqual(all.slice(0, 20).map((l) => l.name));
    expect($('.pb-picks').hasAttribute('data-order-ready-ms')).toBe(false);
    await act(async () => release());
    const want = orderPicker(all, 'reviews', { google: Object.fromEntries(all.map((l) => [l.id, google.rate(l)])) });
    await waitFor(() => expect(names()).toEqual(want.slice(0, 20).map((l) => l.name)));
    expect(why()).toBe('');
    expect(Number($('.pb-picks').getAttribute('data-order-ready-ms'))).toBeGreaterThanOrEqual(0);
    expect(google.batches).toHaveLength(1);
  });

  it("a limit that stopped Reviews' batch says so in plain words; what it answered is still ordered", async () => {
    const { _resetTopRatings } = await import('../../lib/useTopRatings');
    const { BATCH_LIMIT_TEXT } = await import('../../../api/landmark-ratings.js');
    _resetTopRatings();
    const all = await everyOption();
    // Only the last option was answered before the limit.
    const last = all[all.length - 1];
    google.rate = (l) => (l.id === last.id ? { google: { rating: 4.5, count: 999 }, googleNoRating: false } : { google: null, googleNoRating: false });
    google.message = BATCH_LIMIT_TEXT.user;
    await render();
    await toPick();
    await click(orderBtn('Reviews'));
    await waitFor(() => expect(why()).toBe(BATCH_LIMIT_TEXT.user));
    expect(names()[0]).toBe(last.name);
    for (const t of Object.values(BATCH_LIMIT_TEXT)) expect(t).not.toMatch(/[—!]/);
  });

  it('Reviews signed out (Google is never asked): the recommended order, and a line saying to sign in', async () => {
    const { _resetTopRatings } = await import('../../lib/useTopRatings');
    _resetTopRatings();
    const all = await everyOption();
    google.rate = () => ({ google: null, googleNoRating: false, signedOut: true });
    await render();
    await toPick();
    await click(orderBtn('Reviews'));
    await waitFor(() => expect(why()).toBe('Sign in to sort by Google reviews, so these are in the recommended order.'));
    expect($('.pb-order-why').getAttribute('role')).toBe('status');
    expect(names()).toEqual(all.slice(0, 20).map((l) => l.name));
    expect($('.nl-mapr').textContent).toContain("I put the places I'd start with at the top.");
  });

  it('picks survive a page change and an order switch, and the trip keeps the recommended order', async () => {
    const all = await everyOption();
    const { onStart } = await render();
    await toPick();
    const a = all[25];
    const b = all[3];
    await click(pageBtn('Page 2'));
    await click(boxFor(a.name));
    await click(pageBtn('Page 1'));
    expect(boxFor(b.name).getAttribute('aria-checked')).toBe('false');
    await click(boxFor(b.name));
    await click(orderBtn('Reviews'));
    await click(orderBtn('Near Me'));
    // The order switch went back to page 1.
    expect(pageBtn('Page 1').getAttribute('aria-current')).toBe('page');
    expect(boxFor(b.name).getAttribute('aria-checked')).toBe('true');
    await click(pageBtn('Page 2'));
    expect(boxFor(a.name).getAttribute('aria-checked')).toBe('true');
    expect(next().disabled).toBe(false);
    await click(next());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    await giveStart();
    await click(startVisit());
    const { buildTrip, planCityFor } = await import('../../lib/planBuilder');
    const usual = buildTrip({ mode: 'onboarding', city: planCityFor('miami'), picks: [b, a], start: { name: 'Home', lat: FAR_HOME.lat, lng: FAR_HOME.lng } });
    expect(onStart.mock.calls[0][0].stops.map((st) => st.id)).toEqual(usual.stops.map((st) => st.id));
  });

  it('the search spans every page, in the order shown', async () => {
    const all = await everyOption();
    const { orderPicker } = await import('../../lib/pickerOrder');
    const { filterPicker } = await import('../../lib/pickerSearch');
    const here = all[0];
    geo.coords = { lat: here.lat, lng: here.lng, accuracy: 10 };
    const shown = orderPicker(all, 'near', { origin: rounded(geo.coords) });
    // The place farthest away: on the last page.
    const far = shown[shown.length - 1];
    const q = far.name;
    await render();
    await toPick();
    await click(pageBtn('Page 2'));
    expect(names()).not.toContain(far.name);
    await type(q);
    const want = filterPicker(shown, q).map((l) => l.name);
    expect(want.length).toBeLessThanOrEqual(20);
    expect(names()).toEqual(want);
    expect(names()).toContain(far.name);
  });

  it('the search sits under Mapr\'s line: type="search", labelled, with a placeholder', async () => {
    await render();
    await toPick();
    const input = field();
    expect(input.type).toBe('search');
    expect(input.placeholder).toBe('Search places');
    expect(container.querySelector(`label[for="${input.id}"]`).textContent).toBe('Search places');
    expect($('.nl-mapr').compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(input.compareDocumentPosition($('.pb-picks')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // No clear button until there's something to clear.
    expect($('.pb-find-clear')).toBeNull();
  });

  it('filters by name as you type (any case), the whole list, in its order; clearing brings it all back', async () => {
    const all = await everyOption();
    // A place well past the first page.
    const far = all[all.length - 1];
    const q = far.name.slice(0, Math.min(6, far.name.length)).toUpperCase();
    const want = all.filter((l) => l.name.toLowerCase().includes(q.toLowerCase())).map((l) => l.name);
    await render();
    await toPick();
    const before = names();
    await type(q);
    expect(names()).toEqual(want);
    expect(names()).toContain(far.name);
    const clear = $('.pb-find-clear');
    expect(clear.getAttribute('aria-label')).toBe('Clear search');
    await click(clear);
    expect(field().value).toBe('');
    expect(names()).toEqual(before);
    expect($('.pb-find-clear')).toBeNull();
  });

  it('picks survive the search and its clearing; a pick hidden by it stays picked, and the trip is the same', async () => {
    const all = await everyOption();
    const a = all[0];
    // A second place whose name search hides the first.
    const b = all.find((l) => l !== a && !a.name.toLowerCase().includes(l.name.toLowerCase()));
    const { onStart } = await render();
    await toPick();
    await click(boxFor(a.name));
    await type(b.name);
    expect(names()).not.toContain(a.name);
    await click(boxFor(b.name));
    // A is out of view and still picked: Next stays on.
    expect(next().disabled).toBe(false);
    await type('');
    expect(boxFor(a.name).getAttribute('aria-checked')).toBe('true');
    expect(boxFor(b.name).getAttribute('aria-checked')).toBe('true');
    expect($$('.pb-pick.is-on')).toHaveLength(2);
    await type(b.name);
    await click(next());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    await giveStart();
    await click(startVisit());
    const { buildTrip, planCityFor } = await import('../../lib/planBuilder');
    const trip = onStart.mock.calls[0][0];
    const usual = buildTrip({ mode: 'onboarding', city: planCityFor('miami'), picks: [a, b], start: { name: 'Home', lat: FAR_HOME.lat, lng: FAR_HOME.lng } });
    expect(trip.stops.map((st) => st.id)).toEqual(usual.stops.map((st) => st.id));
  });

  it('no match: a plain line and "Clear search", which brings the list back', async () => {
    await render();
    await toPick();
    const before = names();
    await type('zzqx no such place');
    expect($('.pb-picks')).toBeNull();
    expect($('.pb-none').textContent).toContain('No places match “zzqx no such place”.');
    await click([...$$('.pb-none button')].find((x) => x.textContent === 'Clear search'));
    expect(field().value).toBe('');
    expect(names()).toEqual(before);
  });

  it("the first cards' Google lines show together, in one render, when the last of their answers is in", async () => {
    const { _resetTopRatings } = await import('../../lib/useTopRatings');
    _resetTopRatings();
    const answers = new Map();
    google.rate = (l) => new Promise((r) => answers.set(l.id, () => r({ google: { rating: 4.5, count: 120 }, googleNoRating: false })));
    await render();
    await toPick();
    const rows = $$('.pb-pick');
    await waitFor(() => expect(answers.size).toBe(rows.length));
    const shown = () => rows.filter((r) => r.querySelector('.pb-pick-rating')?.textContent.startsWith('⭐')).length;
    // Never some lines and not others, at any commit.
    const mixed = [];
    const watch = new MutationObserver(() => {
      const n = shown();
      if (n && n !== rows.length) mixed.push(n);
    });
    watch.observe(container, { subtree: true, childList: true, characterData: true });
    const ids = [...answers.keys()];
    await act(async () => {
      for (const id of ids.slice(0, -1)) answers.get(id)();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(shown()).toBe(0);
    rows.forEach((r) => expect(r.querySelector('.pb-pick-rating[data-source="pending"]')).toBeTruthy());
    await act(async () => answers.get(ids.at(-1))());
    await waitFor(() => expect(shown()).toBe(rows.length));
    watch.disconnect();
    expect(mixed).toEqual([]);
  });

  it('Next stays off with no picks, searching or not', async () => {
    await render();
    await toPick();
    expect(next().disabled).toBe(true);
    await type(names()[0]);
    expect(next().disabled).toBe(true);
    await type('');
    expect(next().disabled).toBe(true);
  });

  it('Back keeps the picks and clears the search', async () => {
    const [a] = await everyOption();
    await render();
    await toPick();
    await click(boxFor(a.name));
    await type('zz');
    await click($('.pb-back'));
    await click(next());
    expect(field().value).toBe('');
    expect(boxFor(a.name).getAttribute('aria-checked')).toBe('true');
  });

  it('onboarding (steady) cards ask for the photo across the card; the Itinerary keeps its 56px thumb', async () => {
    await render({ steady: true });
    await toPick();
    expect($('.pb-pick-photo .thumb').dataset.size).toBe('100%x90');
    act(() => root.unmount());
    container.remove();
    await render();
    await toPick();
    expect($('.pb-pick-photo .thumb').dataset.size).toBe('56x56');
  });

  it("onboarding's cards: no 30px override, a fixed photo, a 28px circle in a 48pt target, and the step's body scrolls", () => {
    const css = readFileSync('src/components/planBuilder/PlanBuilder.css', 'utf8');
    expect(css).not.toMatch(/30px !important/);
    const rule = (sel) => {
      const at = css.indexOf(`${sel} {`);
      expect(at, sel).toBeGreaterThan(-1);
      return css.slice(at, css.indexOf('}', at));
    };
    expect(rule('.oof-plan .pb-picks')).toMatch(/minmax\(160px, 1fr\)/);
    expect(rule('.oof-plan .pb-pick-photo')).toMatch(/height: 90px/);
    expect(rule('.oof-plan .pb-pick-name')).toMatch(/font-size: 15px/);
    expect(rule('.oof-plan .pb-box')).toMatch(/width: 28px/);
    expect(rule('.oof-plan .pb-pick-check')).toMatch(/width: 48px;\s+height: 48px/);
    expect(rule(".oof-plan .pb[data-step='pick'] .pb-body")).toMatch(/overflow-y: auto/);
    // At the default text size the name stops at 2 lines and the sign-in
    // line at one; larger text (html.text-zoomed) cuts nothing.
    expect(rule('.oof-plan .pb-pick-name')).toMatch(/-webkit-line-clamp: 2/);
    expect(rule('html.text-zoomed .oof-plan .pb-pick-name')).toMatch(/-webkit-line-clamp: unset/);
    expect(rule('.oof-plan .pb-pick-rating .google-rating-text')).toMatch(/text-overflow: ellipsis/);
    expect(rule('html.text-zoomed .oof-plan .pb-pick-rating .google-rating-text')).toMatch(/white-space: normal/);
    // Only the sign-in line may be cut: never the rating, its count or Google's credit.
    expect(css).not.toMatch(/pb-pick-rating \.(ratings-count|google-rating-score|gmp-attribution)[^{]*\{[^}]*ellipsis/);
  });
});
