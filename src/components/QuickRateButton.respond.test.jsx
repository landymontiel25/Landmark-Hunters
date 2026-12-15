// @vitest-environment jsdom
// Principle 9 (respond in under 400 ms) for the quick Rate pill: once any
// "What happened?" question is answered, the sheet closes and the pill reads
// Rated at once, marked pending. Only the server's yes makes it final; a
// refusal rolls it back, and the offline queue works exactly as before.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const h = vi.hoisted(() => ({
  submit: null,
  preview: async () => ({ needsAsk: false }),
  toastShow: vi.fn(),
  haptic: vi.fn(),
  reload: vi.fn(async () => {}),
  ratings: { myReviews: {} },
}));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'me' }, firebaseEnabled: true }) }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ myUsername: 'me' }) }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => ({ myReviews: h.ratings.myReviews, reload: h.reload }) }));
vi.mock('../lib/reviews', () => ({
  submitReview: (...a) => h.submit(...a),
  previewDisagreement: (...a) => h.preview(...a),
  ratingDraftKey: (uid, id) => `lh.draft.${uid}.${id}`,
}));
vi.mock('../lib/ToastContext', () => ({ useToast: () => ({ show: h.toastShow }) }));
vi.mock('../lib/haptics', () => ({ success: () => h.haptic() }));

import QuickRateButton from './QuickRateButton';
import { isDraftSubmitting, unmarkDraftSubmitting } from '../lib/usePersistentState';
import { RATING_QUEUED_MESSAGE } from '../lib/ratingQueue';

// Each test rates its own place, so no draft key or submit mark is shared
// between tests.
let landmark;
let n = 0;
const KEY = () => `lh.draft.me.${landmark.id}`;
const DRAFT = () => `lh.draft.v1.${KEY()}`;
const onFile = (tier) => ({ [landmark.id]: { ratingTier: tier } });
const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

let root;
let container;
beforeEach(() => {
  landmark = { id: `lm${++n}`, name: 'Test Cafe', region: 'r', categories: ['food'] };
  unmarkDraftSubmitting(KEY());
  h.toastShow.mockClear();
  h.haptic.mockClear();
  h.reload.mockClear();
  h.ratings.myReviews = {};
  h.preview = async () => ({ needsAsk: false });
  localStorage.clear();
  document.body.innerHTML = '';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
});

const render = () => act(async () => root.render(<QuickRateButton landmark={landmark} />));
const pill = () => container.querySelector('.quick-rate-btn');
// Open and not on its way out (a closing glass sheet is marked data-closing).
const sheetOpen = () => !!document.querySelector('.rating-tier') && !document.querySelector('.glass-backdrop[data-closing]');
const button = (text) => [...document.body.querySelectorAll('button')].find((b) => b.textContent === text);
const rateOk = async () => {
  await render();
  await act(async () => pill().click());
  await act(async () => [...document.body.querySelectorAll('.rating-tier')].find((b) => b.textContent.includes('Ok')).click());
  await act(async () => button('Save rating').click());
};
const isRated = () => pill().textContent.includes('Rated');
const isPending = () => pill().hasAttribute('data-pending');

describe('QuickRateButton optimistic save', () => {
  it('closes at once and shows Rated as pending; the server yes makes it final', async () => {
    const server = deferred();
    h.submit = vi.fn(() => server.promise);
    await rateOk();
    expect(h.submit).toHaveBeenCalledOnce();
    expect(sheetOpen()).toBe(false);
    expect(isRated()).toBe(true);
    expect(isPending()).toBe(true);
    expect(pill().textContent).toContain('(saving)');
    expect(h.haptic).not.toHaveBeenCalled();
    // The server has it: the draft goes, one buzz, ratings reload.
    h.ratings.myReviews = onFile('worth-trying');
    await act(async () => server.resolve({}));
    await render();
    expect(isRated()).toBe(true);
    expect(isPending()).toBe(false);
    expect(h.haptic).toHaveBeenCalledOnce();
    expect(h.reload).toHaveBeenCalled();
    expect(h.toastShow).not.toHaveBeenCalled();
  });

  it('a refused save rolls back, never stays Rated, and Try again reopens the sheet with the reason', async () => {
    const server = deferred();
    h.submit = vi.fn(() => server.promise);
    await rateOk();
    expect(isRated()).toBe(true);
    await act(async () => server.reject(Object.assign(new Error('x'), { userMessage: 'That comment is too long.' })));
    expect(isRated()).toBe(false);
    expect(isPending()).toBe(false);
    expect(h.haptic).not.toHaveBeenCalled();
    const [message, opts] = h.toastShow.mock.calls.at(-1);
    expect(message).toBe('That comment is too long.');
    expect(opts.actionLabel).toBe('Try again');
    await act(async () => opts.onAction());
    expect(sheetOpen()).toBe(true);
    expect(document.body.textContent).toContain('That comment is too long.');
    // Its own Try again sends the same rating again.
    h.submit = vi.fn(async () => ({}));
    await act(async () => document.querySelector('.error-notice-retry').click());
    expect(h.submit).toHaveBeenCalledWith(expect.objectContaining({ rating: expect.objectContaining({ tier: 'worth-trying' }) }), { source: 'quick-rate' });
  });

  it('a refused edit goes back to the rating on file, not to a new one', async () => {
    h.ratings.myReviews = onFile('highly-recommend');
    const server = deferred();
    h.submit = vi.fn(() => server.promise);
    await render();
    await act(async () => pill().click());
    await act(async () => [...document.body.querySelectorAll('.rating-tier')].find((b) => b.textContent.includes('Ok')).click());
    await act(async () => button('Save changes').click());
    expect(isPending()).toBe(true);
    await act(async () => server.reject(Object.assign(new Error('x'), { userMessage: 'No.' })));
    expect(isPending()).toBe(false);
    expect(isRated()).toBe(true); // still the earlier rating, which the server has
  });

  it('saved on the phone (offline queue): same message and buzz as before, pill back to what is on file', async () => {
    const server = deferred();
    h.submit = vi.fn(() => server.promise);
    await rateOk();
    expect(isPending()).toBe(true);
    await act(async () => server.resolve({ queued: true }));
    expect(h.toastShow).toHaveBeenCalledWith(RATING_QUEUED_MESSAGE);
    expect(h.haptic).toHaveBeenCalledOnce();
    expect(isRated()).toBe(false);
    expect(isPending()).toBe(false);
    expect(h.reload).not.toHaveBeenCalled();
    // The draft stays so reopening shows the picks.
    expect(localStorage.getItem(DRAFT())).toBeTruthy();
  });

  it('a "What happened?" question is still asked first, in the sheet, with Saving… showing', async () => {
    h.preview = async () => ({ needsAsk: true });
    h.submit = vi.fn(async () => ({}));
    await rateOk();
    // Waiting on an answer: the sheet stays, nothing is sent or shown as rated.
    expect(sheetOpen()).toBe(true);
    expect(button('Saving…')).toBeTruthy();
    expect(h.submit).not.toHaveBeenCalled();
    expect(isRated()).toBe(false);
    await act(async () => button('Skip').click());
    expect(sheetOpen()).toBe(false);
    expect(h.submit).toHaveBeenCalledWith(expect.objectContaining({ disagreement: expect.objectContaining({ reason: 'skip' }) }), { source: 'quick-rate' });
  });

  const pick = (label) => act(async () => [...document.body.querySelectorAll('.rating-tier')].find((b) => b.textContent.includes(label)).click());
  const wait = (ms) => act(() => new Promise((r) => setTimeout(r, ms)));

  it("a fast success leaves no stale draft behind (RatingFlow's late debounced write is skipped)", async () => {
    h.submit = vi.fn(async () => ({}));
    await render();
    await act(async () => pill().click());
    // Tap a tier and save at once, inside RatingFlow's 250 ms draft debounce.
    await pick('Ok');
    await act(async () => button('Save rating').click());
    expect(h.submit).toHaveBeenCalledOnce();
    expect(localStorage.getItem(DRAFT())).toBeNull();
    // Past the debounce and the sheet's exit: still no draft, and the mark is released.
    await wait(400);
    expect(localStorage.getItem(DRAFT())).toBeNull();
    await act(async () => vi.waitFor(() => expect(isDraftSubmitting(KEY())).toBe(false), { timeout: 2500 }));
    expect(localStorage.getItem(DRAFT())).toBeNull();
  });

  // Two saves in a row: A is still on its way when B is sent.
  const saveAThenB = async () => {
    const a = deferred();
    const b = deferred();
    h.submit = vi.fn().mockImplementationOnce(() => a.promise).mockImplementationOnce(() => b.promise);
    await rateOk(); // A: Ok
    await act(async () => pill().click());
    await pick('I loved it');
    await act(async () => button('Save rating').click()); // B
    expect(h.submit).toHaveBeenCalledTimes(2);
    expect(h.submit.mock.calls[1][0].rating.tier).toBe('highly-recommend');
    return { a, b };
  };

  it('overlapping saves, A lands then B is refused: A never clears B\'s draft, one toast (B\'s), pill rolls back', async () => {
    const { a, b } = await saveAThenB();
    await act(async () => a.resolve({}));
    // A was replaced: no buzz, no pulse-worthy state, B's picks still kept.
    expect(h.haptic).not.toHaveBeenCalled();
    expect(isPending()).toBe(true);
    expect(localStorage.getItem(DRAFT())).toBeTruthy();
    expect(isDraftSubmitting(KEY())).toBe(true);
    await act(async () => b.reject(Object.assign(new Error('x'), { userMessage: 'No.' })));
    expect(h.toastShow).toHaveBeenCalledTimes(1);
    expect(h.toastShow.mock.calls[0][0]).toBe('No.');
    expect(isRated()).toBe(false);
    expect(isPending()).toBe(false);
    expect(localStorage.getItem(DRAFT())).toBeTruthy();
  });

  it("a refused newest save reloads ratings, so the pill shows an earlier save that did land", async () => {
    const { a, b } = await saveAThenB();
    await act(async () => a.resolve({}));
    // The server has A now; the pill's list is from before either save.
    h.reload.mockClear();
    h.reload.mockImplementationOnce(async () => {
      h.ratings.myReviews = onFile('worth-trying');
    });
    await act(async () => b.reject(Object.assign(new Error('x'), { userMessage: 'No.' })));
    expect(h.reload).toHaveBeenCalledOnce();
    await render();
    expect(isRated()).toBe(true);
    expect(isPending()).toBe(false);
  });

  it('unmounting releases its draft marks at once, so no timer outlives the pill', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      h.submit = vi.fn(async () => ({}));
      await rateOk();
      await act(async () => {});
      expect(isDraftSubmitting(KEY())).toBe(true);
      act(() => root.unmount());
      expect(isDraftSubmitting(KEY())).toBe(false);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
      root = createRoot(container); // for afterEach
    }
  });

  it('overlapping saves, B lands then A is refused: no toast for A, Rated stays, one buzz', async () => {
    const { a, b } = await saveAThenB();
    h.ratings.myReviews = onFile('highly-recommend');
    await act(async () => b.resolve({}));
    await render();
    expect(h.haptic).toHaveBeenCalledOnce();
    await act(async () => a.reject(new Error('offline')));
    expect(h.toastShow).not.toHaveBeenCalled();
    expect(isRated()).toBe(true);
    expect(isPending()).toBe(false);
    expect(h.haptic).toHaveBeenCalledOnce();
  });

  it("Try again after the pill is gone (its popup closed) sends the same rating again", async () => {
    const server = deferred();
    h.submit = vi.fn(() => server.promise);
    await rateOk();
    const sent = h.submit.mock.calls[0][0];
    await act(async () => server.reject(new Error('offline')));
    const [, opts] = h.toastShow.mock.calls.at(-1);
    act(() => root.unmount());
    root = createRoot(container); // for afterEach
    h.submit = vi.fn(async () => ({}));
    await act(async () => opts.onAction());
    expect(h.submit).toHaveBeenCalledOnce();
    expect(h.submit.mock.calls[0][0]).toBe(sent);
    expect(sheetOpen()).toBe(false);
  });

  it('a rating the server keeps refusing stays pending through the retries, then goes back (queued), never final', async () => {
    const server = deferred();
    h.submit = vi.fn(() => server.promise);
    await rateOk();
    for (let i = 0; i < 3; i++) {
      await wait(30);
      expect(isPending()).toBe(true);
      expect(pill().textContent).toContain('(saving)');
    }
    // ~13 s later in real life: kept on the phone.
    await act(async () => server.resolve({ queued: true }));
    expect(isPending()).toBe(false);
    expect(isRated()).toBe(false);
  });
});
