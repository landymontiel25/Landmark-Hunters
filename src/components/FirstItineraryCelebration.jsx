import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MaprLine } from './NewUI';
import { prefersReducedMotion } from '../lib/fluidSpring';
import { useCloseOnNavigate } from '../lib/closeCheckInOverlays';
import { springEasing, supportsLinearEasing } from '../lib/spring';
import { shareLink } from '../lib/share';
import { referralLink } from '../lib/referrals';
import { FIRST_ITINERARY_COPY as COPY } from './firstItineraryCopy';
import '../screens/OfficialOnboardingFlow.css';
import './FirstItineraryCelebration.css';

// The first itinerary celebration (owner, 2026-12-16): right after "Start
// Your Visit" on the first trip planned in onboarding. A big moment by owner
// decision (docs/design-language.md, Motion: the owner exception for it):
// numbered trip pins and confetti burst out from the middle, the headline
// springs in, "+100 points" pops. CSS only, transform and opacity only, plays
// once. Never a gate: a tap anywhere jumps to the end state, and the buttons
// work from 400 ms (BUTTONS_SHOWN_MS; a tap before that only skips, so
// nothing invisible is ever hit). Everything ends by 1.15 s. Reduce Motion: the same end state
// fades in over 150 ms, nothing moves.
//
// Then Mapr's share push and "Share my trip" (the trip and the account's
// invite link, src/lib/share.js; a guest has no username yet, so it shares
// the app's link and Mapr says the share points start once they sign up),
// and "Not now" (or "Continue" once shared), which is onDone.
//
// The host decides whether it shows and does the paying (Onboarding.jsx);
// this only shows it. lab: the Test tab's run, which shares and pays
// nothing and says so.

// The burst: trip pins numbered like the itinerary's stops, gold dots and
// bars. Where each one lands (px from the middle), its turn and its delay.
const PIECES = [
  { kind: 'pin', n: 1, dx: -132, dy: -118, r: -14, d: 0 },
  { kind: 'pin', n: 2, dx: 138, dy: -96, r: 12, d: 30 },
  { kind: 'pin', n: 3, dx: -8, dy: -168, r: 4, d: 60 },
  { kind: 'pin', n: 4, dx: 150, dy: 72, r: 18, d: 90 },
  { kind: 'pin', n: 5, dx: -146, dy: 86, r: -20, d: 120 },
  { kind: 'dot', dx: -70, dy: -176, r: 0, d: 20 },
  { kind: 'dot', dx: 84, dy: -160, r: 0, d: 50 },
  { kind: 'dot', dx: 186, dy: -8, r: 0, d: 80 },
  { kind: 'dot', dx: -184, dy: -20, r: 0, d: 110 },
  { kind: 'dot', dx: 46, dy: 150, r: 0, d: 140 },
  { kind: 'bar', dx: -104, dy: 152, r: 120, d: 40 },
  { kind: 'bar', dx: 112, dy: 140, r: -140, d: 70 },
  { kind: 'bar', dx: -176, dy: -102, r: 200, d: 100 },
  { kind: 'bar', dx: 176, dy: -136, r: -160, d: 130 },
];

// The headline's spring: a little give (owner exception), settled well
// inside the animation's 1.6 s budget.
const HEADLINE_SPRING = { damping: 0.72, response: 0.5 };
const HEADLINE_MAX_MS = 900;
// The buttons fade up from 280 ms (FirstItineraryCelebration.css). A tap
// that lands before they're mostly visible only skips to the end state, so
// nobody hits "Not now" or "Share my trip" without seeing it.
export const BUTTONS_SHOWN_MS = 400;

export default function FirstItineraryCelebration({ guest = false, verifyEmail = false, username = null, city = null, lab = false, onDone, note = () => {}, reduceMotion }) {
  const calm = reduceMotion ?? prefersReducedMotion();
  // A toast's button going to another screen closes it (closeCheckInOverlays.js).
  useCloseOnNavigate(onDone);
  const [skipped, setSkipped] = useState(false);
  const [shared, setShared] = useState(false);
  const [copied, setCopied] = useState(false);
  const titleRef = useRef(null);
  const sharing = useRef(false);
  // Whether the buttons can be seen yet (calm: at once), and whether the
  // tap now under way started before they could.
  const shown = useRef(calm);
  const pressedHidden = useRef(null);
  useEffect(() => {
    if (shown.current) return undefined;
    const id = setTimeout(() => {
      shown.current = true;
    }, BUTTONS_SHOWN_MS);
    return () => clearTimeout(id);
  }, []);
  const skip = () => {
    setSkipped(true);
    shown.current = true;
  };
  // A button's tap: the first one while it's still hidden only skips.
  const guarded = (fn) => () => {
    const hidden = pressedHidden.current ?? !shown.current;
    pressedHidden.current = null;
    if (hidden) {
      skip();
      return;
    }
    fn();
  };

  // The spring as a CSS linear() easing where the browser has it; else the
  // stylesheet's cubic-bezier stands in.
  const springStyle = useMemo(() => {
    if (calm || !supportsLinearEasing()) return {};
    const { easing, ms } = springEasing(HEADLINE_SPRING);
    return { '--fic-spring': easing, '--fic-spring-ms': `${Math.min(ms, HEADLINE_MAX_MS)}ms` };
  }, [calm]);

  // VoiceOver lands on the headline.
  useEffect(() => {
    titleRef.current?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onDone?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  const share = async () => {
    if (sharing.current) return;
    if (lab) {
      note('Share my trip (lab: nothing shared)');
      setShared(true);
      return;
    }
    sharing.current = true;
    try {
      // A guest has no username: the app's own link, no referral.
      const out = await shareLink({ title: COPY.shareTitle, text: COPY.shareText(city), url: referralLink(guest ? null : username) });
      if (!out.cancelled && out.method !== 'none') setShared(true);
      if (out.method === 'clipboard' || out.method === 'select') setCopied(true);
    } finally {
      sharing.current = false;
    }
  };

  const node = (
    <div
      className="oof fic"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fic-title"
      data-calm={calm ? '' : undefined}
      data-skipped={skipped ? '' : undefined}
      data-testid="first-itinerary-celebration"
      style={springStyle}
      // A tap anywhere lands the animation on its end state.
      onPointerDown={() => {
        pressedHidden.current = !shown.current;
        skip();
      }}
      onClick={() => {
        // The tap is over (a button's own handler ran first).
        pressedHidden.current = null;
        skip();
      }}
    >
      {!calm && (
        <div className="fic-burst" aria-hidden="true">
          {PIECES.map((p, i) => (
            <span
              key={i}
              className={`fic-piece fic-${p.kind}`}
              style={{ '--dx': `${p.dx}px`, '--dy': `${p.dy}px`, '--r': `${p.r}deg`, '--d': `${p.d}ms` }}
            >
              {p.kind === 'pin' ? p.n : null}
            </span>
          ))}
        </div>
      )}
      <div className="fic-body">
        <h1 id="fic-title" ref={titleRef} tabIndex={-1} className="fic-title">
          {COPY.headline}
        </h1>
        <p className="fic-points">{COPY.points}</p>
        {guest && <p className="fic-note">{COPY.guestPoints}</p>}
        {!guest && verifyEmail && <p className="fic-note">{COPY.verifyEmailPoints}</p>}
        {lab && <p className="fic-note">{COPY.labNote}</p>}
        <div className="fic-after">
          <MaprLine>{guest ? COPY.maprShareGuest : COPY.maprShare}</MaprLine>
          <div className="fic-actions">
            <button type="button" className="oof-primary" onClick={guarded(share)}>
              {COPY.share}
            </button>
            <button type="button" className="oof-secondary" onClick={guarded(() => onDone?.())}>
              {shared ? COPY.continue : COPY.notNow}
            </button>
          </div>
          <p className="fic-status" role="status" aria-live="polite">
            {copied ? COPY.copied : ''}
          </p>
        </div>
      </div>
    </div>
  );
  if (typeof document === 'undefined') return node;
  return createPortal(node, document.body);
}
