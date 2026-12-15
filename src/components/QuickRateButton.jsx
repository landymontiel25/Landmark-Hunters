import { useEffect, useRef, useState } from 'react';
import GlassSheet from './GlassSheet';
import { useReopenKey } from '../lib/glassMotion';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { useRatings } from '../lib/RatingsContext';
import { submitReview, ratingDraftKey } from '../lib/reviews';
import { clearPersisted, markDraftSubmitting, unmarkDraftSubmitting, writePersisted } from '../lib/usePersistentState';
import { friendlyError } from '../lib/friendlyError';
import ErrorNotice from './ErrorNotice';
import IconSwap from './IconSwap';
import '../styles/motion-respond.css';
import { isRateable, ratingAsDraft } from '../lib/ratingFlow';
import RatingFlow from './RatingFlow';
import { initialRating } from './initialRating';
import { useDisagreementAsk } from '../lib/useDisagreementAsk';
import { useToast } from '../lib/ToastContext';
import { RATING_QUEUED_MESSAGE } from '../lib/ratingQueue';
import { success as hapticSuccess } from '../lib/haptics';
import { usePulseOnChange } from '../lib/pulse';

// Longer than usePersistentState's 250 ms draft debounce.
const DRAFT_SETTLE_MS = 300;

// A "Rate" pill next to a landmark's name (map popup, Landmarks list,
// itinerary card). Shows for every rateable landmark, checked into or not:
// rating a place you haven't been to still teaches Mapr. If you later check
// in there, the check-in prompt asks you to rate again and that rating
// replaces this one. Once rated it reads "Rated · Edit" and opens pre-filled
// from the shared myReviews map, so tapping again edits, never duplicates.
export default function QuickRateButton({ landmark }) {
  const { user, firebaseEnabled } = useAuth();
  const { myUsername } = useFriends();
  const { myReviews, reload: reloadRatings } = useRatings();
  const [open, setOpen] = useState(false);
  // A tap while the sheet is still sliding out opens a fresh one.
  const [sheetKey, reopen] = useReopenKey();
  const [rating, setRating] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  // { tier, confirmed }: a rating shown as Rated before the server has it.
  const [optimistic, setOptimistic] = useState(null);
  const mountedRef = useRef(true);
  // Only the newest save may change the pill (a re-save while one is on its way).
  const sendSeq = useRef(0);
  // Draft marks waiting to be released (releaseLater), by their release.
  const releases = useRef(new Set());
  useEffect(() => {
    mountedRef.current = true;
    const pending = releases.current;
    return () => {
      mountedRef.current = false;
      // Gone, and its sheet with it: nothing left to write a late draft, so
      // the marks go now and no timer outlives this pill.
      pending.forEach((now) => now());
    };
  }, []);
  // A settled save's draft mark goes once its sheet has left (or 1.5 s, for
  // a sheet that never finishes leaving) plus one draft debounce, so a write
  // RatingFlow queued before the sheet went has fired (and been skipped).
  // Unmounted: at once.
  const releaseLater = (key, mark, sheetGone) => {
    const timers = [];
    const now = () => {
      timers.forEach(clearTimeout);
      releases.current.delete(now);
      unmarkDraftSubmitting(key, mark);
    };
    if (!mountedRef.current) return now();
    releases.current.add(now);
    let settling = false;
    const settle = () => {
      if (settling || !releases.current.has(now)) return;
      settling = true;
      timers.push(setTimeout(now, DRAFT_SETTLE_MS));
    };
    sheetGone.then(settle);
    timers.push(setTimeout(settle, 1500));
    return undefined;
  };
  const { ask: askDisagreement, node: disagreementNode } = useDisagreementAsk();
  const toast = useToast();
  // When a save last landed here. The pill pulses once when it reads
  // "Rated" after a save of yours, never when ratings merely load.
  const [savedAt, setSavedAt] = useState(null);
  const pillRef = useRef(null);
  const ratedOnFile = !!myReviews?.[landmark?.id]?.ratingTier;
  usePulseOnChange(pillRef, ratedOnFile && savedAt ? savedAt : null);

  if (!firebaseEnabled || !user || !isRateable(landmark)) return null;
  const draftKey = ratingDraftKey(user.uid, landmark.id);

  // Only a review made through the tier + chips flow counts as "rated". A
  // pre-tier review (plain stars, no ratingTier) still shows "Rate" and
  // opens fresh; saving overwrites it.
  const mine = myReviews[landmark.id]?.ratingTier ? myReviews[landmark.id] : null;
  const rated = !!(mine || optimistic);
  const ratedPending = !!optimistic && !optimistic.confirmed;
  // A legacy comment-only review has no tier but its comment still pre-fills,
  // so picking a tier doesn't blank it.
  const initial = initialRating(myReviews[landmark.id], null);

  const openModal = (e) => {
    e.stopPropagation();
    setError(null);
    setRating(null);
    setOpen(true);
    reopen();
  };

  const close = () => {
    if (!saving) setOpen(false);
  };

  // Optimistic (principle 9): once any "What happened?" question is
  // answered, the sheet slides away and the pill reads Rated at once,
  // dimmed (data-pending) until the server has it. Success keeps it (and
  // pulses it, with the one success buzz); a refusal rolls the pill back to
  // what's on file and a toast's Try again reopens the sheet with every pick
  // and the reason. Saved on the phone instead (ratingQueue.js, after its
  // retries): the pill stays pending all that time, then goes back too, with
  // the same message as before.
  // Each save marks the draft it sent as submitting (its own token, with
  // that draft: usePersistentState then skips RatingFlow's late debounced
  // write of exactly that draft, while a new edit still saves) until it has
  // settled and its sheet is gone. Only the newest save (seq) touches the
  // pill or the stored draft, buzzes or shows a toast; an older one it
  // replaced ends quietly.
  const send = async (args, sheetGone = Promise.resolve(), mark = markDraftSubmitting(draftKey, ratingAsDraft(args.rating))) => {
    const tier = args.rating.tier;
    const seq = ++sendSeq.current;
    const latest = () => seq === sendSeq.current;
    const release = () => releaseLater(draftKey, mark, sheetGone);
    setOptimistic({ tier, confirmed: false });
    let res;
    try {
      res = await submitReview(args, { source: 'quick-rate' });
    } catch (e) {
      release();
      if (!latest()) return;
      setOptimistic(null);
      // What the server really has now (an earlier save of these may have
      // landed), not the list from before.
      reloadRatings().catch(() => {});
      toast.show(friendlyError(e, "Couldn't save your rating. Your picks are kept."), {
        actionLabel: 'Try again',
        // The sheet again, picks intact and the reason showing; if this pill
        // is gone (its popup closed), the same rating is simply sent again.
        onAction: () => {
          if (!mountedRef.current) {
            send(args);
            return;
          }
          setError(e);
          setOpen(true);
          reopen();
        },
      });
      return;
    }
    if (!latest()) {
      release();
      return;
    }
    if (res?.queued) {
      // Kept on this phone and sent again on its own (ratingQueue.js); the
      // draft stays so reopening shows the picks.
      setOptimistic(null);
      release();
      toast.show(RATING_QUEUED_MESSAGE);
      hapticSuccess();
      return;
    }
    clearPersisted(draftKey);
    hapticSuccess();
    setSavedAt(Date.now());
    // Saved: Rated for real, held until myReviews has it so it can't blink.
    setOptimistic({ tier, confirmed: true });
    await reloadRatings().catch(() => {});
    if (latest()) setOptimistic(null);
    release();
  };

  // dismiss: the glass sheet's own exit, so it slides away (setOpen alone
  // would cut it).
  const save = async (dismiss) => {
    if (!rating || saving) return;
    setSaving(true);
    setError(null);
    // Two levels from your own earlier answer on this place: asks what
    // happened first. That needs an answer, so it stays in the sheet.
    const disagreement = await askDisagreement({ userId: user.uid, landmark, tier: rating.tier, comment: rating.comment });
    // The picks go to this phone now (RatingFlow saves its draft a beat after
    // each tap, and closing would cut that short), so a refusal or the queue
    // reopens with them. Cleared once the server has the rating, as before.
    const draft = ratingAsDraft(rating);
    const mark = markDraftSubmitting(draftKey, draft);
    writePersisted(draftKey, draft);
    setSaving(false);
    const sheetGone = new Promise((resolve) => {
      const gone = () => {
        setOpen(false);
        resolve();
      };
      if (typeof dismiss === 'function') dismiss(gone);
      else gone();
    });
    send(
      {
        userId: user.uid,
        userName: myUsername || user.displayName || 'Explorer',
        landmark,
        rating,
        disagreement,
      },
      sheetGone,
      mark
    );
  };

  return (
    <>
      <button
        ref={pillRef}
        type="button"
        className={`btn btn-ghost btn-tight quick-rate-btn ${rated ? 'rated' : ''}`}
        data-pending={ratedPending || undefined}
        onClick={openModal}
      >
        <IconSwap state={rated ? 'rated' : 'rate'} icons={{ rate: '\u{2B50}', rated: '\u{2713}' }} />
        {rated ? ' Rated \u{00B7} Edit' : ' Rate'}
        {ratedPending && <span className="visually-hidden"> (saving)</span>}
      </button>
      {open && (
        // Glass sheet: Cancel, the backdrop, Escape or a swipe down slide it
        // away before close; a pull up past the top rubber-bands. Nothing
        // closes it while it saves.
        <GlassSheet key={sheetKey} onClose={close} locked={saving} onClick={(e) => e.stopPropagation()}>
          {(dismiss) => (
            <>
              {disagreementNode}
              <h3 style={{ marginTop: 0 }}>
                {'\u{2B50}'} {mine ? 'Edit your rating' : 'Rate'} {mine ? 'of ' : ''}
                {landmark.name}
              </h3>
              <p className="screen-subtitle" style={{ marginTop: 0 }}>
                {mine
                  ? 'Already rated — change anything below and save.'
                  : 'How was it? One tap is enough — the rest is optional.'}
              </p>
              <RatingFlow
                key={`${landmark.id}-${open}`}
                landmark={landmark}
                initial={initial}
                draftKey={draftKey}
                tagUid={user?.uid}
                onChange={setRating}
              />
              {error && (
                <ErrorNotice
                  compact
                  message={friendlyError(error, "Couldn't save your rating. Your picks are still here — try again.")}
                  onRetry={() => save(dismiss)}
                />
              )}
              <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                <button className="btn btn-primary btn-block" disabled={saving || !rating} aria-busy={saving} onClick={() => save(dismiss)}>
                  {saving ? 'Saving…' : mine ? 'Save changes' : 'Save rating'}
                </button>
                <button className="btn btn-ghost" onClick={() => dismiss()} disabled={saving}>
                  Cancel
                </button>
              </div>
            </>
          )}
        </GlassSheet>
      )}
    </>
  );
}
