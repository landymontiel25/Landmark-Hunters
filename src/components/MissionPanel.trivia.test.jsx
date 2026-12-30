// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('../lib/leaderboard', () => ({ addCheckinPhoto: vi.fn() }));
vi.mock('../lib/missionPhoto', () => ({ checkMissionPhoto: vi.fn(), takeMissionPhoto: vi.fn() }));
// QUIZZES_ON is off in the app (owner, 2026-12-29); these tests cover trivia
// missions switched on, and the last ones turn it off (flag.quizzesOn = false).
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
let server = null;
const submitMissionAnswer = vi.fn();
vi.mock('../lib/missions', async (orig) => ({ ...(await orig()), loadServerMission: async () => server, submitMissionAnswer: (...a) => submitMissionAnswer(...a) }));

const landmark = { id: 'x', name: 'Place', region: 'abacos', mission: { type: 'trivia', text: 'Answer.', question: 'Which?', options: ['A', 'B', 'C', 'D'] } };

async function render(lm = landmark) {
  localStorage.clear();
  const { default: MissionPanel } = await import('./MissionPanel.jsx');
  const el = document.createElement('div');
  document.body.appendChild(el);
  await act(async () => createRoot(el).render(<MissionPanel landmark={lm} checkedIn />));
  return el;
}
const opts = (el) => [...el.querySelectorAll('.mission-option')];

describe('trivia answer feedback (owner, 2026-11-23, 2026-11-25)', () => {
  it('the right answer turns green', async () => {
    server = null;
    submitMissionAnswer.mockResolvedValue({ correct: true, awarded: 10, answer: 2, picked: 2 });
    const el = await render();
    await act(async () => opts(el)[2].click());
    expect(opts(el).map((b) => b.className.includes('is-right'))).toEqual([false, false, true, false]);
    expect(el.querySelector('.is-wrong')).toBeNull();
  });
  it('a wrong answer turns red, and the right one shows in green once answered (owner, 2026-11-25)', async () => {
    server = null;
    submitMissionAnswer.mockResolvedValue({ correct: false, awarded: 0, picked: 3, answer: 1 });
    const el = await render();
    await act(async () => opts(el)[3].click());
    expect(opts(el)[3].className).toContain('is-wrong');
    expect(opts(el)[1].className).toContain('is-right');
    expect(el.textContent).toContain('Not this time. The answer: B. One answer per place.');
    expect(opts(el).every((b) => b.disabled)).toBe(true);
  });
  it('nothing shows before you answer', async () => {
    server = null;
    const el = await render();
    expect(el.querySelector('.is-right, .is-wrong')).toBeNull();
    expect(el.textContent).not.toMatch(/right answer/i);
  });
  it('an earlier wrong answer shows red with the right answer green, and asks nothing', async () => {
    submitMissionAnswer.mockClear();
    server = { kind: 'trivia', correct: false, picked: 0, answer: 3 };
    const el = await render();
    expect(submitMissionAnswer).not.toHaveBeenCalled();
    expect(opts(el)[0].className).toContain('is-wrong');
    expect(opts(el)[3].className).toContain('is-right');
  });
  it('an answer from before the right one was stored shows red only', async () => {
    server = { kind: 'trivia', correct: false, picked: 0, answer: null };
    const el = await render();
    expect(opts(el)[0].className).toContain('is-wrong');
    expect(el.querySelector('.is-right')).toBeNull();
    expect(el.textContent).toContain('Not this time. One answer per place.');
  });
  it("an answer that couldn't be checked has Try again, which sends the same answer", async () => {
    server = null;
    submitMissionAnswer.mockReset();
    submitMissionAnswer.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ correct: true, awarded: 10, answer: 1, picked: 1 });
    const el = await render();
    await act(async () => opts(el)[1].click());
    expect(el.textContent).toContain("Couldn't check your answer");
    const retry = [...el.querySelectorAll('button')].find((b) => /try again/i.test(b.textContent));
    await act(async () => retry.click());
    expect(submitMissionAnswer).toHaveBeenCalledTimes(2);
    expect(submitMissionAnswer.mock.calls[1][1]).toBe(1);
    expect(opts(el)[1].className).toContain('is-right');
  });
});

describe('trivia missions while QUIZZES_ON is off (owner, 2026-12-29)', () => {
  afterEach(() => {
    flag.quizzesOn = true;
  });
  it('a trivia mission shows nothing: no question, no answers, no Mission heading', async () => {
    flag.quizzesOn = false;
    server = null;
    const el = await render();
    expect(el.innerHTML).toBe('');
  });
  it('a photo mission still shows its Take mission photo button', async () => {
    flag.quizzesOn = false;
    server = null;
    const el = await render({ id: 'abaco-beach-resort', name: 'Resort', region: 'abacos', mission: { type: 'photo', text: 'Photograph the marina.' } });
    expect(el.textContent).toContain('Photograph the marina.');
    expect([...el.querySelectorAll('button')].some((b) => /Take mission photo/.test(b.textContent))).toBe(true);
  });
});
