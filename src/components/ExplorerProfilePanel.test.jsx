// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const now = Date.now();
vi.mock('../lib/FriendsContext', () => ({
  useFriends: () => ({
    myProfile: {
      tagScores: { all: { food: 50 } },
      tagScoresAt: { all: { food: now } },
      swipeAnswers: [{ word: 'Pizza', answer: 'dislike' }],
    },
  }),
}));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => ({ myReviews: {} }) }));
vi.mock('../lib/TripContext', () => ({ useTrip: () => ({ trip: { activeRegion: 'miami' } }) }));

import ExplorerProfilePanel from './ExplorerProfilePanel';

let root;
let el;
afterEach(() => {
  act(() => root.unmount());
  el.remove();
});

describe('ExplorerProfilePanel', () => {
  it('shows your explorer profile by category and kinds of places', async () => {
    el = document.createElement('div');
    document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => root.render(<ExplorerProfilePanel />));
    expect(el.querySelector('.taste-sheet-title').textContent).toBe('Your explorer profile');
    expect(el.textContent).toContain('You lean toward Food');
    expect(el.textContent).toContain('By category');
    expect(el.textContent).toContain('Pizza');
    // The "Tell Mapr what to change" box stays off (owner, 2026-10-21).
    expect(el.querySelector('textarea')).toBeNull();
  });
});
