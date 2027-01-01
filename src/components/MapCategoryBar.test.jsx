// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useState } from 'react';
import { readFileSync } from 'node:fs';
import MapCategoryBar, { passesMapCategories, zoomTarget, selectAllUsed, selectAllZoomSeen, shouldPlaySelectAllZoom, MAP_CATEGORIES_DEFAULT, ALL_HINT, MY_ITINERARY, itineraryChipLabel } from './MapCategoryBar';
import { PICKABLE_INTERESTS } from '../data/regions';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let el;
let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  el?.remove();
});

function Harness({ onValue }) {
  const [v, setV] = useState(null);
  onValue(v);
  return <MapCategoryBar value={v} onChange={setV} />;
}
async function mount() {
  let value;
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<Harness onValue={(v) => (value = v)} />));
  return () => value;
}
const click = (b) => act(async () => b.click());
const chip = (label) => el.querySelector(`.map-cat-chip[aria-label="${label}"]`);
const selectAll = () => [...el.querySelectorAll('.map-cat-chip')].find((b) => b.textContent === 'Select All');

describe('Map category bar', () => {
  it('starts with nothing picked: Select All plus one emoji per category', async () => {
    const value = await mount();
    expect(value()).toBeNull();
    expect(selectAll()).toBeTruthy();
    expect(el.querySelectorAll('.map-cat-chip').length).toBe(PICKABLE_INTERESTS.length + 1);
    expect(el.querySelector('.map-cat-chip.on')).toBeNull();
  });

  it('Select All lights only itself, the categories stay plain choices; tapping it again clears', async () => {
    const value = await mount();
    await click(selectAll());
    expect(value()).toBe('all');
    expect([...el.querySelectorAll('.map-cat-chip.on')]).toEqual([selectAll()]);
    expect(selectAll().getAttribute('aria-pressed')).toBe('true');
    await click(selectAll());
    expect(value()).toBeNull();
  });

  it('emojis pick several categories; from Select All an emoji narrows to it', async () => {
    const value = await mount();
    const [a, b] = PICKABLE_INTERESTS;
    await click(chip(a.label));
    await click(chip(b.label));
    expect(value()).toEqual([a.id, b.id]);
    await click(chip(a.label));
    await click(chip(b.label));
    expect(value()).toBeNull();
    await click(selectAll());
    await click(chip(b.label));
    expect(value()).toEqual([b.id]);
  });
});

describe('Nightlife chip (2027-01-01: was "Drinks")', () => {
  it('reads Nightlife on screen and for VoiceOver, and no chip says Drinks', async () => {
    await mount();
    const night = chip('Nightlife');
    expect(night).toBeTruthy();
    expect(night.querySelector('.map-cat-name').textContent).toBe('Nightlife');
    expect(el.textContent).not.toMatch(/drinks/i);
  });
});

describe('Map opens on Select All (owner, 2026-12-30)', () => {
  afterEach(() => localStorage.clear());

  it('the default is Select All, and MapExplore opens on it', () => {
    expect(MAP_CATEGORIES_DEFAULT).toBe('all');
    const src = readFileSync('src/screens/MapExplore.jsx', 'utf8');
    expect(src).toContain("useSessionState('map.categories', MAP_CATEGORIES_DEFAULT)");
  });

  async function mountAt(start, className) {
    let value;
    function Start() {
      const [v, setV] = useState(start);
      value = v;
      return <MapCategoryBar value={v} onChange={setV} className={className} />;
    }
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<Start />));
    return () => value;
  }

  it('Select All is on; every category still shows with its name, not lit', async () => {
    await mountAt(MAP_CATEGORIES_DEFAULT, 'map-cat-bar-sheet');
    expect(selectAll().classList.contains('on')).toBe(true);
    for (const i of PICKABLE_INTERESTS) {
      const c = chip(i.label);
      expect(c).toBeTruthy();
      expect(c.classList.contains('on')).toBe(false);
      expect(c.getAttribute('aria-pressed')).toBe('false');
      expect(c.querySelector('.map-cat-name').textContent).not.toBe('');
    }
    expect(el.querySelector('.map-cat-prompt').textContent).toBe(ALL_HINT);
    expect(ALL_HINT).toBe('Showing all categories. Tap one to see only that kind.');
    expect(ALL_HINT).not.toMatch(/\u2014/);
  });

  it('nothing pulses, zooms or calls out on open', async () => {
    const calls = [];
    const realAnimate = Element.prototype.animate;
    Element.prototype.animate = function animate(frames, opts) {
      calls.push({ frames, opts });
      return { finished: new Promise(() => {}), cancel() {} };
    };
    try {
      el = document.createElement('div');
      document.body.appendChild(el);
      root = createRoot(el);
      await act(async () => root.render(<MapCategoryBar value="all" onChange={() => {}} className="map-cat-bar-sheet" urgent="Abaco Beach Resort" />));
      await act(() => new Promise((r) => setTimeout(r, 50)));
      const bar = el.querySelector('.map-cat-bar');
      expect(bar.classList.contains('needs-pick')).toBe(false);
      expect(bar.classList.contains('needs-pick-loud')).toBe(false);
      expect(el.querySelector('.map-cat-prompt').classList.contains('needs-pick')).toBe(false);
      expect(el.querySelector('.map-cat-urgent')).toBeNull();
      expect(calls).toHaveLength(0);
    } finally {
      Element.prototype.animate = realAnimate;
    }
  });

  it('a category from Select All narrows to it; clearing Select All brings back the pick prompt', async () => {
    const value = await mountAt('all', 'map-cat-bar-sheet');
    const [a] = PICKABLE_INTERESTS;
    await click(chip(a.label));
    expect(value()).toEqual([a.id]);
    expect(chip(a.label).classList.contains('on')).toBe(true);
    expect(el.querySelector('.map-cat-prompt').textContent).toBe('Swipe up for picks near you');
    await click(selectAll());
    expect(value()).toBe('all');
    await click(selectAll());
    expect(value()).toBeNull();
    expect(el.querySelector('.map-cat-bar').classList.contains('needs-pick')).toBe(true);
    expect(el.querySelector('.map-cat-prompt').textContent).toBe('Choose Select All or a category to see places on the map');
  });
});

describe('passesMapCategories', () => {
  const park = { categories: ['parks-nature'] };
  const airport = { categories: ['airports'] };
  it('nothing picked shows nothing; Select All shows everything, hidden kinds too', () => {
    expect(passesMapCategories(null, park)).toBe(false);
    expect(passesMapCategories([], park)).toBe(false);
    expect(passesMapCategories('all', park)).toBe(true);
    expect(passesMapCategories('all', airport)).toBe(true);
  });
  it('a category list shows only those', () => {
    expect(passesMapCategories(['parks-nature'], park)).toBe(true);
    expect(passesMapCategories(['food'], park)).toBe(false);
  });
});

describe('Select All zoom', () => {
  const realAnimate = Element.prototype.animate;
  const realRect = Element.prototype.getBoundingClientRect;
  afterEach(() => {
    Element.prototype.animate = realAnimate;
    Element.prototype.getBoundingClientRect = realRect;
    localStorage.clear();
    document.querySelectorAll('.map-cat-all-zoom').forEach((n) => n.remove());
  });
  const fakeLayout = () => {
    Element.prototype.getBoundingClientRect = () => ({ left: 64, top: 80, width: 96, height: 44, right: 160, bottom: 124 });
    const calls = [];
    Element.prototype.animate = function animate(frames, opts) {
      calls.push({ el: this, frames, opts });
      return { finished: new Promise(() => {}), cancel() {} };
    };
    return calls;
  };
  const wait = (ms) => act(() => new Promise((r) => setTimeout(r, ms)));

  it('stays inside the screen and grows big', () => {
    const t = zoomTarget({ left: 64, top: 80, width: 96, height: 44 }, 390, 844);
    expect(t.scale).toBeGreaterThanOrEqual(2.5);
    expect(64 + 48 + t.dx - (96 * t.scale) / 2).toBeGreaterThanOrEqual(16);
  });

  it('zooms once when the Map opens with nothing showing, on a copy over the button', async () => {
    const calls = fakeLayout();
    await mount();
    await wait(650);
    expect(calls).toHaveLength(1);
    expect(calls[0].el.classList.contains('map-cat-all-zoom')).toBe(true);
    expect(calls[0].el.getAttribute('aria-hidden')).toBe('true');
    expect(calls[0].frames[1].transform).toMatch(/scale\(/);
  });

  it('starts at once and plays by itself only once per install', async () => {
    const calls = fakeLayout();
    await mount();
    await wait(20);
    expect(calls).toHaveLength(1);
    expect(selectAllZoomSeen()).toBe(true);
    expect(localStorage.getItem('lh.selectAllZoomSeen')).toBe('1');
    act(() => root.unmount());
    el.remove();
    calls.length = 0;
    await mount(); // a later Map open, Select All still never used
    await wait(50);
    expect(calls).toHaveLength(0);
  });

  it('who plays it: once on its own, nudges replay, never after Select All unless forced, never under Reduce Motion', () => {
    const base = { needsPick: true, openedEmpty: true, nudged: false, force: false, used: false, seen: false, reduced: false };
    expect(shouldPlaySelectAllZoom(base)).toBe(true);
    expect(shouldPlaySelectAllZoom({ ...base, seen: true })).toBe(false);
    expect(shouldPlaySelectAllZoom({ ...base, seen: true, openedEmpty: false, nudged: true })).toBe(true);
    expect(shouldPlaySelectAllZoom({ ...base, used: true })).toBe(false);
    expect(shouldPlaySelectAllZoom({ ...base, used: true, force: true })).toBe(true);
    expect(shouldPlaySelectAllZoom({ ...base, reduced: true })).toBe(false);
    expect(shouldPlaySelectAllZoom({ ...base, needsPick: false })).toBe(false);
    expect(shouldPlaySelectAllZoom({ ...base, openedEmpty: false })).toBe(false);
  });

  it('a blocked localStorage just plays it (no crash)', () => {
    const real = Storage.prototype.getItem;
    Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
    expect(selectAllZoomSeen()).toBe(false);
    Storage.prototype.getItem = real;
  });

  it('after Select All has been used, never zooms again, and the emphasis stops', async () => {
    const calls = fakeLayout();
    await mount();
    await click(selectAll());
    expect(localStorage.getItem('lh.selectAllUsed')).toBe('1');
    expect(el.querySelector('.map-cat-bar').classList.contains('needs-pick')).toBe(false);
    expect(document.querySelector('.map-cat-all-zoom')).toBeNull();
    act(() => root.unmount());
    el.remove();
    calls.length = 0;
    await mount();
    await wait(650);
    expect(calls).toHaveLength(0);
    expect(selectAllUsed()).toBe(true);
  });
});

describe('Select All, loud', () => {
  it('a landmark showing but not tappable: gold callout naming it, cleared by Select All', async () => {
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    function Loud() {
      const [v, setV] = useState(null);
      return <MapCategoryBar value={v} onChange={setV} urgent="Abaco Beach Resort" />;
    }
    await act(async () => root.render(<Loud />));
    expect(el.querySelector('.map-cat-bar').classList.contains('needs-pick-loud')).toBe(true);
    expect(el.querySelector('.map-cat-urgent').textContent).toBe('Tap Select All or a category to open Abaco Beach Resort and the places around it.');
    await click(selectAll());
    expect(el.querySelector('.map-cat-urgent')).toBeNull();
  });
});

// My Itinerary (owner, 2026-12-31): the chip right after Select All, ahead
// of every category; on, only the itinerary's stops show (MapExplore draws
// them numbered). It's exclusive with Select All and the categories.
describe('My Itinerary chip', () => {
  function ItinHarness({ onValue, count, onAdd, start = null }) {
    const [v, setV] = useState(start);
    onValue(v);
    return <MapCategoryBar value={v} onChange={setV} itineraryCount={count} onAddPlaces={onAdd} />;
  }
  async function mountItin(count, { onAdd = null, start = null } = {}) {
    let value;
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<ItinHarness onValue={(v) => (value = v)} count={count} onAdd={onAdd} start={start} />));
    return () => value;
  }
  const itinChip = () => el.querySelector('.map-cat-chip.map-cat-itin');

  it('is second in the bar: Select All, My Itinerary, then Art & Culture and the rest', async () => {
    await mountItin(5);
    const chips = [...el.querySelectorAll('.map-cat-bar > .map-cat-chip')];
    expect(chips[0].textContent).toBe('Select All');
    expect(chips[1]).toBe(itinChip());
    expect(chips[1].textContent).toBe('My Itinerary');
    expect(chips[2].getAttribute('aria-label')).toBe('Art & Culture');
    expect(chips.slice(2).map((c) => c.getAttribute('aria-label'))).toEqual(PICKABLE_INTERESTS.map((i) => i.label));
  });

  it('names its stop count for VoiceOver', async () => {
    await mountItin(5);
    expect(itinChip().getAttribute('aria-label')).toBe('My Itinerary, 5 stops');
    expect(itineraryChipLabel(1)).toBe('My Itinerary, 1 stop');
  });

  it('is exclusive: it turns Select All and the categories off, and each of them turns it off', async () => {
    const value = await mountItin(3, { start: 'all' });
    const [a, b] = PICKABLE_INTERESTS;
    await click(itinChip());
    expect(value()).toBe(MY_ITINERARY);
    expect([...el.querySelectorAll('.map-cat-chip.on')]).toEqual([itinChip()]);
    expect(itinChip().getAttribute('aria-pressed')).toBe('true');
    // A category narrows to just it, the way it does from Select All.
    await click(chip(b.label));
    expect(value()).toEqual([b.id]);
    expect(itinChip().getAttribute('aria-pressed')).toBe('false');
    await click(chip(a.label));
    expect(value()).toEqual([b.id, a.id]);
    // From categories, My Itinerary replaces them all.
    await click(itinChip());
    expect(value()).toBe(MY_ITINERARY);
    // Select All comes back as Select All.
    await click(selectAll());
    expect(value()).toBe('all');
    expect([...el.querySelectorAll('.map-cat-chip.on')]).toEqual([selectAll()]);
    // Tapping My Itinerary while it's on clears it, like Select All.
    await click(itinChip());
    await click(itinChip());
    expect(value()).toBeNull();
  });

  it('shows a check while on, so on is not color alone', async () => {
    await mountItin(2);
    const before = itinChip().innerHTML;
    await click(itinChip());
    expect(itinChip().innerHTML).not.toBe(before);
    expect(itinChip().querySelector('svg path').getAttribute('d')).toBe('M5 12.5l4.5 4.5L19 7.5');
  });

  it('with an empty itinerary, says so and offers Add places', async () => {
    let added = 0;
    await mountItin(0, { onAdd: () => (added += 1), start: MY_ITINERARY });
    const note = el.querySelector('.map-cat-itin-empty');
    expect(note).not.toBeNull();
    expect(note.getAttribute('role')).toBe('status');
    expect(note.textContent).toContain('Your itinerary here is empty');
    await click([...note.querySelectorAll('button')].find((b) => b.textContent === 'Add places'));
    expect(added).toBe(1);
  });

  it('with stops, no empty note; hidden when the map gives no count', async () => {
    await mountItin(4, { start: MY_ITINERARY });
    expect(el.querySelector('.map-cat-itin-empty')).toBeNull();
    act(() => root.unmount());
    el.remove();
    await mountItin(null);
    expect(itinChip()).toBeNull();
  });

  it('no landmark passes the category check while it is on (the map draws its stops itself)', () => {
    expect(passesMapCategories(MY_ITINERARY, { categories: ['history-culture'] })).toBe(false);
  });
});
