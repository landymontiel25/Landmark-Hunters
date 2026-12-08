import { useMemo, useState } from 'react';
import { useFriends } from '../lib/FriendsContext';
import { useRatings } from '../lib/RatingsContext';
import { useTrip } from '../lib/TripContext';
import { getLandmark } from '../data/regions';
import { buildTasteProfile, kindLabel, parseTasteComment } from '../lib/tasteProfileView';

// "Your explorer profile": what your taste profile is made of, Vivino-style,
// by category and the kinds of places you love or skip. Shown on the Test
// tab's Taste Profile (behind the score link) and on Profile's "My Explorer
// Profile" screen. Reads your real profile; nothing here is saved.
// The "Tell Mapr what to change" box, switched off by the owner
// (2026-10-21). The parsing behind it stays (tasteProfileView.js).
const SHOW_CHANGE_BOX = false;

export default function ExplorerProfilePanel() {
  const { myProfile } = useFriends();
  const { myReviews } = useRatings();
  const { trip } = useTrip();
  const [comment, setComment] = useState('');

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
  const changes = parseTasteComment(comment);

  return (
    <div className="card section taste-sheet">
      <h2 className="taste-sheet-title">Your explorer profile</h2>
      <p className="taste-summary">{profile.summary}</p>

      <h4 className="taste-heading">By category</h4>
      {profile.categories.map((c) => (
        <div key={c.id} className="taste-row">
          <span className="taste-row-label">
            {c.icon} {c.label}
          </span>
          <div className="taste-scale" aria-label={`${c.label}: ${c.word}`}>
            <span className="taste-scale-mid" />
            <span
              className={`taste-scale-fill ${c.score >= 0 ? 'pos' : 'neg'}`}
              style={c.score >= 0 ? { left: '50%', width: `${c.score / 2}%` } : { right: '50%', width: `${-c.score / 2}%` }}
            />
          </div>
          <span className="taste-row-word">{c.word}</span>
        </div>
      ))}
      <div className="taste-scale-ends">
        <span>Not for you</span>
        <span>Loves</span>
      </div>

      {(profile.loves.length > 0 || profile.skips.length > 0) && <h4 className="taste-heading">Kinds of places</h4>}
      {profile.loves.length > 0 && (
        <div className="taste-chips">
          {profile.loves.map((k) => (
            <span key={k} className="taste-chip love">
              {'\u{2665}'} {kindLabel(k)}
            </span>
          ))}
        </div>
      )}
      {profile.skips.length > 0 && (
        <div className="taste-chips">
          {profile.skips.map((k) => (
            <span key={k} className="taste-chip skip">
              {'\u{2715}'} {kindLabel(k)}
            </span>
          ))}
        </div>
      )}

      {/* Off for now (owner, 2026-10-21). Set SHOW_CHANGE_BOX to bring it back. */}
      {SHOW_CHANGE_BOX && (
        <>
          <h4 className="taste-heading">Tell Mapr what to change</h4>
          <textarea
            className="taste-comment"
            rows={3}
            maxLength={500}
            placeholder={'e.g. "I like coffee now, but no more pizza. More museums please!"'}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          {comment.trim() && (
            <div className="taste-changes">
              {changes.length ? (
                <>
                  <p className="taste-changes-head">Mapr would:</p>
                  <ul>
                    {changes.map((c) => (
                      <li key={`${c.type}:${c.id}`} className={c.direction > 0 ? 'up' : 'down'}>
                        {c.direction > 0 ? '\u{2191} Show more' : '\u{2193} Show less'} {c.label}
                        {c.type === 'category' ? ' (category)' : ''}
                      </li>
                    ))}
                  </ul>
                  <p className="screen-subtitle" style={{ margin: '6px 0 0' }}>
                    And read your note word for word in Mapr chat. In the real app, saving would update every Mapr surface.
                  </p>
                </>
              ) : (
                <p className="screen-subtitle" style={{ margin: 0 }}>
                  Mapr would keep this as a note and read it in chat. Name a kind of place ("coffee", "museums") and say more or less to change its picks directly.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
