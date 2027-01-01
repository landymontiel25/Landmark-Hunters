import { useMemo, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { useRatings } from '../lib/RatingsContext';
import { useTrip } from '../lib/TripContext';
import { getLandmark } from '../data/regions';
import { buildTasteProfile, kindLabel } from '../lib/tasteProfileView';
import { removeLearnedCategory, removeLearnedKind, resetTaste } from '../lib/tasteReset';
import { useConfirm } from './ConfirmSheet';
import ErrorNotice from './ErrorNotice';
import TasteNudgeCard from './TasteNudgeCard';
import { MaprLine } from './NewUI';

// "What Mapr learned" on Profile (pre-launch, 2026-12-31): the categories
// and kinds of place Mapr thinks you like or skip, each with Remove for
// anything it got wrong, Edit for your quick picks, and Reset (asked first)
// to start over. Stored and read everywhere through tasteFields.js; the
// reset itself runs on the server (api/taste-reset.js).

export const RESET_TITLE = 'Reset what I learned?';
export const RESET_BODY = [
  "I'll forget your category scores, quick picks, onboarding answers and my notes on your taste, and start learning again from what you rate next.",
  'Your ratings, check-ins, photos and points stay.',
];

export default function MaprLearnedCard() {
  const { user } = useAuth();
  const { myProfile, reload } = useFriends();
  const { myReviews } = useRatings();
  const { trip } = useTrip();
  const { confirm, node: confirmNode } = useConfirm();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(null);
  // Removed this visit, hidden at once while the profile reloads.
  const [hidden, setHidden] = useState(() => new Set());
  const [status, setStatus] = useState(null); // { text } | { error, retry }

  const profile = useMemo(
    () =>
      buildTasteProfile({
        profile: myProfile,
        myReviews,
        findLandmark: (r) => getLandmark(r.region, r.landmarkId) || null,
        region: trip.activeRegion || 'miami',
      }),
    [myProfile, myReviews, trip.activeRegion]
  );

  if (!user) return null;

  if (editing) {
    const done = async (_saved, committed) => {
      setEditing(false);
      if (committed) await committed.catch(() => {});
      await reload?.();
    };
    return (
      <TasteNudgeCard
        editing
        initialBaseline={myProfile?.tasteBaseline}
        initialNotes={myProfile?.tasteBaselineNotes}
        initialCategoryNotes={myProfile?.tasteBaselineCategoryNotes}
        onDone={done}
        onDismiss={done}
      />
    );
  }

  const categories = profile.categories.filter((c) => Math.abs(c.score) >= 10 && !hidden.has(`c:${c.id}`));
  const loves = profile.loves.filter((k) => !hidden.has(`k:${k}`));
  const skips = profile.skips.filter((k) => !hidden.has(`k:${k}`));
  const empty = !categories.length && !loves.length && !skips.length;

  const run = async (key, fn, okText) => {
    setBusy(key);
    setStatus(null);
    try {
      await fn();
      setStatus({ text: okText });
      await reload?.();
    } catch (e) {
      setStatus({ error: e?.userMessage || "That didn't save. Try again.", retry: () => run(key, fn, okText) });
      return false;
    } finally {
      setBusy(null);
    }
    return true;
  };

  const removeCategory = async (c) => {
    if (await run(`c:${c.id}`, () => removeLearnedCategory(user.uid, myProfile, c.id), `Removed. I won't lean on ${c.label} until you rate more of it.`)) {
      setHidden((h) => new Set(h).add(`c:${c.id}`));
    }
  };
  const removeKind = async (k) => {
    if (await run(`k:${k}`, () => removeLearnedKind(user.uid, k), `Removed. I won't count ${kindLabel(k).toLowerCase()} for or against a pick.`)) {
      setHidden((h) => new Set(h).add(`k:${k}`));
    }
  };
  const reset = async () => {
    if (!(await confirm({ title: RESET_TITLE, body: RESET_BODY, confirmLabel: 'Reset' }))) return;
    if (await run('reset', () => resetTaste(user.uid), "Done. I've forgotten what I learned and I'll start fresh from your next ratings.")) {
      setHidden(new Set());
    }
  };

  const removeButton = (label, onClick, key) => (
    <button type="button" className="btn btn-ghost btn-tight mapr-learned-remove" disabled={!!busy} aria-busy={busy === key} aria-label={`Remove ${label} from what Mapr learned`} onClick={onClick}>
      Remove
    </button>
  );

  return (
    <div className="card section mapr-learned" aria-labelledby="mapr-learned-title">
      <h3 id="mapr-learned-title" className="mapr-learned-title">
        What Mapr learned
      </h3>
      <MaprLine>
        {empty
          ? "I haven't learned your taste yet. Rate places and answer picks, and what I learn shows up here."
          : "Here's what I've learned from your ratings and picks. Remove anything I got wrong."}
      </MaprLine>

      {categories.length > 0 && (
        <>
          <h4 className="taste-heading">Categories</h4>
          <ul className="mapr-learned-list">
            {categories.map((c) => (
              <li key={c.id} className="mapr-learned-row">
                <span>
                  {c.icon} {c.label} <span className="mapr-learned-word">· {c.word}</span>
                </span>
                {removeButton(c.label, () => removeCategory(c), `c:${c.id}`)}
              </li>
            ))}
          </ul>
        </>
      )}
      {(loves.length > 0 || skips.length > 0) && (
        <>
          <h4 className="taste-heading">Kinds of places</h4>
          <ul className="mapr-learned-list">
            {loves.map((k) => (
              <li key={k} className="mapr-learned-row">
                <span>
                  {'\u{2665}'} You like {kindLabel(k).toLowerCase()}
                </span>
                {removeButton(kindLabel(k), () => removeKind(k), `k:${k}`)}
              </li>
            ))}
            {skips.map((k) => (
              <li key={k} className="mapr-learned-row">
                <span>
                  {'\u{2715}'} You skip {kindLabel(k).toLowerCase()}
                </span>
                {removeButton(kindLabel(k), () => removeKind(k), `k:${k}`)}
              </li>
            ))}
          </ul>
        </>
      )}

      <div aria-live="polite">
        {status?.text && <p className="screen-subtitle mapr-learned-status">{status.text}</p>}
        {status?.error && <ErrorNotice compact message={status.error} onRetry={status.retry} />}
      </div>

      <div className="mapr-learned-actions">
        <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => setEditing(true)}>
          {'\u{270F}\u{FE0F}'} Edit quick picks
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} aria-busy={busy === 'reset'} onClick={reset}>
          {busy === 'reset' ? 'Resetting…' : 'Reset what Mapr learned'}
        </button>
      </div>
      {confirmNode}
    </div>
  );
}
