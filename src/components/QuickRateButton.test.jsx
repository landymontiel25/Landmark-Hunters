// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

const authState = { user: { uid: 'me' }, firebaseEnabled: true };
const ratingsState = { myReviews: {}, reload: async () => {} };
const submitReview = vi.fn(async () => ({}));
// The "What happened?" check before a save (useDisagreementAsk).
const disagreement = { preview: async () => ({ needsAsk: false }) };
vi.mock('../lib/AuthContext', () => ({ useAuth: () => authState }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ myUsername: 'me' }) }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => ratingsState }));
vi.mock('../lib/reviews', () => ({
  submitReview: (...a) => submitReview(...a),
  previewDisagreement: (...a) => disagreement.preview(...a),
  ratingDraftKey: () => null,
}));
const hapticSuccess = vi.fn();
vi.mock('../lib/haptics', () => ({ success: () => hapticSuccess() }));

import QuickRateButton from './QuickRateButton';
import { glassSheetKit } from '../lib/glassSheetTestKit';

const landmark = { id: 'lm1', name: 'Test Cafe', region: 'r', categories: ['food'] };

describe('QuickRateButton', () => {
  it('offers rating without a check-in and saves a tier-only rating', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(<QuickRateButton landmark={landmark} />));
    const pill = container.querySelector('.quick-rate-btn');
    expect(pill).toBeTruthy();
    await act(async () => pill.click());
    const save = () => [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'Save rating');
    expect(save().disabled).toBe(true); // no tier yet, so nothing (not even a comment) can be saved
    await act(async () =>
      [...document.body.querySelectorAll('.rating-tier')].find((b) => b.textContent.includes('Ok')).click()
    );
    expect(save().disabled).toBe(false);
    await act(async () => save().click());
    expect(submitReview).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'me', landmark, rating: expect.objectContaining({ tier: 'worth-trying' }) }),
      { source: 'quick-rate' }
    );
    // One success buzz for the saved rating.
    expect(hapticSuccess).toHaveBeenCalledOnce();
    act(() => root.unmount());
  });

  it('gives no success buzz when the save fails', async () => {
    hapticSuccess.mockClear();
    submitReview.mockRejectedValueOnce(Object.assign(new Error('nope'), { userMessage: 'Try again.' }));
    document.body.innerHTML = '';
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(<QuickRateButton landmark={landmark} />));
    await act(async () => container.querySelector('.quick-rate-btn').click());
    await act(async () =>
      [...document.body.querySelectorAll('.rating-tier')].find((b) => b.textContent.includes('Ok')).click()
    );
    await act(async () => [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'Save rating').click());
    expect(submitReview).toHaveBeenCalledOnce();
    // Rolled back (its toast and Try again: QuickRateButton.respond.test.jsx).
    expect(container.querySelector('.quick-rate-btn').textContent).not.toContain('Rated');
    expect(hapticSuccess).not.toHaveBeenCalled();
    act(() => root.unmount());
  });
  it('crossfades the star to a check once rated; the words still change', async () => {
    document.body.innerHTML = '';
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(<QuickRateButton landmark={landmark} />));
    const pill = () => container.querySelector('.quick-rate-btn');
    const swap = () => pill().querySelector('.icon-swap');
    expect(swap().dataset.state).toBe('rate');
    expect(swap().hasAttribute('data-animate')).toBe(false);
    expect(pill().textContent).toContain('Rate');
    ratingsState.myReviews = { lm1: { ratingTier: 'worth-trying' } };
    await act(async () => root.render(<QuickRateButton landmark={landmark} />));
    expect(pill().className).toContain('rated');
    expect(swap().dataset.state).toBe('rated');
    expect(swap().dataset.animate).toBe('true');
    expect(swap().querySelector('[data-active="true"]').textContent).toBe('\u{2713}');
    expect(swap().querySelector('[data-active="false"]').getAttribute('aria-hidden')).toBe('true');
    expect(pill().textContent).toContain('Rated \u{00B7} Edit');
    ratingsState.myReviews = {};
    act(() => root.unmount());
  });
});

// Principle 4: the rating modal is a glass sheet now. Same content and
// buttons; a swipe down closes it, a short one springs back, a pull up
// rubber-bands, and nothing closes it while it saves.
describe('QuickRateButton sheet motion', () => {
  const k = glassSheetKit();
  let root;
  const open = async () => {
    k.install();
    document.body.innerHTML = '';
    const container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root.render(<QuickRateButton landmark={landmark} />));
    await act(async () => container.querySelector('.quick-rate-btn').click());
    await k.tick(120);
  };
  afterEach(() => {
    act(() => root.unmount());
    k.uninstall();
  });
  const button = (text) => [...document.body.querySelectorAll('button')].find((b) => b.textContent === text);
  const shown = () => !!document.querySelector('.rating-tier');

  it('is a glass sheet with the same title, rating flow and buttons', async () => {
    await open();
    expect(k.card().classList.contains('glass-sheet')).toBe(true);
    expect(k.card().querySelector('h3').textContent).toContain('Rate');
    expect(k.card().querySelector('h3').textContent).toContain('Test Cafe');
    expect(shown()).toBe(true);
    expect(button('Save rating')).toBeTruthy();
    expect(button('Cancel')).toBeTruthy();
  });

  it('a drag down past half closes it', async () => {
    await open();
    await k.drag(260, 600);
    await k.tick(120);
    expect(shown()).toBe(false);
  });

  it('a short drag springs back; a pull up rubber-bands', async () => {
    await open();
    await k.drag(60, 600);
    await k.tick(120);
    expect(shown()).toBe(true);
    expect(k.card().style.transform).toBe('');
    const y = await k.pullUp(200);
    expect(y).toBeLessThan(0);
    expect(Math.abs(y)).toBeLessThan(200);
    await k.tick(120);
    expect(shown()).toBe(true);
  });

  it('Cancel slides it away, then closes it', async () => {
    await open();
    await act(async () => button('Cancel').click());
    expect(shown()).toBe(true);
    await k.tick(120);
    expect(shown()).toBe(false);
  });

  // Saving holds the sheet only while the "What happened?" check runs; once
  // it's through, the save goes on optimistically and the sheet slides away
  // (QuickRateButton.respond.test.jsx).
  it('while saving, a drag or the backdrop does not close it', async () => {
    let finish;
    disagreement.preview = () => new Promise((r) => (finish = r));
    await open();
    await act(async () => [...document.body.querySelectorAll('.rating-tier')].find((b) => b.textContent.includes('Ok')).click());
    await act(async () => button('Save rating').click());
    expect(button('Saving…')).toBeTruthy();
    await k.drag(300, 600);
    await act(async () => k.backdrop().click());
    await k.tick(120);
    expect(k.backdrop().classList.contains('is-closing')).toBe(false);
    expect(shown()).toBe(true);
    await act(async () => finish({ needsAsk: false }));
    disagreement.preview = async () => ({ needsAsk: false });
    expect(k.backdrop().classList.contains('is-closing')).toBe(true);
    await k.tick(120);
    expect(shown()).toBe(false);
  });
});

// Principle 1: the pill pulses once when it turns to Rated after your own
// save, never when ratings merely load and never on a failed save.
describe('QuickRateButton success pulse', () => {
  // jsdom has no Web Animations API: a spy stands in and records which
  // element took the success pulse (scale keyframes).
  const pulsed = [];
  let had;
  // Unmounted after each test: a sheet still sliding away must not outlive
  // the next test's cleared page.
  let roots = [];
  const mount = (el) => roots[roots.push(createRoot(el)) - 1];
  beforeEach(() => {
    had = Element.prototype.animate;
    Element.prototype.animate = function animate(keyframes) {
      if (keyframes?.some?.((k) => 'scale' in k)) pulsed.push(this);
      return { cancel() {}, finished: Promise.resolve() };
    };
    pulsed.length = 0;
    hapticSuccess.mockClear();
    document.body.innerHTML = '';
    ratingsState.myReviews = {};
  });
  afterEach(() => {
    roots.forEach((r) => act(() => r.unmount()));
    roots = [];
    Element.prototype.animate = had;
    ratingsState.myReviews = {};
  });
  const rateOk = async (container) => {
    await act(async () => container.querySelector('.quick-rate-btn').click());
    await act(async () =>
      [...document.body.querySelectorAll('.rating-tier')].find((b) => b.textContent.includes('Ok')).click()
    );
    await act(async () => [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'Save rating').click());
  };

  it('pulses the pill once when it turns to Rated after a save, not when ratings load', async () => {
    submitReview.mockImplementationOnce(async () => {
      ratingsState.myReviews = { lm1: { ratingTier: 'worth-trying' } };
      return {};
    });
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => mount(container).render(<QuickRateButton landmark={landmark} />));
    await rateOk(container);
    const pill = container.querySelector('.quick-rate-btn');
    expect(pill.textContent).toContain('Rated');
    expect(pulsed).toEqual([pill]);
    expect(hapticSuccess).toHaveBeenCalledOnce();

    // A fresh mount over an already-rated place stays still.
    pulsed.length = 0;
    const other = document.createElement('div');
    document.body.appendChild(other);
    await act(async () => mount(other).render(<QuickRateButton landmark={landmark} />));
    expect(pulsed).toHaveLength(0);
  });

  it('does not pulse when the save fails', async () => {
    submitReview.mockRejectedValueOnce(new Error('nope'));
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => mount(container).render(<QuickRateButton landmark={landmark} />));
    await rateOk(container);
    expect(pulsed).toHaveLength(0);
  });
});
