import { useRef, useState } from 'react';
import GlassSheet from './GlassSheet';
import { useReopenKey } from '../lib/glassMotion';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { useRatings } from '../lib/RatingsContext';
import { submitReview, ratingDraftKey } from '../lib/reviews';
import { clearPersisted } from '../lib/usePersistentState';
import { friendlyError } from '../lib/friendlyError';
import ErrorNotice from './ErrorNotice';
import IconSwap from './IconSwap';
import { isRateable } from '../lib/ratingFlow';
import RatingFlow from './RatingFlow';
import { initialRating } from './initialRating';
import { useDisagreementAsk } from '../lib/useDisagreementAsk';
import { useToast } from '../lib/ToastContext';
import { RATING_QUEUED_MESSAGE } from '../lib/ratingQueue';
import { success as hapticSuccess } from '../lib/haptics';
import { usePulseOnChange } from '../lib/pulse';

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
  const { ask: askDisagreement, node: disagreementNode } = useDisagreementAsk();
  const toast = useToast();
  // When a save last landed here. The pill pulses once when it reads
  // "Rated" after a save of yours, never when ratings merely load.
  const [savedAt, setSavedAt] = useState(null);
  const pillRef = useRef(null);
  const rated = !!myReviews?.[landmark?.id]?.ratingTier;
  usePulseOnChange(pillRef, rated && savedAt ? savedAt : null);

  if (!firebaseEnabled || !user || !isRateable(landmark)) return null;
  const draftKey = ratingDraftKey(user.uid, landmark.id);

  // Only a review made through the tier + chips flow counts as "rated". A
  // pre-tier review (plain stars, no ratingTier) still shows "Rate" and
  // opens fresh; saving overwrites it.
  const mine = myReviews[landmark.id]?.ratingTier ? myReviews[landmark.id] : null;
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

  const save = async () => {
    if (!rating || saving) return;
    setSaving(true);
    setError(null);
    try {
      // Two levels from your own earlier answer on this place: asks what happened first.
      const disagreement = await askDisagreement({ userId: user.uid, landmark, tier: rating.tier, comment: rating.comment });
      const res = await submitReview({
        userId: user.uid,
        userName: myUsername || user.displayName || 'Explorer',
        landmark,
        rating,
        disagreement,
      }, { source: 'quick-rate' });
      if (res?.queued) {
        // Kept on this phone and sent again on its own (ratingQueue.js); the
        // draft stays so reopening shows the picks.
        toast.show(RATING_QUEUED_MESSAGE);
        hapticSuccess();
        setSaving(false);
        setOpen(false);
        return;
      }
    } catch (e) {
      // Modal stays open with every pick intact; Try again resends it.
      setError(e);
      setSaving(false);
      return;
    }
    clearPersisted(draftKey);
    hapticSuccess();
    setSavedAt(Date.now());
    setSaving(false);
    setOpen(false);
    reloadRatings().catch(() => {});
  };

  return (
    <>
      <button
        ref={pillRef}
        type="button"
        className={`btn btn-ghost btn-tight quick-rate-btn ${mine ? 'rated' : ''}`}
        onClick={openModal}
      >
        <IconSwap state={mine ? 'rated' : 'rate'} icons={{ rate: '\u{2B50}', rated: '\u{2713}' }} />
        {mine ? ' Rated \u{00B7} Edit' : ' Rate'}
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
                  onRetry={save}
                />
              )}
              <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                <button className="btn btn-primary btn-block" disabled={saving || !rating} aria-busy={saving} onClick={save}>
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
