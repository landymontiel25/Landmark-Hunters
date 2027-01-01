// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

const NOW = Date.now();
const friends = vi.hoisted(() => ({ myProfile: null, reload: null }));
const api = vi.hoisted(() => ({ resetTaste: null, removeLearnedKind: null, removeLearnedCategory: null }));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'me' } }) }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => friends }));
vi.mock('../lib/RatingsContext', () => ({ useRatings: () => ({ myReviews: {} }) }));
vi.mock('../lib/TripContext', () => ({ useTrip: () => ({ trip: { activeRegion: 'miami' } }) }));
vi.mock('../lib/tasteReset', () => ({
  resetTaste: (...a) => api.resetTaste(...a),
  removeLearnedKind: (...a) => api.removeLearnedKind(...a),
  removeLearnedCategory: (...a) => api.removeLearnedCategory(...a),
}));
vi.mock('./TasteNudgeCard', () => ({ default: ({ onDone }) => <button onClick={() => onDone(null, null)}>QUICK PICKS EDITOR</button> }));

import MaprLearnedCard, { RESET_TITLE } from './MaprLearnedCard';

let container;
let root;
beforeEach(async () => {
  friends.myProfile = {
    tagScores: { all: { food: 60 } },
    tagScoresAt: { all: { food: NOW } },
    swipeAnswers: [{ word: 'Pizza', answer: 'love' }, { word: 'Sushi', answer: 'dislike' }],
  };
  friends.reload = vi.fn(async () => {});
  api.resetTaste = vi.fn(async () => ({ ok: true }));
  api.removeLearnedKind = vi.fn(async () => {});
  api.removeLearnedCategory = vi.fn(async () => {});
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<MaprLearnedCard />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});
const button = (text, scope = document.body) => [...scope.querySelectorAll('button')].find((b) => b.textContent.includes(text) || b.getAttribute('aria-label') === text);

describe('What Mapr learned (pre-launch, 2026-12-31)', () => {
  it('lists what it learned, each with a labeled Remove', () => {
    expect(container.textContent).toContain('What Mapr learned');
    expect(container.textContent).toContain('Food');
    expect(container.textContent).toContain('You like pizza');
    expect(container.textContent).toContain('You skip sushi');
    expect(button('Remove Pizza from what Mapr learned')).toBeTruthy();
    expect(button('Remove Food from what Mapr learned')).toBeTruthy();
  });

  it('removes one wrong thing and says so', async () => {
    await act(async () => button('Remove Pizza from what Mapr learned').click());
    expect(api.removeLearnedKind).toHaveBeenCalledWith('me', 'pizza');
    expect(container.textContent).not.toContain('You like pizza');
    expect(container.textContent).toContain("Removed. I won't count pizza");
    await act(async () => button('Remove Food from what Mapr learned').click());
    expect(api.removeLearnedCategory).toHaveBeenCalledWith('me', friends.myProfile, 'food');
  });

  it('a failed removal keeps the item and offers Try again', async () => {
    api.removeLearnedKind = vi.fn(async () => {
      throw Object.assign(new Error('x'), { userMessage: "That didn't save. Try again." });
    });
    await act(async () => button('Remove Pizza from what Mapr learned').click());
    expect(container.textContent).toContain('You like pizza');
    expect(button('Try again')).toBeTruthy();
  });

  it('Edit opens the quick picks and comes back', async () => {
    await act(async () => button('Edit quick picks').click());
    expect(container.textContent).toContain('QUICK PICKS EDITOR');
    await act(async () => button('QUICK PICKS EDITOR').click());
    expect(friends.reload).toHaveBeenCalled();
    expect(container.textContent).toContain('What Mapr learned');
  });

  it('Reset asks first: Cancel changes nothing, Reset clears it', async () => {
    await act(async () => button('Reset what Mapr learned').click());
    const sheet = document.body.querySelector('[role="alertdialog"]');
    expect(sheet.getAttribute('aria-label')).toBe(RESET_TITLE);
    expect(sheet.textContent).toContain('Your ratings, check-ins, photos and points stay.');
    await act(async () => button('Cancel', sheet).click());
    await act(async () => new Promise((r) => setTimeout(r, 400)));
    expect(api.resetTaste).not.toHaveBeenCalled();

    await act(async () => button('Reset what Mapr learned').click());
    const again = document.body.querySelector('[role="alertdialog"]');
    await act(async () => [...again.querySelectorAll('button')].find((b) => b.textContent === 'Reset').click());
    expect(api.resetTaste).toHaveBeenCalledWith('me');
    expect(friends.reload).toHaveBeenCalled();
    expect(container.textContent).toContain("I've forgotten what I learned");
  });
});
