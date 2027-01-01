// @vitest-environment jsdom
//
// The photo bonus's "Settings" (Mapr AI off) used to navigate while the
// "Checked in!" sheet stayed on top, covering Settings (live test,
// 2027-01-01). Its button, and an outbox notice's, now send the close first,
// then go. The sheet itself closing (and waiting out a Post) is in
// CheckInReview.closeForNav.test.jsx; here, the love-reason ask.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('./apiAuth', () => ({ authHeaders: async () => ({}) }));
vi.mock('./firebase', () => ({ db: null }));
// One object, so the provider's user effects don't rerun every render.
const auth = { user: { uid: 'u1' }, firebaseEnabled: true };
vi.mock('./AuthContext', () => ({ useAuth: () => auth }));
vi.mock('./checkinRules', async (orig) => ({ ...(await orig()), checkinBlockReason: () => null }));
vi.mock('./verifyPresence', () => ({ verifyCheckinPresence: async () => null, freshFix: async () => null }));
const friends = { myUsername: 'me', myProfile: {} };
vi.mock('./FriendsContext', () => ({ useFriends: () => friends }));
// claim.hold: the claim waits until the test lets it answer.
const claim = vi.hoisted(() => ({ hold: null }));
vi.mock('./leaderboard', () => ({
  claimCheckIn: vi.fn(async () => {
    if (claim.hold) await claim.hold;
    return { claimed: true, alreadyClaimed: false, payout: 0, visitNumber: 3 };
  }),
  getUserCheckedInLandmarkIds: async () => [],
  subscribeLeaderboard: () => () => {},
  shouldPromptLoveReason: (n) => n === 3,
  POINTS_PER_CHECKIN: 100,
}));

const { CheckInProvider } = await import('./CheckInContext.jsx');
const { useCheckIn } = await import('./useCheckIn');
const { ToastProvider, useToast } = await import('./ToastContext.jsx');
const { claimPhotoBonusAndTell, _resetAiOffTold } = await import('./photoBonus');
const { AI_CONSENT_KEY, _resetAiConsent } = await import('./aiConsent');
const { outboxNotice } = await import('./outbox');
const { CLOSE_CHECKIN_OVERLAYS_EVENT, closeCheckInOverlays } = await import('./closeCheckInOverlays');

const place = { id: 'saddleback-express-canyons', regionId: 'park-city', region: 'park-city', name: 'Saddleback Express' };

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  window.location.hash = '';
});

async function mount() {
  _resetAiOffTold();
  _resetAiConsent?.();
  localStorage.setItem(AI_CONSENT_KEY, 'declined');
  const ref = {};
  function Sheet() {
    ref.checkIn = useCheckIn();
    ref.toast = useToast();
    return null;
  }
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <ToastProvider>
        <CheckInProvider>
          <Sheet />
        </CheckInProvider>
      </ToastProvider>
    )
  );
  await act(async () => ref.checkIn.checkIn(place, { ratingOnly: false }));
  return ref;
}

const toastButton = (label) => [...container.querySelectorAll('.toast-action')].find((b) => b.textContent === label);

describe("a toast's button going to another screen", () => {
  it('the photo bonus "Settings" sends the close first, then opens Settings', async () => {
    const ref = await mount();
    // Where the app was when the close went out: before the navigation.
    const hashAtClose = [];
    const spy = () => hashAtClose.push(window.location.hash);
    window.addEventListener(CLOSE_CHECKIN_OVERLAYS_EVENT, spy);
    await act(async () => {
      await claimPhotoBonusAndTell(place.id, ref.toast, { uid: 'u1', landmark: place });
    });
    const settings = toastButton('Settings');
    expect(settings).toBeTruthy();
    await act(async () => settings.click());
    window.removeEventListener(CLOSE_CHECKIN_OVERLAYS_EVENT, spy);
    expect(hashAtClose).toEqual(['']);
    expect(window.location.hash).toBe('#/settings');
  });

  it("an outbox notice's Settings (href #/settings) sends the close too", async () => {
    await mount();
    const closes = vi.fn();
    window.addEventListener(CLOSE_CHECKIN_OVERLAYS_EVENT, closes);
    await act(async () => outboxNotice('Turn on Mapr AI in Settings.', 'info', { href: '#/settings', actionLabel: 'Settings' }));
    await act(async () => toastButton('Settings').click());
    window.removeEventListener(CLOSE_CHECKIN_OVERLAYS_EVENT, closes);
    expect(closes).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('#/settings');
  });

  it('a check-in still posting when the close came never opens the love-reason ask', async () => {
    let answer;
    claim.hold = new Promise((r) => (answer = r));
    const ref = await mount();
    let posting;
    await act(async () => {
      posting = ref.checkIn.commitCheckIn(null);
    });
    await act(async () => closeCheckInOverlays());
    await act(async () => {
      answer();
      await posting;
    });
    claim.hold = null;
    expect(ref.checkIn.loveReasonPrompt).toBeNull();
  });

  it('without a close, the same check-in asks (visit 3), and a close then shuts the ask', async () => {
    const ref = await mount();
    await act(async () => {
      await ref.checkIn.commitCheckIn(null);
    });
    expect(ref.checkIn.loveReasonPrompt).toMatchObject({ visitNumber: 3 });
    await act(async () => closeCheckInOverlays());
    expect(ref.checkIn.loveReasonPrompt).toBeNull();
  });
});
