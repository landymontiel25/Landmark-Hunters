// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

// The city quiz screen (item 21; slots, owner 2026-12-25): a picker of
// "Quiz 1" ... "Quiz n" (questions / 10), each completed with its best or
// new; the landmark quiz's layout (logo, photo on every question, green and
// red); nothing is right or wrong until the server answers; Next only after
// an answer, exactly one on, never by itself; the end screen shows the
// server's points and the total. On for everyone (CITY_TRIVIA_ON, owner
// 2026-12-25); the admin only when the switch is off.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ADMIN = { uid: 'a', email: 'landymontiel25@gmail.com' };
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
afterEach(() => {
  vi.useRealTimers();
  act(() => root?.unmount());
  container?.remove();
  root = container = null;
  document.body.innerHTML = '';
  vi.doUnmock('../lib/featureFlags');
  vi.resetModules();
  vi.clearAllMocks();
});

// QUIZZES_ON is off in the app (owner, 2026-12-29); these tests cover quizzes
// switched on. flags({ ... }) sets more switches on top.
const flags = (extra = {}) => vi.doMock('../lib/featureFlags', async (orig) => ({ ...(await orig()), QUIZZES_ON: true, ...extra }));
beforeEach(() => flags());

async function render({ user = ADMIN, isGuest = false, questions = bank(30), progress = {}, submit = vi.fn(), total = 1234, path = '/trivia/park-city', closeSoloResult = { ok: true }, refresh = vi.fn(async () => null) } = {}) {
  // Your own leaderboard entry, live (useMyPoints): the same number the header chip shows.
  const subscribeEntry = vi.fn((period, uid, onData) => {
    onData(total == null ? null : { points: total });
    return () => {};
  });
  const closeSolo = vi.fn(async () => closeSoloResult);
  const startRound = vi.fn(async (_c, set) => ({ ok: true, roundId: `round-${set}`, set, qids: questions.slice((set - 1) * 10, set * 10).map((q) => q.id) }));
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user, isGuest, loading: false }) }));
  vi.doMock('../lib/triviaQuestions', async (orig) => ({
    ...(await orig()),
    loadCityTrivia: async (cityId) => ({ cityId, cityName: 'Park City', questions, rounds: Math.floor(questions.length / 10) }),
  }));
  vi.doMock('../lib/triviaApi', () => ({ startTriviaRound: startRound, submitTriviaAnswer: submit, refreshTriviaStandings: refresh, fetchTriviaProgress: vi.fn(async () => progress) }));
  vi.doMock('../lib/soloStreaks', () => ({ closeSoloToday: closeSolo }));
  vi.doMock('../lib/leaderboard', () => ({ subscribeMyLeaderboardEntry: subscribeEntry }));
  vi.doMock('../lib/haptics', () => ({ success: () => {} }));
  vi.doMock('../data/regions', async (orig) => ({ ...(await orig()), getLandmark: (_r, id) => ({ id, name: `Place ${id}`, images: [] }) }));
  vi.doMock('../components/LandmarkThumb', () => ({ default: ({ landmark }) => <span className="thumb-stub" data-id={landmark.id} /> }));
  const { default: TriviaQuiz } = await import('./TriviaQuiz.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/trivia/:cityId" element={<TriviaQuiz />} />
          <Route path="/itinerary" element={<p>itinerary screen</p>} />
          <Route path="/" element={<p>home screen</p>} />
        </Routes>
      </MemoryRouter>
    );
  });
  return { closeSolo, subscribeEntry, startRound, refresh };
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
const slotRows = () => [...document.body.querySelectorAll('.tq-slot')];
// A server that says index 0 is always right, and completes on the tenth.
const serverOf = ({ guest = false, delta = 25, best = 25, standings } = {}) => {
  let n = 0;
  return vi.fn(async ({ choice }) => {
    n += 1;
    const complete = n === 10;
    return { ok: true, correct: choice === 0, correctIndex: 0, choice, fact: 'F.', source: null, answered: n, total: 10, score: Math.min(n, 7), points: n * 2, complete, streakCounted: complete, guest, ...(complete ? { delta, best, ...(standings !== undefined ? { standings } : {}) } : {}) };
  });
};

describe('TriviaQuiz', () => {
  it('/trivia/:cityId goes home while QUIZZES_ON is off, the admin included (owner, 2026-12-29)', async () => {
    flags({ QUIZZES_ON: false });
    await render({ user: ADMIN });
    expect(document.body.textContent).toContain('home screen');
    expect(document.body.querySelector('.lq')).toBeNull();
  });

  it('sends everyone but the admin back to Itinerary while the switch is off', async () => {
    // The switch is on (owner, 2026-12-25); turn it off here to test the gate.
    flags({ CITY_TRIVIA_ON: false });
    await render({ user: { uid: 'x', email: 'someone@example.com' } });
    expect(document.body.textContent).toContain('itinerary screen');
  });

  it('with the switch on, anyone gets the quiz', async () => {
    await render({ user: { uid: 'x', email: 'someone@example.com' } });
    expect(document.body.textContent).not.toContain('itinerary screen');
    expect(heading()).toBe('Park City quiz');
  });

  it('the picker lists one slot per 10 questions, completed with its best or new, and no difficulty anywhere', async () => {
    await render({ progress: { 2: { best: 85, completions: 2 } } });
    expect(heading()).toBe('Park City quiz');
    expect(slotRows().map((b) => b.querySelector('.tq-slot-name').textContent)).toEqual(['Quiz 1', 'Quiz 2', 'Quiz 3']);
    expect(slotRows()[0].textContent).toContain('New');
    expect(slotRows()[1].className).toContain('is-done');
    expect(slotRows()[1].textContent).toContain('Completed · best 85 of 100');
    expect(slotRows()[2].textContent).toContain('New');
    expect(document.body.textContent).not.toMatch(/Easy|Medium|Hard|\u2014/);
    // The logo sits on the picker too.
    expect(document.body.querySelector('.lq-head .lq-logo img').getAttribute('src')).toBe('/brand/landmark-hunters-logo.png');
    expect(byText('Play Quiz 1').className).toContain('lq-btn-primary');
  });

  it('never shows an empty slot: 20 questions are two quizzes, 100 are ten', async () => {
    await render({ questions: bank(20) });
    expect(slotRows()).toHaveLength(2);
    act(() => root.unmount());
    container.remove();
    vi.resetModules();
    await render({ questions: bank(100) });
    expect(slotRows()).toHaveLength(10);
    expect(slotRows()[9].textContent).toContain('Quiz 10');
  });

  it('any slot can be picked: Quiz 3 starts round 3', async () => {
    const { startRound } = await render({ submit: serverOf() });
    await click(slotRows()[2]);
    expect(startRound).toHaveBeenCalledWith('park-city', 3);
    expect(heading()).toBe('Question 21?');
    expect(document.body.textContent).toContain('Park City · Quiz 3');
  });

  it('?slot=2 opens Quiz 2 directly', async () => {
    const { startRound } = await render({ path: '/trivia/park-city?slot=2', submit: serverOf() });
    expect(startRound).toHaveBeenCalledWith('park-city', 2);
    expect(heading()).toBe('Question 11?');
  });

  it('the logo and the question landmark photo sit on top of every question', async () => {
    await render({ submit: serverOf() });
    await click(byText('Play Quiz 1'));
    for (let i = 0; i < 3; i++) {
      expect(document.body.querySelector('.lq-head .lq-logo img.lq-logo-light').getAttribute('src')).toBe('/brand/landmark-hunters-logo.png');
      expect(document.body.querySelector('.lq-head .lq-logo img.lq-logo-dark').getAttribute('src')).toBe('/brand/landmark-hunters-logo-dark.png');
      const photo = document.body.querySelector('.lq-question .lq-photo .thumb-stub');
      expect(photo.dataset.id).toBe(`lm-${(i % 3) + 1}`);
      // The photo comes before the question.
      expect(photo.compareDocumentPosition(document.body.querySelector('.lq-prompt')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      await click(options()[0]);
      await click(byText('Next'));
    }
  });

  it('marks nothing until the server answers, then green for right, red for a wrong pick, the fact and the source', async () => {
    let resolve;
    const submit = vi.fn(() => new Promise((r) => (resolve = r)));
    await render({ submit });
    await click(byText('Play Quiz 1'));
    expect(heading()).toBe('Question 1?');
    expect(options()).toHaveLength(4);
    // No Next before an answer.
    expect(byText('Next')).toBeUndefined();
    await click(options()[1]);
    expect(submit).toHaveBeenCalledWith({ cityId: 'park-city', roundId: 'round-1', qid: 'pc-1', choice: 1, period: 'weekly' });
    expect(document.body.querySelector('.is-right, .is-wrong')).toBeNull();
    expect(options().every((b) => b.disabled)).toBe(true);
    expect(options()[1].textContent).toContain('Checking');
    expect(byText('Next')).toBeUndefined();
    await act(async () => resolve({ ok: true, correct: false, correctIndex: 2, choice: 1, fact: 'Fact 1.', source: { url: 'https://example.org/1', title: '' }, answered: 1, total: 10, score: 0, points: 0, complete: false }));
    expect(options()[1].className).toContain('is-wrong');
    expect(options()[2].className).toContain('is-answer');
    expect(document.body.textContent).toContain('Not quite. The answer is: Charlie');
    expect(document.body.textContent).toContain('Fact 1.');
    expect(document.body.querySelector('.tq-source').getAttribute('href')).toBe('https://example.org/1');
    await click(options()[2]);
    expect(submit).toHaveBeenCalledTimes(1);
    await click(byText('Next'));
    expect(heading()).toBe('Question 2?');
  });

  it('a right answer turns green', async () => {
    await render({ submit: serverOf() });
    await click(byText('Play Quiz 1'));
    expect(document.body.querySelector('.lq-head').textContent).toContain('0 pts');
    await click(options()[0]);
    expect(document.body.querySelector('.lq-head').textContent).toContain('2 pts');
    expect(options()[0].className).toContain('is-right');
    expect(document.body.querySelector('.is-wrong')).toBeNull();
  });

  it('never moves on by itself, and Next advances exactly one even when tapped twice', async () => {
    await render({ submit: serverOf() });
    await click(byText('Play Quiz 1'));
    vi.useFakeTimers();
    await click(options()[0]);
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(heading()).toBe('Question 1?');
    const next = byText('Next');
    await act(async () => {
      next.click();
      next.click();
    });
    expect(heading()).toBe('Question 2?');
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(heading()).toBe('Question 2?');
    expect(byText('Next')).toBeUndefined();
  });

  it('after ten: the score, the points circle from the server, Total points (the live entry), the streak, and the next new quiz', async () => {
    const { closeSolo, subscribeEntry } = await render({ submit: serverOf({ delta: 25 }), total: 1234, progress: { 2: { best: 40, completions: 1 } } });
    await click(byText('Play Quiz 1'));
    for (let i = 0; i < 10; i++) {
      await click(options()[0]);
      await click(byText(i === 9 ? 'See results' : 'Next'));
    }
    expect(heading()).toBe('You scored 20 of 100');
    expect(document.body.textContent).toContain('7 of 10 right.');
    // The server's delta in the big circle, then the live total.
    expect(document.body.querySelector('.qpc').dataset.state).toBe('earned');
    expect(document.body.querySelector('.qpc-number').textContent).toBe('+25');
    expect(document.body.textContent).toContain('Congratulations, you scored an extra 25 points today.');
    const stats = [...document.body.querySelectorAll('.lq-stat')].map((s) => s.textContent);
    expect(stats).toEqual(['Total points this week1,234']);
    expect(subscribeEntry).toHaveBeenCalledWith('weekly', 'a', expect.any(Function), expect.any(Function));
    expect(document.body.textContent).toContain("That counts toward today's streak.");
    expect(closeSolo).toHaveBeenCalledTimes(1);
    // Quiz 2 is done, so the next new one is Quiz 3.
    expect(byText('Play Quiz 3').className).toContain('lq-btn-primary');
    // Back on the picker, Quiz 1 now shows as completed with its best.
    await click(byText('All quizzes'));
    expect(slotRows()[0].textContent).toContain('Completed · best 25 of 100');
  });

  // The completing answer's standings (quizStandings.js), right under the points.
  it('after ten: your standing overall from the server, with Add friends', async () => {
    const standings = { period: 'weekly', scope: 'overall', rank: 142, rankBefore: 150, total: 1380, movement: 8, pointsGained: 25, points: 1234, pointsBefore: 1209, above: null, below: null };
    await render({ submit: serverOf({ delta: 25, standings }), total: 1234 });
    await click(byText('Play Quiz 1'));
    for (let i = 0; i < 10; i++) {
      await click(options()[0]);
      await click(byText(i === 9 ? 'See results' : 'Next'));
    }
    expect(document.body.querySelector('.lq-result').nextElementSibling.classList.contains('qs')).toBe(true);
    expect(document.body.querySelector('.qs-overall').textContent).toBe("You're #142 of 1,380 this week");
    expect(document.body.textContent).toContain('Up 8 places this quiz, +25 points.');
    expect(document.body.querySelector('a.qs-add').getAttribute('href')).toBe('/profile?view=friends');
  });

  // The streak day the quiz secured pays right after it (the recorded live
  // run, 2026-12-25): the standings are read again so they match the total.
  describe('after the streak day pays', () => {
    const FIRST = { period: 'weekly', scope: 'friends', rank: 3, rankBefore: 4, total: 4, movement: 1, pointsGained: 22, points: 62, pointsBefore: 40, above: { name: 'friend_ben', points: 80, rank: 2 }, below: { name: 'friend_cy', points: 60, rank: 4 } };
    const AFTER = { ...FIRST, rank: 2, movement: 2, pointsGained: 42, points: 82, above: { name: 'friend_ana', points: 150, rank: 1 }, below: { name: 'friend_ben', points: 80, rank: 3 } };
    const PAID = { ok: true, closed: true, dayId: '2026-11-25', count: 3, best: 3, pointsAwarded: 20, milestoneAwarded: null };
    const finish = async () => {
      await click(byText('Play Quiz 1'));
      for (let i = 0; i < 10; i++) {
        await click(options()[0]);
        await click(byText(i === 9 ? 'See results' : 'Next'));
      }
    };
    const rowsText = () => [...document.body.querySelectorAll('.qs-row')].map((r) => r.textContent);

    it('swaps in the server\'s recount, crediting the streak only when the numbers add up', async () => {
      const { refresh } = await render({ submit: serverOf({ delta: 22, standings: FIRST }), closeSoloResult: PAID, refresh: vi.fn(async () => AFTER), total: 82 });
      await finish();
      expect(refresh).toHaveBeenCalledWith('round-1');
      expect(rowsText()).toEqual(['#1friend_ana150 pts', '#2You82 pts', '#3friend_ben80 pts']);
      expect(document.body.textContent).toContain("Up 2 places, +42 points with today's streak.");
    });

    it('points it can\'t add up are just "since this quiz started"', async () => {
      await render({ submit: serverOf({ delta: 22, standings: FIRST }), closeSoloResult: PAID, refresh: vi.fn(async () => ({ ...AFTER, pointsGained: 52, points: 92 })), total: 92 });
      await finish();
      expect(document.body.querySelector('.qs-move').textContent).toBe('Up 2 places, +52 points since this quiz started.');
    });

    it('a failed recount hides the standings instead of showing stale ones', async () => {
      await render({ submit: serverOf({ delta: 22, standings: FIRST }), closeSoloResult: PAID, refresh: vi.fn(async () => { throw new Error('down'); }), total: 82 });
      await finish();
      expect(document.body.querySelector('.qs')).toBeNull();
    });

    it('nothing shows while the streak day call is out, then the recount', async () => {
      let pay;
      const { closeSolo } = await render({ submit: serverOf({ delta: 22, standings: FIRST }), refresh: vi.fn(async () => AFTER), total: 82 });
      closeSolo.mockImplementation(() => new Promise((r) => (pay = r)));
      await finish();
      expect(closeSolo).toHaveBeenCalledTimes(1);
      expect(document.body.querySelector('.lq-score')).toBeTruthy();
      expect(document.body.querySelector('.qs')).toBeNull();
      await act(async () => pay(PAID));
      expect(rowsText()).toEqual(['#1friend_ana150 pts', '#2You82 pts', '#3friend_ben80 pts']);
    });

    it('a failed streak day call shows no standings', async () => {
      const { closeSolo } = await render({ submit: serverOf({ delta: 22, standings: FIRST }), total: 82 });
      closeSolo.mockImplementation(async () => {
        throw new Error('offline');
      });
      await finish();
      expect(document.body.querySelector('.qs')).toBeNull();
    });

    it('no recount when the streak day paid nothing (already closed today)', async () => {
      const { refresh } = await render({ submit: serverOf({ delta: 22, standings: FIRST }), closeSoloResult: { ok: true, closed: true, already: true, count: 3, best: 3 }, total: 62 });
      await finish();
      expect(refresh).not.toHaveBeenCalled();
      expect(rowsText()).toEqual(['#2friend_ben80 pts', '#3You62 pts', '#4friend_cy60 pts']);
      expect(document.body.textContent).toContain('Up 1 place this quiz, +22 points.');
    });
  });

  it('no new points: the circle says 0 plainly, with the best on this quiz and no congratulations', async () => {
    await render({ submit: serverOf({ delta: 0, best: 60 }), total: 500 });
    await click(byText('Play Quiz 1'));
    for (let i = 0; i < 10; i++) {
      await click(options()[0]);
      await click(byText(i === 9 ? 'See results' : 'Next'));
    }
    expect(document.body.querySelector('.qpc').dataset.state).toBe('zero');
    expect(document.body.querySelector('.qpc-number').textContent).toBe('0');
    expect(document.body.querySelector('.qpc-arc')).toBeNull();
    expect(document.body.textContent).toContain('No new points. Your best on this quiz is 60.');
    expect(document.body.textContent).not.toContain('Congratulations');
  });

  it('a guest is told to sign in to earn points', async () => {
    await render({ user: { ...ADMIN, isAnonymous: true }, isGuest: true, submit: serverOf({ guest: true, delta: 0, best: 20 }) });
    expect(document.body.textContent).toContain('Sign in to earn points.');
    await click(byText('Play Quiz 1'));
    for (let i = 0; i < 10; i++) {
      // No running points for a guest, before or after an answer.
      expect(document.body.querySelector('.lq-head').textContent).not.toContain('pts');
      await click(options()[0]);
      expect(document.body.querySelector('.lq-head').textContent).not.toContain('pts');
      await click(byText(i === 9 ? 'See results' : 'Next'));
    }
    expect(document.body.textContent).toContain('Sign in to earn points');
    expect(document.body.querySelector('.lq-stat')).toBeNull();
    expect(document.body.querySelector('.qs')).toBeNull();
    expect(document.body.querySelector('.qpc')).toBeNull();
  });

  it('says what went wrong in plain words when the server refuses', async () => {
    const submit = vi.fn(async () => {
      throw Object.assign(new Error('x'), { userMessage: "Couldn't reach Landmark Hunters. Check your connection and try again." });
    });
    await render({ submit });
    await click(byText('Play Quiz 1'));
    await click(options()[0]);
    expect(document.body.querySelector('[role="alert"]').textContent).toContain("Couldn't reach Landmark Hunters");
    expect(document.body.querySelector('.is-right, .is-wrong')).toBeNull();
    expect(options()[0].disabled).toBe(false);
  });
  // The app header's Sign in chip showed over the quiz but taps never reached
  // it: the .lq page was drawn inside <main className="app-main">, trapped in
  // main's stacking context under the sticky header. The quiz has its own
  // header, so it renders onto body (like LandmarkQuiz) and the app chrome
  // steps aside while it is open.
  it('draws onto body, over the app, and hides the app header with its Sign in chip', async () => {
    await render({ user: null, isGuest: false });
    const page = document.body.querySelector('.lq.tq');
    expect(page.parentElement).toBe(document.body);
    expect(container.contains(page)).toBe(false);
    expect(document.body.classList.contains('trivia-open')).toBe(true);
    const css = readFileSync('src/screens/TriviaQuiz.css', 'utf8');
    expect(css).toMatch(/body\.trivia-open \.app-header,\s*body\.trivia-open \.bottom-nav,\s*body\.trivia-open \.where-am-i-row \{\s*display: none !important;\s*\}/);
    const lqCss = readFileSync('src/components/LandmarkQuiz.css', 'utf8');
    expect(lqCss).toMatch(/\.lq \{\s*position: fixed;\s*inset: 0;\s*z-index: 10050;/);
    // The quiz's own close still works, and leaving gives the header back.
    await click(document.body.querySelector('.lq-close'));
    expect(document.body.textContent).toContain('itinerary screen');
    expect(document.body.classList.contains('trivia-open')).toBe(false);
  });

  const SECURITY = "We couldn't confirm this device is safe to play right now. Try again in a minute, or reload the app.";
  const securityError = () => Object.assign(new Error(SECURITY), { userMessage: SECURITY, status: 401, code: 'app-check-failed' });

  it('a failed security check on start says so, not "Sign in", and Try again starts that quiz', async () => {
    const { startRound } = await render();
    const ok = startRound.getMockImplementation();
    startRound.mockImplementationOnce(async () => {
      throw securityError();
    });
    await click(byText('Play Quiz 1'));
    expect(document.body.querySelector('[role="alert"]').textContent).toBe(SECURITY);
    expect(document.body.textContent).not.toContain('Sign in to play');
    startRound.mockImplementation(ok);
    await click(byText('Try again'));
    expect(startRound).toHaveBeenLastCalledWith('park-city', 1);
    expect(document.body.textContent).toContain('Question 1 of 10');
  });

  it('a failed security check on an answer offers Try again, which sends the same answer', async () => {
    const good = serverOf();
    let first = true;
    const submit = vi.fn(async (a) => {
      if (first) {
        first = false;
        throw securityError();
      }
      return good(a);
    });
    await render({ submit });
    await click(byText('Play Quiz 1'));
    await click(options()[2]);
    expect(document.body.querySelector('[role="alert"]').textContent).toBe(SECURITY);
    await click(byText('Try again'));
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit.mock.calls[1][0].choice).toBe(2);
    expect(document.body.textContent).toContain('Not quite.');
    expect(byText('Try again')).toBeUndefined();
  });

  it('other errors get no Try again button', async () => {
    const submit = vi.fn(async () => {
      throw Object.assign(new Error('x'), { userMessage: 'Already answered.', status: 409, reason: 'already' });
    });
    await render({ submit });
    await click(byText('Play Quiz 1'));
    await click(options()[0]);
    expect(byText('Try again')).toBeUndefined();
  });
});
