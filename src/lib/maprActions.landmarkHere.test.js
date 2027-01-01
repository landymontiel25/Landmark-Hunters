// Mapr's "make a landmark for where I am" (create_landmark_here): asks
// first, then saves a PRIVATE place to My Places at that point (owner,
// 2027-01-01: added landmarks are private only), never a public custom
// landmark, and links to it in My Places.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  addPrivatePlaceAtPin: vi.fn(async () => 'pp_new'),
  addCustomLandmark: vi.fn(),
}));
vi.mock('./placeLookup', async (orig) => ({
  ...(await orig()),
  reverseGeocodePlace: vi.fn(async () => ({ name: 'Wynwood Walls', lat: 25.8011, lng: -80.1996, address: '2520 NW 2nd Ave' })),
}));
vi.mock('./privatePlaces', async (orig) => ({ ...(await orig()), addPrivatePlaceAtPin: (...a) => h.addPrivatePlaceAtPin(...a) }));
vi.mock('./customLandmarks', () => ({ addCustomLandmark: (...a) => h.addCustomLandmark(...a), getCustomLandmarks: async () => [] }));
vi.mock('./groupTrips', () => ({}));
vi.mock('./itineraryBonus', () => ({ MIN_ITINERARY_STOPS: 2, claimSoloItineraryBonus: vi.fn(), claimGroupItineraryBonus: vi.fn() }));
vi.mock('./friends', () => ({ findUserByUsername: vi.fn(), isFriend: vi.fn() }));

import { runMaprActions } from './maprActions';

const ctx = (extra = {}) => ({
  trip: {},
  tripApi: { regionsWithItineraries: () => [], getRegionSelection: () => [] },
  groupTrips: [],
  user: { uid: 'me' },
  ownerName: 'me',
  coords: { lat: 25.8011, lng: -80.1996 },
  conversationStops: [],
  ...extra,
});

beforeEach(() => {
  h.addPrivatePlaceAtPin.mockClear();
  h.addCustomLandmark.mockClear();
});

describe('create_landmark_here', () => {
  it('asks to confirm before saving anything', async () => {
    const [r] = await runMaprActions([{ type: 'create_landmark_here' }], ctx());
    expect(r.needsConfirm).toBe(true);
    expect(r.text).toContain('Wynwood Walls');
    expect(h.addPrivatePlaceAtPin).not.toHaveBeenCalled();
  });

  it('saves a private place at that point once confirmed, never a public landmark', async () => {
    const [r] = await runMaprActions([{ type: 'create_landmark_here' }], ctx({ allowCreate: true }));
    expect(h.addPrivatePlaceAtPin).toHaveBeenCalledWith('me', { name: 'Wynwood Walls', lat: 25.8011, lng: -80.1996, address: '2520 NW 2nd Ave' });
    expect(h.addCustomLandmark).not.toHaveBeenCalled();
    expect(r.ok).toBe(true);
    expect(r.text).toMatch(/My Places.*private.*doesn't earn points/);
    expect(r.link).toEqual({ to: '/my-places?place=pp_new' });
  });

  it('needs an account', async () => {
    const [r] = await runMaprActions([{ type: 'create_landmark_here' }], ctx({ user: null, allowCreate: true }));
    expect(r.ok).toBe(false);
    expect(h.addPrivatePlaceAtPin).not.toHaveBeenCalled();
  });
});
