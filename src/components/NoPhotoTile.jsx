// The honest "No photo yet" tile (tasks A13/A14, 2026-12-31): shown when a
// place has no stored photo of itself and no Google photo that shows it. It
// replaces the blank grey box: the place's kind drawn as a line icon (a
// lift cabin on its cable for a lift, a slope for a run, a pin for anything else), "No
// photo yet" under it on a tile 96 px or wider, and the place's name on a
// roomy one, over a faint ridge line. Black on the light surface, white on
// the dark one (new-ui-live.css, section 9); no gold (it isn't Mapr, an
// action or progress). One image to VoiceOver: "<name>, no photo yet".
// Keeps the photo-tile / is-none / no-image-label hooks older CSS and tests
// use.
import { noPhotoKind } from '../lib/noPhotoKind';

function KindIcon({ kind }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' };
  return (
    <svg className="no-photo-tile-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {kind === 'lift' && (
        <g {...common}>
          <path d="M2.5 6.5l19-3.5" />
          <path d="M12 4.8V8" />
          <rect x="6.5" y="8" width="11" height="11.5" rx="2.5" />
          <path d="M6.5 13.5h11" />
        </g>
      )}
      {kind === 'run' && (
        <g {...common}>
          <path d="M2.5 19.5l6.5-11 4 6 2.5-3.5 6 8.5z" />
          <path d="M9 8.5l1.2 3.4-1.6 2.6 1.4 5" />
        </g>
      )}
      {kind === 'place' && (
        <g {...common}>
          <path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" />
          <circle cx="12" cy="10" r="2.3" />
        </g>
      )}
    </svg>
  );
}

// decorative: the tile sits beside the place's own name (a pick card, a
// row), so VoiceOver skips it, as it skips the photo there.
export default function NoPhotoTile({ landmark, className = '', style, label = true, name = false, tileRef, decorative = false }) {
  const kind = noPhotoKind(landmark);
  const title = landmark?.name || '';
  return (
    <div
      ref={tileRef}
      className={`${className} photo-tile is-none no-photo-tile no-photo-tile-${kind}`.trim()}
      style={style}
      {...(decorative ? { 'aria-hidden': 'true' } : { role: 'img', 'aria-label': title ? `${title}, no photo yet` : 'No photo yet' })}
      data-no-photo={kind}
    >
      {name && (
        <svg className="no-photo-tile-ridge" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <path d="M0 40V30l28-14 18 9 30-19 26 16 22-10 34 18 22-8 20 10v8z" />
        </svg>
      )}
      <KindIcon kind={kind} />
      {name && title && (
        <span className="no-photo-tile-name" aria-hidden="true">
          {title}
        </span>
      )}
      {label && (
        <span className="no-image-label" aria-hidden="true">
          No photo yet
        </span>
      )}
    </div>
  );
}
