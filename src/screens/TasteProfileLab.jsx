import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { useRatings } from '../lib/RatingsContext';
import { loadTasteSummary } from '../lib/tasteScoreStore';
import { estimateTasteScore, onboardingRatingTest } from '../lib/tasteEstimate';
import { tasteBarTone } from '../components/TasteProfileCard';
import ExplorerProfilePanel from '../components/ExplorerProfilePanel';
import { SCORE_NAME } from '../lib/tasteProfileView';

// Test tab: "Taste Profile". Mapr's score, renamed (SCORE_NAME), with the
// percentage underlined as a link; tapping it opens what your taste profile
// is made of, Vivino-style: by category and the kinds of places you love or
// skip (ExplorerProfilePanel). Reads your real profile; nothing here is saved.

export default function TasteProfileLab() {
  const { user } = useAuth();
  const { myProfile } = useFriends();
  const { myReviews } = useRatings();
  const [open, setOpen] = useState(false);
  const [taste, setTaste] = useState(null);

  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return undefined;
    let live = true;
    loadTasteSummary(uid)
      .then((t) => live && setTaste(t))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [uid]);

  const estimate = useMemo(() => estimateTasteScore(myReviews, { isOnboarding: onboardingRatingTest(myProfile) }), [myReviews, myProfile]);
  const learning = !taste || taste.state !== 'ready';
  const pct = learning ? estimate?.score ?? null : taste.score;
  const tone = tasteBarTone(pct ?? 0);

  return (
    <div>
      <div className="card section lab-controls">
        <div className="lab-controls-head">
          <strong>{'\u{1F9EA}'} Explorer Profile test</strong>
          <span className="tag">Nothing here is saved</span>
        </div>
        <p className="screen-subtitle" style={{ margin: '6px 0 0' }}>
          The Mapr tab's score, renamed "{SCORE_NAME}". Tap the percentage to open your explorer profile.
        </p>
      </div>

      <div className="card section taste-profile-card">
        <h3 style={{ margin: 0, fontSize: '0.95rem' }}>
          {'\u{1F9E9}'} {SCORE_NAME}:{' '}
          {pct == null ? (
            'Learning...'
          ) : (
            <button type="button" className="taste-link" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
              {learning ? '~' : ''}
              {pct}%
            </button>
          )}
        </h3>
        {pct != null && (
          <div className="taste-bar-row">
            <div className="taste-bar-track" role="progressbar" aria-label={SCORE_NAME} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className={`taste-bar-fill taste-bar-${tone.key}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
        <button type="button" className="taste-link taste-link-small" onClick={() => setOpen((o) => !o)}>
          {open ? 'Hide your explorer profile' : 'See your explorer profile'}
        </button>
      </div>

      {open && <ExplorerProfilePanel />}
    </div>
  );
}
