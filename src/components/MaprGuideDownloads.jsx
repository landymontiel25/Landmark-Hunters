// The download buttons under the one Mapr reply that recommends a city's
// guides (api/_lib/cityGuides.js puts `guide` on that reply only). One
// button per PDF; on the iPhone it opens the share sheet (Save to Files,
// Books), on the web it downloads (src/lib/guideDownload.js). A failed
// download says so under the buttons.
import { useState } from 'react';
import { downloadGuide } from '../lib/guideDownload';
import './MaprGuideDownloads.css';

const CITY_NAMES = { 'park-city': 'Park City' };

export default function MaprGuideDownloads({ guide }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const items = (Array.isArray(guide?.items) ? guide.items : []).filter((g) => g?.title && g?.url);
  if (!items.length) return null;
  const city = CITY_NAMES[guide.city] || '';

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

  return (
    <div className="mapr-guides" role="group" aria-label={city ? `${city} guides` : 'City guides'}>
      <div className="mapr-guides-buttons">
        {items.map((item) => (
          <button
            key={item.url}
            type="button"
            className="mapr-guide-btn"
            aria-label={`Download the ${city ? `${city} ` : ''}${item.title}, PDF`}
            aria-busy={busy === item.url}
            disabled={!!busy}
            onClick={() => get(item)}
          >
            <svg className="mapr-guide-icon" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
              <path d="M10 3v9m0 0-3.5-3.5M10 12l3.5-3.5M4 15.5h12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{busy === item.url ? 'Downloading…' : `Download ${item.title}`}</span>
          </button>
        ))}
      </div>
      {error && (
        <p className="mapr-guides-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
