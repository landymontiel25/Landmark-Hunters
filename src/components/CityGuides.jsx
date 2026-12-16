// A city's PDF guides under its trip on the Itinerary screen (the trip card
// in the overview, a group trip's card, and the open trip): a small label
// ("Park City guides") and one big full-width button per PDF, "Download City
// Guide". On the iPhone a tap opens the share sheet (Save to Files, Books), on
// the web it downloads (src/lib/guideDownload.js), with the same busy and
// error states as Mapr's guide buttons (src/lib/useGuideDownload.js). The
// guides come from src/data/cityGuides.js; a city without any shows nothing.
import { guideCityName, guidesFor } from '../data/cityGuides';
import { useGuideDownload } from '../lib/useGuideDownload';
import './CityGuides.css';

export default function CityGuides({ regionId, className = '', style }) {
  const { busy, error, get } = useGuideDownload();
  const items = guidesFor(regionId).filter((g) => g?.title && g?.url);
  if (!items.length) return null;
  const city = guideCityName(regionId);
  const label = `${city} guides`;

  return (
    <section className={`city-guides ${className}`.trim()} style={style} aria-label={label}>
      <p className="city-guides-label">{label}</p>
      <div className="city-guides-buttons">
        {items.map((item) => (
          <button
            key={item.url}
            type="button"
            className="city-guide-btn"
            aria-label={`Download the ${city} ${item.title}, PDF`}
            aria-busy={busy === item.url}
            disabled={!!busy}
            onClick={() => get(item)}
          >
            <svg className="city-guide-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path
                d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5M12 11v6m0 0-2.5-2.5M12 17l2.5-2.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="city-guide-text">{busy === item.url ? 'Downloading…' : `Download ${item.title}`}</span>
            <span className="city-guide-kind" aria-hidden="true">
              PDF
            </span>
          </button>
        ))}
      </div>
      {error && (
        <p className="city-guides-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
