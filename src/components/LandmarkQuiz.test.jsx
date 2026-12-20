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
let auth = { user: { uid: 'me' }, isGuest: false, firebaseEnabled: true };
vi.mock('../lib/AuthContext', () => ({ useAuth: () => auth }));

import LandmarkQuiz, { FEEDBACK_MS } from './LandmarkQuiz';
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

// Taps each answer in turn, checking the flash and the next question.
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
    act(() => {
      vi.advanceTimersByTime(FEEDBACK_MS);
    });
    noSpinner();
  });
}

const flush = () => act(async () => {});

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  submitLandmarkQuiz.mockReset();
  fetchLandmarkQuizBest.mockReset().mockResolvedValue(null);
  auth = { user: { uid: 'me' }, isGuest: false, firebaseEnabled: true };
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('LandmarkQuiz', () => {
  it('opens on question 1, flashes right, then shows question 2 after 350ms', () => {
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    expect(getByText('Question 1 of 10')).toBeTruthy();
    expect(fetchLandmarkQuizBest).toHaveBeenCalledWith('wynwood-walls');
    const btn = choiceButtons()[RIGHT[0]];
    click(btn);
    expect(btn.classList.contains('is-right')).toBe(true);
    expect(getByText('Correct')).toBeTruthy();
    // A second tap during the flash is ignored.
    click(choiceButtons()[WRONG[0]]);
    expect(queryByText('Wrong')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(FEEDBACK_MS - 1);
    });
    expect(getByText('Question 1 of 10')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(getByText('Question 2 of 10')).toBeTruthy();
    expect(getByText('2 pts')).toBeTruthy();
  });

  it('runs all 10 with wrong taps, marking the right answer too', async () => {
    submitLandmarkQuiz.mockResolvedValue({ score: 0, best: 40, delta: 0 });
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    playThrough(WRONG);
    expect(getByText('You scored 0 of 100')).toBeTruthy();
    expect(allByText(/^You picked: /)).toHaveLength(10);
    expect(submitLandmarkQuiz).toHaveBeenCalledWith({ regionId: 'miami', landmarkId: 'wynwood-walls', answers: WRONG });
    await flush();
    expect(getByText('No new points. Your best is 40.')).toBeTruthy();
  });

  it('a perfect run shows 100 of 100, every row, and +100 points', async () => {
    let resolve;
    submitLandmarkQuiz.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    playThrough(RIGHT);
    expect(getByText('You scored 100 of 100')).toBeTruthy();
    expect(getByText('Saving your score...')).toBeTruthy();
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
    expect(getByText('+100 points')).toBeTruthy();
    expect(getByText('Best score: 100')).toBeTruthy();
  });

  it('a replay with no improvement says No new points', async () => {
    submitLandmarkQuiz.mockResolvedValue({ score: 100, best: 100, delta: 0 });
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    playThrough(RIGHT);
    await flush();
    expect(getByText('No new points. Your best is 100.')).toBeTruthy();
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
    expect(getByText('+60 points')).toBeTruthy();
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
    fetchLandmarkQuizBest.mockResolvedValue(40);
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

  it('keeps focus in the dialog after each answer, on the new question', () => {
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    const dialog = document.querySelector('[role="dialog"]');
    const btn = choiceButtons()[RIGHT[0]];
    btn.focus();
    click(btn);
    act(() => {
      vi.advanceTimersByTime(FEEDBACK_MS);
    });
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

  it('a tap after the flash timer fires but before React draws the next question is ignored', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    submitLandmarkQuiz.mockResolvedValue({ score: 100, best: 100, delta: 100 });
    render(<LandmarkQuiz landmark={LANDMARK} regionId="miami" onClose={() => {}} />);
    click(choiceButtons()[RIGHT[0]]);
    // The timer fires outside act, so React hasn't drawn question 2 yet ...
    vi.advanceTimersByTime(FEEDBACK_MS);
    // ... and a tap lands on question 1's still-showing button.
    choiceButtons()[WRONG[0]].click();
    await flush();
    act(() => {
      vi.advanceTimersByTime(FEEDBACK_MS * 2);
    });
    expect(getByText('Question 2 of 10')).toBeTruthy();
    for (let i = 1; i < 10; i += 1) {
      expect(getByText(`Question ${i + 1} of 10`)).toBeTruthy();
      click(choiceButtons()[RIGHT[i]]);
      act(() => {
        vi.advanceTimersByTime(FEEDBACK_MS);
      });
    }
    expect(getByText('You scored 100 of 100')).toBeTruthy();
    expect(submitLandmarkQuiz).toHaveBeenCalledTimes(1);
    const sent = submitLandmarkQuiz.mock.calls[0][0].answers;
    expect(sent).toHaveLength(10);
    expect(sent).toEqual(RIGHT);
    await flush();
    act(() => {
      vi.advanceTimersByTime(FEEDBACK_MS * 4);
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
    for (const file of ['./LandmarkQuiz.jsx', './LandmarkQuizButton.jsx', './LandmarkQuiz.css']) {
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
    click(buttonNamed('Play trivia for Wynwood Walls'));
    expect(document.querySelector('[role="dialog"][aria-label="Wynwood Walls trivia"]')).toBeTruthy();
    expect(getByText('Question 1 of 10')).toBeTruthy();
    // Taps inside the quiz don't reach the card either.
    click(choiceButtons()[0]);
    expect(parentClick).not.toHaveBeenCalled();
  });
});
