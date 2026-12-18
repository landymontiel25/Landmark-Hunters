// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

// The quiz screen (item 21): nothing is right or wrong until the server
// answers; then the right answer is marked with the fact and source; after
// ten, the score and the streak line the server confirmed. Admin only while
// CITY_TRIVIA_ON is off.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ADMIN = { uid: 'a', email: 'landymontiel25@gmail.com' };
const QS = Array.from({ length: 30 }, (_, i) => ({
  id: `pc-${i + 1}`,
  difficulty: i < 10 ? 1 : i < 20 ? 3 : 5,
  landmarkId: 'nowhere',
  image: '',
  question: `Question ${i + 1}?`,
  options: ['Alpha', 'Bravo', 'Charlie', 'Delta'],
  fact: `Fact ${i + 1}.`,
  source: `https://example.org/${i + 1}`,
}));

let container;
afterEach(() => {
  container?.remove();
  document.body.innerHTML = '';
  vi.resetModules();
  vi.clearAllMocks();
});

async function render({ user = ADMIN, submit, closeSolo = vi.fn(async () => ({ ok: true })) } = {}) {
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user, loading: false }) }));
  vi.doMock('../lib/triviaQuestions', async (orig) => ({
    ...(await orig()),
    loadCityTrivia: async (cityId) => ({ cityId, cityName: 'Park City', questions: QS, rounds: 3 }),
  }));
  vi.doMock('../lib/triviaApi', () => ({
    startTriviaRound: vi.fn(async (_c, set) => ({ ok: true, roundId: `round-${set}`, set, qids: QS.slice((set - 1) * 10, set * 10).map((q) => q.id) })),
    submitTriviaAnswer: submit,
  }));
  vi.doMock('../lib/soloStreaks', () => ({ closeSoloToday: closeSolo }));
  vi.doMock('../lib/haptics', () => ({ success: () => {} }));
  const { default: TriviaQuiz } = await import('./TriviaQuiz.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    createRoot(container).render(
      <MemoryRouter initialEntries={['/trivia/park-city']}>
        <Routes>
          <Route path="/trivia/:cityId" element={<TriviaQuiz />} />
          <Route path="/itinerary" element={<p>itinerary screen</p>} />
        </Routes>
      </MemoryRouter>
    );
  });
  return { closeSolo };
}

const buttons = () => [...container.querySelectorAll('button')];
const byText = (t) => buttons().find((b) => b.textContent.includes(t));
const click = async (el) => {
  await act(async () => {
    el.click();
  });
};
const options = () => [...container.querySelectorAll('.tq-option')];

describe('TriviaQuiz', () => {
  it('sends everyone but the admin back to Itinerary while the switch is off', async () => {
    await render({ user: { uid: 'x', email: 'someone@example.com' }, submit: vi.fn() });
    expect(container.textContent).toContain('itinerary screen');
  });

  it('intro shows three rounds, easy to hard', async () => {
    await render({ submit: vi.fn() });
    expect(container.querySelector('h1').textContent).toBe('Park City trivia');
    expect(buttons().map((b) => b.textContent)).toEqual(expect.arrayContaining(['Play round 1 · Easy', 'Play round 2 · Medium', 'Play round 3 · Hard']));
    expect(byText('Play round 1').className).toContain('tq-btn-primary');
  });

  it('marks nothing until the server answers, then the right answer, the fact and the source', async () => {
    let resolve;
    const submit = vi.fn(() => new Promise((r) => (resolve = r)));
    await render({ submit });
    await click(byText('Play round 1'));
    expect(container.querySelector('h1').textContent).toBe('Question 1?');
    expect(options()).toHaveLength(4);
    await click(options()[1]);
    expect(submit).toHaveBeenCalledWith({ cityId: 'park-city', roundId: 'round-1', qid: 'pc-1', choice: 1 });
    // Waiting: no right or wrong yet, every answer locked, the picked one says it's checking.
    expect(container.querySelector('.is-right, .is-wrong')).toBeNull();
    expect(options().every((b) => b.disabled)).toBe(true);
    expect(options()[1].textContent).toContain('Checking');
    await act(async () => resolve({ ok: true, correct: false, correctIndex: 2, choice: 1, fact: 'Fact 1.', source: { url: 'https://example.org/1', title: '' }, answered: 1, total: 10, score: 0, complete: false }));
    expect(options()[2].className).toContain('is-right');
    expect(options()[2].textContent).toContain('Right answer');
    expect(options()[1].className).toContain('is-wrong');
    expect(container.textContent).toContain("Not quite. It's Charlie.");
    expect(container.textContent).toContain('Fact 1.');
    expect(container.querySelector('.tq-source').getAttribute('href')).toBe('https://example.org/1');
    // A second tap does nothing.
    await click(options()[2]);
    expect(submit).toHaveBeenCalledTimes(1);
    await click(byText('Next'));
    expect(container.querySelector('h1').textContent).toBe('Question 2?');
  });

  it('after ten: the score, the streak line, and the day is closed on the server', async () => {
    let n = 0;
    const submit = vi.fn(async ({ choice }) => {
      n += 1;
      const complete = n === 10;
      return { ok: true, correct: choice === 0, correctIndex: 0, choice, fact: 'F.', source: null, answered: n, total: 10, score: Math.min(n, 7), complete, streakCounted: complete, guest: false };
    });
    const { closeSolo } = await render({ submit });
    await click(byText('Play round 1'));
    for (let i = 0; i < 10; i++) {
      await click(options()[0]);
      await click(byText(i === 9 ? 'See your score' : 'Next'));
    }
    expect(container.querySelector('h1').textContent).toBe('7 of 10');
    expect(container.textContent).toContain("That counts toward today's streak.");
    expect(closeSolo).toHaveBeenCalledTimes(1);
    expect(byText('Play round 2').className).toContain('tq-btn-primary');
  });

  it('says what went wrong in plain words when the server refuses', async () => {
    const submit = vi.fn(async () => {
      throw Object.assign(new Error('x'), { userMessage: "Couldn't reach Landmark Hunters. Check your connection and try again." });
    });
    await render({ submit });
    await click(byText('Play round 1'));
    await click(options()[0]);
    expect(container.querySelector('[role="alert"]').textContent).toContain("Couldn't reach Landmark Hunters");
    // Nothing was judged, so it can be tried again.
    expect(container.querySelector('.is-right, .is-wrong')).toBeNull();
    expect(options()[0].disabled).toBe(false);
  });
});
