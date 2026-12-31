// @vitest-environment jsdom
// The achievement celebration and the itinerary host (item 20, 2026-12-18):
// the card is made at once but never shared without a tap; Share hands the
// share sheet the PNG (not just text); the total shown is the server's;
// solo and group words.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const shareImage = vi.fn(async () => ({ method: 'native' }));
const shareLink = vi.fn(async () => ({ method: 'web' }));
vi.mock('../lib/shareStories', () => ({ shareImage: (...a) => shareImage(...a) }));
vi.mock('../lib/share', () => ({ shareLink: (...a) => shareLink(...a) }));
let reduced = true;
vi.mock('../lib/fluidSpring', () => ({ prefersReducedMotion: () => reduced }));
const stats = vi.hoisted(() => ({ totalPoints: 1350 }));
vi.mock('../lib/leaderboard', () => ({ getUserStats: vi.fn(async () => ({ ...stats })) }));
const card = vi.hoisted(() => ({ calls: [] }));
vi.mock('../lib/achievementCard', () => ({
  createAchievementCard: vi.fn(async (data) => {
    card.calls.push(data);
    return new Blob(['png'], { type: 'image/png' });
  }),
}));
const auth = vi.hoisted(() => ({ user: { uid: 'me' } }));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ myUsername: 'sam' }) }));
const toastShow = vi.fn();
vi.mock('../lib/ToastContext', () => ({ useToast: () => ({ show: toastShow }) }));

URL.createObjectURL = vi.fn(() => 'blob:preview');
URL.revokeObjectURL = vi.fn();

const { default: AchievementCelebration, BUTTONS_SHOWN_MS } = await import('./AchievementCelebration');
const { default: ItineraryCelebrationHost } = await import('./ItineraryCelebrationHost');
const { default: ItineraryPointsPop } = await import('./ItineraryPointsPop');
const { celebrateItinerary, ITINERARY_BONUS_EVENT } = await import('../lib/achievements');
const { appDownloadUrl } = await import('../lib/appLinks');

let root;
let host;
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
  root = null;
  reduced = true;
  shareImage.mockClear();
  shareLink.mockClear();
  card.calls.length = 0;
});

async function mount(node) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(node));
  await act(async () => {});
  return document.body.querySelector('[data-testid="achievement-celebration"]');
}
const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent === text);
const blob = new Blob(['png'], { type: 'image/png' });
const SHARE = { title: 'Landmark Hunters', text: 'I just checked in at Vizcaya on Landmark Hunters.', url: 'https://landmarkhunters.com/?ref=sam' };

describe('AchievementCelebration', () => {
  it('makes the image at once but shares nothing until Share is tapped, then sends the PNG', async () => {
    const getImage = vi.fn(async () => blob);
    const el = await mount(<AchievementCelebration kind="checkin" place="Vizcaya" points={100} total={1350} getImage={getImage} share={SHARE} onClose={() => {}} />);
    expect(getImage).toHaveBeenCalledOnce();
    expect(el.querySelector('img.ach-preview').getAttribute('src')).toBe('blob:preview');
    // Nothing is sent on its own.
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(shareImage).not.toHaveBeenCalled();
    expect(shareLink).not.toHaveBeenCalled();
    await act(async () => button(el, 'Share').click());
    expect(shareImage).toHaveBeenCalledOnce();
    const sent = shareImage.mock.calls[0][0];
    expect(sent.blob).toBe(blob);
    expect(sent.blob.type).toBe('image/png');
    expect(sent.text).toBe(SHARE.text);
    expect(sent.url).toBe(SHARE.url);
    expect(button(el, 'Done')).toBeTruthy();
  });

  it('shows the points it was given and the total from the server', async () => {
    const el = await mount(<AchievementCelebration kind="checkin" place="Vizcaya" points={100} total={1350} getImage={async () => blob} share={SHARE} />);
    expect(el.textContent).toContain('Congratulations');
    expect(el.textContent).toContain('You checked in at Vizcaya');
    expect(el.querySelector('.ach-points').textContent).toBe('+100 points');
    expect(el.querySelector('.ach-total').textContent).toBe('Total: 1,350 points');
  });

  it('says it is adding up while the total is read, and leaves it off when there is none', async () => {
    let el = await mount(<AchievementCelebration kind="solo" city="Miami" points={null} getImage={async () => blob} share={SHARE} />);
    expect(el.querySelector('.ach-total').textContent).toBe('Total: adding it up…');
    expect(el.querySelector('.ach-points')).toBeNull();
    await act(async () => root.render(<AchievementCelebration kind="solo" city="Miami" points={null} total={null} getImage={async () => blob} share={SHARE} />));
    el = document.body.querySelector('[data-testid="achievement-celebration"]');
    expect(el.querySelector('.ach-total')).toBeNull();
  });

  it('with no image, Share sends the text and link', async () => {
    const el = await mount(<AchievementCelebration kind="checkin" place="Vizcaya" getImage={async () => Promise.reject(new Error('no canvas'))} share={SHARE} />);
    expect(el.textContent).toContain("The image didn't load.");
    await act(async () => button(el, 'Share').click());
    expect(shareImage).not.toHaveBeenCalled();
    expect(shareLink).toHaveBeenCalledWith(expect.objectContaining({ text: SHARE.text, url: SHARE.url }));
  });

  it('a tap before the buttons show only lands the animation', async () => {
    reduced = false;
    const onClose = vi.fn();
    const el = await mount(<AchievementCelebration kind="solo" city="Miami" getImage={async () => blob} share={SHARE} onClose={onClose} />);
    expect(el.querySelector('.ach-burst')).toBeTruthy();
    await act(async () => button(el, 'Share').click());
    expect(shareImage).not.toHaveBeenCalled();
    expect(el.hasAttribute('data-skipped')).toBe(true);
    await act(() => new Promise((r) => setTimeout(r, BUTTONS_SHOWN_MS + 20)));
    await act(async () => button(el, 'Not now').click());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('a check-in: Share (gold), Done (white, always), then Download the App under Done', async () => {
    const onClose = vi.fn();
    const el = await mount(<AchievementCelebration kind="checkin" place="Vizcaya" getImage={async () => blob} share={SHARE} onClose={onClose} />);
    const actions = [...el.querySelector('.ach-actions').children];
    expect(actions.map((n) => n.textContent)).toEqual(['Share', 'Done', 'Download the App']);
    expect(actions[0].className).toBe('oof-primary');
    expect(actions[1].className).toBe('oof-secondary');
    const link = actions[2];
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe(appDownloadUrl());
    expect(link.getAttribute('href')).toMatch(/^https:\/\//);
    expect(link.getAttribute('rel')).toContain('noopener');
    // Nothing on the share picture: the preview is only the card image.
    expect(el.querySelector('.ach-frame').textContent).toBe('');
    await act(async () => button(el, 'Done').click());
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('an itinerary keeps Not now and has no download link', async () => {
    const el = await mount(<AchievementCelebration kind="solo" city="Miami" getImage={async () => blob} share={SHARE} />);
    expect(button(el, 'Not now')).toBeTruthy();
    expect(el.querySelector('.ach-download')).toBeNull();
  });

  it('Reduce Motion: the calm version, no burst', async () => {
    const el = await mount(<AchievementCelebration kind="group" city="Miami" getImage={async () => blob} share={SHARE} />);
    expect(el.hasAttribute('data-calm')).toBe(true);
    expect(el.querySelector('.ach-burst')).toBeNull();
  });
});

describe('ItineraryCelebrationHost', () => {
  it('a solo itinerary: the server total, the card and the duo words, shared only on a tap', async () => {
    await mount(<ItineraryCelebrationHost />);
    await act(async () => celebrateItinerary({ kind: 'solo', regionId: 'parkcity', cityName: 'Park City', stops: [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }] }));
    await act(async () => {});
    const el = document.body.querySelector('[data-testid="achievement-celebration"]');
    expect(el.textContent).toContain('You made a Park City itinerary');
    expect(el.querySelector('.ach-total').textContent).toBe('Total: 1,350 points');
    // The bonus is not known yet: no points line.
    expect(el.querySelector('.ach-points')).toBeNull();
    expect(card.calls.at(-1)).toMatchObject({ variant: 'solo', city: 'Park City', stops: 2, points: null, total: 1350 });
    expect(shareImage).not.toHaveBeenCalled();
    await act(async () => button(el, 'Share').click());
    expect(shareImage.mock.calls[0][0]).toMatchObject({
      text: 'I just made a Park City itinerary on Landmark Hunters. Join me and we can make it a duo itinerary.',
      url: 'https://landmarkhunters.com/?ref=sam',
    });
    expect(shareImage.mock.calls[0][0].blob).toBeInstanceOf(Blob);
  });

  it('a group itinerary: added, I want to add you; the bonus event adds the points and reads the total again', async () => {
    await mount(<ItineraryCelebrationHost />);
    await act(async () => celebrateItinerary({ kind: 'group', regionId: 'miami', cityName: 'Miami' }));
    await act(async () => {});
    let el = document.body.querySelector('[data-testid="achievement-celebration"]');
    expect(el.textContent).toContain('You added a Miami itinerary');
    stats.totalPoints = 1450;
    // item 19's event carries the server's answer.
    await act(async () => window.dispatchEvent(new CustomEvent(ITINERARY_BONUS_EVENT, { detail: { ok: true, awarded: 100 } })));
    await act(async () => {});
    el = document.body.querySelector('[data-testid="achievement-celebration"]');
    expect(el.querySelector('.ach-points').textContent).toBe('+100 points');
    expect(el.querySelector('.ach-total').textContent).toBe('Total: 1,450 points');
    expect(card.calls.at(-1)).toMatchObject({ variant: 'group', points: 100, total: 1450 });
    await act(async () => button(el, 'Share').click());
    expect(shareImage.mock.calls[0][0].text).toBe('I added a Miami itinerary on Landmark Hunters and I want to add you.');
    stats.totalPoints = 1350;
  });

  it('one celebration, not two: the points pop stays quiet while it is open, and pops once it closes', async () => {
    await mount(
      <>
        <ItineraryCelebrationHost />
        <ItineraryPointsPop reduceMotion />
      </>
    );
    await act(async () => celebrateItinerary({ kind: 'solo', regionId: 'miami', cityName: 'Miami', stops: 3 }));
    await act(async () => window.dispatchEvent(new CustomEvent(ITINERARY_BONUS_EVENT, { detail: { ok: true, awarded: 100 } })));
    await act(async () => {});
    const el = document.body.querySelector('[data-testid="achievement-celebration"]');
    expect(el.querySelector('.ach-points').textContent).toBe('+100 points');
    expect(document.body.querySelector('[data-testid="itinerary-points-pop"]')).toBeNull();
    await act(async () => button(el, 'Not now').click());
    expect(document.body.querySelector('[data-testid="achievement-celebration"]')).toBeNull();
    await act(async () => window.dispatchEvent(new CustomEvent(ITINERARY_BONUS_EVENT, { detail: { ok: true, awarded: 100 } })));
    expect(document.body.querySelector('[data-testid="itinerary-points-pop"]')).toBeTruthy();
  });
});
