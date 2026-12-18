// @vitest-environment jsdom
// Every user-visible error has a Try again that re-runs the failed load or
// save (item 6). One case per component: the button (or toast action) is
// there, and using it calls the loader or save again.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.scrollTo = () => {};

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  document.body.innerHTML = '';
  vi.resetModules();
  vi.clearAllMocks();
});

async function mount(node) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(node));
  await act(async () => {});
  return container;
}
const tryAgain = () => [...document.body.querySelectorAll('button')].find((b) => /try again/i.test(b.textContent));
const button = (text) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.includes(text));
const click = (el) => act(async () => el.click());
// A toast mock that keeps what was shown, so a test can tap its action.
function toastMock() {
  const show = vi.fn();
  return { show, last: () => show.mock.calls.at(-1), useToast: () => ({ show, dismiss: () => {} }) };
}

describe('Try again re-runs the failed load or save', () => {
  it('TagFriendsPicker: a failed friends list loads again', async () => {
    const listFriends = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue([{ friend: 'ann', friendName: 'ann' }]);
    vi.doMock('../lib/friends', () => ({ listFriends }));
    const { default: TagFriendsPicker } = await import('./TagFriendsPicker.jsx');
    const el = await mount(<TagFriendsPicker uid="me" tagged={[]} onChange={() => {}} />);
    await click(button('Tag a friend'));
    await act(async () => {});
    expect(el.textContent).toContain("Couldn't load your friends");
    await click(tryAgain());
    await act(async () => {});
    expect(listFriends).toHaveBeenCalledTimes(2);
    expect(el.textContent).toContain('@ann');
  });

  it('ReputationCard: a failed board loads again', async () => {
    const fetchReputationBoard = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue([]);
    vi.doMock('../lib/reputationApi', () => ({ getReputation: async () => null, fetchReputationBoard }));
    const { default: ReputationCard } = await import('./ReputationCard.jsx');
    const el = await mount(<ReputationCard uid="me" region="miami" />);
    expect(el.textContent).toContain("Couldn't load the board");
    await click(tryAgain());
    await act(async () => {});
    expect(fetchReputationBoard).toHaveBeenCalledTimes(2);
    expect(el.textContent).toContain('No discoverers here yet');
  });

  it('Lightbox: a photo that failed loads again', async () => {
    const { default: Lightbox } = await import('./Lightbox.jsx');
    await mount(<Lightbox src="https://example.com/a.jpg" alt="A place" onClose={() => {}} />);
    const img = document.querySelector('.lightbox-stage img');
    await act(async () => img.dispatchEvent(new Event('error')));
    expect(document.querySelector('.lightbox-stage img')).toBeNull();
    expect(document.body.textContent).toContain("This photo couldn't load");
    await click(tryAgain());
    const again = document.querySelector('.lightbox-stage img');
    expect(again).toBeTruthy();
    // A new element: the browser asks for the photo again.
    expect(again).not.toBe(img);
  });

  it("MissionPanel: a photo that passed but didn't save is sent again, with no reshoot", async () => {
    const shot = { file: new File(['x'], 'm.jpg'), photo: {}, fileTime: Date.now(), device: null };
    const takeMissionPhoto = vi.fn(async () => shot);
    const queueMissionPhoto = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue();
    vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
    vi.doMock('../lib/missionPhoto', () => ({ takeMissionPhoto, checkMissionPhoto: () => ({ ok: true }) }));
    vi.doMock('../lib/missionPhotoQueue', () => ({ queueMissionPhoto, missionPhotoState: () => null, MISSION_PHOTO_EVENT: 'x-mission-photo' }));
    vi.doMock('../lib/missions', async () => ({ ...(await vi.importActual('../lib/missions')), loadServerMission: async () => null }));
    const { default: MissionPanel } = await import('./MissionPanel.jsx');
    const landmark = { id: 'm1', name: 'Marina', region: 'abacos', mission: { type: 'photo', text: 'Photograph the marina.' } };
    await mount(<MissionPanel landmark={landmark} checkedIn />);
    await click(button('Take mission photo'));
    expect(document.body.textContent).toContain("Couldn't use that photo");
    await click(tryAgain());
    expect(takeMissionPhoto).toHaveBeenCalledTimes(1);
    expect(queueMissionPhoto).toHaveBeenCalledTimes(2);
    expect(queueMissionPhoto.mock.calls[1][0].file).toBe(shot.file);
    expect(document.body.textContent).not.toContain("Couldn't use that photo");
  });

  it("MissionPanel: a camera that couldn't open opens again", async () => {
    const takeMissionPhoto = vi.fn().mockRejectedValueOnce(new Error('camera')).mockResolvedValue(null);
    vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
    vi.doMock('../lib/missionPhoto', () => ({ takeMissionPhoto, checkMissionPhoto: () => ({ ok: true }) }));
    vi.doMock('../lib/missionPhotoQueue', () => ({ queueMissionPhoto: vi.fn(), missionPhotoState: () => null, MISSION_PHOTO_EVENT: 'x-mission-photo' }));
    vi.doMock('../lib/missions', async () => ({ ...(await vi.importActual('../lib/missions')), loadServerMission: async () => null }));
    const { default: MissionPanel } = await import('./MissionPanel.jsx');
    const landmark = { id: 'm2', name: 'Marina', region: 'abacos', mission: { type: 'photo', text: 'Photograph the marina.' } };
    await mount(<MissionPanel landmark={landmark} checkedIn />);
    await click(button('Take mission photo'));
    await click(tryAgain());
    expect(takeMissionPhoto).toHaveBeenCalledTimes(2);
  });

  it('LocationAlwaysStep: a failed save is sent again', async () => {
    const setBackgroundLocationEnabled = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue();
    vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
    vi.doMock('../lib/friends', () => ({ setBackgroundLocationEnabled }));
    vi.doMock('../lib/backgroundLocation', () => ({ requestAlwaysPermission: async () => true }));
    const { default: Step } = await import('./LocationAlwaysStep.jsx');
    const onDone = vi.fn();
    await mount(<Step onDone={onDone} />);
    await click(button('Always Allow Location'));
    await click(tryAgain());
    expect(setBackgroundLocationEnabled).toHaveBeenCalledTimes(2);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('OnboardingRateStep: a failed rating is sent again with the same tier', async () => {
    const submitReview = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue();
    vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u' } }) }));
    vi.doMock('../lib/FriendsContext', () => ({ useFriends: () => ({ myUsername: 'me' }) }));
    vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ({ myReviews: {}, myReviewsLoaded: true, reload: async () => {} }) }));
    vi.doMock('../lib/useCheckIn', () => ({ useCheckIn: () => ({ claimedMap: {} }) }));
    vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null }) }));
    vi.doMock('../lib/TripContext', () => ({ useTrip: () => ({ trip: { activeRegion: null } }) }));
    vi.doMock('../lib/UnitsContext', async () => ({ ...(await vi.importActual('../lib/UnitsContext')), useUnits: () => ({ units: 'imperial' }) }));
    vi.doMock('../lib/reviews', () => ({ submitReview }));
    vi.doMock('./LandmarkThumb', () => ({ default: () => null }));
    const { default: Step } = await import('./OnboardingRateStep.jsx');
    await mount(<Step lovedTags={[]} onDone={() => {}} onLater={() => {}} />);
    await click(button('Not for me'));
    await click(tryAgain());
    expect(submitReview).toHaveBeenCalledTimes(2);
    expect(submitReview.mock.calls[1][0].rating.tier).toBe('probably-skip');
    expect(submitReview.mock.calls[1][0].landmark.id).toBe(submitReview.mock.calls[0][0].landmark.id);
  });

  it('MaprRateCard: opening the rating again uses the same tier', async () => {
    const landmarkForRating = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue({ id: 'p1' });
    const checkIn = vi.fn();
    vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u' } }) }));
    vi.doMock('../lib/useCheckIn', () => ({ useCheckIn: () => ({ checkIn }) }));
    vi.doMock('../lib/GeoContext', () => ({ useGeo: () => ({ coords: null }) }));
    vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ({ myReviews: {} }) }));
    vi.doMock('../lib/placeLandmarks', () => ({ landmarkForRating }));
    const { default: MaprRateCard } = await import('./MaprRateCard.jsx');
    await mount(<MaprRateCard place={{ name: 'Cafe' }} />);
    await click(button('Ok'));
    await click(tryAgain());
    expect(landmarkForRating).toHaveBeenCalledTimes(2);
    expect(checkIn).toHaveBeenCalledWith({ id: 'p1' }, expect.objectContaining({ initialTier: 'worth-trying' }));
  });

  it('PhotoOfferCard: a failed share is sent again', async () => {
    const shareCommunityPhoto = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(true);
    const t = toastMock();
    vi.doMock('../lib/communityPhotos', async (orig) => ({ communityBonusToast: (await orig()).communityBonusToast, shareCommunityPhoto, rememberPhotoOfferDeclined: vi.fn(), claimCommunityPhotoBonus: vi.fn(), COMMUNITY_PHOTO_BONUS: 10 }));
    vi.doMock('../lib/ToastContext', () => ({ useToast: t.useToast }));
    vi.doMock('../lib/placePhoto', () => ({ primePlacePhoto: vi.fn() }));
    const { default: PhotoOfferCard } = await import('./PhotoOfferCard.jsx');
    const onDone = vi.fn();
    await mount(<PhotoOfferCard landmark={{ id: 'p', name: 'P' }} regionId="miami" uid="u" photoUrl="https://x/p.jpg" onDone={onDone} />);
    await click(button('Yes'));
    await click(tryAgain());
    expect(shareCommunityPhoto).toHaveBeenCalledTimes(2);
    expect(onDone).toHaveBeenCalledWith(true);
  });

  it('PhotoOfferCard: a failed share of the new picture retries it without asking for another photo', async () => {
    const shareCommunityPhoto = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(true);
    const onTakeAnother = vi.fn(async () => 'https://x/new.jpg');
    vi.doMock('../lib/communityPhotos', async (orig) => ({ communityBonusToast: (await orig()).communityBonusToast, shareCommunityPhoto, rememberPhotoOfferDeclined: vi.fn(), claimCommunityPhotoBonus: vi.fn(async () => ({ awarded: 10 })), COMMUNITY_PHOTO_BONUS: 10 }));
    vi.doMock('../lib/ToastContext', () => ({ useToast: toastMock().useToast }));
    vi.doMock('../lib/placePhoto', () => ({ primePlacePhoto: vi.fn() }));
    const { default: PhotoOfferCard } = await import('./PhotoOfferCard.jsx');
    const onDone = vi.fn();
    await mount(<PhotoOfferCard landmark={{ id: 'p', name: 'P' }} regionId="miami" uid="u" photoUrl="https://x/p.jpg" onDone={onDone} onTakeAnother={onTakeAnother} />);
    await click(button('No thanks'));
    await click(button("I'll take another"));
    await click(tryAgain());
    expect(onTakeAnother).toHaveBeenCalledTimes(1);
    expect(shareCommunityPhoto).toHaveBeenCalledTimes(2);
    expect(shareCommunityPhoto.mock.calls[1][0].url).toBe('https://x/new.jpg');
    expect(onDone).toHaveBeenCalledWith(true);
  });

  it('AvatarEditor: a failed remove is sent again', async () => {
    const removeAvatar = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue();
    vi.doMock('../lib/avatar', async () => ({ ...(await vi.importActual('../lib/avatar')), removeAvatar, saveAvatar: vi.fn() }));
    const { default: AvatarEditor } = await import('./AvatarEditor.jsx');
    const onClose = vi.fn();
    await mount(<AvatarEditor uid="u" hasPhoto onClose={onClose} onSaved={() => {}} />);
    await click(button('Remove picture'));
    expect(document.body.textContent).toContain("Couldn't remove it");
    await click(tryAgain());
    expect(removeAvatar).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalled();
  });

  it('FavoriteNoteCard: the toast Try again saves the note again', async () => {
    const setNote = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue();
    const t = toastMock();
    vi.doMock('../lib/FavoritesContext', () => ({ useFavorites: () => ({ getFavorite: () => ({ note: '' }), setNote }) }));
    vi.doMock('../lib/ToastContext', () => ({ useToast: t.useToast }));
    const { default: FavoriteNoteCard } = await import('./FavoriteNoteCard.jsx');
    const el = await mount(<FavoriteNoteCard regionId="miami" landmarkId="p" />);
    const box = el.querySelector('textarea');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(box, 'garlic knots');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button('Save note'));
    const [message, opts] = t.last();
    expect(message).toBe("Couldn't save your note.");
    expect(opts.actionLabel).toBe('Try again');
    await act(async () => opts.onAction());
    expect(setNote).toHaveBeenCalledTimes(2);
    expect(setNote).toHaveBeenLastCalledWith('miami', 'p', 'garlic knots');
  });

  it('AlertSettings: the toast Try again re-sends the same switch', async () => {
    const setAlertPref = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue();
    vi.doMock('../lib/alertPrefs', () => ({ getAlertPrefs: async () => ({}), setAlertPref }));
    const t = toastMock();
    const { default: AlertSettings } = await import('./AlertSettings.jsx');
    const el = await mount(<AlertSettings uid="u" toast={{ show: t.show }} />);
    const sw = el.querySelector('input[role=switch]');
    const before = sw.checked;
    await click(sw);
    expect(sw.checked).toBe(before);
    const [, opts] = t.last();
    expect(opts.actionLabel).toBe('Try again');
    await act(async () => opts.onAction());
    expect(setAlertPref).toHaveBeenCalledTimes(2);
    expect(setAlertPref.mock.calls[1]).toEqual(setAlertPref.mock.calls[0]);
    expect(sw.checked).toBe(!before);
  });

  it('FollowButton: the toast Try again sends the follow again', async () => {
    const followUser = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue({ ok: true });
    const t = toastMock();
    vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'me' } }) }));
    vi.doMock('../lib/ToastContext', () => ({ useToast: t.useToast }));
    vi.doMock('../lib/reputationApi', () => ({ getReputation: async () => null }));
    vi.doMock('../lib/tasteMatch', () => ({ tasteMatchFor: async () => null }));
    vi.doMock('../lib/friends', () => ({ getUserProfile: async () => ({ uid: 'x', public: true, followerCount: 4 }) }));
    vi.doMock('../lib/followsApi', () => ({ isFollowing: async () => false, followUser, unfollowUser: vi.fn() }));
    const { default: FollowButton } = await import('./FollowButton.jsx');
    await mount(<FollowButton uid="x" />);
    await click(button('Follow'));
    const [message, opts] = t.last();
    expect(message).toBe("Couldn't follow.");
    await act(async () => opts.onAction());
    await act(async () => {});
    expect(followUser).toHaveBeenCalledTimes(2);
    expect(button('Following')).toBeTruthy();
  });
});

describe('ToastProvider actions', () => {
  it('shows the action button and runs it once tapped', async () => {
    vi.doUnmock('../lib/ToastContext');
    const { ToastProvider, useToast } = await import('../lib/ToastContext.jsx');
    const onAction = vi.fn();
    let toast;
    function Grab() {
      toast = useToast();
      return null;
    }
    await mount(
      <ToastProvider>
        <Grab />
      </ToastProvider>
    );
    await act(async () => toast.show("Couldn't save that.", { actionLabel: 'Try again', onAction }));
    await click(tryAgain());
    expect(onAction).toHaveBeenCalledTimes(1);
    // Tapping it dismisses that toast.
    expect(document.body.textContent).not.toContain("Couldn't save that.");
  });
});
