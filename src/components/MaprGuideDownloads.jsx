// The download buttons under the one Mapr reply that recommends a city's
// guides (api/_lib/cityGuides.js puts `guide` on that reply only). One
// button per PDF, the download icon and the guide's title (no "Download"
// word, owner 2026-12-30; the button's name still says it; a spinner
// while it downloads); on the iPhone it opens the share sheet (Save to Files,
// Books), on the web it downloads (src/lib/guideDownload.js). A failed
// download says so under the buttons (src/lib/useGuideDownload.js, shared
// with the city guides under a trip, CityGuides.jsx).
import { guideCityName } from '../data/cityGuides';
import { useGuideDownload } from '../lib/useGuideDownload';
import './MaprGuideDownloads.css';

export default function MaprGuideDownloads({ guide }) {
  const { busy, error, get } = useGuideDownload();
  const items = (Array.isArray(guide?.items) ? guide.items : []).filter((g) => g?.title && g?.url);
  if (!items.length) return null;
  const city = guideCityName(guide.city);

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
            {busy === item.url ? (
              <svg className="mapr-guide-icon mapr-guide-spinner" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
                <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth="1.8" />
                <path d="M10 3a7 7 0 0 1 7 7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            ) : (
              <svg className="mapr-guide-icon" viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
                <path d="M10 3v9m0 0-3.5-3.5M10 12l3.5-3.5M4 15.5h12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
            <span>{item.title}</span>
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
