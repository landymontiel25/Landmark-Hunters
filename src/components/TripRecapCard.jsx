import { useRef, useState } from 'react';
import { shareLink } from '../lib/share';
import { createShareImage, storedPhoto } from '../lib/shareImage';
import ShareImageSheet from './ShareImageSheet';
import { usePulseOnChange } from '../lib/pulse';

// A shareable "wrapped"-style summary of one city's trip so far: how many
// of the planned stops got visited, and which. No points figure: what a
// visit pays depends on the visit number and the day (checkinPayout.js), so
// "visits x 100" would overstate it.
// `getLink` (signed in, not a guest): resolves to the trip's share link
// (landmarkhunters.com/i/<id>), or null; without one it shares just the text.
// `stopCount`: how many stops the trip has, for the share image's
// "3 of 5 stops visited" (item 20); without it the image says "3 stops visited".
export default function TripRecapCard({ regionName, visitedLandmarks, stopCount, onClose, getLink }) {
  const [shareMsg, setShareMsg] = useState(null);
  const [sharing, setSharing] = useState(false);
  const [imageOpen, setImageOpen] = useState(false);
  // A finished trip (every planned stop visited): the visited count pulses
  // once as the card opens. No buzz: the check-in that finished it already
  // gave one, and this card opens again from a button any time.
  const finished = stopCount > 0 && visitedLandmarks.length >= stopCount;
  const countRef = useRef(null);
  usePulseOnChange(countRef, finished, { onMount: true });
  // Messages show inside the card, under its Share button.
  const note = {
    show: (message) => {
      setShareMsg(message);
      setTimeout(() => setShareMsg(null), 4000);
    },
  };

  const share = async () => {
    if (sharing) return;
    const names = visitedLandmarks.map((l) => l.name).join(', ');
    const text =
      `\u{1F9ED} My ${regionName} trip on Landmark Hunters: ${visitedLandmarks.length} landmark` +
      `${visitedLandmarks.length !== 1 ? 's' : ''} visited!` +
      (names ? ` (${names})` : '') +
      ` \u{1F3C6}`;
    setSharing(true);
    let url = null;
    try {
      url = getLink ? await getLink() : null;
    } catch {
      url = null; // no link (offline, say): the text still goes
    }
    try {
      await shareLink({ title: 'Landmark Hunters', text, url: url || undefined, toast: note });
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            border: '2px solid var(--color-brass, #c9a15a)',
            borderRadius: 12,
            padding: 20,
            textAlign: 'center',
            background: 'var(--color-surface-2, rgba(255,255,255,0.04))',
          }}
        >
          <p style={{ margin: 0, fontSize: '0.72rem', letterSpacing: '0.08em', textTransform: 'uppercase', opacity: 0.7 }}>
            Landmark Hunters
          </p>
          <h2 style={{ margin: '6px 0 2px' }}>{regionName}</h2>
          <p style={{ margin: '0 0 16px', opacity: 0.7, fontSize: '0.85rem' }}>Trip Recap</p>

          <div style={{ display: 'flex', justifyContent: 'center', gap: 28, marginBottom: 16 }}>
            <div>
              <div ref={countRef} style={{ fontSize: '1.8rem', fontWeight: 700 }}>
                {visitedLandmarks.length}
              </div>
              <div style={{ fontSize: '0.72rem', opacity: 0.7 }}>landmarks visited</div>
            </div>
          </div>

          {visitedLandmarks.length > 0 && (
            <p style={{ margin: 0, fontSize: '0.82rem', opacity: 0.85 }}>
              {visitedLandmarks.map((l) => l.name).join(' · ')}
            </p>
          )}
        </div>

        <button className="btn btn-primary btn-block" style={{ marginTop: 16 }} onClick={share} disabled={sharing}>
          {'\u{1F4E4}'} Share
        </button>
        {/* The story-format image (item 20): the first visited stop with a
            credited stored photo (never Google's), the trip, its stops.
            Still no points figure (see above). Once a stop's been visited. */}
        {visitedLandmarks.length > 0 && (
          <button type="button" className="btn btn-ghost btn-block" style={{ marginTop: 8 }} onClick={() => setImageOpen(true)}>
            Share image
          </button>
        )}
        {imageOpen && (
          <ShareImageSheet
            getImage={() =>
              createShareImage({
                variant: 'trip',
                title: regionName,
                visited: visitedLandmarks.length,
                stops: stopCount,
                date: new Date(),
                photo: visitedLandmarks.map(storedPhoto).find(Boolean) || null,
              })
            }
            share={{
              title: 'Landmark Hunters',
              text: `My ${regionName} trip on Landmark Hunters`,
              url: getLink ? () => getLink() : undefined,
            }}
            onClose={() => setImageOpen(false)}
          />
        )}
        {shareMsg && (
          <p className="screen-subtitle" style={{ textAlign: 'center', marginTop: 8, marginBottom: 0 }}>
            {shareMsg}
          </p>
        )}
        <button className="btn btn-ghost btn-block" style={{ marginTop: 8 }} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
