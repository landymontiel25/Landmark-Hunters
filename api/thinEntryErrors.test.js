import { describe, it, expect, vi, afterEach } from 'vitest';

// The thin entry points load their real logic on demand and answer a crash
// with a 500. The internal message (a Firestore path, a stack detail) goes
// to the server logs only, never to the app (security pass 7).
const SECRET = 'secret path users/x';
const boom = () => {
  throw new Error(SECRET);
};
vi.mock('./_lib/missionAnswer.js', () => ({ default: boom }));
vi.mock('./_lib/closeSoloStreakDay.js', () => ({ default: boom }));
vi.mock('./_lib/referralClaimRoute.js', () => ({ default: boom }));
vi.mock('./_lib/communityPhotoBonus.js', () => ({ default: boom }));
vi.mock('./_lib/landmarkBonus.js', () => ({ default: boom }));
vi.mock('./_lib/landmarkQuiz.js', () => ({ default: boom }));
vi.mock('./_lib/photoBonus.js', () => ({ default: boom }));
vi.mock('./_lib/firstItineraryBonus.js', () => ({ default: boom }));
vi.mock('./_lib/triviaGame.js', () => ({ triviaAnswer: boom, triviaRoundStart: boom }));
vi.mock('./_lib/itineraryBonus.js', () => ({ default: boom }));

const ENTRIES = {
  'mission-answer': () => import('./mission-answer.js'),
  'close-solo-streak-day': () => import('./close-solo-streak-day.js'),
  'referral-claim': () => import('./referral-claim.js'),
  'community-photo-bonus': () => import('./community-photo-bonus.js'),
  'landmark-bonus': () => import('./landmark-bonus.js'),
  'landmark-quiz': () => import('./landmark-quiz.js'),
  'photo-bonus': () => import('./photo-bonus.js'),
  'first-itinerary-bonus': () => import('./first-itinerary-bonus.js'),
  'trivia-answer': () => import('./trivia-answer.js'),
  'trivia-round-start': () => import('./trivia-round-start.js'),
  'itinerary-bonus': () => import('./itinerary-bonus.js'),
};

function fakeRes() {
  const res = { headersSent: false, statusCode: 0, body: null };
  res.status = (c) => {
    res.statusCode = c;
    return res;
  };
  res.json = (b) => {
    res.body = b;
    res.headersSent = true;
    return res;
  };
  return res;
}

afterEach(() => vi.restoreAllMocks());

describe('thin entry points hide internal errors', () => {
  it.each(Object.keys(ENTRIES))('%s sends a generic 500 and logs the detail', async (name) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { default: handler } = await ENTRIES[name]();
    const res = fakeRes();
    await handler({ method: 'POST', headers: {}, body: {} }, res);
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Something went wrong on our side. Try again in a moment.' });
    expect(JSON.stringify(res.body)).not.toContain(SECRET);
    expect(JSON.stringify(res.body)).not.toContain('Server error');
    expect(String(log.mock.calls[0]?.[1]?.message)).toContain(SECRET);
  });
});
