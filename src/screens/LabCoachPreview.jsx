import { useEffect, useRef, useState } from 'react';
import PlanBuilder from '../components/planBuilder/PlanBuilder';
import MaprTabIcon from '../components/MaprTabIcon';
import { MaprLine } from '../components/NewUI';
import { PlusCoachHint, PlusCoachRing, TabCoachRing } from '../components/itineraryCoach/CoachVisuals';
import './LabCoachPreview.css';

// The Official Onboarding test's last screen (owner, 2026-12-07): what
// comes after onboarding, the map with the Itinerary coach, as a small
// phone. The coach's stage is plain state here, never the real coach's
// per-account storage: the ring starts on the Itinerary tab, tapping it
// moves the ring, three arrows and "You can build" to the +, and + opens
// the trip planner (lab mode, five steps with the check-in). Start Your
// Visit ends the coach. Nothing is saved, no account is read, and nothing
// navigates: the tab bar is buttons, not links.
//
// Props:
//   pretendHere  the lab's "Pretend I'm at the place", for the check-in
//   note(text)   the lab's log
//   onRestart    the lab's Restart

// The app's five tabs (components/BottomNav.jsx NAV_ITEMS), drawn.
const TABS = [
  { id: 'map', label: 'Map', icon: '\u{1F310}' },
  { id: 'landmarks', label: 'Landmarks', icon: '\u{1F4CD}' },
  { id: 'mapr', label: 'Mapr', icon: <MaprTabIcon /> },
  { id: 'itinerary', label: 'Itinerary', icon: '\u{1F5FA}\u{FE0F}' },
  { id: 'profile', label: 'Profile', icon: '\u{1F3C6}' },
];

// Mapr's one line over the phone, by the coach's stage.
const SAY = {
  tab: "Your trips live in the Itinerary tab. I've lit it up for you.",
  plus: "Tap + and I'll help you build a trip.",
  done: "That's your first trip. In a real run, I'd keep it in your Itinerary.",
};

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" />
    </svg>
  );
}

// The map tab: a drawn map with a few pins, nothing to tap.
function MapScreen() {
  return (
    <div className="lcp-map" role="img" aria-label="The map">
      <span className="lcp-pin lcp-pin--a" />
      <span className="lcp-pin lcp-pin--b" />
      <span className="lcp-pin lcp-pin--c" />
    </div>
  );
}

function PlainScreen({ title }) {
  return (
    <div className="lcp-screen">
      <h2 className="lcp-screen-title">{title}</h2>
    </div>
  );
}

// The Itinerary tab's header with its +, and the trips built here (in
// memory only).
function ItineraryScreen({ onPlus, coachOnPlus, trips }) {
  return (
    <div className="lcp-screen">
      <p className="oof-label">Your trips</p>
      <div className="lcp-head">
        <h2 className="lcp-screen-title">Itinerary</h2>
        <span className="itin-plus-wrap">
          <button type="button" className="itin-plus" aria-label="Build a trip" onClick={onPlus}>
            <PlusIcon />
            {coachOnPlus && <PlusCoachRing />}
          </button>
          {coachOnPlus && <PlusCoachHint />}
        </span>
      </div>
      {trips.length ? (
        <ul className="lcp-trips">
          {trips.map((name, i) => (
            <li key={i} className="lcp-trip">
              {name}
            </li>
          ))}
        </ul>
      ) : (
        <p className="oof-note">No trips yet.</p>
      )}
    </div>
  );
}

export default function LabCoachPreview({ pretendHere = false, note = () => {}, onRestart }) {
  const [stage, setStage] = useState('tab');
  const [view, setView] = useState('map');
  const [building, setBuilding] = useState(false);
  const [trips, setTrips] = useState([]);
  const logged = useRef(false);
  // The trips started in this planner session: Back from the check-in and
  // Start Your Visit again hands over the same trip, listed once.
  const started = useRef(new Set());

  useEffect(() => {
    if (logged.current) return;
    logged.current = true;
    note('Coach: tab');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openTab = (id) => {
    setView(id);
    if (id === 'itinerary' && stage === 'tab') {
      setStage('plus');
      note('Coach: plus');
    }
  };
  const openPlanner = () => {
    started.current = new Set();
    setBuilding(true);
    note('Coach: opened the planner');
  };
  const closePlanner = (why = 'closed the planner') => {
    setBuilding(false);
    note(`Coach: ${why}`);
  };
  const startVisit = (trip) => {
    if (started.current.has(trip.name)) return;
    started.current.add(trip.name);
    setTrips((t) => [...t, trip.name]);
    note(`Start Your Visit: ${trip.name}, ${trip.stops.length} stops (not saved)`);
    if (stage !== 'done') {
      setStage('done');
      note('Coach: done (nothing saved)');
    }
  };
  const checkinProps = {
    mode: 'lab',
    pretendAtPlace: pretendHere,
    uid: null,
    guest: false,
    note,
    onSkip: () => closePlanner('not there yet, closed the planner'),
    onDone: (result) => closePlanner(result?.leaderboard ? 'Compete on the Leaderboard (a real run opens the Leaderboard)' : 'checked in, closed the planner'),
  };

  return (
    <div className="oof nav-clear lcp">
      <p className="oof-label">After onboarding</p>
      <h1 className="oof-title">The map</h1>
      <MaprLine>{SAY[stage]}</MaprLine>
      <div className="lcp-phone">
        {building ? (
          <div className="lcp-builder">
            <PlanBuilder mode="lab" withCheckin checkinProps={checkinProps} onStart={startVisit} onClose={() => closePlanner()} />
          </div>
        ) : (
          <>
            <div className="lcp-body">
              {view === 'map' ? (
                <MapScreen />
              ) : view === 'itinerary' ? (
                <ItineraryScreen onPlus={openPlanner} coachOnPlus={stage === 'plus'} trips={trips} />
              ) : (
                <PlainScreen title={TABS.find((t) => t.id === view).label} />
              )}
            </div>
            <div className="lcp-tabbar" role="group" aria-label="Tabs (preview)">
              {TABS.map((t) => (
                <button key={t.id} type="button" className={`lcp-tab ${view === t.id ? 'active' : ''}`} aria-pressed={view === t.id} onClick={() => openTab(t.id)}>
                  <span className="lcp-tab-icon" aria-hidden="true">
                    {t.icon}
                    {t.id === 'itinerary' && stage === 'tab' && <TabCoachRing />}
                  </span>
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <p className="oof-note">Nothing here is saved.</p>
      {onRestart && (
        <div className="oof-foot">
          <button type="button" className="oof-secondary" onClick={onRestart}>
            Restart
          </button>
        </div>
      )}
    </div>
  );
}
