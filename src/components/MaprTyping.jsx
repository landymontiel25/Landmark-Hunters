import { useEffect, useState } from 'react';

// Mapr's typing dots while it works on a reply (owner, 2026-12-31: a slow
// reply looked frozen). The dots move the whole time, also with Reduce
// Motion (a gentle opacity pulse instead of the bounce, theme.css), and
// after PROGRESS_AFTER_MS a line says what Mapr is doing. Shown only while
// a reply is on its way (Mapr.jsx renders it while busy), so the dots and
// the line go the moment a reply, an error or its Try again lands, and a
// new send starts the wait over.
export const PROGRESS_AFTER_MS = 8000;
export const PROGRESS_TEXT = "I'm checking the guides and the web…";

export default function MaprTyping() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), PROGRESS_AFTER_MS);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="chatlab-bubble chatlab-typing" role="status" aria-live="polite" aria-label={slow ? undefined : 'Mapr is working on a reply'}>
      <span aria-hidden="true"></span>
      <span aria-hidden="true"></span>
      <span aria-hidden="true"></span>
      {slow && <div className="chatlab-typing-note">{PROGRESS_TEXT}</div>}
    </div>
  );
}
