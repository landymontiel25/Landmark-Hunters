// @vitest-environment jsdom
// "Your standing" on a quiz's results: only the server's numbers, and
// nothing at all when there are none.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import QuizStandings from './QuizStandings';

const FRIENDS = {
  period: 'weekly',
  scope: 'friends',
  rank: 2,
  rankBefore: 4,
  total: 5,
  movement: 2,
  pointsGained: 63,
  points: 1240,
  pointsBefore: 1177,
  above: { name: 'ann', points: 1500, rank: 1 },
  below: { name: 'bob', points: 1200, rank: 3 },
};
const OVERALL = { ...FRIENDS, scope: 'overall', rank: 142, rankBefore: 150, total: 1380, movement: 8, above: null, below: null };

let root;
let container;
function Where() {
  const loc = useLocation();
  return <p data-testid="where">{loc.pathname + loc.search}</p>;
}
function render(el) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root.render(
      <MemoryRouter initialEntries={['/quiz']}>
        <Routes>
          <Route path="/quiz" element={el} />
          <Route path="/profile" element={<Where />} />
        </Routes>
      </MemoryRouter>
    )
  );
}
const rows = () => [...container.querySelectorAll('.qs-row')];

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

describe('QuizStandings among friends', () => {
  it('shows the label, the period, you between your neighbors, and how you moved', () => {
    render(<QuizStandings standings={FRIENDS} />);
    expect(container.querySelector('.qs-label').textContent).toBe('Your standing');
    expect(container.querySelector('.qs-sub').textContent).toBe('Among friends this week');
    expect(rows().map((r) => r.textContent)).toEqual(['#1ann1,500 pts', '#2You1,240 pts', '#3bob1,200 pts']);
    expect(rows()[1].classList.contains('is-you')).toBe(true);
    // Your own row shows your real total points, like the friends rows.
    expect(rows()[1].querySelector('.qs-points').textContent).toBe('1,240 pts');
    expect(rows()[1].getAttribute('aria-current')).toBe('true');
    expect(container.querySelector('.qs-move').textContent).toBe('Up 2 places this quiz, +63 points.');
    expect(container.querySelector('.qs-add')).toBeNull();
  });

  it('at the top there is no row above; the period word follows the response', () => {
    render(<QuizStandings standings={{ ...FRIENDS, period: 'monthly', rank: 1, above: null }} />);
    expect(container.querySelector('.qs-sub').textContent).toBe('Among friends this month');
    expect(rows().map((r) => r.textContent)).toEqual(['#1You1,240 pts', '#3bob1,200 pts']);
  });
});

describe('QuizStandings overall', () => {
  it('says where you are of everyone, and Add friends closes the quiz and opens Friends', () => {
    const onLeave = vi.fn();
    render(<QuizStandings standings={OVERALL} onLeave={onLeave} />);
    expect(container.querySelector('.qs-overall').textContent).toBe("You're #142 of 1,380 this week");
    expect(container.querySelector('.qs-move').textContent).toBe('Up 8 places this quiz, +63 points.');
    expect(rows()).toHaveLength(0);
    const add = container.querySelector('a.qs-add');
    expect(add.textContent).toBe('Add friends');
    act(() => add.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-testid="where"]').textContent).toBe('/profile?view=friends');
  });
});

describe('QuizStandings with nothing to show', () => {
  it('null, or a reply missing what it needs, draws nothing', () => {
    for (const s of [null, undefined, {}, { ...FRIENDS, scope: 'region' }, { ...FRIENDS, rank: 0 }, { ...FRIENDS, rank: 'two' }, { ...FRIENDS, movement: undefined }]) {
      render(<QuizStandings standings={s} />);
      expect(container.innerHTML).toBe('');
      act(() => root.unmount());
      container.remove();
    }
    root = null;
  });
});

describe('the movement line', () => {
  it('up, down and same, with plain counts', () => {
    const line = (movement, pointsGained) => {
      render(<QuizStandings standings={{ ...FRIENDS, movement, pointsGained }} />);
      const text = container.querySelector('.qs-move').textContent;
      act(() => root.unmount());
      container.remove();
      root = null;
      return text;
    };
    expect(line(1, 1)).toBe('Up 1 place this quiz, +1 point.');
    expect(line(-1, 10)).toBe('Down 1 place this quiz, +10 points.');
    expect(line(-3, 0)).toBe('Down 3 places this quiz, no new points.');
    expect(line(0, 0)).toBe('Same place, no new points.');
    expect(line(0, 1200)).toBe('Same place, +1,200 points.');
  });
});

describe('after the streak day paid (streak prop)', () => {
  const lineWith = (standings, streak) => {
    render(<QuizStandings standings={standings} streak={streak} />);
    return container.querySelector('.qs-move').textContent;
  };
  it("credits today's streak only when quiz + streak points equal what was gained", () => {
    expect(lineWith({ ...FRIENDS, movement: 2, pointsGained: 42 }, { points: 20, quizDelta: 22 })).toBe("Up 2 places, +42 points with today's streak.");
  });
  it('otherwise says since this quiz started', () => {
    expect(lineWith({ ...FRIENDS, movement: 0, pointsGained: 50 }, { points: 20, quizDelta: 22 })).toBe('Same place, +50 points since this quiz started.');
  });
  it('a streak prop with no points is ignored', () => {
    expect(lineWith({ ...FRIENDS, movement: 1, pointsGained: 22 }, { points: 0, quizDelta: 22 })).toBe('Up 1 place this quiz, +22 points.');
  });
});
