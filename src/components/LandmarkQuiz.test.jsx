// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getTriviaQuiz } from '../data/landmarkQuiz/index.js';

const submitLandmarkQuiz = vi.fn();
const fetchLandmarkQuizBest = vi.fn();
vi.mock('../lib/landmarkQuizApi.js', () => ({
  submitLandmarkQuiz: (...a) => submitLandmarkQuiz(...a),
  fetchLandmarkQuizBest: (...a) => fetchLandmarkQuizBest(...a),
}));
// QUIZZES_ON is off in the app (owner, 2026-12-29); these tests cover quizzes
// switched on, and one turns it off (flag.quizzesOn = false).
const flag = vi.hoisted(() => ({ quizzesOn: true }));
vi.mock('../lib/featureFlags', async (orig) => {
  const real = await orig();
  return {
    ...real,
    get QUIZZES_ON() {
      return flag.quizzesOn;
    },
  };
});
let auth = { user: { uid: 'me' }, isGuest: false, firebaseEnabled: true };
vi.mock('../lib/AuthContext', () => ({ useAuth: () => auth }));
// Your own leaderboard entry, live (useMyPoints): `entry.push(points)`
// plays a server write to it.
const entry = { onData: null, subscribe: vi.fn() };
entry.push = (points) => entry.onData?.(points == null ? null : { points });
vi.mock('../lib/leaderboard', () => ({
  subscribeMyLeaderboardEntry: (period, uid, onData) => {
    entry.subscribe(period, uid);
    entry.onData = onData;
    return () => {
      if (entry.onData === onData) entry.onData = null;
    };
  },
}));

import LandmarkQuiz from './LandmarkQuiz';
import { setPointsPeriod } from '../lib/useMyPoints';
import LandmarkQuizButton from './LandmarkQuizButton';

const LANDMARK = { id: 'wynwood-walls', name: 'Wynwood Walls', regionId: 'miami' };
const QUESTIONS = getTriviaQuiz('wynwood-walls');
const RIGHT = QUESTIONS.map((q) => q.answerIndex);
const WRONG = QUESTIONS.map((q) => (q.answerIndex + 1) % 4);

// Small stand-ins for Testing Library's queries (not a dependency here).
const matches = (m, t) => (m instanceof RegExp ? m.test(t) : t === m);
function allByText(m, scope = document.body) {
  return [...scope.querySelectorAll('*')].filter(
    (el) => matches(m, el.textContent.trim()) && ![...el.children].some((c) => matches(m, c.textContent.trim()))
  );
}
const queryByText = (m, scope) => allByText(m, scope)[0] || null;
function getByText(m, scope) {
  const el = queryByText(m, scope);
  if (!el) throw new Error(`No element with text ${m}`);
  return el;
}
function buttonNamed(name) {
  const el = [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent.trim()) === name);
  if (!el) throw new Error(`No button named ${name}`);
  return el;
}
const click = (el) => act(() => el.click());
const choiceButtons = () => [...document.querySelectorAll('button.lq-choice')];
const nextButton = () => document.querySelector('button.lq-next');
// The points circle's number ("+60", "0"), or null when there's none.
const earned = () => document.querySelector('.qpc-number')?.textContent.trim() ?? null;
// The summary's Total points value, by its label.
function stat(label) {
  const dt = [...document.querySelectorAll('.lq-stat dt')].find((el) => el.textContent.trim() === label);
  return dt ? dt.nextElementSibling.textContent.trim() : null;
}

let root;
let container;
function render(el) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(el));
  return { container };
}

function noSpinner() {
  expect(document.querySelector('[role="progressbar"]')).toBeNull();
  expect(document.querySelector('.spinner, [class*="spinner"]')).toBeNull();
}

// Taps each answer in turn, checking the marks, then Next.
function playThrough(picks) {
  picks.forEach((pick, i) => {
    expect(getByText(`Question ${i + 1} of 10`)).toBeTruthy();
    const btn = choiceButtons()[pick];
    click(btn);
    const right = pick === QUESTIONS[i].answerIndex;
    expect(btn.classList.contains(right ? 'is-right' : 'is-wrong')).toBe(true);
    expect(getByText(right ? 'Correct' : 'Wrong')).toBeTruthy();
    if (!right) expect(choiceButtons()[QUESTIONS[i].answerIndex].classList.contains('is-answer')).toBe(true);
    noSpinner();
    expect(nextButton().textContent).toBe(i === picks.length - 1 ? 'See results' : 'Next');
    click(nextButton());
    noSpinner();
  });
}

const flush = () => act(async () => {});

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  submitLandmarkQuiz.mockReset();
  fetchLandmarkQuizBest.mockReset().mockResolvedValue(null);
  entry.onData = null;
  entry.subscribe.mockReset();
  localStorage.clear();
  auth = { user: { uid: 'me' }, isGuest: false, firebaseEnabled: true };
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
  document.body.innerHTML = '';
  flag.quizzesOn = true;
});

describe('LandmarkQuiz', () => {
  // Before question 1, whether this run earns points (owner, 2026-12-25).
  describe('the pre-start points line', () => {
    const record = (paidRunsLeft) => ({ best: 40, runs: 3 - paidRunsLeft, paidRuns: 3 - paidRunsLeft, paidRunsLeft });
    const earnLine = () => document.querySelector('.lq-earn')?.textContent ?? null;

    it('no paid runs left: says this run will not earn points', async () => {
      fetchLandmarkQuizBest.mockResolvedValue(record(0));
      render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
      await flush();
      expect(getByText('Question 1 of 10')).toBeTruthy();
      expect(earnLine()).toBe("You've earned points on this quiz 3 times. This run won't earn points.");
    });

    it('1 paid run left: Earns points (1 of 3 left)', async () => {
      fetchLandmarkQuizBest.mockResolvedValue(record(1));
      render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
      await flush();
      expect(earnLine()).toBe('Earns points (1 of 3 left)');
    });

    it('3 paid runs left: Earns points (3 of 3 left), gone from question 2', async () => {
      fetchLandmarkQuizBest.mockResolvedValue(record(3));
      render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
      await flush();
      expect(earnLine()).toBe('Earns points (3 of 3 left)');
      click(choiceButtons()[0]);
      click(nextButton());
      expect(earnLine()).toBeNull();
    });

    it('says nothing while the record loads', () => {
      fetchLandmarkQuizBest.mockReturnValue(new Promise(() => {}));
      render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
      expect(earnLine()).toBeNull();
    });

    it('signed out: Sign in to earn points', () => {
      auth = { user: null, isGuest: false, firebaseEnabled: true };
      render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
      expect(earnLine()).toBe('Sign in to earn points');
    });

    it('Play again shows the count the server sent back', async () => {
      fetchLandmarkQuizBest.mockResolvedValue(record(1));
      submitLandmarkQuiz.mockResolvedValue({ score: 100, best: 100, delta: 100, paidRuns: 3, paidRunsLeft: 0 });
      render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
      await flush();
      playThrough(RIGHT);
      await flush();
      click(buttonNamed('Play again'));
      expect(earnLine()).toBe("You've earned points on this quiz 3 times. This run won't earn points.");
    });
  });

  it('opens on question 1, marks the answer, and Next shows question 2', () => {
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    expect(getByText('Question 1 of 10')).toBeTruthy();
    expect(fetchLandmarkQuizBest).toHaveBeenCalledWith('wynwood-walls');
    const btn = choiceButtons()[RIGHT[0]];
    click(btn);
    expect(btn.classList.contains('is-right')).toBe(true);
    expect(getByText('Correct')).toBeTruthy();
    // A second tap on the locked question is ignored.
    click(choiceButtons()[WRONG[0]]);
    expect(queryByText('Wrong')).toBeNull();
    expect(getByText('Question 1 of 10')).toBeTruthy();
    click(nextButton());
    expect(getByText('Question 2 of 10')).toBeTruthy();
    expect(getByText('2 pts')).toBeTruthy();
  });

  it('has no Next before an answer', () => {
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    expect(nextButton()).toBeNull();
    expect(queryByText('Next')).toBeNull();
  });

  it('answering shows Next and never moves on by itself', () => {
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    click(choiceButtons()[WRONG[0]]);
    expect(nextButton()).toBeTruthy();
    expect(nextButton().textContent).toBe('Next');
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(getByText('Question 1 of 10')).toBeTruthy();
    expect(choiceButtons()[WRONG[0]].classList.contains('is-wrong')).toBe(true);
    expect(choiceButtons()[RIGHT[0]].classList.contains('is-answer')).toBe(true);
    expect(nextButton()).toBeTruthy();
  });

  it('Next advances exactly one question, even on a double tap', () => {
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    click(choiceButtons()[RIGHT[0]]);
    const btn = nextButton();
    act(() => {
      btn.click();
      btn.click();
    });
    expect(getByText('Question 2 of 10')).toBeTruthy();
    // The new question waits for its own answer.
    expect(nextButton()).toBeNull();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(getByText('Question 2 of 10')).toBeTruthy();
  });

  it('shows the landmark photo over the question when it has one', () => {
    const withPhoto = { ...LANDMARK, images: ['https://example.com/wynwood.jpg'] };
    render(<LandmarkQuiz landmark={withPhoto} regionId="miami" onClose={() => {}} />);
    const img = document.querySelector('.lq-photo img');
    expect(img).toBeTruthy();
    expect(img.getAttribute('alt')).toBe('Wynwood Walls');
    // Above the prompt.
    const photo = document.querySelector('.lq-photo');
    expect(photo.compareDocumentPosition(document.querySelector('.lq-prompt')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    click(choiceButtons()[RIGHT[0]]);
    click(nextButton());
    expect(document.querySelector('.lq-photo img')?.getAttribute('alt')).toBe('Wynwood Walls');
  });

  it('shows no photo box when the landmark has no photo', () => {
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    expect(document.querySelector('.lq-photo')).toBeNull();
    // The only pictures are the logo's, never a blank photo box.
    expect(document.querySelector('.lq-body img')).toBeNull();
  });

  // The Landmark Hunters logo, centered at the top of every question and the
  // summary (owner, 2026-12-24): the onboarding wordmark, with its dark twin.
  it('shows the Landmark Hunters logo on every question and on the summary', () => {
    submitLandmarkQuiz.mockReturnValue(new Promise(() => {}));
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    const logo = () => {
      const head = document.querySelector('.lq-head');
      const img = [...head.querySelectorAll('img')].find((el) => el.getAttribute('alt') === 'Landmark Hunters');
      expect(img).toBeTruthy();
      expect(img.getAttribute('src')).toBe('/brand/landmark-hunters-logo.png');
      expect(head.querySelector('img.lq-logo-dark').getAttribute('src')).toBe('/brand/landmark-hunters-logo-dark.png');
      // Between the close button and the points.
      const close = buttonNamed('Close trivia');
      expect(close.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    };
    for (let i = 0; i < 10; i += 1) {
      expect(getByText(`Question ${i + 1} of 10`)).toBeTruthy();
      logo();
      click(choiceButtons()[RIGHT[i]]);
      click(nextButton());
    }
    expect(getByText('You scored 100 of 100')).toBeTruthy();
    logo();
  });

  // Play again and Close sit right under the score, above the review list,
  // so they're on the first screen (owner, 2026-12-24).
  it('puts Play again and Close above the review list on the summary', () => {
    auth = { user: null, isGuest: true, firebaseEnabled: true };
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    playThrough(RIGHT);
    const review = document.querySelector('.lq-review');
    const score = getByText('You scored 100 of 100');
    for (const name of ['Play again', 'Close']) {
      const btn = buttonNamed(name);
      expect(score.compareDocumentPosition(btn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(btn.compareDocumentPosition(review) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  // The circle leads, then the congratulations, score, total and best, then
  // the buttons, then the review (owner, 2026-12-25).
  it('orders the summary: circle, congratulations, score, total, best, buttons, review', async () => {
    submitLandmarkQuiz.mockResolvedValue({ score: 63, best: 63, delta: 63 });
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    await act(async () => entry.push(1234));
    playThrough(RIGHT);
    await flush();
    const order = [
      document.querySelector('.qpc-number'),
      getByText('Congratulations, you scored an extra 63 points today.'),
      getByText('You scored 100 of 100'),
      document.querySelector('.lq-total'),
      getByText('Best score: 100'),
      buttonNamed('Play again'),
      document.querySelector('.lq-review'),
    ];
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(stat('Total points this week')).toBe('1,234');
    // VoiceOver hears the points in words, then the line, from the live region.
    const live = document.querySelector('[aria-live="polite"]').cloneNode(true);
    live.querySelectorAll('[aria-hidden="true"]').forEach((el) => el.remove());
    expect(live.textContent).toBe(
      'Plus 63 points.Congratulations, you scored an extra 63 points today.'
    );
  });

  it('the summary shows the server\'s points in the circle and Total points, the live entry the header chip reads', async () => {
    let resolve;
    submitLandmarkQuiz.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    expect(entry.subscribe).toHaveBeenCalledWith('weekly', 'me');
    playThrough(RIGHT);
    await act(async () => resolve({ score: 100, best: 100, delta: 60 }));
    expect(earned()).toBe('+60');
    // Still loading until the entry reads.
    expect(stat('Total points this week')).toBe('...');
    await act(async () => entry.push(1234));
    expect(stat('Total points this week')).toBe('1,234');
    // A later server write (the streak day this run secured) shows at once.
    await act(async () => entry.push(1254));
    expect(stat('Total points this week')).toBe('1,254');
  });

  it('the summary shows +0 when the run earned nothing new', async () => {
    submitLandmarkQuiz.mockResolvedValue({ score: 40, best: 70, delta: 0 });
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    await act(async () => entry.push(500));
    playThrough(RIGHT);
    await flush();
    await flush();
    expect(earned()).toBe('0');
    expect(stat('Total points this week')).toBe('500');
  });

  // The server's standings (quizStandings.js) right under the points.
  it('shows the server\'s standing among friends under the points, on the period sent', async () => {
    setPointsPeriod('monthly');
    const standings = { period: 'monthly', scope: 'friends', rank: 2, rankBefore: 3, total: 3, movement: 1, pointsGained: 40, points: 540, pointsBefore: 500, above: { name: 'ann', points: 900, rank: 1 }, below: { name: 'bob', points: 520, rank: 3 } };
    submitLandmarkQuiz.mockResolvedValue({ score: 40, best: 40, delta: 40, standings });
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    playThrough(RIGHT);
    expect(document.querySelector('.qs')).toBeNull();
    await flush();
    expect(submitLandmarkQuiz.mock.calls[0][0].period).toBe('monthly');
    expect(document.querySelector('.lq-result').nextElementSibling.classList.contains('qs')).toBe(true);
    expect([...document.querySelectorAll('.qs-row')].map((r) => r.textContent)).toEqual(['#1ann900 pts', '#2You540 pts', '#3bob520 pts']);
    expect(getByText('Up 1 place this quiz, +40 points.')).toBeTruthy();
  });

  it('runs all 10 with wrong taps, marking the right answer too', async () => {
    submitLandmarkQuiz.mockResolvedValue({ score: 0, best: 40, delta: 0 });
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    playThrough(WRONG);
    expect(getByText('You scored 0 of 100')).toBeTruthy();
    expect(allByText(/^You picked: /)).toHaveLength(10);
    expect(submitLandmarkQuiz).toHaveBeenCalledWith({ regionId: 'miami', landmarkId: 'wynwood-walls', answers: WRONG, period: 'weekly' });
    await flush();
    expect(queryByText(/You've earned points on this quiz/)).toBeNull();
    expect(getByText('No points this time.')).toBeTruthy();
    expect(earned()).toBe('0');
  });

  it('a perfect run shows 100 of 100, every row, and +100 points', async () => {
    let resolve;
    submitLandmarkQuiz.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    playThrough(RIGHT);
    expect(getByText('You scored 100 of 100')).toBeTruthy();
    expect(getByText('Saving your score...')).toBeTruthy();
    // While saving: the empty circle, never a number.
    expect(document.querySelector('.qpc').dataset.state).toBe('saving');
    expect(earned()).toBeNull();
    expect(document.querySelector('.qpc').textContent).not.toMatch(/\d/);
    const rows = document.querySelectorAll('.lq-review-row');
    expect(rows).toHaveLength(10);
    QUESTIONS.forEach((q, i) => {
      expect(getByText(q.prompt, rows[i])).toBeTruthy();
      expect(getByText(`Answer: ${q.choices[q.answerIndex]}`, rows[i])).toBeTruthy();
      expect(getByText(q.explanation, rows[i])).toBeTruthy();
    });
    expect(queryByText(/^You picked: /)).toBeNull();
    expect(submitLandmarkQuiz).toHaveBeenCalledTimes(1);
    expect(submitLandmarkQuiz.mock.calls[0][0].answers).toEqual(RIGHT);
    await act(async () => resolve({ score: 100, best: 100, delta: 100 }));
    expect(earned()).toBe('+100');
    expect(getByText('Congratulations, you scored an extra 100 points today.')).toBeTruthy();
    expect(getByText('Best score: 100')).toBeTruthy();
  });

  it('a run after the 3 paid ones says there are no points left to earn', async () => {
    submitLandmarkQuiz.mockResolvedValue({ score: 100, best: 100, delta: 0, paidRuns: 3, paidRunsLeft: 0 });
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    playThrough(RIGHT);
    await flush();
    expect(earned()).toBe('0');
    expect(getByText("No points this time. You've earned points on this quiz 3 times.")).toBeTruthy();
    expect(queryByText(/Congratulations/)).toBeNull();
  });

  it('a failed save says so and Try again resubmits the same answers', async () => {
    submitLandmarkQuiz.mockRejectedValueOnce(new Error('nope')).mockResolvedValueOnce({ score: 100, best: 100, delta: 60 });
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    playThrough(RIGHT);
    await flush();
    expect(getByText("Couldn't save your score.")).toBeTruthy();
    click(buttonNamed('Try again'));
    expect(submitLandmarkQuiz).toHaveBeenCalledTimes(2);
    expect(submitLandmarkQuiz.mock.calls[1][0]).toEqual(submitLandmarkQuiz.mock.calls[0][0]);
    await flush();
    expect(earned()).toBe('+60');
  });

  it('a failed security check says so (never "Sign in") and Try again resubmits', async () => {
    const msg = "We couldn't confirm this device is safe to play right now. Try again in a minute, or reload the app.";
    submitLandmarkQuiz
      .mockRejectedValueOnce(Object.assign(new Error(msg), { status: 401, code: 'app-check-failed', userMessage: msg }))
      .mockResolvedValueOnce({ score: 100, best: 100, delta: 60 });
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    playThrough(RIGHT);
    await flush();
    expect(getByText(msg)).toBeTruthy();
    expect(queryByText("Couldn't save your score.")).toBeNull();
    expect(queryByText(/sign in/i)).toBeNull();
    click(buttonNamed('Try again'));
    expect(submitLandmarkQuiz).toHaveBeenCalledTimes(2);
    await flush();
    expect(earned()).toBe('+60');
  });

  it('best score: unknown says nothing, a failed first save says not saved yet, a saved run counts', async () => {
    fetchLandmarkQuizBest.mockReturnValue(new Promise(() => {}));
    let reject;
    submitLandmarkQuiz.mockReturnValueOnce(new Promise((_, r) => (reject = r))).mockResolvedValueOnce({ score: 100, delta: 100 });
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    playThrough(RIGHT);
    // Best still loading and the save still going: no best line at all.
    expect(queryByText(/^Best score/)).toBeNull();
    await act(async () => reject(new Error('nope')));
    expect(getByText('Best score: not saved yet')).toBeTruthy();
    // Saved, with no best from either answer: this run's score is the best.
    click(buttonNamed('Try again'));
    await flush();
    expect(getByText('Best score: 100')).toBeTruthy();
  });

  it('best score: a known best still shows when the save fails', async () => {
    fetchLandmarkQuizBest.mockResolvedValue({ best: 40, runs: 1, paidRuns: 1, paidRunsLeft: 2 });
    submitLandmarkQuiz.mockRejectedValue(new Error('nope'));
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    await flush();
    playThrough(RIGHT);
    await flush();
    expect(getByText("Couldn't save your score.")).toBeTruthy();
    expect(getByText('Best score: 40')).toBeTruthy();
  });

  it('signed out: never submits and says to sign in', () => {
    auth = { user: null, isGuest: false, firebaseEnabled: true };
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    playThrough(RIGHT);
    expect(getByText('Sign in to earn points')).toBeTruthy();
    expect(stat('Total points this week')).toBeNull();
    expect(entry.subscribe).not.toHaveBeenCalled();
    expect(submitLandmarkQuiz).not.toHaveBeenCalled();
    expect(fetchLandmarkQuizBest).not.toHaveBeenCalled();
  });

  it('Play again starts fresh; Close and Escape close', () => {
    submitLandmarkQuiz.mockResolvedValue({ score: 100, best: 100, delta: 0 });
    const onClose = vi.fn();
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={onClose} />);
    playThrough(RIGHT);
    click(buttonNamed('Play again'));
    expect(getByText('Question 1 of 10')).toBeTruthy();
    expect(getByText('0 pts')).toBeTruthy();
    // Pressed inside the dialog and bubbling, as a real key press does.
    const dialog = document.querySelector('[role="dialog"]');
    act(() => dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => choiceButtons()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(onClose).toHaveBeenCalledTimes(2);
    click(buttonNamed('Close trivia'));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('moves focus to Next after an answer, then to the new question', () => {
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    const dialog = document.querySelector('[role="dialog"]');
    const btn = choiceButtons()[RIGHT[0]];
    btn.focus();
    click(btn);
    expect(document.activeElement).toBe(nextButton());
    click(nextButton());
    expect(getByText('Question 2 of 10')).toBeTruthy();
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(document.querySelector('.lq-prompt'));
    expect(document.activeElement.textContent).toBe(QUESTIONS[1].prompt);
  });

  it('focuses the summary heading when the run ends', () => {
    submitLandmarkQuiz.mockResolvedValue({ score: 100, best: 100, delta: 0 });
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    playThrough(RIGHT);
    expect(document.activeElement).toBe(getByText('You scored 100 of 100'));
  });

  it('Tab wraps from the last focusable to the first, and Shift+Tab back', () => {
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    const close = buttonNamed('Close trivia');
    const last = choiceButtons()[3];
    last.focus();
    const tab = (el, shiftKey = false) => {
      const e = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
      act(() => el.dispatchEvent(e));
      return e;
    };
    expect(tab(last).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(close);
    expect(tab(close, true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
    // In the middle, Tab is left to the browser.
    choiceButtons()[1].focus();
    expect(tab(choiceButtons()[1]).defaultPrevented).toBe(false);
  });

  it('a tap after Next but before React draws the next question is ignored', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    submitLandmarkQuiz.mockResolvedValue({ score: 100, best: 100, delta: 100 });
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    click(choiceButtons()[RIGHT[0]]);
    // Next and a stray tap on question 1's still-showing button, in one batch.
    const stale = choiceButtons()[WRONG[0]];
    act(() => {
      nextButton().click();
      stale.click();
    });
    await flush();
    expect(getByText('Question 2 of 10')).toBeTruthy();
    expect(nextButton()).toBeNull();
    for (let i = 1; i < 10; i += 1) {
      expect(getByText(`Question ${i + 1} of 10`)).toBeTruthy();
      click(choiceButtons()[RIGHT[i]]);
      click(nextButton());
    }
    expect(getByText('You scored 100 of 100')).toBeTruthy();
    expect(submitLandmarkQuiz).toHaveBeenCalledTimes(1);
    const sent = submitLandmarkQuiz.mock.calls[0][0].answers;
    expect(sent).toHaveLength(10);
    expect(sent).toEqual(RIGHT);
    await flush();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(submitLandmarkQuiz).toHaveBeenCalledTimes(1);
    console.error.mockRestore();
  });

  it('answers on click only, not on pointerdown (a scroll can start on an answer)', () => {
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    const btn = choiceButtons()[RIGHT[0]];
    act(() => btn.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 })));
    expect(btn.classList.contains('is-right')).toBe(false);
    expect(queryByText('Correct')).toBeNull();
    click(btn);
    expect(btn.classList.contains('is-right')).toBe(true);
  });

  it('has no em or en dashes in its source or its words', () => {
    for (const file of ['./LandmarkQuiz.jsx', './LandmarkQuizButton.jsx', './LandmarkQuiz.css', './QuizPointsCircle.jsx', './QuizPointsCircle.css']) {
      const src = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
      expect(src).not.toMatch(/[\u2013\u2014]/);
    }
    submitLandmarkQuiz.mockRejectedValue(new Error('nope'));
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    expect(document.body.textContent).not.toMatch(/[\u2013\u2014]/);
    playThrough(WRONG);
    expect(document.body.textContent).not.toMatch(/[\u2013\u2014]/);
  });
});

describe('LandmarkQuizButton', () => {
  it('renders nothing while QUIZZES_ON is off, even for a place with a quiz (owner, 2026-12-29)', () => {
    flag.quizzesOn = false;
    const { container } = render(<LandmarkQuizButton landmark={LANDMARK} regionId="miami" />);
    expect(container.innerHTML).toBe('');
  });

  it('renders nothing for a place without a quiz', () => {
    const { container } = render(<LandmarkQuizButton landmark={{ id: 'no-such-landmark', name: 'Nowhere' }} regionId="miami" />);
    expect(container.innerHTML).toBe('');
  });

  it('opens the quiz for Wynwood Walls without bubbling the click', () => {
    const parentClick = vi.fn();
    render(
      <div onClick={parentClick}>
        <LandmarkQuizButton landmark={LANDMARK} regionId="miami" />
      </div>
    );
    click(buttonNamed('Take quiz for Wynwood Walls'));
    expect(document.querySelector('[role="dialog"][aria-label="Wynwood Walls trivia"]')).toBeTruthy();
    expect(getByText('Question 1 of 10')).toBeTruthy();
    // Taps inside the quiz don't reach the card either.
    click(choiceButtons()[0]);
    expect(parentClick).not.toHaveBeenCalled();
  });
});
