// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { HashRouter, MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { getTriviaQuiz } from '../data/landmarkQuiz/index.js';

// Ask Mapr under a landmark quiz question (owner, 2026-12-25): not in the
// page before an answer, there after; a tap opens Mapr about the place and
// keeps the quiz (src/lib/quizResume.js); back on the same page, the resume
// host (QuizResumeHost) reopens it on that question with the answer shown,
// and Next moves on exactly one.
const submitLandmarkQuiz = vi.fn();
vi.mock('../lib/landmarkQuizApi.js', () => ({
  submitLandmarkQuiz: (...a) => submitLandmarkQuiz(...a),
  fetchLandmarkQuizBest: async () => ({ best: 40, paidRunsLeft: 2 }),
}));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'me' }, isGuest: false, firebaseEnabled: true }) }));
vi.mock('../lib/leaderboard', () => ({ subscribeMyLeaderboardEntry: () => () => {} }));
vi.mock('./LandmarkThumb', () => ({ default: () => <span className="thumb-stub" /> }));

import LandmarkQuizButton from './LandmarkQuizButton';
import QuizResumeHost from './QuizResumeHost';

const KEY = 'lh.quizResume';
const LANDMARK = { id: 'wynwood-walls', name: 'Wynwood Walls', regionId: 'miami' };
const QUESTIONS = getTriviaQuiz('wynwood-walls');
const right = (i) => QUESTIONS[i].answerIndex;
const wrong = (i) => (QUESTIONS[i].answerIndex + 1) % 4;

function MaprStub() {
  const loc = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <p data-testid="mapr-state">{JSON.stringify(loc.state)}</p>
      <button type="button" onClick={() => navigate(-1)}>
        Stub back
      </button>
      {/* A fresh visit to the quiz's page (the tab bar, a link). */}
      <button type="button" onClick={() => navigate('/landmarks?region=miami')}>
        Stub fresh
      </button>
    </div>
  );
}

let root;
let container;
async function render(path = '/landmarks?region=miami', { hash = false } = {}) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const routes = (
    <>
      <Routes>
        <Route path="/landmarks" element={<LandmarkQuizButton landmark={LANDMARK} regionId="miami" />} />
        <Route path="/mapr" element={<MaprStub />} />
      </Routes>
      <QuizResumeHost />
    </>
  );
  if (hash) window.location.hash = `#${path}`;
  await act(async () => root.render(hash ? <HashRouter>{routes}</HashRouter> : <MemoryRouter initialEntries={[path]}>{routes}</MemoryRouter>));
}
const byText = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === t);
// Opens the quiz, answers question 1, Next, answers question 2 wrong, Ask Mapr.
async function askFromQuestion2() {
  await click(document.querySelector('.take-quiz-btn'));
  await settle();
  await click(choices()[right(0)]);
  await click(next());
  await click(choices()[wrong(1)]);
  await click(ask());
  expect(document.querySelector('.lq')).toBeNull();
}
// Lets the lazy quiz load and its effects settle.
const settle = async () => {
  for (let i = 0; i < 5; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};
const click = async (el) => act(async () => el.click());
const choices = () => [...document.querySelectorAll('button.lq-choice')];
const next = () => document.querySelector('button.lq-next');
const ask = () => document.querySelector('.lq-ask');
const count = () => document.querySelector('.lq-count')?.textContent;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  sessionStorage.clear();
  submitLandmarkQuiz.mockReset().mockResolvedValue({ best: 80, delta: 0, paidRunsLeft: 1 });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

describe('LandmarkQuiz: Ask Mapr', () => {
  it('is not in the page before an answer (only an empty, hidden spacer), and shows after', async () => {
    await render();
    await click(document.querySelector('.take-quiz-btn'));
    expect(ask()).toBeNull();
    expect(document.body.textContent).not.toContain('Ask Mapr');
    const slot = document.querySelector('.lq-ask-slot');
    expect(slot.getAttribute('aria-hidden')).toBe('true');
    expect(slot.children).toHaveLength(0);
    await click(choices()[wrong(0)]);
    expect(ask().tagName).toBe('BUTTON');
    expect(ask().textContent).toBe('Ask Mapr about Wynwood Walls');
    expect(ask().compareDocumentPosition(next()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Gone again on the next question until it is answered.
    await click(next());
    expect(ask()).toBeNull();
  });

  it('opens Mapr about the place, keeps the quiz, and coming back restores the same question; Next moves exactly one', async () => {
    await render();
    await click(document.querySelector('.take-quiz-btn'));
    await settle();
    await click(choices()[right(0)]);
    await click(next());
    await click(choices()[wrong(1)]);
    await click(ask());
    expect(document.querySelector('.lq')).toBeNull();
    const state = JSON.parse(document.querySelector('[data-testid="mapr-state"]').textContent);
    expect(state).toEqual({ ask: 'About Wynwood Walls in Miami: What is it, and what is it about?', fromQuiz: { label: 'Back to quiz' } });
    expect(JSON.parse(sessionStorage.getItem(KEY))).toMatchObject({
      kind: 'landmark',
      path: '/landmarks?region=miami',
      key: expect.any(String),
      regionId: 'miami',
      landmarkId: 'wynwood-walls',
      index: 1,
      answers: [right(0), wrong(1)],
      picked: wrong(1),
      paidLeft: 2,
      best: 40,
    });

    await click([...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Stub back'));
    await settle();
    expect(count()).toBe('Question 2 of 10');
    expect(choices()[wrong(1)].classList.contains('is-wrong')).toBe(true);
    expect(choices()[right(1)].classList.contains('is-answer')).toBe(true);
    expect(next().textContent).toBe('Next');
    expect(ask()).toBeTruthy();
    expect(sessionStorage.getItem(KEY)).toBeNull();
    // Still locked: another tap changes nothing.
    await click(choices()[right(1)]);
    expect(choices()[wrong(1)].classList.contains('is-wrong')).toBe(true);
    await act(async () => {
      next().click();
      next().click();
    });
    expect(count()).toBe('Question 3 of 10');
    for (let i = 2; i < 10; i++) {
      await click(choices()[right(i)]);
      await click(next());
    }
    await settle();
    expect(submitLandmarkQuiz).toHaveBeenCalledTimes(1);
    expect(submitLandmarkQuiz.mock.calls[0][0].answers).toEqual([right(0), wrong(1), ...QUESTIONS.slice(2).map((q) => q.answerIndex)]);
    await click([...document.querySelectorAll('button')].find((b) => b.textContent === 'Close'));
    expect(document.querySelector('.lq')).toBeNull();
  });

  it('a fresh visit to the same page (same path, new history key) does not reopen it', async () => {
    await render();
    await askFromQuestion2();
    const saved = sessionStorage.getItem(KEY);
    await click(byText('Stub fresh'));
    await settle();
    expect(document.querySelector('.take-quiz-btn')).toBeTruthy();
    expect(document.querySelector('.lq')).toBeNull();
    // Left alone (it only ever matches its own entry) until it expires.
    expect(sessionStorage.getItem(KEY)).toBe(saved);
  });

  it('Back restores under the HashRouter the app uses (same key on the way back), and Close keeps it shut', async () => {
    await render('/landmarks?region=miami', { hash: true });
    await askFromQuestion2();
    expect(window.location.hash).toBe('#/mapr');
    await click(byText('Stub back'));
    await settle();
    expect(window.location.hash).toBe('#/landmarks?region=miami');
    expect(count()).toBe('Question 2 of 10');
    expect(choices()[wrong(1)].classList.contains('is-wrong')).toBe(true);
    await click(document.querySelector('.lq-close'));
    await settle();
    expect(document.querySelector('.lq')).toBeNull();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('ignores a snapshot older than 30 minutes, and drops it', async () => {
    sessionStorage.setItem(KEY, JSON.stringify({ kind: 'landmark', path: '/landmarks?region=miami', key: 'default', regionId: 'miami', landmarkId: 'wynwood-walls', index: 1, answers: [0, 0], picked: 0, savedAt: Date.now() - 31 * 60 * 1000 }));
    await render();
    await settle();
    expect(document.querySelector('.lq')).toBeNull();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("ignores another page's snapshot and leaves it there", async () => {
    const other = { kind: 'landmark', path: '/landmarks/miami/wynwood-walls', regionId: 'miami', landmarkId: 'wynwood-walls', index: 1, answers: [0, 0], picked: 0, savedAt: Date.now() };
    sessionStorage.setItem(KEY, JSON.stringify(other));
    await render();
    await settle();
    expect(document.querySelector('.lq')).toBeNull();
    expect(JSON.parse(sessionStorage.getItem(KEY))).toEqual(other);
  });
});
