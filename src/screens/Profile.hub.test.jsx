// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { ONBOARDING_VERSION } from '../lib/onboardingVersion';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  document.body.innerHTML = '';
  vi.resetModules();
  vi.clearAllMocks();
});

function Where() {
  const loc = useLocation();
  return <p className="where">{`${loc.pathname}${loc.search}`}</p>;
}

// The owner's Profile, top to bottom (owner, 2026-12-08): a signed-in
// explorer who finished onboarding.
async function render({ profile: extra = {}, badges = true, claimedMap = { a: true, b: true, c: true }, publicDoc = {} } = {}) {
  // Stable references, like the real contexts: new objects on every render
  // would re-fire Profile's effects forever.
  const authValue = { user: { uid: 'me', emailVerified: true, displayName: 'Me Myself' }, isGuest: false, loading: false, firebaseEnabled: true };
  const profile = {
    username: 'me',
    displayName: 'Me Myself',
    onboardingCompleted: true,
    onboardingVersion: ONBOARDING_VERSION,
    followerCount: 4,
    followingCount: 9,
    ...extra,
  };
  const friendsValue = { myProfile: profile, myUsername: 'me', profileFresh: true, requests: [], reload: vi.fn(async () => {}), friendUids: new Set() };
  const badgesValue = {
    stats: { totalPoints: 2500, checkins: 12, cities: 2, cityIds: ['miami'] },
    badges: [],
    badgeCounts: { landmarks: Object.values(claimedMap).filter(Boolean).length, checkins: 12, cities: 2, streak: 0, milestone: 1 },
    badgeEarnedAt: { 'checkins-1': { seconds: Date.UTC(2026, 9, 1) / 1000 } },
    reload: vi.fn(),
  };
  const tripValue = { trip: { savedInterests: [], activeRegion: 'miami' }, toggleSavedInterest: () => {} };
  const ratingsValue = { myReviews: {} };
  const checkInValue = { claimedMap };
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => authValue }));
  vi.doMock('../lib/FriendsContext', () => ({ useFriends: () => friendsValue }));
  vi.doMock('../lib/BadgesContext', () => ({ useBadges: () => badgesValue }));
  vi.doMock('../lib/TripContext', () => ({ useTrip: () => tripValue }));
  vi.doMock('../lib/RatingsContext', () => ({ useRatings: () => ratingsValue }));
  vi.doMock('../lib/soloStreaks', () => ({ subscribeMySoloStreak: () => () => {} }));
  vi.doMock('../lib/useCheckIn', () => ({ useCheckIn: () => checkInValue }));
  vi.doMock('../lib/referrals', async () => ({ ...(await vi.importActual('../lib/referrals')), claimMyReferralBonuses: vi.fn(async () => {}), claimMyReferrals: vi.fn(async () => ({ results: [], joined: null, paid: null })), countMyReferrals: vi.fn(async () => ({ joined: 0 })) }));
  // The public users doc, where Edit Profile saves the home city and travel
  // preferences (the private "where's home" must never show here).
  vi.doMock('../lib/friends', async () => ({ ...(await vi.importActual('../lib/friends')), getUserProfile: vi.fn(async () => publicDoc) }));
  vi.doMock('../lib/firstLaunch', () => ({ markFirstRunDone: vi.fn(), isFirstRunActive: () => false }));
  vi.doMock('./Onboarding', () => ({ default: () => <p>ONBOARDING FLOW</p> }));
  vi.doMock('../lib/featureFlags', async () => ({ ...(await vi.importActual('../lib/featureFlags')), SHOW_PROFILE_BADGES: badges }));
  vi.doMock('../components/profile/useCheckinRows', async () => ({
    ...(await vi.importActual('../components/profile/useCheckinRows')),
    useCheckinRows: () => ({
      rows: [{ id: 'x', landmarkId: 'south-beach', landmarkName: 'Freedom Tower', region: 'miami', visited: true, createdAt: { seconds: Date.UTC(2026, 10, 2, 15) / 1000 } }],
      failed: false,
    }),
  }));
  vi.doMock('../components/profile/VisitedMap', () => ({ default: ({ places }) => <p className="visited-map">MAP {places.length}</p> }));
  vi.doMock('../components/FollowsPanel', () => ({ default: ({ mode }) => <p>FOLLOWS {mode}</p> }));
  vi.doMock('../components/ProfileMemories', () => ({ default: () => <p>PHOTOS</p> }));
  const { default: Profile } = await import('./Profile.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    root = createRoot(container);
    root.render(
      <MemoryRouter initialEntries={['/profile']}>
        <Routes>
          <Route path="/profile" element={<Profile />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    );
  });
  return container;
}

vi.setConfig({ testTimeout: 30000 });

const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
const where = () => container.querySelector('.where')?.textContent;

describe('Profile, top to bottom', () => {
  it('lays the sections out in order: top bar, picture, names, level, counts, bio, actions, badges, tabs, friends, then the rest', async () => {
    const el = await render({ profile: { bio: 'Hunting murals.', link: 'example.com/me', onboardingCompleted: false } });
    const order = ['.pfx-top', '.pf-avatar-btn', '.pfx-name', '.pfx-handle', '.pfx-level', '.pfx-counts', '.pfx-bio', '.pfx-actions', '.pfx-badges', '.pfx-tabs', '#pfx-friends-title', '.pfx-chips', '#pfx-more-title'].map((sel) => {
      const node = el.querySelector(sel);
      expect(node, sel).toBeTruthy();
      return node;
    });
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // Finish Onboarding sits with the chips, after the friends.
    const finish = button(el, 'Finish Onboarding \u2192');
    expect(el.querySelector('#pfx-friends-title').compareDocumentPosition(finish) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(el.querySelector('.pfx-top-handle').textContent).toBe('@me');
    expect(el.querySelector('.pfx-name').textContent).toBe('Me Myself');
    // The level is the rank by landmarks visited (3 here), not by points.
    expect(el.querySelector('.pfx-level').textContent).toContain('Level 1 · Explorer');
    expect(el.querySelector('.pfx-level').textContent).toContain('2 more to Wanderer');
    expect(el.querySelector('.pfx-level').textContent).toContain('2,500 points');
    expect(el.querySelector('.pfx-bio-text').textContent).toBe('Hunting murals.');
    const link = el.querySelector('.pfx-bio-link');
    expect(link.getAttribute('href')).toBe('https://example.com/me');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('has no settings, sign out, email or other private fields on it', async () => {
    const el = await render({ profile: { email: 'me@example.com', phone: '+15555550123', birthday: '2000-01-01', homeAddress: '1 Secret St' } });
    expect(button(el, 'Sign Out')).toBeUndefined();
    expect([...el.querySelectorAll('.pf-row-label')].map((n) => n.textContent)).not.toContain('Settings');
    expect(el.textContent).not.toMatch(/me@example\.com|5555550123|2000-01-01|Secret St|Delete account|password/i);
  });

  it('the gear opens Settings', async () => {
    const el = await render();
    const gear = el.querySelector('button[aria-label="Settings"]');
    expect(gear.className).toContain('pfx-icon-btn');
    await act(async () => gear.click());
    expect(where()).toBe('/settings');
  });

  it('Edit Profile opens Edit Profile, never Settings', async () => {
    const el = await render();
    await act(async () => button(el, 'Edit Profile').click());
    expect(where()).toBe('/profile/edit');
  });

  it('tapping the picture opens Edit Profile', async () => {
    const el = await render();
    await act(async () => el.querySelector('.pf-avatar-btn').click());
    expect(where()).toBe('/profile/edit');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('shows the public home city (city only) and travel preferences, never the private home', async () => {
    const el = await render({ profile: { homeCity: 'lake-como' }, publicDoc: { homeCity: 'philly', travelPrefs: ['food', 'parks-nature'] } });
    expect(el.querySelector('.pfx-home').textContent).toContain('Philly');
    expect(el.querySelector('.pfx-home').textContent).not.toContain('Villanova');
    expect([...el.querySelectorAll('.pfx-pref')].map((n) => n.textContent.trim())).toEqual(expect.arrayContaining([expect.stringContaining('Food'), expect.stringContaining('Parks & Nature')]));
    expect(el.textContent).not.toContain('Lake Como');
  });

  it('shows no home city when the public doc has none', async () => {
    const el = await render({ profile: { homeCity: 'lake-como' } });
    expect(el.querySelector('.pfx-home')).toBeNull();
  });

  it('with no bio, the owner gets a quiet "Add a bio" that opens Edit Profile', async () => {
    const el = await render();
    expect(el.querySelector('.pfx-bio')).toBeNull();
    await act(async () => button(el, 'Add a bio').click());
    expect(where()).toBe('/profile/edit');
  });

  it('Share Profile shares the invite link', async () => {
    const share = vi.fn(async () => {});
    navigator.share = share;
    const el = await render();
    await act(async () => button(el, 'Share Profile').click());
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://landmarkhunters.com/?ref=me' }));
    delete navigator.share;
  });

  it('shows the four counts, and each opens its list', async () => {
    const el = await render();
    const count = (id) => el.querySelector(`[data-count="${id}"]`);
    expect([...el.querySelectorAll('.pfx-count-num')].map((n) => n.textContent)).toEqual(['3', '12', '9', '4']);

    await act(async () => count('following').click());
    expect(el.querySelector('.screen-title').textContent).toBe('Following');
    expect(el.textContent).toContain('FOLLOWS following');
    await act(async () => button(el, '← Profile').click());

    await act(async () => count('followers').click());
    expect(el.textContent).toContain('FOLLOWS followers');
    await act(async () => button(el, '← Profile').click());

    await act(async () => count('landmarks').click());
    expect(el.querySelector('[role="tab"][aria-selected="true"]').textContent).toBe('Map');
    expect(el.querySelector('.visited-map').textContent).toBe('MAP 1');

    await act(async () => count('checkins').click());
    expect(where()).toBe('/checkins');
  });

  it('the content tabs open on Check-ins, a lifelog of your visits', async () => {
    const el = await render();
    const tabs = [...el.querySelectorAll('[role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(['Check-ins', 'Map', 'Photos']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(el.querySelector('.pfx-lifelog').textContent).toContain('Freedom Tower');
    await act(async () => tabs[2].click());
    expect(el.textContent).toContain('PHOTOS');
  });

  it('keeps Ranks, Leaderboard and the other screens reachable', async () => {
    const el = await render();
    const labels = [...el.querySelectorAll('[aria-label="Profile sections"] .pf-row-label')].map((n) => n.textContent);
    expect(labels).toEqual(['My Memories', 'Your Stats', 'My Explorer Profile', "Today's landmarks"]);
    await act(async () => [...el.querySelectorAll('.pfx-chip')].find((b) => b.textContent.startsWith('Leaderboard')).click());
    expect(el.querySelector('.screen-title').textContent).toBe('Leaderboard');
    await act(async () => button(el, '← Profile').click());
    await act(async () => [...el.querySelectorAll('.pfx-chip')].find((b) => /Rank|Unranked/.test(b.textContent)).click());
    expect(el.querySelector('.screen-title').textContent).toBe('Ranks');
  });

  it('the badge grid has its own switch (SHOW_PROFILE_BADGES), on by default', async () => {
    const { SHOW_PROFILE_BADGES, SHOW_BADGES } = await vi.importActual('../lib/featureFlags');
    expect(SHOW_PROFILE_BADGES).toBe(true);
    expect(SHOW_BADGES).toBe(false);
    const el = await render({ badges: false });
    expect(el.querySelector('.pfx-badges')).toBeNull();
  });

  it('the badges sit between the actions and the tabs; tapping one opens its sheet: where you are, what it is for, the next badge', async () => {
    const el = await render();
    const grid = el.querySelector('.pfx-badges');
    expect(el.querySelector('.pfx-actions').compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(grid.compareDocumentPosition(el.querySelector('.pfx-tabs')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const tile = (label) => [...el.querySelectorAll('.pfx-badge')].find((b) => b.querySelector('.pfx-badge-label').textContent === label);
    // 3 landmarks visited: Explorer (rank 1) earned, Adventurer (rank 4) not.
    expect(tile('Explorer').className).toContain('is-earned');
    expect(tile('Adventurer').className).not.toContain('is-earned');
    // First Steps was earned before the check-in ladder retired: still
    // shown, earned, marked Retired. Retired ones never earned don't show.
    expect(tile('First Steps').className).toContain('is-earned');
    expect(tile('First Steps').textContent).toContain('Retired');
    expect(tile('Check-in Explorer')).toBeUndefined();
    expect(tile('Cartographer')).toBeUndefined();
    const wanderer = tile('Wanderer');
    expect(wanderer.className).not.toContain('is-earned');
    await act(async () => wanderer.click());
    const sheet = document.querySelector('[role="dialog"]');
    expect(sheet.textContent).toContain('3 of 5 landmarks visited');
    expect(sheet.textContent).toContain('Level 2: visited 5 landmarks');
    expect(sheet.textContent).toContain('Discoverer: Level 3: visited 10 landmarks');
    await act(async () => button(sheet, 'Close').click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});
