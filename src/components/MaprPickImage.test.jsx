// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

vi.mock('../lib/usePlacePhoto', () => ({ usePlacePhoto: () => ({ photo: null }) }));

const { COMMONS, CREDIT } = vi.hoisted(() => ({
  COMMONS: 'https://commons.wikimedia.org/wiki/Special:FilePath/X.jpg?width=1200',
  CREDIT: {
    author: 'Jane Doe',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    pageUrl: 'https://commons.wikimedia.org/wiki/File:X.jpg',
  },
}));
vi.mock('../data/imageCredits', () => ({ IMAGE_CREDITS: { [COMMONS]: CREDIT } }));

import MaprPickImage from './MaprPickImage';

describe('MaprPickImage', () => {
  it('credits a Commons photo with its author and license, linked to the file page and terms', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const landmark = { id: 'c', name: 'C', categories: [], images: [COMMONS] };
    await act(async () => root.render(<MaprPickImage landmark={landmark} />));
    expect(container.querySelector('img').getAttribute('src')).toBe(COMMONS);
    const credit = container.querySelector('.place-photo-credit');
    expect(credit.textContent).toBe('Photo: Jane Doe, CC BY-SA 4.0');
    const links = [...credit.querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual([CREDIT.pageUrl, CREDIT.licenseUrl]);
  });

  it('tapping the credit opens its page, not the pick card', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const cardClick = vi.fn();
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const landmark = { id: 'c', name: 'C', categories: [], images: [COMMONS] };
    await act(async () =>
      root.render(
        <button type="button" onClick={cardClick}>
          <MaprPickImage landmark={landmark} />
        </button>
      )
    );
    const author = container.querySelector('.place-photo-credit a');
    await act(async () => author.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
    expect(cardClick).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith(CREDIT.pageUrl, '_blank', 'noopener,noreferrer');
    open.mockRestore();
  });

  it('a photo with no credit entry stays a plain image with no credit', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const landmark = { id: 'u', name: 'U', categories: [], images: ['https://example.com/u.jpg'] };
    await act(async () => root.render(<MaprPickImage landmark={landmark} />));
    const img = container.querySelector('img');
    expect(img.getAttribute('src')).toBe('https://example.com/u.jpg');
    expect(img.className).toBe('mapr-pick-img');
    expect(container.querySelector('.place-photo-credit')).toBeNull();
  });
});
