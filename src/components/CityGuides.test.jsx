// @vitest-environment jsdom
// The trip's guide cards (CityGuides.jsx; owner, 2026-12-30): each guide is
// a photo card with its topic picture, its credit, its title and a download
// icon, and no visible "Download" word anywhere.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({ download: vi.fn() }));
vi.mock('../lib/guideDownload', async (orig) => ({ ...(await orig()), downloadGuide: (...a) => h.download(...a) }));

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  h.download.mockReset();
});

async function render(regionId) {
  const { default: CityGuides } = await import('./CityGuides.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => (root = createRoot(container)).render(<CityGuides regionId={regionId} />));
  return container;
}

// Every text node a sighted user sees (not aria-hidden, not attributes).
const visibleText = (el) => {
  const out = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const n = walk.currentNode;
    if (!n.parentElement.closest('[aria-hidden="true"]') && n.textContent.trim()) out.push(n.textContent.trim());
  }
  return out;
};

describe('CityGuides under a trip', () => {
  it('Park City shows one photo card per guide: picture, credit, title, icon button', async () => {
    await render('park-city');
    const section = container.querySelector('section.city-guides');
    expect(section.getAttribute('aria-label')).toBe('Park City guides');
    expect(section.querySelector('.city-guides-label').textContent).toBe('Park City guides');
    const cards = [...container.querySelectorAll('.city-guide-card')];
    expect(cards).toHaveLength(2);
    const imgs = cards.map((c) => c.querySelector('img.city-guide-photo'));
    expect(imgs.map((i) => i.getAttribute('src'))).toEqual(['/guides/covers/park-city-main-street.webp', '/guides/covers/park-city-eagle-race-arena.webp']);
    for (const img of imgs) {
      expect(img.getAttribute('src').startsWith('/guides/covers/')).toBe(true);
      expect(img.getAttribute('alt')).toBeTruthy();
      expect(img.getAttribute('loading')).toBe('lazy');
      expect(img.getAttribute('decoding')).toBe('async');
    }
    // The credit is a visible caption under each card, outside the button,
    // and nothing but the title and icon sits on the photo.
    for (const c of cards) expect(c.querySelector('.place-photo-credit')).toBeNull();
    const credits = [...container.querySelectorAll('.city-guide > .city-guide-credit')];
    expect(credits.map((c) => c.textContent)).toEqual(['Photo: Saalebaer, CC0 1.0, cropped', 'Photo: Rudi Riet, CC BY-SA 2.0, cropped']);
    const [author, license] = credits[0].querySelectorAll('a');
    expect(author.textContent).toBe('Saalebaer');
    expect(author.getAttribute('href')).toBe('https://commons.wikimedia.org/wiki/File:View_on_Main_Street_in_Park_City_Utah.JPG');
    expect(license.textContent).toBe('CC0 1.0');
    expect(license.getAttribute('href')).toBe('https://creativecommons.org/publicdomain/zero/1.0/');
    expect(credits.every((c) => !c.closest('button'))).toBe(true);
    const btns = cards.map((c) => c.querySelector('button.city-guide-btn'));
    expect(btns.map((b) => b.getAttribute('aria-label'))).toEqual(['Download the Park City City Guide, PDF', 'Download the Park City Ski Guide, PDF']);
    expect(btns.map((b) => b.querySelector('.city-guide-text').textContent)).toEqual(['City Guide', 'Ski Guide']);
    for (const b of btns) expect(b.querySelector('.city-guide-icon-wrap[aria-hidden="true"] .icon-swap[data-state="idle"]')).not.toBeNull();
  });

  it('no visible text on the cards says "Download"', async () => {
    await render('park-city');
    const text = visibleText(container);
    expect(text.length).toBeGreaterThan(0);
    for (const t of text) expect(t).not.toMatch(/download/i);
  });

  it('while a guide downloads its icon swaps to a still progress ring, with no "Download" word', async () => {
    let finish;
    h.download.mockImplementation(() => new Promise((r) => (finish = r)));
    await render('park-city');
    const btn = container.querySelector('.city-guide-btn');
    await act(async () => btn.click());
    expect(btn.getAttribute('aria-busy')).toBe('true');
    expect(btn.querySelector('.icon-swap').getAttribute('data-state')).toBe('busy');
    expect(btn.querySelector('.icon-swap-item[data-active="true"] .city-guide-busy')).not.toBeNull();
    expect(btn.querySelector('.city-guide-text').textContent).toBe('City Guide');
    for (const t of visibleText(container)) expect(t).not.toMatch(/download/i);
    await act(async () => finish());
    expect(btn.querySelector('.icon-swap').getAttribute('data-state')).toBe('idle');
  });

  it('a city without guides renders nothing', async () => {
    await render('miami');
    expect(container.innerHTML).toBe('');
  });
});
