import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useGeo } from '../lib/GeoContext';
import { ensurePlacePacks, usePlacePacksVersion } from '../lib/placePacks';
import { useUnits, formatDistance } from '../lib/UnitsContext';
import { radiusFor } from '../lib/checkinRules';
import { MaprBubble, MaprSays } from '../components/MaprTutorial';
import ConfettiBurst from '../components/ConfettiBurst';
import { LabSignUp, TutorialTabs } from './SignupTutorialLab';
import { Prepared, RouteMap } from './ExplainerImagesLab';
import LabSummary from './TutorialSummary';
import { pitchFor } from './officialOnboardingPitches';
import { requestAppReview } from '../lib/appReview';
import HeardFromQuestion from '../components/HeardFromQuestion';
import TripBuiltAroundYou from '../components/TripBuiltAroundYou';
import { HEARD_FROM, cleanHeardFromOther } from '../lib/heardFromOptions';
import {
  CHECKIN_POINTS,
  CITIES,
  TRAVELER_QUESTIONS,
  reviewDeclined,
  setReviewDeclined,
  INTRO,
  OO_STEPS,
  OO_TABS,
  OTHER_CITIES,
  SAY,
  CATEGORY_DELTA,
  answersFromCats,
  buildDay,
  cityCategories,
  cityById,
  cityName,
  cityScopeKey,
  emphasizeEveryTime,
  maprFollowUp,
  maprPrefs,
  nearestStop,
  planDay,
  reflectLine,
  routeMeters,
  shapeLines,
  summaryLines,
  tasteLabel,
} from './officialOnboardingSteps';
import { cityPlaces } from './officialOnboardingHometown';
import { HomeAsk } from './HometownTransition';

// Test tab "Official Onboarding" (owner, 2026-11-11): the Planner-first
// flow in 9 steps and three acts. Act 1 intro (problem + solution, city,
// taste pick), Act 2 climax (pick the categories you'd like to visit, Mapr
// repeats it back, the first Mapr day, the first check-in with the Always location ask and
// review ask), Act 3 (summary + a traveler question, then sign-up for the
// first time, with a tour of every tab). Same shell as the Planner and Game
// tutorials, which stay as they are for comparison. Nothing is saved: no
// account, no rating, no check-in, no city change. The summary shows what a
// real run would have saved. Words and route building: officialOnboardingSteps.js.

const empty = () => ({
  name: '',
  email: '',
  password: '',
  age: false,
  via: null,
  city: null,
  chips: null,
  cats: null, // step 4's picks; until then the taste picks stand in
  notes: '',
  places: [],
  stops: [],
  itinerary: null, // step 5's "Save to itinerary": { city, stops: [{ id, name, order }], meters, distance }, in memory only
  location: null, // 'prompt' | 'upgrade' | 'always' | 'allowed' (While Using) | 'not-now'
  checkedIn: false,
  review: null, // 'rated' | 'skipped'
  traveler: {}, // the summary's traveler questions: { kind, day, pace }
  maprPrefs: null, // Mapr's day settings from those answers (maprPrefs), in memory only
  home: null, // step 9's home city: required, nothing picked until the traveler picks one
  homePicks: [],
  homeSaved: null, // the list the 3 hometown picks were saved to
  heardFrom: null, // { id, other } from "How did you hear", or 'skipped' (never saved)
});

// The categories in play: step 4's picks, else step 3's.
const catsOf = (d) => d.cats ?? d.chips ?? [];

function Phone({ children, className = '' }) {
  return <div className={`tut-phone oo-phone ${className}`}>{children}</div>;
}

function NextButton({ onClick, children = 'Next', disabled = false }) {
  return (
    <button type="button" className="btn btn-primary btn-block fr-tap" disabled={disabled} onClick={onClick}>
      {children} {'\u{2192}'}
    </button>
  );
}

function Intro({ onDone }) {
  const [i, setI] = useState(0);
  const screen = INTRO[i];
  return (
    <div className="tut nav-clear">
      <p className="tut-count">
        Screen {i + 1} of {INTRO.length}
      </p>
      <MaprBubble>{screen.say}</MaprBubble>
      <Phone key={i} className={screen.vector ? 'oo-intro-card oo-intro-vector' : screen.image || screen.map ? 'oo-intro-card' : ''}>
        {screen.vector && <TripBuiltAroundYou label={screen.alt} />}
        {screen.image && <img className={`oo-intro-img ${screen.photo ? 'photo' : ''}`} src={screen.image} alt={screen.alt} />}
        {screen.map && <IntroMap />}
      </Phone>
      <NextButton onClick={() => (i === INTRO.length - 1 ? onDone() : setI(i + 1))}>{screen.button}</NextButton>
    </div>
  );
}

// Intro screen 3: the real map (satellite, the city's places as pins) with
// a real 3-stop Mapr day drawn as a blue route, the map's own blue (owner,
// 2026-11-14: was gold). Miami until a city is picked.
function IntroMap() {
  const packs = usePlacePacksVersion();
  useEffect(() => {
    ensurePlacePacks();
  }, []);
  const city = CITIES[0];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stops = useMemo(() => buildDay(city, ['history-culture', 'food', 'parks-nature'], []), [packs]);
  const others = useMemo(() => {
    if (stops.length < 2) return [];
    const box = L.latLngBounds(stops.map((st) => [st.lat, st.lng])).pad(0.6);
    const ids = new Set(stops.map((st) => st.id));
    return cityPlaces(city).filter((l) => !ids.has(l.id) && box.contains([l.lat, l.lng])).slice(0, 120);
  }, [stops]); // eslint-disable-line react-hooks/exhaustive-deps
  if (stops.length < 2) return null;
  // One you-are-here dot (owner, 2026-12-03), at a fixed sample point just
  // before stop 1, on the far side from stop 2, so the day starts where you
  // stand. Nothing here asks for location, and your real spot is rarely in
  // the sample city.
  const [a, b] = stops;
  const you = [a.lat + (a.lat - b.lat) * 0.35, a.lng + (a.lng - b.lng) * 0.35];
  return (
    <div className="oo-intro-map" role="img" aria-label={`A real Mapr day in ${cityName(city)}: ${stops.map((st) => st.name).join(', then ')}`}>
      <RouteMap stops={stops} others={others} color="#0a84ff" className="intro-map oo-intro-map-inner" untangle you={you} onOpen={() => {}} />
    </div>
  );
}

function CityPick({ value, onPick }) {
  const [other, setOther] = useState(false);
  return (
    <div className="tut nav-clear">
      <MaprSays lines={SAY.city} />
      <Phone>
        <div className="oo-options" role="radiogroup" aria-label="City">
          {CITIES.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={value === c.id} className={`fr-chip oo-option ${value === c.id ? 'on' : ''}`} onClick={() => onPick(c.id)}>
              {c.label}
            </button>
          ))}
          <button type="button" className={`fr-chip oo-option ${other ? 'on' : ''}`} aria-expanded={other} onClick={() => setOther(!other)}>
            Pick another city
          </button>
          {other && (
            <select className="oo-select" aria-label="Another city" value={OTHER_CITIES.some((c) => c.id === value) ? value : ''} onChange={(e) => e.target.value && onPick(e.target.value)}>
              <option value="">Choose a city</option>
              {OTHER_CITIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          )}
        </div>
      </Phone>
    </div>
  );
}

// Step 3: every category the app has places for in this city, with its icon
// (it replaced the taste pick, owner 2026-11-15). A tap is a tiny win: +10 on
// that kind of place.
function CategoryPick({ city, initial, onNext }) {
  const options = cityCategories(city);
  const [picked, setPicked] = useState(initial);
  const [win, setWin] = useState(null);
  const toggle = (c) => {
    const on = picked.includes(c.id);
    setPicked(on ? picked.filter((x) => x !== c.id) : [...picked, c.id]);
    setWin(on ? null : { key: `${c.id}-${picked.length}`, label: c.label });
  };
  return (
    <div className="nav-clear">
      <MaprSays lines={SAY.categories} />
      <div className="oo-progress-row">
        <p className="oo-progress-line" role="status">
          {picked.length} picked
        </p>
        {win && (
          <span key={win.key} className="oo-win up" aria-live="polite">
            +{CATEGORY_DELTA} {win.label}
          </span>
        )}
      </div>
      <div className="oo-cats" role="group" aria-label="Categories you'd like to visit">
        {options.map((c) => (
          <button key={c.id} type="button" className={`oo-cat ${picked.includes(c.id) ? 'on' : ''}`} aria-pressed={picked.includes(c.id)} onClick={() => toggle(c)}>
            <span className="oo-cat-icon" aria-hidden="true">
              {c.icon}
            </span>
            <span className="oo-cat-name">{c.label}</span>
            <span className="oo-cat-count">{c.count} places</span>
          </button>
        ))}
      </div>
      <div className="oo-gap" />
      <NextButton onClick={() => onNext(picked)} />
    </div>
  );
}

function CheckIn({ data, set, coords, pretend, note, onNext }) {
  const { units } = useUnits();
  const nearest = nearestStop(data.stops, coords);
  if (!nearest) return <MaprBubble>Build your day first (step 6).</MaprBubble>;
  const meters = pretend ? 0 : nearest.meters;
  const inside = meters != null && meters <= radiusFor(nearest.place);

  if (!data.location) {
    return (
      <div className="tut nav-clear">
        <MaprSays lines={SAY.primer} />
        <Phone>
          <div className="tut-hero" aria-hidden="true">
            {'\u{1F4CD}'}
          </div>
          <div className="tut-screen-title">Location, Always</div>
          <p className="tut-small">To check you in at {nearest.place.name} and spot places as you pass them.</p>
        </Phone>
        <NextButton
          onClick={() => {
            set({ location: 'prompt' });
            note('Tapped allow on the location primer');
          }}
        >
          Allow location
        </NextButton>
        <button
          type="button"
          className="btn btn-ghost btn-block"
          style={{ marginTop: 10 }}
          onClick={() => {
            set({ location: 'not-now' });
            note('Not now on the location primer');
          }}
        >
          Not now
        </button>
      </div>
    );
  }

  if (data.location === 'prompt') {
    const answer = (how) => {
      set({ location: how === 'deny' ? 'not-now' : how === 'Allow While Using App' ? 'upgrade' : 'allowed' });
      note(how === 'deny' ? "iOS prompt: Don't Allow (pretend)" : `iOS prompt: ${how} (pretend)`);
    };
    return (
      <div className="tut nav-clear">
        <MaprSays lines={SAY.promptFirst} />
        <Phone>
          <div className="tut-dialog">
            <strong>Allow "Landmark Hunters" to use your location?</strong>
            <button type="button" className="tut-dialog-btn oo-dialog-btn" onClick={() => answer('Allow Once')}>
              Allow Once
            </button>
            <button type="button" className="tut-dialog-btn oo-dialog-btn tut-pulse" onClick={() => answer('Allow While Using App')}>
              Allow While Using App
            </button>
            <button type="button" className="tut-dialog-btn oo-dialog-btn" onClick={() => answer('deny')}>
              Don't Allow
            </button>
          </div>
        </Phone>
      </div>
    );
  }

  // iOS's second question, right after While Using: the upgrade to Always.
  if (data.location === 'upgrade') {
    const answer = (always) => {
      set({ location: always ? 'always' : 'allowed' });
      note(always ? 'iOS prompt: Change to Always Allow (pretend)' : 'iOS prompt: Keep Only While Using (pretend)');
    };
    return (
      <div className="tut nav-clear">
        <MaprSays lines={SAY.promptAlways} />
        <Phone>
          <div className="tut-dialog">
            <strong>Allow "Landmark Hunters" to also use your location even when you're not using the app?</strong>
            <button type="button" className="tut-dialog-btn oo-dialog-btn" onClick={() => answer(false)}>
              Keep Only While Using
            </button>
            <button type="button" className="tut-dialog-btn oo-dialog-btn tut-pulse" onClick={() => answer(true)}>
              Change to Always Allow
            </button>
          </div>
        </Phone>
      </div>
    );
  }

  if (data.checkedIn) {
    return (
      <div className="tut nav-clear">
        <div className="oo-celebrate">
          <span className="oo-points">
            +{CHECKIN_POINTS}
            <ConfettiBurst />
          </span>
        </div>
        <MaprSays lines={SAY.checkinWin} />
        {/* TRIAL: the switch always shows here (owner, 2026-11-15: it hid
            after "Not yet" or an answer, so the trial was hard to find). */}
        {!data.review && !reviewDeclined() && <ReviewAsk set={set} note={note} />}
        {(data.review === 'rated' || data.review === 'previewed') && <MaprSays lines={SAY.reviewThanks} />}
        {data.review === 'previewed' && (
          <p className="tut-small oo-review-note" role="note">
            {SAY.reviewPreviewNote}
          </p>
        )}
        {(data.review || reviewDeclined()) && <NextButton onClick={() => onNext('After the first check-in')}>Next</NextButton>}
        {data.review !== 'rated' && data.review !== 'previewed' && reviewDeclined() && (
          <button
            type="button"
            className="oo-review-reset"
            onClick={() => {
              setReviewDeclined(false);
              set({ review: null });
              note('Showed the review ask again (Test only)');
            }}
          >
            Show the ask again (Test only)
          </button>
        )}
      </div>
    );
  }

  const away = meters == null ? null : formatDistance(meters, units);
  return (
    <div className="tut nav-clear">
      <MaprBubble>
        {data.location === 'not-now' || meters == null
          ? `Check in at ${nearest.place.name} when you're there.`
          : inside
            ? `You're at ${nearest.place.name}. Check in now.`
            : `You're ${away} away. Check in when you're there.`}
      </MaprBubble>
      <Phone>
        <div className="fr-checkin">
          <strong className="fr-place">{nearest.place.name}</strong>
          {away && (
            <p className={`fr-pill ${inside ? 'here' : ''}`} role="status">
              {inside ? "You're here" : `${away} away`}
            </p>
          )}
        </div>
      </Phone>
      {inside && (data.location === 'always' || data.location === 'allowed') && (
        <NextButton
          onClick={() => {
            set({ checkedIn: true });
            note(`Checked in at ${nearest.place.name}, +${CHECKIN_POINTS} (pretend)`);
          }}
        >
          Check in now
        </NextButton>
      )}
      <button
        type="button"
        className="btn btn-ghost btn-block"
        style={{ marginTop: 10 }}
        onClick={() => onNext(`Skipped check-in; day saved, ${nearest.place.name} is the Day 2 hook`)}
      >
        Skip for now
      </button>
    </div>
  );
}

// The summary (owner, 2026-11-14): Mapr's two lines, then the traveler
// questions instead of a commitment one (there's no commitment in
// traveling). One question per page (owner, 2026-12-03): the next page only
// opens once this one is answered, with a Next that stays off until then,
// like the city step, and a Back to change an earlier answer. The last page shows Mapr's settings from the answers
// and the day re-planned with them.
// The review ask (owner, 2026-11-15), at the peak: right after the first
// check-in win, never at launch. "Yes, I love it" opens Apple's own review
// prompt (requestAppReview), nothing of ours: no stars, no comment box, no
// Submit, and never "five stars" by name, so the App Store build passes
// review. In a browser there's no system prompt, so Test says what would
// happen. "Not yet" skips it and it isn't asked again this session.

function ReviewAsk({ set, note }) {
  return (
    <>
      <MaprSays lines={SAY.review} />
      <div className="oo-options oo-review-ask" role="group" aria-label="Leave a review?">
        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={async () => {
            const { shown, reason } = await requestAppReview();
            set({ review: shown ? 'rated' : 'previewed' });
            note(shown ? "Asked Apple's review prompt (Apple decides if it shows)" : `Yes to the review ask: Apple's prompt would open here (${reason === 'web' ? 'not on the web' : 'not available'})`);
          }}
        >
          Yes, I love it
        </button>
        <button
          type="button"
          className="fr-chip oo-option"
          onClick={() => {
            setReviewDeclined(true);
            set({ review: 'skipped' });
            note('Not yet on the review ask (not asked again this session)');
          }}
        >
          Not yet
        </button>
      </div>
    </>
  );
}

function Commit({ data, set, note, onNext }) {
  const { units } = useUnits();
  const answers = data.traveler || {};
  const total = TRAVELER_QUESTIONS.length;
  // Back on this step: open on the first question, answers kept.
  const [page, setPage] = useState(0);
  const top = useRef(null);
  const turn = (i) => {
    setPage(i);
    top.current?.scrollIntoView?.({ block: 'start' });
  };
  const city = cityById(data.city) || CITIES[0];
  if (page >= total) {
    const fmt = (m) => formatDistance(m, units);
    const day = planDay(city, catsOf(data), maprPrefs(answers));
    return (
      <div className="tut nav-clear" ref={top}>
        <MaprBubble>{maprFollowUp(answers, fmt)}</MaprBubble>
        <ul className="oo-shaped" aria-label="How your answers shape the day">
          {shapeLines(answers).map((l) => (
            <li key={l.id}>
              <strong>{l.answer}:</strong> {l.shapes}
            </li>
          ))}
        </ul>
        {day.length > 0 && (
          <div className="oo-shaped-day">
            <span className="oo-day-title">Your {cityName(city)} day</span>
            <ol className="oo-day-list">
              {day.map((s) => (
                <li key={s.id}>{s.name}</li>
              ))}
            </ol>
            <span className="oo-day-meta">
              {day.length} stops · {formatDistance(routeMeters(day), units)}
            </span>
          </div>
        )}
        <NextButton onClick={() => onNext('Answered the traveler questions')} />
        <BackLink onClick={() => turn(total - 1)} />
      </div>
    );
  }
  const q = TRAVELER_QUESTIONS[page];
  return (
    <div className="tut nav-clear" ref={top}>
      {page === 0 && <MaprSays lines={summaryLines({ city, chips: catsOf(data), loved: data.loved || [], stops: data.stops })} />}
      <p className="tut-count">
        Question {page + 1} of {total}
      </p>
      <div key={q.id} className="oo-question">
        <MaprSays lines={[q.ask]} />
        <div className="oo-options" role="radiogroup" aria-label={q.ask}>
          {q.options.map(({ label }) => {
            const on = answers[q.id] === label;
            return (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={on}
                className={`fr-chip oo-option oo-answer ${on ? 'on' : ''}`}
                onClick={() => {
                  const traveler = { ...answers, [q.id]: label };
                  set({ traveler, maprPrefs: maprPrefs(traveler) });
                  note(`${q.ask} ${label}`);
                }}
              >
                {label}
                {on && (
                  <span className="oo-answer-check" aria-hidden="true">
                    {'\u{2713}'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <NextButton disabled={!answers[q.id]} onClick={() => turn(page + 1)} />
      {page > 0 && <BackLink onClick={() => turn(page - 1)} />}
    </div>
  );
}

// Back to the question before, to change an answer.
function BackLink({ onClick }) {
  return (
    <button type="button" className="btn btn-ghost btn-block oo-back" onClick={onClick}>
      {'\u{2190}'} Back
    </button>
  );
}

function SignUp({ data, set, note, onDone }) {
  const [phase, setPhase] = useState(data.via ? 'tabs' : 'form');
  if (phase === 'form') {
    return (
      <div className="nav-clear">
        <MaprSays lines={SAY.signup} />
        <MaprBubble>{emphasizeEveryTime(SAY.everyTime[0])}</MaprBubble>
        <p className="oo-verify oo-rider" role="note">
          {'\u{1F3E0}'} {SAY.homeRider}
        </p>
        <LabSignUp
          googleFirst
          data={data}
          set={set}
          onDone={(via) => {
            set({ via });
            note(`Signed up (${via}, pretend)`);
            setPhase('tabs');
          }}
        />
      </div>
    );
  }
  if (phase === 'tabs') {
    return (
      <div>
        {data.via === 'email' && (
          <p className="oo-verify" role="note">
            {'\u{1F4E7}'} {SAY.verifyLater[0]}
          </p>
        )}
        <TutorialTabs
          stops={OO_TABS}
          onDone={() => {
            note('Finished the tab tour');
            setPhase('hook');
          }}
        />
      </div>
    );
  }
  return (
    <div className="tut nav-clear">
      {/* The owner's picture (owner, 2026-11-14): a traveler with a backpack
          and a map on the phone, gold pins down a sunset street. Full size. */}
      <figure className="oo-hook-photo">
        <img
          src="/onboarding/onboarding-see-you-tomorrow.jpg"
          alt="A traveler with a backpack looks at a map on their phone while gold pins float down a city street at sunset."
          width="820"
          height="1024"
          decoding="async"
        />
      </figure>
      <MaprSays lines={SAY.hook} />
      <NextButton onClick={onDone}>Finish</NextButton>
    </div>
  );
}

// Step 5, the first Mapr day (owner, 2026-12-03): two pages, one at a
// time, so nothing scrolls on an iPhone. Page 1 is Mapr's numbered list and
// the route map; page 2 is "Arrive prepared" and Save to itinerary. Saving
// keeps the day in this test's memory only: no Firestore, no localStorage,
// no sessionStorage.
function RouteScene({ city, data, units, onSave, onNext }) {
  const [page, setPage] = useState(0);
  const { stops, itinerary } = data;
  if (stops.length < 2) {
    return (
      <div className="tut nav-clear">
        <MaprBubble>I couldn't build a day here yet. Pick a city with more places.</MaprBubble>
        <NextButton onClick={onNext} />
      </div>
    );
  }
  const meters = routeMeters(stops);
  const distance = formatDistance(meters, units);
  const credits = stops.map((st) => st.introPhoto?.credit).filter(Boolean);
  return (
    <div className="tut nav-clear oo-page">
      <p className="tut-count">
        Page {page + 1} of 2
      </p>
      {page === 0 ? (
        <>
          <MaprBubble>
            <span className="oo-day-title">Your {cityName(city)} day</span>
            <ol className="oo-day-list">
              {stops.map((s) => (
                <li key={s.id}>{s.name}</li>
              ))}
            </ol>
            <span className="oo-day-meta">
              {stops.length} stops · {distance}
            </span>
          </MaprBubble>
          <div className="oo-day-map">
            <RouteMap stops={stops} untangle onOpen={() => {}} />
          </div>
          {/* The pins' photo credits, as their license requires (same line as Plan's). */}
          {credits.length > 0 && <p className="intro-map-credit">Photos: {credits.join(' · ')} (Wikimedia Commons)</p>}
          <NextButton onClick={() => setPage(1)} />
        </>
      ) : (
        <>
          <MaprBubble>
            Arrive prepared at {stops[0].name}. {pitchFor(stops[0])}
          </MaprBubble>
          <div className="oo-intro">
            <Prepared places={[stops[0]]} />
          </div>
          {/* One button: Save, then Next. The saved line is always in the
              page (empty until saved) so screen readers hear it, and the page
              is no taller after saving. */}
          <p className="oo-save-status" role="status" aria-live="polite">
            {itinerary ? `Saved to itinerary ${'\u{2713}'}` : ''}
          </p>
          {itinerary ? (
            <NextButton onClick={onNext} />
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-block fr-tap"
              onClick={() =>
                onSave({
                  city: city.id,
                  stops: stops.map((s, i) => ({ id: s.id, name: s.name, order: i + 1 })),
                  meters,
                  distance,
                })
              }
            >
              Save to itinerary
            </button>
          )}
        </>
      )}
    </div>
  );
}

export default function OfficialOnboardingLab() {
  const { coords } = useGeo();
  const { units } = useUnits();
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [data, setData] = useState(empty);
  const [log, setLog] = useState([]);
  const [pretend, setPretend] = useState(false);
  const set = (patch) => setData((d) => ({ ...d, ...patch }));
  const note = (text) => setLog((l) => [...l, `${new Date().toLocaleTimeString()}: ${text}`]);
  const labelOf = (i) => (i === OO_STEPS.length ? 'Done' : OO_STEPS[i].label);
  const go = (target, why) => {
    const i = typeof target === 'string' ? (target === 'done' ? OO_STEPS.length : OO_STEPS.findIndex((s) => s.id === target)) : target;
    const next = Math.max(0, Math.min(OO_STEPS.length, i));
    note(`${why}: ${labelOf(done ? OO_STEPS.length : step)} → ${labelOf(next)}`);
    setDone(next === OO_STEPS.length);
    setStep(Math.min(next, OO_STEPS.length - 1));
    // The first Mapr pick builds when you reach it, from what's picked so far.
    if (next >= OO_STEPS.findIndex((st) => st.id === 'route') && next < OO_STEPS.length) setData((d) => (d.stops.length ? d : { ...d, stops: buildDay(cityById(d.city) || CITIES[0], catsOf(d), []) }));
  };
  const restart = () => {
    setData(empty());
    setLog([]);
    setDone(false);
    setStep(0);
  };

  const id = done ? 'done' : OO_STEPS[step].id;
  const city = cityById(data.city);
  const deckCity = city || CITIES[0];

  return (
    <div>
      <div className="card section lab-controls">
        <div className="lab-controls-head">
          <strong>{'\u{1F9EA}'} Official Onboarding test</strong>
          <span className="tag">Nothing here is saved</span>
        </div>
        <div className="lab-steps">
          {OO_STEPS.map((s, i) => (
            <button
              key={s.id}
              type="button"
              className={`lab-step ${!done && i === step ? 'active' : ''} ${done || i < step ? 'done' : ''}`}
              title={`Act ${s.act}`}
              onClick={() => go(i, 'Jumped')}
            >
              {i + 1}. {s.label}
            </button>
          ))}
        </div>
        <div className="lab-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={restart}>
            {'\u{21BA}'} Restart
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={step === 0 && !done} onClick={() => go(done ? OO_STEPS.length - 1 : step - 1, 'Back')}>
            {'\u{2190}'} Back
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={done} onClick={() => go(step + 1, 'Next step')}>
            Next step {'\u{2192}'}
          </button>
        </div>
        <div className="lab-actions" style={{ marginTop: 8 }}>
          <label className="fr-toggle">
            <input type="checkbox" checked={pretend} onChange={(e) => setPretend(e.target.checked)} /> Pretend I'm at the place
          </label>
        </div>
      </div>

      {!done && <p className="oo-act">Act {OO_STEPS[step].act}</p>}

      {id === 'intro' && <Intro onDone={() => go('city', 'Watched the 3 intro screens')} />}
      {id === 'city' && (
        <>
          <CityPick
            value={data.city}
            onPick={(c) => {
              // A new city means a new list of categories and a new day.
              set({ city: c, stops: [], itinerary: null });
              note(`Picked ${cityById(c).label}: Map, Landmarks, Mapr and Itinerary open on ${cityScopeKey(cityById(c))} (pretend)`);
            }}
          />
          <NextButton disabled={!data.city} onClick={() => go('categories', `City: ${city?.label}`)} />
        </>
      )}
      {id === 'categories' && (
        <CategoryPick
          key={data.city || 'none'}
          city={city || deckCity}
          initial={catsOf(data)}
          onNext={(cats) => {
            set({ cats, stops: [], itinerary: null });
            go('reflect', cats.length ? `Picked ${cats.length} categories: ${cats.map(tasteLabel).join(', ')} (+${CATEGORY_DELTA} each)` : 'Picked no categories');
          }}
        />
      )}
      {id === 'reflect' && (
        <div className="nav-clear">
          <MaprBubble>{reflectLine(catsOf(data))}</MaprBubble>
          <MaprSays lines={SAY.notes} />
          <textarea
            className="rating-comment"
            aria-label="Anything else you love or hate"
            rows={4}
            maxLength={2000}
            placeholder="Optional, in your own words"
            value={data.notes}
            onChange={(e) => set({ notes: e.target.value })}
          />
          <p className="tut-small" style={{ margin: '6px 0 14px' }}>
            I keep your words exactly as you wrote them and use them everywhere I help you. They never get turned into tags.
          </p>
          <NextButton onClick={() => go('route', data.notes.trim() ? 'Added notes' : 'No notes')}>{data.notes.trim() ? 'Save & build my day' : 'Build my day'}</NextButton>
        </div>
      )}
      {id === 'route' && (
        <RouteScene
          city={city || deckCity}
          data={data}
          units={units}
          onSave={(itinerary) => {
            set({ itinerary });
            note(`Saved to itinerary: ${itinerary.stops.length} stops, ${itinerary.distance} (test only, not stored)`);
          }}
          onNext={() => go('checkin', data.itinerary ? 'Day saved to itinerary' : 'Day not saved')}
        />
      )}
      {id === 'checkin' && <CheckIn data={data} set={set} coords={coords} pretend={pretend} note={note} onNext={(why) => go('commit', why)} />}
      {id === 'commit' && <Commit data={data} set={set} note={note} onNext={(why) => go('signup', why)} />}
      {id === 'signup' && <SignUp data={data} set={set} note={note} onDone={() => go('home', 'Finished sign-up')} />}
      {id === 'home' && <HomeAsk data={data} set={set} note={note} onNext={() => go('heard', `Hometown: ${cityById(data.home)?.label}`)} />}
      {id === 'heard' && (
        // The real step's screen; a tap, Save or Skip only moves the test on.
        <HeardFromQuestion
          onAnswer={(answer, text) => {
            const other = answer === 'other' ? cleanHeardFromOther(text) : '';
            set({ heardFrom: { id: answer, other } });
            go('done', `Heard about us: ${HEARD_FROM.find((o) => o.id === answer)?.label}${other ? ` (${other})` : ''} (not saved)`);
          }}
          onSkip={() => {
            set({ heardFrom: 'skipped' });
            go('done', 'Skipped "How did you hear"');
          }}
        />
      )}
      {id === 'done' && (
        <>
          <MaprSays lines={SAY.done} />
          <LabSummary data={{ ...data, cards: [], answers: answersFromCats(catsOf(data)), skippedRating: !catsOf(data).length }} log={log} onRestart={restart} showPlaces={false} categories>
            <p>
              <strong>City:</strong> {city ? `${city.label} (${cityScopeKey(city)} on Map, Landmarks, Mapr and Itinerary)` : 'None'}
            </p>
            {data.itinerary ? (
              <>
                <p>
                  <strong>Saved to itinerary:</strong> {data.itinerary.stops.length} stops · {data.itinerary.distance} (test only, not stored)
                </p>
                <ol className="oo-summary-list" aria-label="Saved itinerary">
                  {data.itinerary.stops.map((s) => (
                    <li key={s.id}>{s.name}</li>
                  ))}
                </ol>
              </>
            ) : (
              <p>
                <strong>Mapr's day:</strong> {data.stops.length ? `${data.stops.map((s) => s.name).join(', ')} (not saved to itinerary)` : 'None'}
              </p>
            )}
            <p>
              <strong>Location:</strong> {data.location === 'always' ? 'Always' : data.location === 'allowed' ? 'While Using the App' : data.location === 'not-now' ? 'not now' : 'None'}
              {' · '}
              <strong>Review ask:</strong> {data.review || 'None'}
            </p>
            <p>
              <strong>Traveler:</strong> {shapeLines(data.traveler).map((l) => `${l.answer} (${l.shapes})`).join(' · ') || 'None'}
            </p>
            <p>
              <strong>Mapr's settings:</strong>{' '}
              {data.maprPrefs
                ? `${data.maprPrefs.stops} stops · up to ${formatDistance(data.maprPrefs.maxHop, units)} between two · leaning toward ${data.maprPrefs.lean ? tasteLabel(data.maprPrefs.lean) : 'your categories'} · ${data.maprPrefs.mix} (in memory, not saved)`
                : 'None'}
            </p>
            <p>
              <strong>Hometown:</strong> {cityById(data.home)?.label || 'None'}
              {' · '}
              <strong>Picks:</strong> {data.homePicks.length ? `${data.homePicks.join(', ')} (saved to ${data.homeSaved})` : 'not saved'}
            </p>
            <p>
              <strong>Heard about us:</strong>{' '}
              {data.heardFrom === 'skipped'
                ? 'skipped'
                : data.heardFrom
                  ? `${HEARD_FROM.find((o) => o.id === data.heardFrom.id)?.label}${data.heardFrom.other ? ` (${data.heardFrom.other})` : ''} (not saved, test only)`
                  : 'None'}
            </p>
          </LabSummary>
        </>
      )}
    </div>
  );
}
