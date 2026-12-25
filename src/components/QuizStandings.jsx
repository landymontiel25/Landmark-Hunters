import { Link } from 'react-router-dom';
import './QuizStandings.css';

// "Your standing" under a quiz's points (owner's dad, 2026-12-25: "below
// this picture I should have my standings compared to my friends or where I
// was before"). Every number is the server's (api/_lib/quizStandings.js),
// read after the run paid: nothing here is worked out or filled in. No
// standings (a guest, an error, a slow read) draws nothing at all.
//
//   standings: { period, scope: 'friends'|'overall', rank, rankBefore, total,
//                movement, pointsGained, points, above, below } or null
//   streak:    { points, quizDelta } when these standings were read again
//              after the streak day this quiz secured paid (city quiz):
//              pointsGained then counts everything since the quiz started
//   onLeave:   called before "Add friends" opens Profile's Friends screen
//              (the landmark quiz passes its onClose, since it sits over
//              the app).

const PERIOD_WORD = { weekly: 'week', monthly: 'month', yearly: 'year' };

const fmt = (n) => Number(n).toLocaleString('en-US');
const isCount = (n) => Number.isInteger(n) && n >= 0;

const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;

// "Up 2 places this quiz, +63 points." / "Down 1 place this quiz, ..." /
// "Same place, no new points." After the streak day paid: "Up 2 places,
// +42 points with today's streak." only when the quiz's points and the
// streak's add up to exactly what was gained; else "+N points since this
// quiz started", never crediting points it can't account for.
function movementLine(movement, pointsGained, streak) {
  let gained = pointsGained > 0 ? `+${plural(pointsGained, 'point', 'points')}` : 'no new points';
  const since = streak ? '' : ' this quiz';
  if (streak && pointsGained > 0) {
    gained += pointsGained === streak.quizDelta + streak.points ? " with today's streak" : ' since this quiz started';
  }
  if (movement > 0) return `Up ${plural(movement, 'place', 'places')}${since}, ${gained}.`;
  if (movement < 0) return `Down ${plural(-movement, 'place', 'places')}${since}, ${gained}.`;
  return `Same place, ${gained}.`;
}

const usableStreak = (st) => (st && isCount(st.points) && st.points > 0 && isCount(st.quizDelta) ? st : null);

// The server's object, if it has what this draws; else null.
function usable(s) {
  if (!s || typeof s !== 'object') return null;
  if (s.scope !== 'friends' && s.scope !== 'overall') return null;
  if (!isCount(s.rank) || s.rank < 1 || !isCount(s.total) || !isCount(s.points)) return null;
  if (!Number.isInteger(s.movement) || !isCount(s.pointsGained)) return null;
  return s;
}

const neighbor = (r) => (r && typeof r.name === 'string' && isCount(r.rank) && isCount(r.points) ? r : null);

// points is left off your own row: the Total points line above also counts
// the streak day a quiz closes right after it, so a second number for you
// here could disagree with it on screen.
function Row({ rank, name, points = null, you = false }) {
  return (
    <li className={`qs-row${you ? ' is-you' : ''}`} aria-current={you ? 'true' : undefined}>
      <span className="qs-rank">#{fmt(rank)}</span>
      <span className="qs-name">{name}</span>
      {points != null && <span className="qs-points">{plural(points, 'pt', 'pts')}</span>}
    </li>
  );
}

export default function QuizStandings({ standings, streak = null, onLeave }) {
  const s = usable(standings);
  if (!s) return null;
  const when = `this ${PERIOD_WORD[s.period] || 'week'}`;
  const move = movementLine(s.movement, s.pointsGained, usableStreak(streak));

  if (s.scope === 'friends') {
    const above = neighbor(s.above);
    const below = neighbor(s.below);
    return (
      <section className="qs" aria-labelledby="qs-title">
        <h2 id="qs-title" className="qs-label">
          Your standing
        </h2>
        <p className="qs-sub">Among friends {when}</p>
        <ol className="qs-rows">
          {above && <Row {...above} />}
          <Row rank={s.rank} name="You" you />
          {below && <Row {...below} />}
        </ol>
        <p className="qs-move">{move}</p>
      </section>
    );
  }

  return (
    <section className="qs" aria-labelledby="qs-title">
      <h2 id="qs-title" className="qs-label">
        Your standing
      </h2>
      <p className="qs-overall">
        You're #{fmt(s.rank)} of {fmt(s.total)} {when}
      </p>
      <p className="qs-move">{move}</p>
      <Link to="/profile?view=friends" className="qs-add" onClick={() => onLeave?.()}>
        Add friends
      </Link>
    </section>
  );
}
