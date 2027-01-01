import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { shareImage, shareToStory, storiesTargets, STORY_TARGETS } from '../lib/shareStories';
import { shareLink } from '../lib/share';

// The share image sheet (item 20, 2026-12-15): a preview of the story image
// (shareImage.js) and how to send it. With STORIES_DIRECT off (featureFlags.js)
// that's one "Share image" button: the phone's share sheet, where Instagram
// and Facebook show up. On, in the iPhone app, "Share to Instagram Stories"
// and "Share to Facebook Stories" for each app that's installed, with
// "Share image" still under them.
//   getImage(): Promise<Blob>, the image (made once, when the sheet opens)
//   share: { title, text, url? } that goes with it (url may be a function
//   returning a Promise, for a link that has to be made first)
//   linkOnly: also offer "Share link only" (the link without the image,
//   lib/share.js), for when the image isn't wanted or couldn't be made
export default function ShareImageSheet({ getImage, share = {}, onClose, linkOnly = false }) {
  const [blob, setBlob] = useState(null);
  const [preview, setPreview] = useState(null);
  const [failed, setFailed] = useState(false);
  const [targets, setTargets] = useState([]);
  const [busy, setBusy] = useState(null);
  const [note, setNote] = useState(null);
  const getImageRef = useRef(getImage);

  useEffect(() => {
    let cancelled = false;
    let url = null;
    Promise.resolve()
      .then(() => getImageRef.current())
      .then((b) => {
        if (cancelled || !b) return;
        setBlob(b);
        if (typeof URL?.createObjectURL === 'function') {
          url = URL.createObjectURL(b);
          setPreview(url);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    storiesTargets().then((t) => {
      if (!cancelled) setTargets(t);
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  // Messages ("Link copied", "Image saved") show in the sheet, under its buttons.
  const sheetNote = { show: (message) => setNote(message) };

  const details = async () => {
    let url = share.url;
    if (typeof url === 'function') {
      try {
        url = await url();
      } catch {
        url = null; // no link (offline, say): the image still goes
      }
    }
    return { title: share.title, text: share.text, url: url || undefined };
  };

  const sendImage = async () => {
    if (!blob || busy) return;
    setBusy('image');
    setNote(null);
    try {
      await shareImage({ blob, ...(await details()), toast: sheetNote });
    } finally {
      setBusy(null);
    }
  };

  const sendLink = async () => {
    if (busy) return;
    setBusy('link');
    setNote(null);
    try {
      await shareLink({ ...(await details()), toast: sheetNote });
    } finally {
      setBusy(null);
    }
  };

  const sendStory = async (target) => {
    if (!blob || busy) return;
    setBusy(target);
    setNote(null);
    try {
      await shareToStory({ target, blob });
    } catch {
      // The app wouldn't open: the share sheet instead.
      await shareImage({ blob, ...(await details()), toast: sheetNote });
    } finally {
      setBusy(null);
    }
  };

  return createPortal(
    <div className="modal-backdrop share-image-backdrop" onClick={() => !busy && onClose()}>
      <div className="modal-card share-image-sheet" aria-label="Share image" onClick={(e) => e.stopPropagation()}>
        <h3 className="share-image-title">Share image</h3>
        <div className="share-image-frame">
          {preview ? (
            <img className="share-image-preview" src={preview} alt="The image you're about to share" />
          ) : (
            <p className="share-image-wait" role="status">
              {failed ? "Couldn't make the image. Close this and try again." : 'Making your image…'}
            </p>
          )}
        </div>
        {targets.map((t, i) => (
          <button
            key={t}
            type="button"
            className={`btn btn-block ${i === 0 ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => sendStory(t)}
            disabled={!blob || !!busy}
            aria-busy={busy === t || undefined}
          >
            {/* Words, not a bare wait, while the app or share sheet opens. */}
            {busy === t ? 'Opening…' : STORY_TARGETS[t]}
          </button>
        ))}
        <button
          type="button"
          className={`btn btn-block ${targets.length ? 'btn-ghost' : 'btn-primary'}`}
          onClick={sendImage}
          disabled={!blob || !!busy}
          aria-busy={busy === 'image'}
        >
          {busy === 'image' ? 'Opening share sheet…' : 'Share image'}
        </button>
        {linkOnly && share.url && (
          <button type="button" className="btn btn-ghost btn-block" onClick={sendLink} disabled={!!busy} aria-busy={busy === 'link'}>
            {busy === 'link' ? 'Opening share sheet…' : 'Share link only'}
          </button>
        )}
        {note && (
          <p className="screen-subtitle share-image-note" role="status">
            {note}
          </p>
        )}
        <button type="button" className="btn btn-ghost btn-block" onClick={onClose} disabled={!!busy}>
          Cancel
        </button>
      </div>
    </div>,
    document.body
  );
}
