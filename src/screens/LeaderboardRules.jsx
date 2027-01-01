import { useLocation, useNavigate } from 'react-router-dom';
import { goBack } from '../lib/goBack';
import { fairPlaySections } from '../lib/visitProof';
import VerifyEmailPrompt from '../components/VerifyEmailPrompt';

// "Leaderboard rules and fair play" (D3, 2026-12-31): how points are earned
// and checked, for whichever check-in radius state ships (visitProof.js
// follows maprConstants CHECKIN_RADIUS_ON). Opened from the leaderboard
// (Profile's Leaderboard view and Full Leaderboard). Reads nothing, so it
// opens signed out too.
export default function LeaderboardRules({ proven }) {
  const navigate = useNavigate();
  const location = useLocation();
  const sections = fairPlaySections(proven);
  return (
    <div>
      <button className="btn btn-ghost btn-sm back-sticky" onClick={() => goBack(navigate, location, '/leaderboard')} style={{ marginBottom: 16 }}>
        {'← Back'}
      </button>
      <h1 className="screen-title">Leaderboard rules and fair play</h1>
      {/* Signed in with an unverified email: the one step to start earning (D6). */}
      <VerifyEmailPrompt className="card section" />
      <div className="card section">
        {sections.map((s) => (
          <section key={s.h} aria-labelledby={`fair-${s.h}`}>
            <h3 id={`fair-${s.h}`}>{s.h}</h3>
            {s.blocks.map((block, i) =>
              Array.isArray(block) ? (
                <ul key={i}>
                  {block.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p key={i}>{block}</p>
              )
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
