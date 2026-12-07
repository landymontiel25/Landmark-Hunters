// @vitest-environment jsdom
//
// The stores inside a mall, in the live app: the Stores section on the mall's
// page and the "{n} stores" line on its map pin card. Read-only; both come
// from data/mallStores.js through lib/malls.js.
import { describe, it, expect, vi, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MallStoresSection, MallStoresLine } from './MallStores.jsx';
import { mallStoresOf } from '../lib/malls.js';
import { MALL_STORES } from '../data/mallStores.js';

const dadelandData = MALL_STORES.find((m) => m.key === 'miami/osm-w144051823');
const dadeland = { id: 'osm-w144051823', regionId: 'miami', name: 'Dadeland Mall', topic: 'mall', categories: ['local-life'] };
const notAMall = { id: 'osm-n424242', regionId: 'miami', name: 'Fixture Cuban Kitchen', topic: 'restaurant', categories: ['food'] };
// A mall the import mapped that has no store list in mallStores.js.
const bareMall = { id: 'osm-w999999999', regionId: 'miami', name: 'Nowhere Mall', topic: 'mall', categories: ['local-life'] };

let container;
afterEach(() => {
  if (container) document.body.removeChild(container);
  container = null;
});

async function mount(el) {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => createRoot(container).render(el));
  return container;
}

async function type(input, value) {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const rows = (c) => [...c.querySelectorAll('.mall-stores-row')];

describe('mallStoresOf', () => {
  it('lists a mall\'s stores and nothing for other places', () => {
    expect(mallStoresOf(dadeland, 'miami')).toHaveLength(dadelandData.stores.length);
    expect(mallStoresOf(notAMall, 'miami')).toEqual([]);
    expect(mallStoresOf(bareMall, 'miami')).toEqual([]);
    expect(mallStoresOf(null, 'miami')).toEqual([]);
  });
});

describe('MallStoresSection', () => {
  it('shows every store at Dadeland with its tags and the directory source', async () => {
    const c = await mount(<MallStoresSection landmark={dadeland} regionId="miami" />);
    const n = dadelandData.stores.length;
    expect(c.querySelector('#mall-stores')).toBeTruthy();
    expect(c.textContent).toContain('Stores in Dadeland Mall');
    // The count sits beside the heading, not inside it.
    expect(c.querySelector('h3').textContent).toBe('Stores in Dadeland Mall');
    expect(c.querySelector('.mall-stores-count').textContent).toBe(String(n));
    expect(c.querySelector('.mall-stores-count').getAttribute('aria-label')).toBe(`${n} stores`);
    expect(rows(c)).toHaveLength(n);
    for (const s of dadelandData.stores) {
      const row = rows(c).find((r) => r.querySelector('.mall-stores-name').textContent === s.name);
      expect(row, s.name).toBeTruthy();
      expect([...row.querySelectorAll('.mall-stores-tag')].map((t) => t.textContent)).toEqual(s.tags);
    }
    const link = c.querySelector('a.mall-stores-source');
    expect(link.getAttribute('href')).toBe(dadelandData.source);
    expect(link.textContent).toBe('Store list from simon.com');
    // A store listed by another page links that page.
    const other = dadelandData.stores.find((s) => s.source && s.source !== dadelandData.source);
    const otherRow = rows(c).find((r) => r.querySelector('.mall-stores-name').textContent === other.name);
    expect(otherRow.querySelector('a').getAttribute('href')).toBe(other.source);
  });

  it('filters the list by store name or tag', async () => {
    const c = await mount(<MallStoresSection landmark={dadeland} regionId="miami" />);
    const field = c.querySelector('input[type="search"]');
    expect(field).toBeTruthy();
    await type(field, 'sephora');
    expect(rows(c).map((r) => r.querySelector('.mall-stores-name').textContent)).toEqual(['Sephora']);
    await type(field, 'department store');
    const depts = dadelandData.stores.filter((s) => s.tags.includes('department store')).map((s) => s.name);
    expect(rows(c).map((r) => r.querySelector('.mall-stores-name').textContent)).toEqual(depts);
    await type(field, 'zzzzqqq');
    expect(rows(c)).toHaveLength(0);
    expect(c.textContent).toContain('No stores match');
    await type(field, '');
    expect(rows(c)).toHaveLength(dadelandData.stores.length);
  });

  it('has no filter field for a mall with a short list', async () => {
    const small = MALL_STORES.find((m) => m.stores.length <= 12);
    const [regionId, id] = small.key.split('/');
    const c = await mount(<MallStoresSection landmark={{ id, regionId, name: small.mall, mall: true }} regionId={regionId} />);
    expect(rows(c)).toHaveLength(small.stores.length);
    expect(c.querySelector('input[type="search"]')).toBeNull();
  });

  it('shows nothing for a place that is not a mall, or a mall with no stores listed', async () => {
    let c = await mount(<MallStoresSection landmark={notAMall} regionId="miami" />);
    expect(c.innerHTML).toBe('');
    document.body.removeChild(container);
    c = await mount(<MallStoresSection landmark={bareMall} regionId="miami" />);
    expect(c.innerHTML).toBe('');
  });
});

describe('MallStoresLine (map pin card)', () => {
  it('shows the store count for a mall and opens the list', async () => {
    const onOpen = vi.fn();
    const c = await mount(<MallStoresLine landmark={dadeland} regionId="miami" onOpen={onOpen} />);
    const btn = c.querySelector('button');
    expect(btn.textContent).toBe(`${dadelandData.stores.length} stores · See all`);
    // Its name is its visible text (WCAG 2.5.3).
    expect(btn.getAttribute('aria-label')).toBeNull();
    await act(async () => btn.click());
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('shows nothing for a place that is not a mall', async () => {
    const c = await mount(<MallStoresLine landmark={notAMall} regionId="miami" onOpen={() => {}} />);
    expect(c.innerHTML).toBe('');
  });
});
