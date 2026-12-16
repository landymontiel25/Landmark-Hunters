import { useState } from 'react';
import { downloadGuide } from './guideDownload';

// The busy and error states behind every guide download button (Mapr's
// buttons under its guide reply, the city guides under a trip). One download
// at a time; a failed one says so in `error` until the next tap.
export function useGuideDownload() {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');

  const get = async (item) => {
    if (busy) return;
    setBusy(item.url);
    setError('');
    try {
      await downloadGuide(item);
    } catch (e) {
      console.warn('guide download failed:', e?.message || e);
      setError(`Couldn't download the ${item.title}. Check your connection and try again.`);
    } finally {
      setBusy(null);
    }
  };

  return { busy, error, get };
}
