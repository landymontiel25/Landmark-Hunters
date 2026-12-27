import { useEffect, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { getFriendsLeaderboard, rankOf } from '../lib/leaderboard';
import { subscribeMySoloStreak } from '../lib/soloStreaks';
import { isDayHeld } from '../lib/streaks';
import { useTodayKey } from '../lib/useTodayKey';
import { PARK_CITY_CATEGORY_QUIZZES, categoryQuizSummary, starsForBest } from '../lib/parkCityCategoryQuiz';
import { getLandmark } from '../data/regions';
import { CITY_COVERS } from '../data/cityCovers';
import { commonsCreditFor } from './CommonsCredit';
import './ParkCityCategoryQuizPicker.css';

// The Park City category quiz picker (owner spec, 2026-12-26; Park City
// only, Miami and the regular Park City quiz unchanged). Warm cream page,
// one centered phone-width column: a Park City landscape hero (the app's
// own Park City cover photo, a credited Commons picture already bundled in
// public/covers), the TRIVIA PARK CITY eyebrow, a serif title, a teal to
// gold score card with a progress ring, two-column photo cards (one per
// category quiz, each its own color, the category named on the photo and
// the pictured place never named), and a dark Friends this week strip.
//
// Every number is real: the score, quizzes done, best scores, stars and
// progress bars come from the server's slot progress (trivia_progress);
// the streak line from the account's solo streak doc; the Friends strip
// from the weekly leaderboard entries of the player and their friends
// (the same board Profile's Friends list ranks). No friends with a weekly
// entry: the strip shows the player's own weekly points and no rank,
// never an invented one. A read that fails shows no number rather than a
// made-up one.

const fmt = (n) => Number(n || 0).toLocaleString('en-US');

function CreditBadge({ credit }) {
  if (!credit) return null;
  const text = `Photo: ${credit.author || 'Wikimedia Commons'}${credit.license ? `, ${credit.license}` : ''}`;
  return (
    <span className="pcc-credit" title={text} aria-label={text}>
      {'\u00A9'}
    </span>
  );
}

// The circular progress ring on the score card: thin translucent white
// track, gold arc, bold white percent centered inside.
function ScoreRing({ percent, label }) {
  const r = 32;
  const c = 2 * Math.PI * r;
  const filled = Math.min(100, Math.max(0, percent || 0));
  return (
    <div className="pcc-ring" role="img" aria-label={label}>
      <svg viewBox="0 0 72 72" width="72" height="72" aria-hidden="true">
        <circle cx="36" cy="36" r={r} className="pcc-ring-track" />
        <circle
          cx="36"
          cy="36"
          r={r}
          className="pcc-ring-arc"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - filled / 100)}
        />
      </svg>
      <span className="pcc-ring-pct">{label}</span>
    </div>
  );
}

function Stars({ best }) {
  const filled = starsForBest(best);
  return (
    <span className="pcc-stars" role="img" aria-label={`${filled} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" className={n <= filled ? 'is-filled' : ''}>
          <path d="M12 3.6l2.5 5.2 5.7.7-4.2 4 1.1 5.6L12 16.4l-5.1 2.7L8 13.5l-4.2-4 5.7-.7z" />
        </svg>
      ))}
    </span>
  );
}

function CategoryCard({ quiz, entry, starting, disabled, onStart }) {
  const [photoOk, setPhotoOk] = useState(true);
  const landmark = getLandmark('park-city', quiz.photoLandmarkId);
  const photo = photoOk ? landmark?.images?.[0] : null;
  const credit = photo ? commonsCreditFor(landmark, photo) : null;
  const done = entry?.completions > 0;
  const best = Math.min(100, Math.max(0, Number(entry?.best) || 0));
  const status = starting
    ? 'Starting\u2026'
    : done
      ? `Best ${best}/100`
      : 'New \u00B7 up to 100 pts';
  return (
    <button
      type="button"
      className="pcc-card"
      disabled={disabled}
      aria-busy={starting || undefined}
      aria-label={`Quiz ${quiz.slot}, ${quiz.label}. ${done ? `Completed, best ${best} of 100.` : 'New, up to 100 points.'}`}
      onClick={() => onStart(quiz.slot)}
    >
      <span
        className="pcc-card-photo"
        style={{ background: `linear-gradient(135deg, ${quiz.theme.from}, ${quiz.theme.to})` }}
      >
        {photo && (
          <img src={photo} alt="" aria-hidden="true" loading="lazy" onError={() => setPhotoOk(false)} />
        )}
        <span
          className="pcc-card-tint"
          style={{
            background: `linear-gradient(to top, ${quiz.theme.to}e6, ${quiz.theme.from}66 55%, ${quiz.theme.from}26)`,
          }}
          aria-hidden="true"
        />
        <CreditBadge credit={credit} />
        <span className="pcc-card-cat">{quiz.label}</span>
      </span>
      <span className="pcc-card-body">
        <span className="pcc-card-title">
          Quiz {quiz.slot} · {quiz.label}
        </span>
        <span className="pcc-card-status">{status}</span>
        {done && <Stars best={best} />}
        <span
          className="pcc-card-bar"
          role="progressbar"
          aria-label={`Best score ${best} of 100`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={best}
        >
          <span className="pcc-card-bar-fill" style={{ width: `${best}%` }} />
        </span>
      </span>
    </button>
  );
}

export default function ParkCityCategoryQuizPicker({
  progress,
  startingSet,
  starting,
  error,
  retrySet,
  onStart,
  onRetry,
  canEarn,
  headingRef,
}) {
  const { user } = useAuth();
  const { friendUids } = useFriends();
  const today = useTodayKey();
  const uid = user?.uid || null;
  const friendKey = friendUids ? [...friendUids].sort().join(',') : '';

  // The solo streak doc, tagged with its account so a previous account's
  // streak never shows. undefined: still loading. null: no streak doc.
  const [streakState, setStreakState] = useState(undefined);
  useEffect(() => {
    if (!uid) return undefined;
    return subscribeMySoloStreak(
      uid,
      (streak) => setStreakState({ uid, streak }),
      () => setStreakState({ uid, streak: null })
    );
  }, [uid]);
  const streak = !uid ? null : streakState && streakState.uid === uid ? streakState.streak : undefined;
  const streakDone = streak ? isDayHeld(streak, today) : false;

  // Friends this week: the weekly board entries of the player and their
  // friends, ranked the way Profile's Friends board ranks them. undefined:
  // loading, null: the read failed (show no number, never a fake one).
  const [friendsState, setFriendsState] = useState(undefined);
  useEffect(() => {
    if (!uid) return undefined;
    let live = true;
    getFriendsLeaderboard('weekly', friendKey ? friendKey.split(',') : [], uid)
      .then((entries) => {
        if (!live) return;
        const mine = entries.findIndex((e) => e.userId === uid);
        const friendEntries = entries.filter((e) => e.userId !== uid).length;
        setFriendsState({
          uid,
          points: mine >= 0 ? Number(entries[mine].points) || 0 : 0,
          rank: friendEntries > 0 && mine >= 0 ? rankOf(entries, mine) : null,
        });
      })
      .catch(() => live && setFriendsState({ uid, failed: true }));
    return () => {
      live = false;
    };
  }, [uid, friendKey]);
  const friendsWeek = !uid
    ? null
    : friendsState && friendsState.uid === uid
      ? friendsState.failed
        ? null
        : friendsState
      : undefined;

  const loaded = progress != null;
  const summary = categoryQuizSummary(progress);
  const hero = CITY_COVERS['park-city'];

  return (
    <div className="pcc">
      {hero?.src && (
        <div className="pcc-hero">
          <img src={hero.src} alt="Park City mountain landscape" />
          <span className="pcc-hero-shade" aria-hidden="true" />
          <CreditBadge credit={hero.credit} />
        </div>
      )}
      <p className="pcc-eyebrow">Trivia · Park City</p>
      <h1 className="pcc-title" ref={headingRef} tabIndex={-1}>
        Park City quiz
      </h1>

      <section className="pcc-score" aria-label="Your Park City category quiz score">
        <div className="pcc-score-text">
          <p className="pcc-score-label">Your Park City score</p>
          <p className="pcc-score-points">
            <strong>{loaded ? fmt(summary.earned) : '\u2026'}</strong> / {fmt(summary.totalPossible)} pts
          </p>
          <p className="pcc-score-sub">
            {loaded
              ? `${summary.done} of ${summary.quizCount} quizzes done`
              : 'Loading your quizzes'}
            {streak !== undefined && (
              <>
                {' \u00B7 Streak today'}
                {streakDone ? (
                  <>
                    {' '}
                    <span className="pcc-streak-check" role="img" aria-label="done">
                      {'\u2713'}
                    </span>
                  </>
                ) : (
                  ' not done yet'
                )}
              </>
            )}
          </p>
          {!canEarn && <p className="pcc-score-sub">Sign in to earn points.</p>}
        </div>
        <ScoreRing percent={loaded ? summary.percent : 0} label={loaded ? `${summary.percent}%` : '\u2026'} />
      </section>

      {error && (
        <p className="pcc-error" role="alert">
          {error}
        </p>
      )}
      {error && retrySet && (
        <button type="button" className="pcc-retry" disabled={starting} onClick={onRetry}>
          Try again
        </button>
      )}

      <div className="pcc-grid" role="list" aria-label="Park City category quizzes">
        {PARK_CITY_CATEGORY_QUIZZES.map((quiz) => (
          <CategoryCard
            key={quiz.slot}
            quiz={quiz}
            entry={progress?.[quiz.slot]}
            starting={starting && startingSet === quiz.slot}
            disabled={starting}
            onStart={onStart}
          />
        ))}
      </div>

      <section className="pcc-friends" aria-label="Friends this week">
        <span className="pcc-friends-title">Friends this week</span>
        <span className="pcc-friends-value">
          {friendsWeek === undefined
            ? '\u2026'
            : friendsWeek === null
              ? 'Weekly points unavailable'
              : `${fmt(friendsWeek.points)} pts this week${friendsWeek.rank ? ` \u00B7 #${friendsWeek.rank} among friends` : ''}`}
        </span>
      </section>
    </div>
  );
}
