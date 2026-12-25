// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';

// Ask Mapr under a city quiz question (owner, 2026-12-25): not in the page
// before an answer, there after; a tap opens Mapr with that question's place
// and keeps the round, and coming back puts the same question back with the
// answer shown, Next moving on exactly one.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const KEY = 'lh.quizResume';
const bank = (n) =>
  Array.from({ length: n }, (_, i) => ({
    id: `pc-${i + 1}`,
    landmarkId: `lm-${(i % 3) + 1}`,
    question: `Question ${i + 1}?`,
    options: ['Alpha', 'Bravo', 'Charlie', 'Delta'],
    fact: `Fact ${i + 1}.`,
    source: `https://example.org/${i + 1}`,
  }));

let container;
let root;
beforeEach(() => sessionStorage.clear());
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = container = null;
  document.body.innerHTML = '';
  vi.resetModules();
  vi.clearAllMocks();
});

// Mapr, stubbed: what it was opened with, and history back.
function MaprStub() {
  const loc = useLocation();
  const navigate = useNavigate();
  return (
    <div>
      <p data-testid="mapr-state">{JSON.stringify(loc.state)}</p>
      <button type="button" onClick={() => navigate(-1)}>
        Stub back
      </button>
      {/* A fresh visit to the quiz's URL (the tab bar, a link). */}
      <button type="button" onClick={() => navigate('/trivia/park-city?slot=1')}>
        Stub fresh
      </button>
    </div>
  );
}

async function render({ path = '/trivia/park-city', entries = null } = {}) {
  const questions = bank(30);
  let n = 0;
  const submit = vi.fn(async ({ choice }) => {
    n += 1;
    return { ok: true, correct: choice === 0, correctIndex: 0, choice, fact: 'F.', source: null, answered: n, total: 10, score: n, points: n * 2, complete: false };
  });
  const startRound = vi.fn(async (_c, set) => ({ ok: true, roundId: `round-${set}`, set, qids: questions.slice((set - 1) * 10, set * 10).map((q) => q.id) }));
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'x', email: 'someone@example.com' }, isGuest: false, loading: false }) }));
  vi.doMock('../lib/triviaQuestions', async (orig) => ({
    ...(await orig()),
    loadCityTrivia: async (cityId) => ({ cityId, cityName: 'Park City', questions, rounds: 3 }),
  }));
  vi.doMock('../lib/triviaApi', () => ({ startTriviaRound: startRound, submitTriviaAnswer: submit, fetchTriviaProgress: vi.fn(async () => ({})) }));
  vi.doMock('../lib/soloStreaks', () => ({ closeSoloToday: vi.fn(async () => ({})) }));
  vi.doMock('../lib/leaderboard', () => ({ subscribeMyLeaderboardEntry: (_p, _u, onData) => (onData({ points: 1 }), () => {}) }));
  vi.doMock('../lib/haptics', () => ({ success: () => {} }));
  vi.doMock('../data/regions', async (orig) => ({ ...(await orig()), getLandmark: (_r, id) => ({ id, name: `Place ${id}`, images: [] }) }));
  vi.doMock('../components/LandmarkThumb', () => ({ default: () => <span className="thumb-stub" /> }));
  const { default: TriviaQuiz } = await import('./TriviaQuiz.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={entries || [path]}>
        <Routes>
          <Route path="/trivia/:cityId" element={<TriviaQuiz />} />
          <Route path="/mapr" element={<MaprStub />} />
        </Routes>
      </MemoryRouter>
    );
  });
  return { submit, startRound };
}

const buttons = () => [...document.body.querySelectorAll('button')];
const byText = (t) => buttons().find((b) => b.textContent.includes(t));
const click = async (el) => {
  await act(async () => {
    el.click();
  });
};
const options = () => [...document.body.querySelectorAll('.lq-choice')];
const heading = () => document.body.querySelector('h1').textContent;
const ask = () => document.body.querySelector('.lq-ask');

describe('TriviaQuiz: Ask Mapr', () => {
  it('is not in the page before an answer (only an empty, hidden spacer), and shows after', async () => {
    await render();
    await click(byText('Play Quiz 1'));
    expect(heading()).toBe('Question 1?');
    expect(ask()).toBeNull();
    expect(document.body.textContent).not.toContain('Ask Mapr');
    const slot = document.body.querySelector('.lq-ask-slot');
    expect(slot.getAttribute('aria-hidden')).toBe('true');
    expect(slot.children).toHaveLength(0);
    await click(options()[1]);
    expect(ask().textContent).toBe('Ask Mapr about Place lm-1');
    expect(ask().tagName).toBe('BUTTON');
    expect(document.body.querySelector('.lq-ask-slot').getAttribute('aria-hidden')).toBeNull();
    // It sits under the answers, above Next.
    expect(document.body.querySelector('.lq-choices').compareDocumentPosition(ask()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ask().compareDocumentPosition(byText('Next')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("opens Mapr with that question's place as the question, and Back to quiz", async () => {
    await render();
    await click(byText('Play Quiz 1'));
    await click(options()[0]);
    await click(byText('Next'));
    await click(options()[2]);
    expect(ask().textContent).toBe('Ask Mapr about Place lm-2');
    await click(ask());
    const state = JSON.parse(document.body.querySelector('[data-testid="mapr-state"]').textContent);
    expect(state).toEqual({ ask: 'About Place lm-2 in Park City: What is it, and what is it about?', fromQuiz: { label: 'Back to quiz' } });
    const snap = JSON.parse(sessionStorage.getItem(KEY));
    expect(snap).toMatchObject({ kind: 'city', path: '/trivia/park-city', key: expect.any(String), cityId: 'park-city', set: 1, roundId: 'round-1', index: 1 });
    expect(Object.keys(snap.results)).toEqual(['pc-1', 'pc-2']);
  });

  it('coming back puts the same question back, answer shown, the same round, and Next moves exactly one', async () => {
    // Opened with ?slot=1: coming back restores, it doesn't start a new round.
    const { submit, startRound } = await render({ path: '/trivia/park-city?slot=1' });
    expect(startRound).toHaveBeenCalledTimes(1);
    await click(options()[0]);
    await click(byText('Next'));
    await click(options()[3]);
    await click(ask());
    expect(document.body.querySelector('.lq')).toBeNull();
    await click(byText('Stub back'));
    expect(heading()).toBe('Question 2?');
    expect(startRound).toHaveBeenCalledTimes(1);
    expect(options()[3].className).toContain('is-wrong');
    expect(options()[0].className).toContain('is-answer');
    expect(options().every((b) => b.disabled)).toBe(true);
    expect(document.body.textContent).toContain('Question 2 of 10');
    expect(ask()).toBeTruthy();
    // Consumed: it is gone from storage.
    expect(sessionStorage.getItem(KEY)).toBeNull();
    const next = byText('Next');
    await act(async () => {
      next.click();
      next.click();
    });
    expect(heading()).toBe('Question 3?');
    expect(ask()).toBeNull();
    await click(options()[0]);
    expect(submit).toHaveBeenLastCalledWith({ cityId: 'park-city', roundId: 'round-1', qid: 'pc-3', choice: 0 });
  });

  it('a fresh visit to the same URL (new history key) starts over, never restores', async () => {
    const { startRound } = await render({ path: '/trivia/park-city?slot=1' });
    await click(options()[0]);
    await click(ask());
    const saved = sessionStorage.getItem(KEY);
    await click(byText('Stub fresh'));
    // ?slot=1 starts a new round on question 1, not the saved one.
    expect(startRound).toHaveBeenCalledTimes(2);
    expect(heading()).toBe('Question 1?');
    expect(ask()).toBeNull();
    expect(byText('Next')).toBeUndefined();
    expect(sessionStorage.getItem(KEY)).toBe(saved);
  });

  it('ignores a snapshot older than 30 minutes, and drops it', async () => {
    const results = { 'pc-1': { correct: true, correctIndex: 0, choice: 0, complete: false } };
    sessionStorage.setItem(KEY, JSON.stringify({ kind: 'city', path: '/trivia/park-city', key: 'default', cityId: 'park-city', set: 1, roundId: 'round-1', qids: bank(10).map((q) => q.id), index: 0, results, savedAt: Date.now() - 31 * 60 * 1000 }));
    await render();
    expect(heading()).toBe('Park City quiz');
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it("ignores another page's snapshot and leaves it there", async () => {
    const other = { kind: 'city', path: '/trivia/miami', cityId: 'miami', set: 1, roundId: 'r', qids: ['pc-1'], index: 0, results: {}, savedAt: Date.now() };
    sessionStorage.setItem(KEY, JSON.stringify(other));
    await render();
    expect(heading()).toBe('Park City quiz');
    expect(JSON.parse(sessionStorage.getItem(KEY))).toEqual(other);
    // A landmark quiz's snapshot on this same page isn't the city quiz's either.
    act(() => root.unmount());
    container.remove();
    vi.resetModules();
    const landmark = { kind: 'landmark', path: '/trivia/park-city', regionId: 'park-city', landmarkId: 'x', index: 0, answers: [0], picked: 0, savedAt: Date.now() };
    sessionStorage.setItem(KEY, JSON.stringify(landmark));
    await render();
    expect(heading()).toBe('Park City quiz');
  });
});
