// A city's PDF guides under its trip on the Itinerary screen (the trip card
// in the overview, a group trip's card, and the open trip): a small label
// ("Park City guides") and one photo card per PDF (owner, 2026-12-30): the
// guide's topic picture (src/data/guideCovers.js) with its title in white on
// the dark gradient and a round download icon, no "Download" word. The whole
// card is the button; its name says what it does ("Download the Park City
// City Guide, PDF"). While it downloads the icon turns into a still
// progress ring. The photo's credit is a caption line under the card,
// "Photo: <author>, <license>", linking to the photo's page and its license
// and what was changed ("cropped"); a collage has a line per part, "Photo:
// <landmark>, by <author>, ...", then "Cropped and combined, shared under
// CC BY-SA 4.0". On the iPhone a tap
// opens the share sheet (Save to Files, Books), on the web it downloads
// (src/lib/guideDownload.js), with the same busy and error states as Mapr's
// guide buttons (src/lib/useGuideDownload.js). The guides come from
// src/data/cityGuides.js through useCityGuides (owner, 2026-12-25); a city
// without any shows nothing. The Itinerary tab's Guides section
// (GuidesHome.jsx) shows each city with this same component.
import { useCityGuides } from '../lib/useCityGuides';
import { useGuideDownload } from '../lib/useGuideDownload';
import { coverChanges, coverCredits, guideCoverFor } from '../data/guideCovers';
import { safeHref } from '../lib/safeHref';
import CommonsCredit from './CommonsCredit';
import IconSwap from './IconSwap';
import './CityGuides.css';

// The card's round icon: the download (document with an arrow), and while
// it downloads a still progress ring (no spin, design-language section 8),
// crossfaded by IconSwap.
const GUIDE_ICONS = {
  idle: (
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
  ),
  busy: (
    <svg className="city-guide-icon city-guide-busy" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2.2" />
      <path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  ),
};

export default function CityGuides({ regionId, className = '', style }) {
  const { busy, error, get } = useGuideDownload();
  const { guidesFor, cityName } = useCityGuides();
  const items = guidesFor(regionId).filter((g) => g?.title && g?.url);
  if (!items.length) return null;
  const city = cityName(regionId);
  const label = `${city} guides`;

  return (
    <section className={`city-guides ${className}`.trim()} style={style} aria-label={label}>
      <p className="city-guides-label">{label}</p>
      <div className="city-guides-buttons">
        {items.map((item) => {
          const cover = guideCoverFor(item, regionId);
          const changes = coverChanges(cover);
          const loading = busy === item.url;
          return (
            <div key={item.url} className="city-guide">
              <div className="city-guide-card">
                <img className="city-guide-photo" src={cover.src} alt={cover.alt} loading="lazy" decoding="async" width="1600" height="900" />
                <button
                  type="button"
                  className="city-guide-btn"
                  aria-label={`Download the ${city} ${item.title}, PDF`}
                  aria-busy={loading}
                  disabled={!!busy}
                  onClick={() => get(item)}
                >
                  <span className="city-guide-text">{item.title}</span>
                  <span className="city-guide-icon-wrap" aria-hidden="true">
                    <IconSwap decorative state={loading ? 'busy' : 'idle'} icons={GUIDE_ICONS} />
                  </span>
                </button>
              </div>
              {coverCredits(cover).map((c) => (
                <CommonsCredit key={c.pageUrl} credit={c} subject={c.subject || null} note={changes.shareAlike ? null : changes.changes} className="city-guide-credit" />
              ))}
              {changes.shareAlike && (
                <span className="place-photo-credit city-guide-credit">
                  Cropped and combined, shared under{' '}
                  <a href={safeHref(changes.shareAlike.licenseUrl)} target="_blank" rel="noopener noreferrer">
                    {changes.shareAlike.license}
                  </a>
                </span>
              )}
            </div>
          );
        })}
      </div>
      {error && (
        <p className="city-guides-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
