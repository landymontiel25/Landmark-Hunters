import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { prefersReducedMotion } from '../lib/fluidSpring';
import { useCloseOnNavigate } from '../lib/closeCheckInOverlays';
import { springEasing, supportsLinearEasing } from '../lib/spring';
import { shareImage } from '../lib/shareStories';
import { shareLink } from '../lib/share';
import { appDownloadUrl } from '../lib/appLinks';
import { ACHIEVEMENT_COPY as COPY, celebrationHeadline, celebrationSub, pointsLabel, totalLabel } from '../lib/achievementCopy';
import '../screens/OfficialOnboardingFlow.css';
import './AchievementCelebration.css';

// The achievement celebration (item 20, owner 2026-12-18): after a check-in
// (once CheckInBlast is done) and after a new itinerary. "Congratulations",
// the headline, "+N points" when the server paid, "Total: X points" from
// the server (a line saying it is adding up while it reads), the share card
// made at once (achievementCard.js) as a preview, Share and Not now.
// Nothing is ever shared on its own: the phone's share sheet opens only on
// a tap on Share, with the PNG attached (shareStories.js shareImage), the
// share text and the link. No image (it failed): Share sends the text and
// link (share.js shareLink).
//
// A check-in's buttons (owner, 2026-12-31, A15): Share (gold), Done (white,
// always, closing back to the check-in panel), then "Download the App"
// under Done, a text link to the App Store or, until the app is live, our
// download page (appLinks.js). An itinerary's keep Share and Not now (Done
// after a share). Nothing is added to the share picture.
//
// Motion, the rare-moment kind (design-language.md, Motion): for an
// itinerary gold dots and bars burst from the middle (CheckInBlast already
// played for a check-in), the headline springs in, the points pop and the
// preview rises. CSS keyframes, transform and opacity only, plays once,
// still by 1.1 s. A tap anywhere lands it; a tap on a button before 400 ms
// only lands it, so nothing unseen is hit. Reduce Motion: no burst, the end
// state fades in over 150 ms.
//
//   kind: 'checkin' | 'solo' | 'group'
//   place, city: for the words
//   points: what the server paid (null: not known), total: the server's
//     total (undefined: still reading, null: none)
//   getImage(): Promise<Blob>, made on open and again when imageKey changes
//   share: { title, text, url? } (url may be a function returning a Promise)

const PIECES = [
  { kind: 'dot', dx: -140, dy: -120, r: 0, d: 0 },
  { kind: 'dot', dx: 130, dy: -104, r: 0, d: 30 },
  { kind: 'dot', dx: -10, dy: -176, r: 0, d: 60 },
  { kind: 'dot', dx: 170, dy: 40, r: 0, d: 90 },
  { kind: 'dot', dx: -176, dy: 52, r: 0, d: 120 },
  { kind: 'bar', dx: -96, dy: -168, r: 120, d: 20 },
  { kind: 'bar', dx: 92, dy: -170, r: -140, d: 50 },
  { kind: 'bar', dx: 186, dy: -40, r: 200, d: 80 },
  { kind: 'bar', dx: -190, dy: -30, r: -160, d: 110 },
  { kind: 'bar', dx: 40, dy: 120, r: 60, d: 140 },
];

const HEADLINE_SPRING = { damping: 0.72, response: 0.5 };
const HEADLINE_MAX_MS = 900;
export const BUTTONS_SHOWN_MS = 400;

export default function AchievementCelebration({ kind = 'checkin', place = null, city = null, points = null, total, getImage, imageKey = 0, share = {}, onClose, reduceMotion }) {
  const calm = reduceMotion ?? prefersReducedMotion();
  // A toast's button going to another screen closes it (closeCheckInOverlays.js).
  useCloseOnNavigate(onClose);
  const [skipped, setSkipped] = useState(false);
  const [blob, setBlob] = useState(null);
  const [preview, setPreview] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shared, setShared] = useState(false);
  const [note, setNote] = useState(null);
  const titleRef = useRef(null);
  const getImageRef = useRef(getImage);
  getImageRef.current = getImage;

  // The buttons can be hit once they can be seen (calm: at once).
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
  const guarded = (fn) => (e) => {
    const hidden = pressedHidden.current ?? !shown.current;
    pressedHidden.current = null;
    if (hidden) {
      e?.preventDefault?.();
      skip();
      return;
    }
    fn();
  };

  // The card, made as soon as this opens (and again when what it shows
  // changes, like the bonus landing). Made, never sent.
  useEffect(() => {
    let cancelled = false;
    let url = null;
    setFailed(false);
    Promise.resolve()
      .then(() => getImageRef.current?.())
      .then((b) => {
        if (cancelled) return;
        if (!b) {
          setFailed(true);
          return;
        }
        setBlob(b);
        if (typeof URL?.createObjectURL === 'function') {
          url = URL.createObjectURL(b);
          setPreview(url);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [imageKey]);

  const springStyle = useMemo(() => {
    if (calm || !supportsLinearEasing()) return {};
    const { easing, ms } = springEasing(HEADLINE_SPRING);
    return { '--ach-spring': easing, '--ach-spring-ms': `${Math.min(ms, HEADLINE_MAX_MS)}ms` };
  }, [calm]);

  useEffect(() => {
    titleRef.current?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const details = async () => {
    let url = share.url;
    if (typeof url === 'function') {
      try {
        url = await url();
      } catch {
        url = null;
      }
    }
    return { title: share.title, text: share.text, url: url || undefined };
  };
  const sheetNote = { show: (message) => setNote(message) };

  // Only ever from a tap on Share.
  const onShare = async () => {
    if (busy || (!blob && !failed)) return;
    setBusy(true);
    setNote(null);
    try {
      const d = await details();
      const out = blob ? await shareImage({ blob, ...d, toast: sheetNote, filename: 'landmark-hunters.png' }) : await shareLink({ ...d, toast: sheetNote });
      if (out && !out.cancelled && out.method !== 'none') setShared(true);
    } finally {
      setBusy(false);
    }
  };

  const pts = pointsLabel(points);
  const tot = total === undefined ? COPY.totalLoading : totalLabel(total);
  const ready = !!blob || failed;
  const burst = !calm && kind !== 'checkin';

  const node = (
    <div
      className="oof ach"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ach-title"
      data-kind={kind}
      data-calm={calm ? '' : undefined}
      data-skipped={skipped ? '' : undefined}
      data-testid="achievement-celebration"
      style={springStyle}
      onPointerDown={() => {
        pressedHidden.current = !shown.current;
        skip();
      }}
      onClick={() => {
        pressedHidden.current = null;
        skip();
      }}
    >
      {burst && (
        <div className="ach-burst" aria-hidden="true">
          {PIECES.map((p, i) => (
            <span key={i} className={`ach-piece ach-${p.kind}`} style={{ '--dx': `${p.dx}px`, '--dy': `${p.dy}px`, '--r': `${p.r}deg`, '--d': `${p.d}ms` }} />
          ))}
        </div>
      )}
      <div className="ach-body">
        <p className="oof-label ach-label">{COPY.label}</p>
        <h1 id="ach-title" ref={titleRef} tabIndex={-1} className="ach-title">
          {celebrationHeadline(kind, { place, city })}
        </h1>
        <div className="ach-score">
          {pts && <p className="ach-points">{pts}</p>}
          {tot && (
            <p className="ach-total" aria-live="polite" data-loading={total === undefined ? '' : undefined}>
              {tot}
            </p>
          )}
        </div>
        <p className="ach-sub">{celebrationSub(kind)}</p>
        <div className="ach-frame">
          {preview ? (
            <img className="ach-preview" src={preview} alt={COPY.previewAlt} />
          ) : (
            <p className="ach-wait" role="status">
              {failed ? COPY.imageFailed : COPY.making}
            </p>
          )}
        </div>
        <div className="ach-actions">
          <button type="button" className="oof-primary" onClick={guarded(onShare)} disabled={!ready || busy} aria-busy={busy || undefined}>
            {busy ? COPY.sharing : ready ? COPY.share : COPY.making}
          </button>
          <button type="button" className="oof-secondary" onClick={guarded(() => onClose?.())} disabled={busy}>
            {shared || kind === 'checkin' ? COPY.done : COPY.notNow}
          </button>
          {kind === 'checkin' && (
            <a className="ach-download" href={appDownloadUrl()} target="_blank" rel="noopener noreferrer" onClick={guarded(() => {})}>
              {COPY.downloadApp}
            </a>
          )}
        </div>
        <p className="ach-status" role="status" aria-live="polite">
          {note || ''}
        </p>
      </div>
    </div>
  );
  if (typeof document === 'undefined') return node;
  return createPortal(node, document.body);
}
