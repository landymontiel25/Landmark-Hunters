// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import DATA from '../data/miamiNeighborhoods.json';
import { NeighborhoodsView, NeighborhoodDetail } from './Neighborhoods';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let el;
afterEach(() => el?.remove());

async function mount(node) {
  el = document.createElement('div');
  document.body.appendChild(el);
  await act(async () => createRoot(el).render(node));
  return el;
}
const click = (node) => act(async () => node.click());
const byText = (sel, text) => [...el.querySelectorAll(sel)].find((b) => b.textContent.trim() === text);
const cardNames = () => [...el.querySelectorAll('.nb-card-name')].map((n) => n.textContent);
async function type(input, value) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const ratings = (o = {}) => ({
  safety: null,
  walkability: null,
  restaurants: { quantity: null, price: null, diversity: null },
  nightlife: null,
  averagePropertyPrice: null,
  artAndCulture: null,
  shopping: null,
  ...o,
});

describe('Neighborhoods subtab', () => {
  it('shows the header, search, Popular by default and the four featured cards in order', async () => {
    await mount(<NeighborhoodsView data={DATA} />);
    expect(el.querySelector('.nb-eyebrow').textContent).toBe('LANDMARK HUNTERS · MIAMI');
    expect(el.querySelector('.nb-title').textContent).toBe('Explore Neighborhoods');
    expect(el.querySelector('input[type="search"]').placeholder).toBe('Search Miami neighborhoods...');
    expect(byText('.nb-tab', 'Popular').getAttribute('aria-selected')).toBe('true');
    expect(byText('.nb-chip', 'Must-See').getAttribute('aria-pressed')).toBe('true');
    expect(cardNames()).toEqual(['South Beach', 'Wynwood', 'Downtown Miami', 'Little Havana']);
    expect(el.querySelector('.nb-explore').textContent).toBe('Explore: Must-See');
    expect(el.querySelector('[data-testid="nb-explore-list"]').textContent).toBe('4 neighborhoods · South Beach, Wynwood, Downtown Miami, Little Havana');
  });

  it('lists the tabs All areas, Popular, Nearby', async () => {
    await mount(<NeighborhoodsView data={DATA} />);
    expect([...el.querySelectorAll('.nb-tab')].map((t) => t.textContent)).toEqual(['All areas', 'Popular', 'Nearby']);
  });

  it('with every rating null, every card shows "–"', async () => {
    const empty = { ...DATA, neighborhoods: DATA.neighborhoods.map((n) => ({ ...n, ratings: ratings() })) };
    await mount(<NeighborhoodsView data={empty} />);
    await click(byText('.nb-tab', 'All areas'));
    await click(byText('.nb-chip', 'Tier 1'));
    const badges = [...el.querySelectorAll('.nb-score-badge')];
    expect(badges.length).toBe(10);
    for (const b of badges) expect(b.textContent).toBe('–');
  });

  it('All areas lists every neighborhood under city headers, in file order', async () => {
    await mount(<NeighborhoodsView data={DATA} />);
    await click(byText('.nb-tab', 'All areas'));
    expect(el.querySelector('.nb-chip.on')).toBeNull();
    expect(el.querySelector('.nb-explore').textContent).toBe('Explore: All neighborhoods');
    expect([...el.querySelectorAll('.nb-group .nb-section')].map((h) => h.textContent)).toEqual([...new Set(DATA.neighborhoods.map((n) => n.cityGroup))]);
    expect(cardNames()).toEqual(DATA.neighborhoods.map((n) => n.name));
    expect(cardNames().length).toBe(47);
  });

  it('tapping the lit chip turns it off and shows everything; Popular brings Must-See back', async () => {
    await mount(<NeighborhoodsView data={DATA} />);
    await click(byText('.nb-tab', 'All areas'));
    await click(byText('.nb-chip', 'Tier 2'));
    expect(cardNames().length).toBe(10);
    await click(byText('.nb-chip', 'Tier 2'));
    expect(cardNames().length).toBe(47);
    await click(byText('.nb-tab', 'Popular'));
    expect(byText('.nb-chip', 'Must-See').getAttribute('aria-pressed')).toBe('true');
    expect(cardNames()).toEqual(['South Beach', 'Wynwood', 'Downtown Miami', 'Little Havana']);
  });

  it('search finds any neighborhood from All areas', async () => {
    await mount(<NeighborhoodsView data={DATA} />);
    await click(byText('.nb-tab', 'All areas'));
    await type(el.querySelector('input[type="search"]'), 'sweet');
    expect(cardNames()).toEqual(['Sweetwater']);
  });

  it('a chip with no neighborhoods says so', async () => {
    await mount(<NeighborhoodsView data={DATA} />);
    await click(byText('.nb-chip', 'Hidden Gems'));
    expect(el.textContent).toContain('Explore: Hidden Gems');
    expect(el.textContent).toContain('No neighborhoods here yet.');
    expect(el.querySelectorAll('.nb-card').length).toBe(0);
  });

  it('the Explore count always matches the cards shown', async () => {
    await mount(<NeighborhoodsView data={DATA} />);
    await click(byText('.nb-tab', 'All areas'));
    for (const chip of ['Must-See', 'Tier 1', 'Tier 2', 'Tier 3']) {
      await click(byText('.nb-chip', chip));
      const n = el.querySelectorAll('.nb-card').length;
      expect(el.querySelector('[data-testid="nb-explore-list"]').textContent).toMatch(new RegExp(`^${n} neighborhoods · `));
    }
  });

  it('search filters by name, ignoring case, and says when nothing matches', async () => {
    await mount(<NeighborhoodsView data={DATA} />);
    const input = el.querySelector('input[type="search"]');
    await type(input, 'wYnW');
    expect(cardNames()).toEqual(['Wynwood']);
    await type(input, 'nowhere');
    expect(el.textContent).toContain('No neighborhoods match your search.');
  });

  it('Nearby without a location asks for it, and only on a tap', async () => {
    const onUseLocation = vi.fn();
    await mount(<NeighborhoodsView data={DATA} onUseLocation={onUseLocation} />);
    await click(byText('.nb-tab', 'Nearby'));
    expect(el.textContent).toContain('Turn on location to see neighborhoods near you.');
    expect(onUseLocation).not.toHaveBeenCalled();
    await click(byText('button', 'Use my location'));
    expect(onUseLocation).toHaveBeenCalledTimes(1);
  });

  it('Nearby with a location lists every neighborhood, closest first', async () => {
    await mount(<NeighborhoodsView data={DATA} coords={{ lat: 25.7743, lng: -80.1337 }} />);
    await click(byText('.nb-tab', 'Nearby'));
    expect(cardNames()[0]).toBe('South Beach');
    expect(cardNames().length).toBe(47);
  });

  it('a card with no photo shows the quiet "No photo yet" tile, never a letter', async () => {
    const data = { city: 'Miami', featured: ['Zed'], tiers: [], neighborhoods: [{ name: 'Zed', cityGroup: 'X', info: '', photo: '', tags: ['Beaches', 'Art Deco'], ratings: ratings({ safety: 4.5 }) }] };
    await mount(<NeighborhoodsView data={data} />);
    expect(el.querySelector('[data-testid="nb-placeholder"]').textContent).toBe('No photo yet');
    expect(el.querySelector('.nb-card-sub').textContent).toBe('Beaches · Art Deco');
    expect(el.querySelector('.nb-score-badge').textContent).toBe('4.5');
    expect(el.querySelector('.nb-score-badge').classList.contains('band-green')).toBe(true);
  });
});

describe('Neighborhood detail', () => {
  const base = { name: 'Brickell', cityGroup: 'City of Miami', photo: '', tags: [], photoCredit: null };

  it('shows name and score, no info when empty, then seven sliders, and no landmark or check-in parts', async () => {
    await mount(<NeighborhoodDetail n={{ ...base, info: '', ratings: ratings() }} onBack={() => {}} />);
    expect(el.querySelector('.nb-detail-title').textContent).toBe('Brickell –');
    expect(el.querySelector('.nb-detail-info')).toBeNull();
    const labels = [...el.querySelectorAll('.nb-slider-label')].map((l) => l.textContent);
    expect(labels).toEqual(['Safety', 'Walkability', 'Restaurants', 'Nightlife', 'Average Property Price', 'Art and Culture', 'Shopping']);
    const values = [...el.querySelectorAll('.nb-slider-value')].map((v) => v.textContent);
    expect(values[0]).toBe('No crime data yet');
    for (const v of values.slice(1)) expect(v).toBe('–');
    expect(el.querySelectorAll('[data-testid="nb-fill"]').length).toBe(0);
    expect(el.textContent).not.toMatch(/check.?in/i);
    expect(el.textContent).not.toMatch(/landmark/i);
    expect(el.querySelector('.landmark-row, .check-circle')).toBeNull();
    expect(byText('button', '‹ Back')).toBeTruthy();
  });

  it('shows info when there is some, above the sliders', async () => {
    await mount(<NeighborhoodDetail n={{ ...base, info: 'Financial district.', ratings: ratings() }} onBack={() => {}} />);
    const info = el.querySelector('.nb-detail-info');
    expect(info.textContent).toBe('Financial district.');
    expect(info.compareDocumentPosition(el.querySelector('.nb-sliders')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('scores: one decimal, filled to the score in its band color', async () => {
    const r = ratings({ safety: 1, walkability: 3, restaurants: { quantity: 4, price: 2, diversity: 5 }, nightlife: 2, averagePropertyPrice: 4, artAndCulture: 3, shopping: 5 });
    await mount(<NeighborhoodDetail n={{ ...base, info: '', ratings: r }} onBack={() => {}} />);
    // 1, 3, 4.5, 2, 4, 3, 5 -> 22.5 / 7 = 3.2
    expect(el.querySelector('.nb-detail-title').textContent).toBe('Brickell 3.2');
    const fills = [...el.querySelectorAll('[data-testid="nb-fill"]')];
    expect(fills[0].className).toContain('band-red');
    expect(fills[0].style.width).toBe('20%');
    expect(fills[1].className).toContain('band-yellow');
    expect(fills[2].className).toContain('band-green');
    expect(el.querySelectorAll('.nb-slider-value')[2].textContent).toBe('4.5');
  });

  // Pre-launch sweep (2026-12-31): no "Coming soon" rows. Price shows only
  // once a neighborhood has a Price score.
  it('Restaurants opens Quantity and Diversity, with no unscored Price row and no "Coming soon"', async () => {
    await mount(<NeighborhoodDetail n={{ ...base, info: '', ratings: ratings() }} onBack={() => {}} />);
    await click(el.querySelector('.nb-expand'));
    const sub = [...el.querySelectorAll('.nb-sub-sliders .nb-slider')];
    expect(sub.map((s) => s.querySelector('.nb-slider-label').textContent)).toEqual(['Quantity', 'Diversity']);
    expect(el.textContent).not.toMatch(/coming soon/i);
  });

  it('a scored Price shows between Quantity and Diversity', async () => {
    await mount(<NeighborhoodDetail n={{ ...base, info: '', ratings: ratings({ restaurants: { quantity: 3, price: 2.5, diversity: 4 } }) }} onBack={() => {}} />);
    await click(el.querySelector('.nb-expand'));
    const sub = [...el.querySelectorAll('.nb-sub-sliders .nb-slider')];
    expect(sub.map((s) => s.querySelector('.nb-slider-label').textContent)).toEqual(['Quantity', 'Price', 'Diversity']);
    expect(sub[1].querySelector('.nb-slider-value').textContent).toBe('2.5');
  });

  it('the list and a detail have no "Coming soon", test or admin rows', async () => {
    await mount(<NeighborhoodsView data={DATA} />);
    expect(el.textContent).not.toMatch(/coming soon|send test notification|\badmin\b/i);
    el.remove();
    await mount(<NeighborhoodDetail n={{ ...base, info: '', ratings: ratings() }} onBack={() => {}} />);
    await click(el.querySelector('.nb-expand'));
    expect(el.textContent).not.toMatch(/coming soon|send test notification|\badmin\b/i);
  });

  it('a card opens its detail and Back returns to the list', async () => {
    await mount(<NeighborhoodsView data={DATA} />);
    await click(el.querySelector('.nb-card'));
    expect(el.querySelector('.nb-detail-title').textContent).toContain('South Beach');
    await click(byText('button', '‹ Back'));
    expect(el.querySelector('.nb-title').textContent).toBe('Explore Neighborhoods');
  });
});

describe('Miami neighborhood photos (owner, 2026-11-18)', () => {
  it('every neighborhood but Flagami has a stored Wikimedia photo with its credit, loaded eagerly', async () => {
    const { default: DATA } = await import('../data/miamiNeighborhoods.json');
    const missing = DATA.neighborhoods.filter((n) => !n.photo).map((n) => n.name);
    expect(missing).toEqual(['Flagami']);
    for (const n of DATA.neighborhoods.filter((x) => x.photo)) {
      expect(n.photo).toMatch(/^https:\/\/upload\.wikimedia\.org\//);
      expect(n.photoCredit?.author && n.photoCredit?.license && n.photoCredit?.source).toBeTruthy();
    }
    await mount(<NeighborhoodsView data={DATA} />);
    const imgs = [...el.querySelectorAll('.nb-photo img')];
    expect(imgs.length).toBeGreaterThan(0);
    expect(imgs.every((i) => i.getAttribute('loading') === 'eager')).toBe(true);
  });

  it("a card's Commons photo carries its (c) credit badge, linked to the file page", async () => {
    const photoCredit = { author: 'Ann Lee', license: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Zed.jpg' };
    const data = { city: 'Miami', featured: ['Zed'], tiers: [], neighborhoods: [{ name: 'Zed', cityGroup: 'X', info: '', photo: 'https://upload.wikimedia.org/zed.jpg', photoCredit, tags: [], ratings: ratings() }] };
    await mount(<NeighborhoodsView data={data} />);
    const badge = el.querySelector('.nb-photo .place-photo-credit-compact');
    expect(badge.getAttribute('aria-label')).toBe('Photo: Ann Lee, CC BY-SA 4.0');
    expect(badge.getAttribute('href')).toBe(photoCredit.source);
    expect(badge.classList.contains('commons-credit-tap')).toBe(true);
  });
});
