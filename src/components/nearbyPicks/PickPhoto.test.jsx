// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

const loadPlacePhoto = vi.fn(async () => ({ url: 'https://lh3.googleusercontent.com/p', attributions: [{ name: 'Jane' }] }));
vi.mock('../../lib/placePhoto', () => ({
  placePhotoKey: (l) => (l?.name ? `${l.name}|${l.lat}|${l.lng}` : null),
  peekPlacePhoto: () => undefined,
  loadPlacePhoto: (...a) => loadPlacePhoto(...a),
}));

const { PickPhoto, default: PickCard } = await import('./PickCard');

let container;
afterEach(() => document.body.removeChild(container));

describe('PickPhoto', () => {
  it('falls back to a Google photo when the stored image fails to load', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    const pick = { id: 'p', name: 'Place', lat: 1, lng: 2, categories: [], image: 'dead.jpg' };
    await act(async () => createRoot(container).render(<MemoryRouter><PickPhoto pick={pick} className="x" /></MemoryRouter>));
    expect(loadPlacePhoto).not.toHaveBeenCalled();
    await act(async () => container.querySelector('img').dispatchEvent(new Event('error')));
    await act(async () => {});
    expect(loadPlacePhoto).toHaveBeenCalled();
    expect(container.querySelector('img').getAttribute('src')).toBe('https://lh3.googleusercontent.com/p');
  });

  const credit = { author: 'Ann Lee', license: 'CC BY-SA 4.0', pageUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg' };
  const commonsPick = { id: 'c', region: 'miami', name: 'Commons Place', lat: 1, lng: 2, categories: [], image: 'https://upload.wikimedia.org/a.jpg', imageCredits: { 'https://upload.wikimedia.org/a.jpg': credit } };
  const mount = async (el) => {
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => createRoot(container).render(<MemoryRouter>{el}</MemoryRouter>));
  };

  it("credits a Commons photo: a full line on a card's photo, the (c) badge on a row's", async () => {
    await mount(
      <>
        <PickPhoto pick={commonsPick} className="mpp-card-img" />
        <PickPhoto pick={commonsPick} className="mpp-row-img" />
      </>
    );
    const [card, row] = container.querySelectorAll('.place-photo-host');
    expect(card.querySelector('.mpp-photo-credit').textContent).toBe('Photo: Ann Lee, CC BY-SA 4.0');
    const badge = row.querySelector('.place-photo-credit-compact');
    expect(badge.getAttribute('aria-label')).toBe('Photo: Ann Lee, CC BY-SA 4.0');
    expect(badge.getAttribute('href')).toBe(credit.pageUrl);
  });

  it('shows no credit for a photo without one', async () => {
    await mount(<PickPhoto pick={{ ...commonsPick, imageCredits: undefined, image: 'https://img.example/x.jpg' }} className="mpp-card-img" />);
    expect(container.querySelector('.place-photo-credit')).toBeNull();
    expect(container.querySelector('img').className).toBe('mpp-card-img');
  });

  it("tapping the credit opens the Commons page, not the card's sheet", async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    await mount(<PickCard pick={commonsPick} />);
    await act(async () => container.querySelector('.mpp-photo-credit a').click());
    expect(openSpy).toHaveBeenCalledWith(credit.pageUrl, '_blank', 'noopener,noreferrer');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    openSpy.mockRestore();
  });
});
