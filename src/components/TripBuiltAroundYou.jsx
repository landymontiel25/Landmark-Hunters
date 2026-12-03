import { useId } from 'react';
import './TripBuiltAroundYou.css';

// Official Onboarding, Act 1 Scene 1 (owner, 2026-12-03): "A trip built
// around you" drawn in vector, replacing the raster infographic the owner
// found childish. Your interests, your time and your adventure flow into
// Mapr, which turns them into a route on a city map. Text is HTML so it
// stays sharp and themes with the page; the drawing is inline SVG in gold
// line work. The whole thing reads as one image to a screen reader.

const TRIP_INPUTS = [
  { id: 'interests', label: 'Your interests', icon: <HeartIcon /> },
  { id: 'time', label: 'Your time', icon: <ClockIcon /> },
  { id: 'adventure', label: 'Your adventure', icon: <CompassIcon /> },
];

// The 3 stops on the sample route, in map units (viewBox 360 x 160).
const TRIP_STOPS = [
  { x: 62, y: 112 },
  { x: 178, y: 84 },
  { x: 312, y: 30 },
];
const ROUTE = 'M62 112 C110 112 128 82 178 84 C228 86 262 40 312 30';

const DEFAULT_LABEL = 'A trip built around you: your interests, your time and your adventure go into Mapr, which turns them into your personalized itinerary.';

export default function TripBuiltAroundYou({ label = DEFAULT_LABEL }) {
  return (
    <div className="tbay" role="img" aria-label={label}>
      <p className="tbay-title">A trip built around you</p>
      <ul className="tbay-inputs">
        {TRIP_INPUTS.map((t) => (
          <li key={t.id} className="tbay-input">
            {t.icon}
            <span className="tbay-input-label">{t.label}</span>
          </li>
        ))}
      </ul>
      <svg className="tbay-connect" viewBox="0 0 300 36" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path d="M50 0 V12 Q50 20 60 20 H140 Q150 20 150 28 V36" />
        <path d="M250 0 V12 Q250 20 240 20 H160 Q150 20 150 28 V36" />
        <path d="M150 0 V36" />
      </svg>
      <svg className="tbay-mapr-pin" viewBox="0 0 48 60" aria-hidden="true" focusable="false">
        <path d="M24 57 C20 48 6 38 6 24 A18 18 0 1 1 42 24 C42 38 28 48 24 57 Z" />
        <text x="24" y="29.5" textAnchor="middle">
          LH
        </text>
      </svg>
      <span className="tbay-mapr">Mapr</span>
      <svg className="tbay-arrow" viewBox="0 0 16 20" aria-hidden="true" focusable="false">
        <path d="M8 2 V17 M3 12 L8 17 L13 12" />
      </svg>
      <CityMap />
      <p className="tbay-caption">Your personalized itinerary</p>
    </div>
  );
}

function HeartIcon() {
  return (
    <svg className="tbay-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 20s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 5.8-8 11-8 11z" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg className="tbay-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 4.6 V5.8 M19.4 12 H18.2 M12 19.4 V18.2 M4.6 12 H5.8 M12 7.5 V12 L15.2 9.8" />
    </svg>
  );
}

function CompassIcon() {
  return (
    <svg className="tbay-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9" />
      <path d="M15.6 8.4 L13.3 13.3 L8.4 15.6 L10.7 10.7 Z" />
      <circle className="tbay-icon-dot" cx="12" cy="12" r="0.9" />
    </svg>
  );
}

// A calm, made-up city in the spirit of the owner's reference: an uneven
// street grid turned a few degrees, a pair of curving highways, a bay with
// a marina and an island, the sea with a beach, and the route with its 3
// stops on top. Every value is fixed, so every render draws the same city.
const STEP_X = [15, 19, 13, 17, 22, 14, 16, 20, 12, 18];
const STEP_Y = [12, 15, 11, 14, 17, 12, 13];
const GRID = (() => {
  const v = [];
  const h = [];
  const blocks = [];
  for (let x = -40, k = 0; x <= 400; x += STEP_X[k % STEP_X.length], k += 1) v.push(x);
  for (let y = -40, k = 0; y <= 200; y += STEP_Y[k % STEP_Y.length], k += 1) h.push(y);
  for (let i = 0; i < v.length - 1; i += 1) {
    for (let j = 0; j < h.length - 1; j += 1) {
      const n = (i * 73 + j * 151) % 17;
      if (n > 9) continue;
      const bw = v[i + 1] - v[i];
      const bh = h[j + 1] - h[j];
      blocks.push({ x: v[i] + 2, y: h[j] + 2, w: Math.max(4, bw - 5 - (n % 3) * 2), h: Math.max(3, bh - 5 - (n % 2) * 2), tone: n % 4 === 0 });
      if (n < 3) blocks.push({ x: v[i + 1] - 6, y: h[j + 1] - 6, w: 3.5, h: 3.5, tone: true });
    }
  }
  return { v, h, blocks };
})();

// Marina finger piers along the bottom of each dock.
const PIERS = [272, 279, 286, 293, 300];

function CityMap() {
  const clip = `tbay-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg className="tbay-map" viewBox="0 0 360 160" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={clip}>
          <rect width="360" height="160" rx="6" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect className="tbay-land" width="360" height="160" />
        <g transform="rotate(-6 180 80)">
          {GRID.blocks.map((b) => (
            <rect key={`${b.x}-${b.y}-${b.w}`} className={b.tone ? 'tbay-building dark' : 'tbay-building'} x={b.x} y={b.y} width={b.w} height={b.h} rx="0.6" />
          ))}
          {GRID.v.map((x, i) => (
            <line key={`v${x}`} className={i % 4 === 0 ? 'tbay-street major' : 'tbay-street'} x1={x} y1="-40" x2={x} y2="200" />
          ))}
          {GRID.h.map((y, i) => (
            <line key={`h${y}`} className={i % 4 === 2 ? 'tbay-street major' : 'tbay-street'} x1="-40" y1={y} x2="400" y2={y} />
          ))}
        </g>
        <path className="tbay-avenue" d="M8 160 C34 116 30 64 76 0" />
        <path className="tbay-avenue" d="M22 160 C46 118 44 68 90 0" />
        <path className="tbay-avenue thin" d="M0 70 C70 62 140 100 236 44 C262 30 288 16 300 0" />
        {/* The sea, with a strip of beach along the shore. */}
        <path className="tbay-sand" d="M326 0 C318 30 330 60 322 90 C316 116 326 140 322 160" />
        <path className="tbay-water" d="M330 0 C322 30 334 60 326 90 C320 116 330 140 326 160 L360 160 L360 0 Z" />
        {/* The bay and harbor, organic shore. */}
        <path
          className="tbay-water"
          d="M118 160 C140 147 170 141 198 141 C216 141 226 134 232 124 C238 113 248 108 262 106 C274 104 280 96 286 88 C292 80 300 78 306 84 C303 104 302 132 308 160 Z"
        />
        {/* Marina: two docks off the quay, each with finger piers. */}
        <path className="tbay-land" d="M308 116 H270 a3.5 3.5 0 0 0 0 7 H308 Z" />
        <path className="tbay-land" d="M308 137 H262 a3.5 3.5 0 0 0 0 7 H308 Z" />
        {PIERS.map((x) => (
          <g key={x}>
            <rect className="tbay-land" x={x} y="122" width="2" height="6" />
            <rect className="tbay-land" x={x - 4} y="132" width="2" height="6" />
          </g>
        ))}
        {/* The island. */}
        <path className="tbay-land" d="M146 153 C149 146 166 143 182 144 C196 145 208 148 207 153 C206 158 192 161 174 161 C158 161 143 159 146 153 Z" />
        <path className="tbay-street" d="M150 152 C166 149 186 149 204 152" />
        <path className="tbay-street" d="M170 146 C171 151 171 156 169 161" />
        <path className="tbay-street" d="M188 146 C189 151 189 156 188 161" />
        <path className="tbay-route" d={ROUTE} />
        {TRIP_STOPS.map((s) => (
          <g key={`${s.x}-${s.y}`} className="tbay-stop" transform={`translate(${s.x} ${s.y})`}>
            <path d="M0 0 C-2 -5 -7 -8 -7 -13 A7 7 0 1 1 7 -13 C7 -8 2 -5 0 0 Z" />
            <circle cx="0" cy="-13" r="2.6" />
          </g>
        ))}
      </g>
    </svg>
  );
}
