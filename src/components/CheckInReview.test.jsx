// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

// Stable references, like the real contexts: a new object on every render
// would re-fire CheckInReview's reset effect forever.
const checkInState = {
  justCheckedIn: { id: 'lm1', name: 'Test Cafe', region: 'r', categories: ['food'] },
  checkInOptions: { ratingOnly: true, requireComment: false, initialTier: 'highly-recommend' },
  celebration: null,
  commitCheckIn: () => {},
  clearJustCheckedIn: () => {},
};
const authState = { user: { uid: 'me', emailVerified: true } };
const friendsState = { myUsername: 'me' };
const ratingsState = { myReviews: {}, reload: () => {} };
const photosState = { reload: () => {} };
vi.mock('../lib/useCheckIn', () => ({ useCheckIn: () => checkInState }));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => authState }));
vi.mock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null }) }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => friendsState }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => ratingsState }));
vi.mock('../lib/MyPhotosContext', () => ({ useMyPhotos: () => photosState }));
vi.mock('../lib/reviews', () => ({ submitReview: vi.fn(), ratingDraftKey: () => null }));
// The server's total after a check-in (item 20): getUserStats, read once the award landed.
const serverStats = vi.hoisted(() => ({ totalPoints: 1350, calls: 0 }));
vi.mock('../lib/leaderboard', () => ({
  attachCheckinPhoto: vi.fn(),
  getUserStats: vi.fn(async () => {
    serverStats.calls += 1;
    return { totalPoints: serverStats.totalPoints };
  }),
}));
const cardMade = vi.hoisted(() => []);
vi.mock('../lib/achievementCard', () => ({
  createAchievementCard: vi.fn(async (data) => {
    cardMade.push(data);
    return new Blob(['png'], { type: 'image/png' });
  }),
}));
const sharedImages = vi.hoisted(() => []);
vi.mock('../lib/shareStories', () => ({ shareImage: vi.fn(async (o) => (sharedImages.push(o), { method: 'native' })), shareToStory: vi.fn(), storiesTargets: async () => [] }));
vi.mock('../lib/imageUtils', () => ({ pickPhoto: vi.fn() }));
vi.mock('../lib/photoBonus', async (orig) => ({ ...(await orig()), claimPhotoBonusAndTell: vi.fn(async () => null) }));
vi.mock('./CheckInBlast', async () => {
  const { useEffect } = await import('react');
  function FakeBlast({ onDone }) {
    useEffect(() => {
      onDone();
    }, [onDone]);
    return null;
  }
  return { default: FakeBlast };
});
vi.mock('./tips/TipComposer', () => ({ default: () => <div>TIP COMPOSER</div> }));
const tipHere = vi.hoisted(() => ({ has: false }));
vi.mock('../lib/tipCheckin', () => ({ hasMyTip: async () => tipHere.has }));
const hapticSuccess = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ success: () => hapticSuccess() }));

import CheckInReview from './CheckInReview';
import { submitReview } from '../lib/reviews';
import { pickPhoto } from '../lib/imageUtils';
import { attachCheckinPhoto } from '../lib/leaderboard';

describe('CheckInReview with a pre-picked tier (Mapr "How was it?")', () => {
  it('leaves Post enabled when the tier is already selected', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(<CheckInReview />);
    });
    expect(container.querySelector('.rating-tier.selected')).toBeTruthy();
    const post = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Post');
    expect(post.disabled).toBe(false);
  });
});

describe('CheckInReview re-checking in at an already-rated place', () => {
  it('starts from the saved comment instead of a blank form', async () => {
    checkInState.checkInOptions = { ratingOnly: false, requireComment: false };
    ratingsState.myReviews = { lm1: { ratingTier: 'worth-trying', comment: 'Great espresso', highlights: [] } };
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(<CheckInReview />);
    });
    expect(container.querySelector('.rating-tier.selected')).toBeTruthy();
    expect(container.querySelector('textarea')?.value).toBe('Great espresso');
  });
});

describe('CheckInReview checking in at a place rated before visiting', () => {
  const mount = async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(<CheckInReview />);
    });
    return container;
  };

  it('asks you to confirm or change the earlier rating, pre-filled, and still requires Post', async () => {
    checkInState.checkInOptions = { ratingOnly: false, requireComment: false };
    checkInState.claimedMap = {};
    ratingsState.myReviews = { lm1: { ratingTier: 'probably-skip', comment: 'heard it was bad', visited: false } };
    const c = await mount();
    expect(c.textContent).toMatch(/You rated this before you visited/);
    expect(c.textContent).toMatch(/replaces the earlier one/);
    expect(c.querySelector('.rating-tier.selected').textContent).toContain('Not for me');
    const post = [...c.querySelectorAll('button')].find((b) => b.textContent === 'Post');
    expect(post.disabled).toBe(false);
    // Switching to a different tier is what a fresh rating looks like.
    await act(async () => [...c.querySelectorAll('.rating-tier')].find((b) => b.textContent.includes('I loved it')).click());
    expect(c.querySelector('.rating-tier.selected').textContent).toContain('I loved it');
  });

  it('does not show that note once the place is already visited', async () => {
    checkInState.checkInOptions = { ratingOnly: false, requireComment: false };
    checkInState.claimedMap = { lm1: true };
    ratingsState.myReviews = { lm1: { ratingTier: 'worth-trying', comment: 'fine', visited: true } };
    const c = await mount();
    expect(c.textContent).not.toMatch(/You rated this before you visited/);
  });
});

describe('CheckInReview background save errors', () => {
  it("don't show on the next check-in's modal", async () => {
    let rejectSave;
    submitReview.mockImplementation(() => new Promise((_, rej) => (rejectSave = rej)));
    checkInState.justCheckedIn = { id: 'lmA', name: 'Place A', region: 'r', categories: ['food'] };
    checkInState.checkInOptions = { ratingOnly: true, requireComment: false, initialTier: 'highly-recommend' };
    checkInState.commitCheckIn = async () => {};
    ratingsState.myReviews = {};
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(<CheckInReview />));
    const post = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Post');
    await act(async () => post.click());
    expect(container.textContent).toContain('Rated!');
    // A new check-in opens before A's background save fails.
    checkInState.justCheckedIn = { id: 'lmB', name: 'Place B', region: 'r', categories: ['food'] };
    await act(async () => root.render(<CheckInReview />));
    await act(async () => rejectSave(new Error('offline')));
    expect(container.textContent).toContain('Place B');
    expect(container.textContent).not.toContain("couldn't save");
  });
});

describe('CheckInReview photo picker errors', () => {
  it("a photo that couldn't be used has Try again, which opens the picker again", async () => {
    pickPhoto.mockReset();
    pickPhoto.mockRejectedValueOnce(new Error('denied')).mockResolvedValue(null);
    checkInState.justCheckedIn = { id: 'lmP', name: 'Place P', region: 'r', categories: ['food'] };
    checkInState.checkInOptions = { ratingOnly: false, requireComment: false };
    ratingsState.myReviews = {};
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => createRoot(container).render(<CheckInReview />));
    await act(async () => [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Add photo')).click());
    expect(container.textContent).toContain("Couldn't use that photo");
    const retry = [...container.querySelectorAll('button')].find((b) => /try again/i.test(b.textContent));
    await act(async () => retry.click());
    expect(pickPhoto).toHaveBeenCalledTimes(2);
  });
});

describe('CheckInReview background photo upload errors', () => {
  it('Try again uploads only the photos that failed', async () => {
    URL.createObjectURL = () => 'blob:x';
    URL.revokeObjectURL = () => {};
    const ok = new File(['a'], 'ok.jpg', { type: 'image/jpeg' });
    const bad = new File(['b'], 'bad.jpg', { type: 'image/jpeg' });
    pickPhoto.mockReset();
    pickPhoto.mockResolvedValueOnce(ok).mockResolvedValueOnce(bad);
    attachCheckinPhoto.mockReset();
    // The second photo is refused once (a reason, so it isn't queued), then goes.
    let badTries = 0;
    attachCheckinPhoto.mockImplementation(async (uid, id, f) => {
      if (f === bad && badTries++ === 0) throw Object.assign(new Error('x'), { userMessage: 'Too big.' });
      return 'https://photo';
    });
    checkInState.justCheckedIn = { id: 'lmU', name: 'Place U', region: 'r', categories: [] };
    checkInState.checkInOptions = { ratingOnly: false, requireComment: false };
    checkInState.commitCheckIn = async () => ({ claimed: true });
    checkInState.presenceResult = null;
    ratingsState.myReviews = {};
    photosState.reload = async () => {};
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => createRoot(container).render(<CheckInReview />));
    const add = () => [...container.querySelectorAll('button')].find((b) => b.textContent.includes('Add photo'));
    await act(async () => add().click());
    await act(async () => add().click());
    await act(async () => [...container.querySelectorAll('button')].find((b) => b.textContent.startsWith('Confirm check-in')).click());
    await act(async () => {});
    expect(container.textContent).toContain("Your photo couldn't upload");
    expect(attachCheckinPhoto).toHaveBeenCalledTimes(2);
    const retry = [...container.querySelectorAll('button')].find((b) => /try again/i.test(b.textContent));
    await act(async () => retry.click());
    expect(attachCheckinPhoto).toHaveBeenCalledTimes(3);
    expect(attachCheckinPhoto.mock.calls[2]).toEqual(['me', 'lmU', bad]);
    expect(container.textContent).toContain('Your photo is added.');
  });
});

describe('CheckInReview when the rating cannot save yet', () => {
  const post = async (saveResult) => {
    submitReview.mockImplementation(saveResult);
    checkInState.justCheckedIn = { id: 'abaco-beach-resort', name: 'Abaco Beach Resort', region: 'abacos', categories: ['food'] };
    checkInState.checkInOptions = { ratingOnly: true, requireComment: false, initialTier: 'highly-recommend' };
    checkInState.commitCheckIn = async () => {};
    ratingsState.myReviews = {};
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => createRoot(container).render(<CheckInReview />));
    await act(async () => [...container.querySelectorAll('button')].find((b) => b.textContent === 'Post').click());
    return container;
  };

  it('says it is kept on the phone, never "couldn\'t save"', async () => {
    const c = await post(async () => ({ queued: true, photosDropped: false }));
    expect(c.textContent).toContain("Your rating's saved on this phone");
    expect(c.textContent).not.toMatch(/couldn.t save/);
  });

  it('keeps an unexpected failure on the phone too', async () => {
    localStorage.clear();
    const c = await post(() => Promise.reject(new Error('internal')));
    expect(c.textContent).toContain("Your rating's saved on this phone");
    expect(c.textContent).not.toMatch(/couldn.t save/);
    expect(localStorage.getItem('lh.ratingQueue.me')).toContain('abaco-beach-resort');
  });
});

describe('CheckInReview after a verified visit', () => {
  it('offers "Share a tip for others?" once posted, only when the server verified this visit', async () => {
    checkInState.justCheckedIn = { id: 'lm1', name: 'Test Cafe', region: 'r', categories: ['food'] };
    checkInState.checkInOptions = { ratingOnly: false, requireComment: false };
    checkInState.claimedMap = { lm1: true };
    checkInState.commitCheckIn = async () => ({ claimed: true, checkinId: 'me_lm1' });
    ratingsState.myReviews = { lm1: { ratingTier: 'highly-recommend', comment: '', highlights: [] } };
    const mount = async () => {
      const c = document.createElement('div');
      document.body.appendChild(c);
      await act(async () => createRoot(c).render(<CheckInReview />));
      await act(async () => [...c.querySelectorAll('button')].find((b) => b.textContent === 'Post').click());
      await act(async () => {});
      return c;
    };
    checkInState.presenceResult = { verified: false, reason: 'too-far', landmarkId: 'lm1', checkinId: 'me_lm1' };
    expect((await mount()).textContent).not.toContain('Share a tip for others?');
    checkInState.presenceResult = { verified: true, landmarkId: 'lm1', checkinId: 'me_lm1' };
    const c = await mount();
    expect(c.textContent).toContain('Share a tip for others?');
    await act(async () => [...c.querySelectorAll('button')].find((b) => b.textContent.includes('Share a tip for others?')).click());
    expect(c.textContent).toContain('TIP COMPOSER');
    // Already a tip here: no offer.
    tipHere.has = true;
    expect((await mount()).textContent).not.toContain('Share a tip for others?');
    tipHere.has = false;
    // An unverified email doesn't hide the offer (owner, 2026-12-09); a
    // guest never gets it.
    const signedIn = authState.user;
    authState.user = { uid: 'me', emailVerified: false, isAnonymous: false };
    expect((await mount()).textContent).toContain('Share a tip for others?');
    authState.user = { uid: 'me', emailVerified: false, isAnonymous: true };
    expect((await mount()).textContent).not.toContain('Share a tip for others?');
    authState.user = signedIn;
  });
});

describe('CheckInReview for a guest whose points are held until sign-up', () => {
  const mount = async () => {
    checkInState.justCheckedIn = { id: 'lm1', name: 'Test Cafe', region: 'r', categories: ['food'] };
    checkInState.checkInOptions = { ratingOnly: false, requireComment: false };
    checkInState.claimedMap = { lm1: true };
    checkInState.presenceResult = null;
    checkInState.commitCheckIn = async () => ({ claimed: true, checkinId: 'me_lm1' });
    ratingsState.myReviews = { lm1: { ratingTier: 'highly-recommend', comment: '', highlights: [] } };
    const c = document.createElement('div');
    document.body.appendChild(c);
    await act(async () => createRoot(c).render(<CheckInReview />));
    await act(async () => [...c.querySelectorAll('button')].find((b) => b.textContent === 'Post').click());
    await act(async () => {});
    return c;
  };

  it('says the points are waiting instead of "+100"', async () => {
    checkInState.celebration = { points: 0, rank: null, message: null, heldPoints: 100 };
    const c = await mount();
    expect(c.textContent).toContain('Checked in!');
    expect(c.textContent).toContain("Your 100 points are waiting — they're added when you create your account.");
    expect(c.textContent).not.toContain('+100');
    checkInState.celebration = null;
  });

  it('an unverified email account: the check-in is saved and the line says to verify the email', async () => {
    checkInState.celebration = { points: 0, rank: null, message: null, heldPoints: 100, heldUnverified: true };
    const c = await mount();
    expect(c.textContent).toContain('Checked in!');
    expect(c.textContent).toContain('Verify your email to collect your points.');
    expect(c.textContent).not.toContain('create your account');
    expect(c.textContent).not.toContain('+100');
    checkInState.celebration = null;
  });

  it('shows "+N pts" and no waiting line for a paid check-in', async () => {
    checkInState.celebration = { points: 100, rank: null, message: null };
    const c = await mount();
    expect(c.textContent).toContain('+100 pts');
    expect(c.textContent).not.toContain('points are waiting');
    checkInState.celebration = null;
  });
});

describe('CheckInReview success haptic and pulse', () => {
  // jsdom has no Web Animations API: a spy stands in, and records which
  // element pulsed.
  const pulsed = [];
  Element.prototype.animate = vi.fn(function animate() {
    pulsed.push(this);
    return { cancel() {} };
  });
  const post = async (commitCheckIn) => {
    hapticSuccess.mockClear();
    pulsed.length = 0;
    submitReview.mockImplementation(async () => ({}));
    checkInState.justCheckedIn = { id: 'lm1', name: 'Test Cafe', region: 'r', categories: ['food'] };
    checkInState.checkInOptions = { ratingOnly: false, requireComment: false, initialTier: 'highly-recommend' };
    checkInState.claimedMap = {};
    checkInState.celebration = null;
    checkInState.commitCheckIn = commitCheckIn;
    ratingsState.myReviews = {};
    const c = document.createElement('div');
    document.body.appendChild(c);
    await act(async () => createRoot(c).render(<CheckInReview />));
    await act(async () => [...c.querySelectorAll('button')].find((b) => b.textContent === 'Post').click());
    await act(async () => {});
    return c;
  };

  it('buzzes once when the check-in posts, not again when its rating saves', async () => {
    await post(async () => ({ claimed: true }));
    expect(submitReview).toHaveBeenCalled();
    expect(hapticSuccess).toHaveBeenCalledOnce();
  });

  it('pulses the "Checked in!" line once when it shows', async () => {
    await post(async () => ({ claimed: true }));
    expect(pulsed).toHaveLength(1);
    expect(pulsed[0].tagName).toBe('H3');
    expect(pulsed[0].textContent).toContain('Checked in!');
  });

  it('buzzes once when the check-in is saved offline', async () => {
    await post(async () => ({ queuedOffline: true }));
    expect(hapticSuccess).toHaveBeenCalledOnce();
  });

  it("doesn't buzz when the check-in fails", async () => {
    const c = await post(async () => {
      throw new Error('denied');
    });
    expect(c.textContent).toContain('Post');
    expect(hapticSuccess).not.toHaveBeenCalled();
    expect(pulsed).toHaveLength(0);
  });
});

describe('CheckInReview celebration after the blast (item 20)', () => {
  it("shows +N points, the server's total and the share card; shares only on a tap, with the image", async () => {
    globalThis.URL.createObjectURL ??= () => 'blob:x';
    globalThis.URL.revokeObjectURL ??= () => {};
    document.body.querySelectorAll('[data-testid="achievement-celebration"]').forEach((n) => n.remove());
    cardMade.length = 0;
    sharedImages.length = 0;
    serverStats.calls = 0;
    authState.user = { uid: 'me', emailVerified: true };
    checkInState.justCheckedIn = { id: 'lm1', name: 'Test Cafe', region: 'r', categories: ['food'] };
    checkInState.checkInOptions = { ratingOnly: false, requireComment: false };
    checkInState.claimedMap = { lm1: true };
    checkInState.presenceResult = null;
    checkInState.celebration = { points: 100, rank: null, message: null };
    // The total is read only after Post's award has landed.
    checkInState.commitCheckIn = async () => {
      expect(serverStats.calls).toBe(0);
      return { claimed: true, checkinId: 'me_lm1' };
    };
    ratingsState.myReviews = { lm1: { ratingTier: 'highly-recommend', comment: '', highlights: [] } };
    const c = document.createElement('div');
    document.body.appendChild(c);
    await act(async () => createRoot(c).render(<CheckInReview />));
    await act(async () => [...c.querySelectorAll('button')].find((b) => b.textContent === 'Post').click());
    await act(async () => {});
    await act(async () => {});
    const el = document.body.querySelector('[data-testid="achievement-celebration"]');
    expect(el).toBeTruthy();
    expect(el.textContent).toContain('You checked in at Test Cafe');
    expect(el.querySelector('.ach-points').textContent).toBe('+100 points');
    // From the server (getUserStats), not the phone's own sum.
    expect(serverStats.calls).toBe(1);
    expect(el.querySelector('.ach-total').textContent).toBe('Total: 1,350 points');
    expect(cardMade.at(-1)).toMatchObject({ variant: 'checkin', title: 'Test Cafe', points: 100, total: 1350 });
    // Never shared on its own.
    expect(sharedImages).toHaveLength(0);
    await act(() => new Promise((r) => setTimeout(r, 450)));
    await act(async () => [...el.querySelectorAll('button')].find((b) => b.textContent === 'Share').click());
    expect(sharedImages).toHaveLength(1);
    expect(sharedImages[0].blob).toBeInstanceOf(Blob);
    expect(sharedImages[0].text).toBe('I just checked in at Test Cafe on Landmark Hunters.');
    expect(sharedImages[0].url).toBe('https://landmarkhunters.com/?ref=me');
    // Not now leaves the "Checked in!" panel.
    await act(async () => [...el.querySelectorAll('button')].find((b) => /Not now|Done/.test(b.textContent)).click());
    expect(document.body.querySelector('[data-testid="achievement-celebration"]')).toBeNull();
    expect(c.textContent).toContain('Checked in!');
    checkInState.celebration = null;
  });

  it('a rating-only claim has no celebration', async () => {
    document.body.querySelectorAll('[data-testid="achievement-celebration"]').forEach((n) => n.remove());
    checkInState.justCheckedIn = { id: 'lm2', name: 'Rated Place', region: 'r', categories: ['food'] };
    checkInState.checkInOptions = { ratingOnly: true, requireComment: false, initialTier: 'highly-recommend' };
    checkInState.commitCheckIn = async () => ({ claimed: true });
    submitReview.mockImplementation(async () => ({}));
    const c = document.createElement('div');
    document.body.appendChild(c);
    await act(async () => createRoot(c).render(<CheckInReview />));
    await act(async () => [...c.querySelectorAll('button')].find((b) => b.textContent === 'Post').click());
    await act(async () => {});
    expect(c.textContent).toContain('Rated!');
    expect(document.body.querySelector('[data-testid="achievement-celebration"]')).toBeNull();
  });
});

describe("CheckInReview offline with today's offline check-ins used (pre-launch, 2026-12-31)", () => {
  it("says it can't check in offline right now and waits instead of failing", async () => {
    const { OFFLINE_FREE_PER_DAY } = await import('../lib/presence');
    const { OFFLINE_CANT_CHECKIN_MESSAGE } = await import('../lib/offlineCheckins');
    const d = new Date();
    localStorage.setItem('lh.offlineCheckins.me', JSON.stringify({ day: `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`, count: OFFLINE_FREE_PER_DAY }));
    localStorage.removeItem('lh.pro.me');
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    authState.user = { uid: 'me', emailVerified: true };
    checkInState.justCheckedIn = { id: 'lm9', name: 'Test Pier', region: 'r', categories: ['food'] };
    checkInState.checkInOptions = { ratingOnly: false, requireComment: false, initialTier: 'highly-recommend' };
    checkInState.celebration = null;
    const commit = vi.fn();
    checkInState.commitCheckIn = commit;
    const c = document.createElement('div');
    document.body.appendChild(c);
    try {
      await act(async () => createRoot(c).render(<CheckInReview />));
      const status = c.querySelector('.offline-checkin-blocked');
      expect(status?.textContent).toBe(OFFLINE_CANT_CHECKIN_MESSAGE);
      expect(status.getAttribute('role')).toBe('status');
      expect(c.querySelector('.offline-checkin-hint')).toBeNull();
      const post = [...c.querySelectorAll('button')].find((b) => b.textContent === 'Post');
      expect(post.disabled).toBe(true);
      expect(commit).not.toHaveBeenCalled();
    } finally {
      onLine.mockRestore();
      localStorage.removeItem('lh.offlineCheckins.me');
    }
  });
});
