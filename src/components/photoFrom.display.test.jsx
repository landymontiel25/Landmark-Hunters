// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';

// Owner, 2026-12-14: a ski run shows the photo of the lift that serves it
// (`photoFrom`), captioned with the lift's name so it never passes for the
// run itself.
const loadPlacePhoto = vi.fn(async () => ({ url: 'https://lh3.googleusercontent.com/lift', attributions: [{ name: 'Jane' }] }));
vi.mock('../lib/placePhoto', () => ({
  placePhotoKey: (l) => (l?.name ? `${l.name}|${l.lat}|${l.lng}` : null),
  peekPlacePhoto: () => undefined,
  loadPlacePhoto: (...a) => loadPlacePhoto(...a),
  placePhotoRetryInMs: () => 0,
  placePhotoFailed: () => false,
  promotePlacePhoto: () => {},
  releasePlacePhoto: () => {},
  forgetPlacePhoto: () => {},
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import LandmarkPostcard from './LandmarkPostcard';
import LandmarkThumb from './LandmarkThumb';
import { getLandmark } from '../data/regions';
import { photoFromPlace, photoFromSubject } from '../lib/photoFrom';

let container;
afterEach(() => {
  if (container?.parentNode) container.parentNode.removeChild(container);
  container = null;
  loadPlacePhoto.mockClear();
});
const render = async (ui) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => createRoot(container).render(ui));
  await act(async () => {});
};

// Turtle Trail -> First Time Lift (a stored Commons photo); Kokopelli ->
// Saddleback Express (no stored photo: Google's, looked up as the lift).
const turtle = getLandmark('park-city', 'turtle-trail-park-city');
const firstTime = getLandmark('park-city', 'first-time-lift-park-city');
const kokopelli = getLandmark('park-city', 'kokopelli-canyons');
const saddleback = getLandmark('park-city', 'saddleback-express-canyons');

describe('photoFrom', () => {
  it('resolves a run to its lift, and names the lift once', () => {
    expect(photoFromPlace(turtle)).toBe(firstTime);
    expect(photoFromSubject(firstTime)).toBe('First Time Lift');
    expect(photoFromSubject(saddleback)).toBe('Saddleback Express lift');
    // A place with its own photo, or with no photoFrom, shows its own.
    expect(photoFromPlace({ ...turtle, images: ['own.jpg'] })).toBeNull();
    expect(photoFromPlace(firstTime)).toBeNull();
  });

  it("the run's postcard shows the lift's stored photo, captioned with the lift", async () => {
    expect(firstTime.images.length).toBeGreaterThan(0);
    await render(<LandmarkPostcard landmark={turtle} size="lg" />);
    const img = container.querySelector('img');
    expect(img.getAttribute('src')).toContain('First_Time_Lift');
    expect(img.getAttribute('alt')).toBe('First Time Lift, which serves Turtle Trail');
    expect(container.querySelector('.place-photo-credit').textContent).toMatch(/^Photo: First Time Lift, by /);
    expect(loadPlacePhoto).not.toHaveBeenCalled();
  });

  it("with no stored lift photo, the lift's Google photo is looked up as the lift and credited with its name", async () => {
    await render(<LandmarkPostcard landmark={kokopelli} size="lg" />);
    expect(loadPlacePhoto).toHaveBeenCalledTimes(1);
    expect(loadPlacePhoto.mock.calls[0][0]).toMatchObject({ id: saddleback.id, name: 'Saddleback Express', region: 'park-city' });
    const img = container.querySelector('img');
    expect(img.getAttribute('src')).toBe('https://lh3.googleusercontent.com/lift');
    expect(img.getAttribute('alt')).toBe('Saddleback Express lift, which serves Kokopelli');
    expect(container.querySelector('.place-photo-credit').textContent).toBe('Photo: Saddleback Express lift, by Jane via Google Maps');
  });

  it("the run's thumbnail shows the lift's photo; a small tile carries the lift in its credit badge", async () => {
    await render(<LandmarkThumb landmark={kokopelli} size={52} />);
    expect(loadPlacePhoto.mock.calls[0][0]).toMatchObject({ id: saddleback.id });
    expect(container.querySelector('img').getAttribute('alt')).toBe('Saddleback Express lift, which serves Kokopelli');
    expect(container.querySelector('.place-photo-credit-compact').getAttribute('title')).toBe('Photo: Saddleback Express lift, by Jane via Google Maps');
  });

  it("a large thumbnail of a stored lift photo captions it with the lift", async () => {
    await render(<LandmarkThumb landmark={turtle} size={200} />);
    expect(container.querySelector('img').getAttribute('src')).toContain('First_Time_Lift');
    expect(container.querySelector('.landmark-thumb-credit').textContent).toMatch(/^Photo: First Time Lift, by /);
  });

  it("the viewer's own check-in photo of the run is never captioned as the lift", async () => {
    await render(<LandmarkThumb landmark={turtle} size={200} myPhoto="https://example.com/mine.jpg" />);
    const img = container.querySelector('img');
    expect(img.getAttribute('src')).toBe('https://example.com/mine.jpg');
    expect(img.getAttribute('alt')).toBe('Turtle Trail');
    expect(container.textContent).not.toContain('First Time Lift');
  });
});
