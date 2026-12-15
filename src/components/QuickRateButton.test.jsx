// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

const authState = { user: { uid: 'me' }, firebaseEnabled: true };
const ratingsState = { myReviews: {}, reload: async () => {} };
const submitReview = vi.fn(async () => ({}));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => authState }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ myUsername: 'me' }) }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => ratingsState }));
vi.mock('../lib/reviews', () => ({ submitReview: (...a) => submitReview(...a), ratingDraftKey: () => null }));
const hapticSuccess = vi.fn();
vi.mock('../lib/haptics', () => ({ success: () => hapticSuccess() }));

import QuickRateButton from './QuickRateButton';

const landmark = { id: 'lm1', name: 'Test Cafe', region: 'r', categories: ['food'] };

describe('QuickRateButton', () => {
  it('offers rating without a check-in and saves a tier-only rating', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => createRoot(container).render(<QuickRateButton landmark={landmark} />));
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
  });

  it('gives no success buzz when the save fails', async () => {
    hapticSuccess.mockClear();
    submitReview.mockRejectedValueOnce(Object.assign(new Error('nope'), { userMessage: 'Try again.' }));
    document.body.innerHTML = '';
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => createRoot(container).render(<QuickRateButton landmark={landmark} />));
    await act(async () => container.querySelector('.quick-rate-btn').click());
    await act(async () =>
      [...document.body.querySelectorAll('.rating-tier')].find((b) => b.textContent.includes('Ok')).click()
    );
    await act(async () => [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'Save rating').click());
    expect(submitReview).toHaveBeenCalledOnce();
    expect(document.body.textContent).toContain('Try again');
    expect(hapticSuccess).not.toHaveBeenCalled();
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
