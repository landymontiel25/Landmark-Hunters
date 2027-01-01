import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { getRegion } from '../data/regions';
import { fetchFeed } from '../lib/feedApi';
import { useFeedCity } from '../lib/useFeedGate';
import { useShownLogger } from '../lib/useShownLogger';
import { makeSetId } from '../lib/setId';
import { loggable } from '../lib/maprRank/surfaces.js';
import { FEED_SURFACE } from '../lib/feed';
import { SkeletonList } from '../components/Skeleton';
import { useConfirm } from '../components/ConfirmSheet';
import { useToast } from '../lib/ToastContext';
import { reportTip } from '../lib/tipsApi';
import { blockUser } from '../lib/blocks';
import { logMyReport } from '../lib/myReports';
import { friendlyError } from '../lib/friendlyError';
import { visitPhrase } from '../lib/visitProof';

// The Feed (docs/discovery-network-plan.md, Phase 6): tips from people who
// went, in Mapr's order for you, with one of Mapr's own picks in every six.
// Shown only in a launch city past the density gate (useFeedCity).
export default function Feed() {
  const { user } = useAuth();
  const { myProfile } = useFriends();
  const region = useFeedCity();
  const [state, setState] = useState({ loading: true, items: [], setId: null });
  const [attempt, setAttempt] = useState(0);
  const uid = user?.uid || null;
  const { confirm, node: confirmNode } = useConfirm();
  const toast = useToast();
  // Report and Block on each tip (docs/moderation.md): a report goes to
  // api/tips.js (two hide it) and the owner's moderation queue; a block
  // drops that person's tips here at once.
  const [reported, setReported] = useState(() => new Set());
  const [blockedNow, setBlockedNow] = useState(() => new Set());
  const onReport = async (x) => {
    const tipId = `${x.tip.authorUid}_${x.place.id}`;
    if (
      !(await confirm({
        title: 'Report this tip?',
        body: ['Only report tips that are spam, offensive or share private info. Two reports from different people hide it, and a moderator looks at it within a day.', "They won't be told who reported it."],
        confirmLabel: 'Report',
      }))
    )
      return;
    setReported((s) => new Set(s).add(tipId));
    try {
      await reportTip(tipId, 'offensive');
      logMyReport(uid, { kind: 'tip', targetId: tipId, label: `A tip on ${x.place.name}`, landmarkId: x.place.id, regionId: x.place.region });
    } catch (e) {
      setReported((s) => {
        const next = new Set(s);
        next.delete(tipId);
        return next;
      });
      toast?.show(friendlyError(e, "Couldn't send that report. Nothing was changed."));
    }
  };
  const onBlock = async (x) => {
    const who = x.tip.authorName || 'this person';
    if (!(await confirm({ title: `Block ${who}?`, body: ["You won't see each other's comments, ratings or tips, and any friend request or follow between you ends.", 'You can unblock anytime in Settings, under Blocked & Reported.'], confirmLabel: 'Block' }))) return;
    try {
      await blockUser(uid, x.tip.authorUid, x.tip.authorName || null);
      setBlockedNow((s) => new Set(s).add(x.tip.authorUid));
    } catch (e) {
      toast?.show(friendlyError(e, `Couldn't block ${who}. Nothing was changed.`));
    }
  };
  const log = useShownLogger({ uid, profile: myProfile, surface: FEED_SURFACE, source: 'feed' });
  const logged = useRef(null);

  useEffect(() => {
    if (!region || !uid) return undefined;
    let cancelled = false;
    setState({ loading: true, items: [], setId: null });
    fetchFeed(region)
      // Each load is its own shown set, with its own id.
      .then((out) => !cancelled && setState({ loading: false, items: out.items || [], setId: makeSetId(uid) }))
      .catch((e) => !cancelled && setState({ loading: false, items: [], setId: null, error: e }));
    return () => {
      cancelled = true;
    };
  }, [region, uid, attempt]);

  // The whole list is logged once per load, as one shown set.
  useEffect(() => {
    if (!state.setId || !state.items.length || logged.current === state.setId) return;
    logged.current = state.setId;
    log(state.setId, state.items.map((x, i) => loggable({ ...x.place, regionId: x.place.region }, i + 1)));
  }, [state, log]);

  if (!user) return null;
  if (region === undefined) return <SkeletonList count={4} />;
  if (!region) {
    return (
      <div className="card section">
        <h2 style={{ marginTop: 0 }}>Feed</h2>
        <p className="muted">The feed opens in a city once enough people there share tips. Until then, the Map is home.</p>
        <Link to="/" className="btn btn-primary">Open the Map</Link>
      </div>
    );
  }
  const city = getRegion(region)?.name || region;
  return (
    <div>
      <h2 className="screen-title">{city}</h2>
      <p className="screen-subtitle">Tips from people who went, picked for you.</p>
      {state.loading && <SkeletonList count={4} />}
      {state.error && (
        <div className="card section">
          <p>Couldn't load the feed.</p>
          <button type="button" className="btn btn-ghost" onClick={() => setAttempt((a) => a + 1)}>
            Try again
          </button>
        </div>
      )}
      {!state.loading && !state.error && state.items.length === 0 && <p className="muted">Nothing new here right now.</p>}
      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {state.items.filter((x) => x.kind !== 'tip' || !blockedNow.has(x.tip.authorUid)).map((x) => (
          <li key={x.key} className="card section" style={{ marginBottom: 10 }}>
            <Link to={`/landmarks/${x.place.region}/${x.place.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
              <strong>{x.place.name}</strong>
            </Link>
            {x.kind === 'mapr' ? (
              <p className="muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
                {'\u{1F9E0}'} {x.reason}
              </p>
            ) : (
              <>
                <p style={{ margin: '6px 0', lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{x.tip.text}</p>
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                  {x.tip.authorName} · {'\u{2713}'} {visitPhrase()}{x.tip.why ? ` · ${x.tip.why}` : ''}
                </p>
                {uid && x.tip.authorUid && x.tip.authorUid !== uid && (
                  <div className="review-actions">
                    {reported.has(`${x.tip.authorUid}_${x.place.id}`) ? (
                      <span className="review-reported">Reported ✓</span>
                    ) : (
                      <button type="button" className="btn btn-ghost btn-tight" aria-label={`Report the tip from ${x.tip.authorName || 'this person'}`} onClick={() => onReport(x)}>
                        Report
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost btn-tight" aria-label={`Block ${x.tip.authorName || 'this person'}`} onClick={() => onBlock(x)}>
                      Block
                    </button>
                  </div>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {confirmNode}
    </div>
  );
}
