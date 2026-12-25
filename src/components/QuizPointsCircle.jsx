import { useEffect, useMemo, useRef } from 'react';
import { prefersReducedMotion } from '../lib/fluidSpring';
import { springEasing, supportsLinearEasing } from '../lib/spring';
import { success } from '../lib/haptics';
import './QuizPointsCircle.css';

// The big points circle on a quiz's results screen (owner, 2026-12-25;
// docs/design-language.md, Motion: "Quiz points circle"). Used by the
// landmark quiz (LandmarkQuiz.jsx) and the city quiz (TriviaQuiz.jsx).
//
// points is what the SERVER paid for this run, never worked out here:
// - null: the save is still going. An empty hairline circle and "Saving
//   your score...", never a number.
// - 0: "0" plainly, no gold, no motion, and the caller's note saying why.
// - above 0: "+63" in the circle, a gold arc for that share of the 100 a
//   run can pay, and "Congratulations, you scored an extra 63 points
//   today." The circle springs from 0.9 to 1 as it fades in and the arc
//   draws once; everything is still by about 750 ms. One success haptic,
//   only here, once the server's points have landed. Reduce Motion: no
//   scale and no draw, the end state fades in over 150 ms.
//
// The number itself is hidden from VoiceOver; it hears "Plus 63 points."
// then the line, from the caller's aria-live region.

const SIZE = 176;
const STROKE = 6;
const R = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * R;
// A run pays at most 100 (TRIVIA_MAX_POINTS), so the arc is out of 100.
const ARC_OF = 100;
// Critically damped: no overshoot, settles in about 620 ms.
const CIRCLE_SPRING = { damping: 1, response: 0.45 };
const CIRCLE_MAX_MS = 700;

export default function QuizPointsCircle({ points, zeroNote = null, reduceMotion }) {
  const saving = typeof points !== 'number';
  const earned = !saving && points > 0;
  const calm = reduceMotion ?? prefersReducedMotion();

  // One buzz per paid run, after the server's answer (never while saving,
  // never for 0).
  const buzzedRef = useRef(null);
  useEffect(() => {
    if (!earned || buzzedRef.current === points) return;
    buzzedRef.current = points;
    success();
  }, [earned, points]);

  // The spring as a CSS linear() easing where the browser has it; else the
  // stylesheet's ease-out stands in.
  const springStyle = useMemo(() => {
    if (!earned || calm || !supportsLinearEasing()) return {};
    const { easing, ms } = springEasing(CIRCLE_SPRING);
    return { '--qpc-spring': easing, '--qpc-spring-ms': `${Math.min(ms, CIRCLE_MAX_MS)}ms` };
  }, [earned, calm]);

  const state = saving ? 'saving' : earned ? 'earned' : 'zero';
  const share = earned ? Math.min(points, ARC_OF) / ARC_OF : 0;

  // "1 point", "63 points": a city replay can pay a single point.
  const unit = points === 1 ? 'point' : 'points';
  let line;
  if (saving) line = 'Saving your score...';
  else if (earned) line = `Congratulations, you scored an extra ${points} ${unit} today.`;
  else line = zeroNote;

  return (
    <div className="qpc" data-state={state} data-calm={calm && earned ? '' : undefined} style={springStyle}>
      <div className="qpc-disc">
        <svg className="qpc-ring" viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" focusable="false">
          <circle className="qpc-track" cx={SIZE / 2} cy={SIZE / 2} r={R} />
          {earned && (
            <circle
              className="qpc-arc"
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={R}
              strokeDasharray={CIRCUMFERENCE}
              style={{ '--qpc-arc-from': `${CIRCUMFERENCE.toFixed(2)}px`, '--qpc-arc-to': `${(CIRCUMFERENCE * (1 - share)).toFixed(2)}px` }}
            />
          )}
        </svg>
        {!saving && (
          <span className="qpc-number" aria-hidden="true">
            {earned ? `+${points}` : '0'}
          </span>
        )}
        {!saving && <span className="qpc-sr">{earned ? `Plus ${points} ${unit}.` : '0 points.'}</span>}
      </div>
      {line && <p className="qpc-line lq-points-line">{line}</p>}
    </div>
  );
}
