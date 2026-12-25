import { describe, it, expect, vi, afterEach } from 'vitest';

// The quizzes' server calls map a refusal by the server's code, not just its
// status: a 401 { code: 'app-check-failed' } (api/_lib/appCheck.js) is the
// security check, never "Sign in"; a plain 401 is a signed-out player.
vi.mock('./firebase', () => ({ auth: null, db: null }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({}) }));
vi.mock('./apiBase', () => ({ API_BASE: '' }));

import { startTriviaRound, submitTriviaAnswer } from './triviaApi';
import { submitLandmarkQuiz } from './landmarkQuizApi';
import { APP_CHECK_FAILED_MESSAGE } from './friendlyError';

const reply = (status, body) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: status < 400, status, json: async () => body })));
const caught = (p) => p.then(() => null, (e) => e);
const APP_CHECK = { code: 'app-check-failed', error: 'This request could not be verified. Update the app or reload the page and try again.' };

afterEach(() => vi.unstubAllGlobals());

describe('city quiz (triviaApi)', () => {
  it('a failed security check says so, never "Sign in"', async () => {
    reply(401, APP_CHECK);
    const e = await caught(startTriviaRound('park-city', 1));
    expect(e.userMessage).toBe(APP_CHECK_FAILED_MESSAGE);
    expect(e.userMessage).not.toMatch(/sign in/i);
    expect(e.code).toBe('app-check-failed');
    expect(e.status).toBe(401);
  });

  it('a failed security check on an answer says the same', async () => {
    reply(401, APP_CHECK);
    const e = await caught(submitTriviaAnswer({ cityId: 'park-city', roundId: 'r', qid: 'q', choice: 0 }));
    expect(e.userMessage).toBe(APP_CHECK_FAILED_MESSAGE);
  });

  it('a signed-out 401 keeps "Sign in to play."', async () => {
    reply(401, { error: 'Sign in first.' });
    const e = await caught(startTriviaRound('park-city', 1));
    expect(e.userMessage).toBe('Sign in to play.');
    expect(e.code).toBeNull();
  });

  it('other refusals keep their messages', async () => {
    reply(429, { error: 'slow down' });
    expect((await caught(startTriviaRound('park-city', 1))).userMessage).toBe('Too many answers in a row. Wait a bit and try again.');
    reply(409, { error: 'Already answered.', reason: 'already' });
    const e = await caught(submitTriviaAnswer({ cityId: 'park-city', roundId: 'r', qid: 'q', choice: 0 }));
    expect(e.userMessage).toBe('Already answered.');
    expect(e.reason).toBe('already');
    reply(500, null);
    expect((await caught(startTriviaRound('park-city', 1))).userMessage).toBe("Couldn't start the round. Try again.");
  });
});

describe('landmark quiz (landmarkQuizApi)', () => {
  const run = () => caught(submitLandmarkQuiz({ regionId: 'miami', landmarkId: 'wynwood-walls', answers: Array(10).fill(0) }));

  it('a failed security check says so, never "Sign in"', async () => {
    reply(401, APP_CHECK);
    const e = await run();
    expect(e.userMessage).toBe(APP_CHECK_FAILED_MESSAGE);
    expect(e.code).toBe('app-check-failed');
    expect(e.status).toBe(401);
  });

  it("a signed-out 401 and other refusals keep the server's words", async () => {
    reply(401, { error: 'Sign in first.' });
    const e = await run();
    expect(e.userMessage).toBe('Sign in first.');
    expect(e.code).toBeNull();
    reply(500, null);
    expect((await run()).userMessage).toBe("Couldn't score your quiz. Try again.");
  });
});
