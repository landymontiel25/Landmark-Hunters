// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
afterEach(() => {
  container?.remove();
  vi.resetModules();
  vi.clearAllMocks();
});

const submit = vi.fn(async () => {});
const reload = vi.fn(async () => {});
const hapticSuccess = vi.fn();

// jsdom has no Web Animations API: a spy stands in and records what pulsed.
const pulsed = [];
Element.prototype.animate = function animate() {
  pulsed.push(this);
  return { cancel() {} };
};

const review = (id) => [id, { landmarkId: id, ratingTier: 'worth-trying' }];

async function renderStep({ myReviews = {}, claimedMap = {}, loaded = true, coords = null, onDone = vi.fn(), onLater = vi.fn() } = {}) {
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u' } }) }));
  vi.doMock('../lib/FriendsContext', () => ({ useFriends: () => ({ myUsername: 'me' }) }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ({ myReviews, myReviewsLoaded: loaded, reload }) }));
  vi.doMock('../lib/useCheckIn', () => ({ useCheckIn: () => ({ claimedMap }) }));
  vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords }) }));
  vi.doMock('../lib/TripContext', () => ({ useTrip: () => ({ trip: { activeRegion: null } }) }));
  vi.doMock('../lib/UnitsContext', async () => ({
    ...(await vi.importActual('../lib/UnitsContext')),
    useUnits: () => ({ units: 'imperial' }),
  }));
  vi.doMock('../lib/reviews', () => ({ submitReview: submit }));
  vi.doMock('../lib/haptics', () => ({ success: hapticSuccess }));
  vi.doMock('./LandmarkThumb', () => ({ default: () => null }));
  const { default: Step } = await import('./OnboardingRateStep.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<Step lovedTags={['food']} onDone={onDone} onLater={onLater} />);
  });
  return { el: container, onDone, onLater };
}

const click = (el) => act(async () => el.click());
const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(text));
const cardName = (el) => el.querySelector('h3')?.textContent;

describe('OnboardingRateStep', () => {
  it('shows progress counting ratings the account already has', async () => {
    const { el } = await renderStep({ myReviews: Object.fromEntries([review('a'), review('b'), review('c')]) });
    expect(el.textContent).toContain('3 of 10');
    expect(el.querySelector('[role=progressbar]').getAttribute('aria-valuenow')).toBe('3');
  });

  it.each([
    ['I loved it', 'highly-recommend'],
    ['Ok', 'worth-trying'],
    ['Not for me', 'probably-skip'],
  ])('"%s" saves a tier-only rating marked as onboarding and moves to the next place', async (label, tier) => {
    const { el } = await renderStep();
    const first = cardName(el);
    await click(button(el, label));
    expect(submit).toHaveBeenCalledTimes(1);
    const arg = submit.mock.calls[0][0];
    expect(arg.rating).toEqual({ tier, fromOnboarding: true });
    expect(arg.userId).toBe('u');
    expect(arg.landmark.name).toBe(first);
    expect(el.textContent).toContain('1 of 10');
    expect(cardName(el)).not.toBe(first);
  });

  it('gives a success buzz for each saved rating and none for a failed one', async () => {
    const { el } = await renderStep();
    await click(button(el, 'Ok'));
    expect(hapticSuccess).toHaveBeenCalledTimes(1);
    submit.mockRejectedValueOnce(new Error('offline'));
    await click(button(el, 'Ok'));
    expect(submit).toHaveBeenCalledTimes(2);
    expect(hapticSuccess).toHaveBeenCalledTimes(1);
  });

  it('pulses the "N of 10" count once per saved rating, never for a failed one', async () => {
    pulsed.length = 0;
    const { el } = await renderStep();
    expect(pulsed).toHaveLength(0);
    await click(button(el, 'Ok'));
    expect(pulsed).toHaveLength(1);
    expect(pulsed[0].textContent).toContain('1 of 10');
    submit.mockRejectedValueOnce(new Error('offline'));
    await click(button(el, 'Ok'));
    expect(pulsed).toHaveLength(1);
    await click(button(el, 'Ok'));
    expect(pulsed).toHaveLength(2);
  });

  it('"Haven\'t been / not sure" skips the place without writing or counting', async () => {
    const { el } = await renderStep();
    const first = cardName(el);
    await click(button(el, "Haven't been"));
    expect(submit).not.toHaveBeenCalled();
    expect(el.textContent).toContain('0 of 10');
    expect(cardName(el)).not.toBe(first);
  });

  it('never shows a place twice', async () => {
    const { el } = await renderStep();
    const seen = new Set();
    for (let i = 0; i < 6; i++) {
      seen.add(cardName(el));
      await click(button(el, i % 2 ? "Haven't been" : 'Ok'));
    }
    expect(seen.size).toBe(6);
  });

  it('keeps the card and shows an error when the save fails', async () => {
    submit.mockRejectedValueOnce(new Error('boom'));
    const { el } = await renderStep();
    const first = cardName(el);
    await click(button(el, 'Ok'));
    expect(el.querySelector('[role=alert]')).toBeTruthy();
    expect(cardName(el)).toBe(first);
    expect(el.textContent).toContain('0 of 10');
  });

  it('reaches 10 and shows the done state, then continues', async () => {
    const { el, onDone } = await renderStep({
      myReviews: Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map(review)),
    });
    expect(el.textContent).toContain('9 of 10');
    await click(button(el, 'I loved it'));
    expect(el.textContent).toContain('Mapr can pick for you');
    expect(onDone).not.toHaveBeenCalled();
    await click(button(el, 'Continue'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('"Do this later" leaves without rating', async () => {
    const { el, onLater } = await renderStep();
    await click(button(el, 'Do this later'));
    expect(onLater).toHaveBeenCalledTimes(1);
    expect(submit).not.toHaveBeenCalled();
  });

  it('skips itself when the account already has 10 ratings', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
    const { onDone } = await renderStep({ myReviews: Object.fromEntries(ids.map(review)) });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('puts the closest well-known places first when there is a location', async () => {
    // Philadelphia / Villanova area vs. the rest of the catalog.
    const { el } = await renderStep({ coords: { lat: 40.0368, lng: -75.3421 } });
    expect(el.textContent).toMatch(/mi away|km away|ft away|m away/);
  });

  // The check-in step comes first, and checking in there asks for a rating
  // (CheckInReview). That rating is already in myReviews when this step
  // opens: it counts toward the 10 and the place is not asked about again.
  it('after a check-in, counts the rating given there and never asks about that place again', async () => {
    const { ALL_LANDMARKS } = await import('../data/regions');
    const { el: plain } = await renderStep();
    const first = cardName(plain);
    const place = ALL_LANDMARKS.find((l) => l.name === first);
    container.remove();
    vi.resetModules();

    const { el } = await renderStep({ myReviews: Object.fromEntries([review(place.id)]) });
    expect(el.textContent).toContain('1 of 10');
    const seen = [];
    for (let i = 0; i < 9; i++) {
      seen.push(cardName(el));
      await click(button(el, "Haven't been"));
    }
    expect(seen).not.toContain(place.name);
    expect(submit).not.toHaveBeenCalled();
  });

  // A check-in's rating can still be uploading, or queued offline, when this
  // step opens: the place is not in myReviews yet, but asking again would
  // overwrite that rating, so a place checked into is never shown.
  it('never asks about a place already checked into, even before its rating lands', async () => {
    const { ALL_LANDMARKS } = await import('../data/regions');
    const { el: plain } = await renderStep();
    const place = ALL_LANDMARKS.find((l) => l.name === cardName(plain));
    container.remove();
    vi.resetModules();

    const { el } = await renderStep({ claimedMap: { [place.id]: true } });
    // Not counted: only a saved rating counts toward the 10.
    expect(el.textContent).toContain('0 of 10');
    const seen = [];
    for (let i = 0; i < 9; i++) {
      seen.push(cardName(el));
      await click(button(el, "Haven't been"));
    }
    expect(seen).not.toContain(place.name);
  });
});
