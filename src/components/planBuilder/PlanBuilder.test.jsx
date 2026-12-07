// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { readFileSync } from 'node:fs';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../lib/smartSearch', () => ({ useSmartCitySearch: () => ({ cities: [], loading: false }) }));
vi.mock('../LandmarkThumb', () => ({ default: ({ landmark }) => <span className="thumb">{landmark?.name}</span> }));
vi.mock('./PlanMap', () => ({ default: ({ stops }) => <div data-testid="plan-map">{stops.length} pins</div> }));

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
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
const next = () => $('.pb-next');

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
    expect(boxes[0].textContent).toMatch(/~\d+(\.5)? (min|h)/);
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
    await click(start);
    expect(onStart).toHaveBeenCalledTimes(1);
    const trip = onStart.mock.calls[0][0];
    expect(trip).toMatchObject({ cityId: 'miami', regionId: 'miami', cityLabel: 'Miami', name: 'Your First Trip · Miami' });
    expect(trip.categoryIds).toHaveLength(1);
    expect(trip.stops).toHaveLength(2);
    expect(trip.schedule).toHaveLength(2);
    expect(trip.schedule[0].startLabel).toMatch(/^\d{1,2}:\d\d (AM|PM)$/);
    expect(trip.totalMinutes).toBeGreaterThan(0);
    for (const s of trip.stops) expect(Object.keys(s).sort()).toEqual(['id', 'image', 'lat', 'lng', 'name', 'regionId', 'typicalMinutes']);
  });

  it('in the itinerary the plan is called "{city} trip"', async () => {
    const { onStart } = await render({ mode: 'itinerary' });
    await toPlan();
    expect(title()).toBe('Miami trip');
    await click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Start Your Visit'));
    expect(onStart.mock.calls[0][0].name).toBe('Miami trip');
  });

  it('opens on categories for an initial city, and Close calls onClose', async () => {
    const onClose = vi.fn();
    await render({ initialCityId: 'philly', onClose });
    expect(title()).toBe('What do you want to explore in Villanova / Philly?');
    await click($('.pb-close'));
    expect(onClose).toHaveBeenCalled();
  });

  it('new files have no em dashes and never say "Your Mapr Pick"', () => {
    for (const f of ['src/components/planBuilder/PlanBuilder.jsx', 'src/components/planBuilder/PlanMap.jsx', 'src/components/planBuilder/PlanBuilder.css', 'src/lib/planBuilder.js']) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toContain('—');
      expect(text, f).not.toMatch(/Your Mapr Pick/i);
    }
  });
});
