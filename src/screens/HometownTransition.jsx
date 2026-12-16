import { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, CircleMarker, Marker, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ensurePlacePacks, usePlacePacksVersion } from '../lib/placePacks';
import { useUnits, formatDistance } from '../lib/UnitsContext';
import { useTheme } from '../lib/useTheme';
import { MaprSays } from '../components/MaprTutorial';
import CitySearch from '../components/CitySearch';
import { cityOptions, cityRequestFor } from '../lib/citySearch';
import { GoBackRow } from '../components/GoBack';
import { FIT_ZOOM_EVENT } from '../lib/useFitToScreen';
import ForwardReason from '../components/ForwardReason';
import { CHECKIN_POINTS, CITIES, SAY, cityById, cityName } from './officialOnboardingSteps';
import {
  hometownNotification,
  hometownSay,
  QUIET_RULE,
  SAMPLE_VISITED,
  cityPlaces,
  dailyLoop,
  homeAnchor,
  hometownPicks,
  HOMETOWN_TITLE,
  kindIcon,
  pickReason,
  saveLists,
  shockStat,
  visitedSample,
} from './officialOnboardingHometown';

// Moved out of OfficialOnboardingLab.jsx (owner, 2026-12-02): the Hometown
// Transition is no longer part of the Official Onboarding simulation (Test
// tab). HomeAsk, BackHome and Hometown are unchanged pieces, now their own
// module so the Test tab's own "Hometown Transition" subtab
// (HometownTransitionLab.jsx) and, later, the real app can reuse them.

// The onboarding's fit-to-screen zoom changed (useFitToScreen.js): Leaflet
// re-reads its box once the new zoom is drawn, so no grey band shows. It
// used to get a pretend window resize for this.
function FitZoomRefresh() {
  const map = useMap();
  useEffect(() => {
    let frame = 0;
    const refresh = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => map.invalidateSize({ animate: false }));
    };
    window.addEventListener(FIT_ZOOM_EVENT, refresh);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener(FIT_ZOOM_EVENT, refresh);
    };
  }, [map]);
  return null;
}

function Phone({ children, className = '' }) {
  return <div className={`tut-phone oo-phone ${className}`}>{children}</div>;
}

function NextButton({ onClick, children = 'Next', disabled = false, describedBy }) {
  return (
    <button type="button" className="btn btn-primary btn-block fr-tap" disabled={disabled} aria-describedby={describedBy} onClick={onClick}>
      {children} {'\u{2192}'}
    </button>
  );
}

// Mirrors OfficialOnboardingLab.jsx's catsOf: step 4's picks, else step 3's.
const catsOf = (d) => d.cats ?? d.chips ?? [];

// Step 9, Hometown Transition (owner, 2026-11-14): the home city's map,
// grey pins for every place not visited yet, the count in their own
// numbers, 3 picks near them from the same taste and category picks, and
// the daily companion loop. Nothing is saved.
// Act 3 (owner, 2026-11-14): onboarding only asks where home is, so Mapr
// knows it for later. No pitch here.
// One searchable city list (owner, 2026-12-07; was 6 chips and a "Somewhere
// else" menu): the cities already in the app, then any real city. Once one's
// picked, Mapr's reply sits right under it: SAY.homeSupported for an app city
// (data.home, its id), SAY.homeRequested for one that isn't in the app yet
// (data.homeRequest: { cityKey, cityLabel, country }, for onCityRequest).
// lines: Mapr's words over the question (onboarding passes its own).
// busy: Finish stays off while the host saves the pick.
// Onboarding (2026-12-11): onGoBack adds Go Back left of Finish, and
// keepPick shows a city already picked in the field (back on this step
// from the next one), so Finish works without picking it again.
export function HomeAsk({ data, set, note, onNext, lines = SAY.home, busy = false, onGoBack = null, keepPick = false }) {
  const reply = data.homeRequest ? SAY.homeRequested : data.home ? SAY.homeSupported : '';
  const initial = keepPick ? pickedCity(data) : null;
  return (
    <div className="tut nav-clear">
      <MaprSays lines={lines} />
      <CitySearch
        label="Your city"
        note={reply}
        initial={initial}
        // Edited after a pick: no city, no reply, Finish off until the next pick.
        onClear={() => set({ home: '', homeRequest: null, homeSaved: null, homePicks: [] })}
        onPick={(o) => {
          if (o.supported) {
            set({ home: o.id, homeRequest: null, homeSaved: null, homePicks: [] });
            note(`Hometown: ${o.label} (saved to the profile in a real run)`);
            return;
          }
          const request = cityRequestFor(o.suggestion);
          set({ home: '', homeRequest: request, homeSaved: null, homePicks: [] });
          note(`Hometown: ${request.cityLabel}, not in the app yet (a city request in a real run)`);
        }}
      />
      {/* In onboarding (it has Go Back), why Finish is off sits beside
          it; its line is always there. The Test tab's lab is as before. */}
      {onGoBack && <ForwardReason id="oo-home-why">{busy ? 'Saving your city…' : !(data.home || data.homeRequest) ? 'Pick your city to finish.' : ''}</ForwardReason>}
      <GoBackRow onBack={onGoBack}>
        <NextButton disabled={!(data.home || data.homeRequest) || busy} describedBy={onGoBack && (busy || !(data.home || data.homeRequest)) ? 'oo-home-why' : undefined} onClick={onNext}>
          Finish
        </NextButton>
      </GoBackRow>
    </div>
  );
}

// The city HomeAsk's field shows for a pick it already has: an app city by
// its own row's name, a requested one by its label.
function pickedCity(data) {
  if (data.homeRequest?.cityLabel) return { key: `g:${data.homeRequest.cityKey || data.homeRequest.cityLabel}`, label: data.homeRequest.cityLabel };
  if (!data.home) return null;
  const key = `app:${data.home}`;
  const label = cityOptions('').find((o) => o.key === key)?.label || cityById(data.home)?.label;
  return label ? { key, label } : null;
}

// Act 4, after the trip (owner, 2026-11-14): once they are back home, Mapr
// sends ONE notification. Tapping it opens the Hometown Transition screen.
export function BackHome({ data, note, onOpen }) {
  const packs = usePlacePacksVersion();
  useEffect(() => {
    ensurePlacePacks();
  }, []);
  const city = cityById(data.home) || CITIES[0];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const places = useMemo(() => cityPlaces(city), [city, packs]);
  const visited = Math.min(SAMPLE_VISITED, visitedSample(places).length);
  return (
    <div className="tut nav-clear">
      <p className="tut-small oo-later">Later, after a trip. Once you're back in {cityName(city)}, I'll send you this one notification, and only once.</p>
      <div className="oo-lock">
        <p className="oo-lock-time">9:41</p>
        <button
          type="button"
          className="oo-notif"
          onClick={() => {
            note('Opened the back-home notification');
            onOpen();
          }}
        >
          <span className="oo-notif-icon" aria-hidden="true">
            <img src="/logo.png" alt="" width="186" height="240" />
          </span>
          <span className="oo-notif-body">
            <span className="oo-notif-head">
              <strong>Landmark Hunters</strong>
              <span>now</span>
            </span>
            <span className="oo-notif-text">{hometownNotification(city, visited, places.length)}</span>
          </span>
        </button>
      </div>
      <p className="tut-small oo-later">Tap the notification to open it.</p>
    </div>
  );
}

const HOME_STILL = { dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, zoomControl: false };
const pickIcon = (n) => L.divIcon({ className: 'oo-home-pick', html: `<span>${n}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] });
// A plain gray map, so the grey pins carry it; the same Esri tile server as the route map.
// Follows the app's Light / Dark live (useTheme).
const tilesFor = (theme) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${theme === 'light' ? 'Light' : 'Dark'}_Gray_Base/MapServer/tile/{z}/{y}/{x}`;

// `visited` (optional): overrides the sample of "been to" places used for the
// map's gold dots and the shock-stat numbers. An array of landmark ids (the
// real app's own check-ins, say) or a count (how many of the city's best
// known places to sample). Left out, it keeps the Test tab's own sample
// (visitedSample(places)), so the lab's output is unchanged.
export function Hometown({ data, set, coords, note, onDone, visited: visitedOverride, labTitle }) {
  const { units } = useUnits();
  const packs = usePlacePacksVersion();
  const { theme } = useTheme();
  useEffect(() => {
    ensurePlacePacks();
  }, []);
  const city = cityById(data.home) || CITIES[0];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const places = useMemo(() => cityPlaces(city), [city, packs]);
  const visited = useMemo(() => {
    if (Array.isArray(visitedOverride)) {
      const ids = new Set(visitedOverride.map((v) => (v && typeof v === 'object' ? v.id : v)));
      return places.filter((l) => ids.has(l.id));
    }
    if (typeof visitedOverride === 'number') return visitedSample(places, visitedOverride);
    return visitedSample(places);
  }, [places, visitedOverride]);
  const anchor = homeAnchor(places, visited, coords);
  const picks = useMemo(() => hometownPicks(places, visited, catsOf(data), anchor), [places, visited, data.cats, data.chips, anchor?.lat, anchor?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  const seen = new Set(visited.map((l) => l.id));
  const pickIds = new Set(picks.map((p) => p.place.id));
  const bounds = places.length ? L.latLngBounds(places.map((l) => [l.lat, l.lng])) : null;
  const loop = dailyLoop(picks[0]?.place, CHECKIN_POINTS);
  const save = (list) => {
    set({ homeSaved: list.label, homePicks: picks.map((p) => p.place.name) });
    note(`Saved ${picks.map((p) => p.place.name).join(', ')} to "${list.label}" (pretend)`);
  };

  return (
    <div className="tut nav-clear oo-home">
      {labTitle && <h2 className="oo-section-title">{labTitle}</h2>}

      <Phone className="oo-home-phone">
        {bounds && (
          <MapContainer key={`${city.id}-${places.length}`} className="oo-home-map" bounds={bounds} boundsOptions={{ padding: [18, 18] }} zoomSnap={0.1} attributionControl={false} {...HOME_STILL}>
            <FitZoomRefresh />
            <TileLayer url={tilesFor(theme)} maxZoom={16} />
            {/* Grey first, so the gold "been there" dots sit on top. */}
            {[...places.filter((l) => !pickIds.has(l.id) && !seen.has(l.id)), ...visited]
              .map((l) => (
                <CircleMarker
                  key={l.id}
                  center={[l.lat, l.lng]}
                  radius={seen.has(l.id) ? 5 : 3}
                  pathOptions={seen.has(l.id) ? { color: '#ffffff', weight: 1.5, fillColor: '#c9971a', fillOpacity: 1 } : { stroke: false, fillColor: '#9a9a9a', fillOpacity: 0.75 }}
                />
              ))}
            {picks.map((p, i) => (
              <Marker key={p.place.id} position={[p.place.lat, p.place.lng]} icon={pickIcon(i + 1)} title={p.place.name} />
            ))}
          </MapContainer>
        )}
        <p className="oo-home-legend">
          <span className="oo-dot grey" /> Not yet <span className="oo-dot gold" /> Been there
        </p>
      </Phone>

      <p className="oo-home-stat" role="status">
        You've been to {shockStat(city, Math.min(SAMPLE_VISITED, visited.length), places.length)}.
      </p>
      <p className="tut-small oo-home-sample">"Been to" is a sample in Test: the {SAMPLE_VISITED} best known places. A real run counts your own check-ins.</p>

      <MaprSays lines={hometownSay(city, Math.min(SAMPLE_VISITED, visited.length), places.length)} />

      <h3 className="oo-home-h3">{HOMETOWN_TITLE}</h3>
      <div className="oo-home-picks" role="list" aria-label={HOMETOWN_TITLE}>
        {picks.map((p, i) => (
          <div key={p.place.id} className="oo-home-pick-row" role="listitem">
            <span className="oo-home-num">{i + 1}</span>
            <span className="oo-home-text">
              <strong>{p.place.name}</strong>
              <span>
                {kindIcon(p.kind)} {pickReason(p.kind, catsOf(data))}
                {p.meters != null && ` · ${formatDistance(p.meters, units)}${anchor?.here ? ' from you' : ''}`}
              </span>
            </span>
          </div>
        ))}
      </div>

      <div className="oo-home-save" role="group" aria-label="Save the 3 picks">
        {saveLists(city).map((list) => (
          <button key={list.id} type="button" className={`fr-chip oo-option ${data.homeSaved === list.label ? 'on' : ''}`} aria-pressed={data.homeSaved === list.label} onClick={() => save(list)}>
            {data.homeSaved === list.label ? `\u{2713} Saved to ${list.label}` : `Save to ${list.label}`}
          </button>
        ))}
      </div>

      <h3 className="oo-home-h3">Every day, I come with you</h3>
      <ol className="oo-loop">
        {loop.map((s) => (
          <li key={s.id}>
            <span className="oo-loop-when">{s.when}</span>
            <span className="oo-loop-what">{s.what}</span>
            <span className="oo-loop-note">{s.sample}</span>
          </li>
        ))}
      </ol>
      <p className="oo-proof">{QUIET_RULE}</p>

      <NextButton onClick={onDone}>Show me my city</NextButton>
    </div>
  );
}
