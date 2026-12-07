import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import RegionSearch from '../RegionSearch';
import LandmarkThumb from '../LandmarkThumb';
import { MaprLine } from '../NewUI';
import TripCheckinStep from './TripCheckinStep';
import { usePlacePacksVersion } from '../../lib/placePacks';
import { legLabel } from '../../lib/travelModes';
import { cityById } from '../../screens/officialOnboardingSteps';
import {
  PLAN_CITIES,
  PLAN_STEPS,
  buildTrip,
  categoriesFor,
  cityCover,
  durationLabel,
  nextStartTime,
  planCityFor,
  planSummary,
  recommendedLandmarks,
  tripTravelMode,
} from '../../lib/planBuilder';
import './PlanBuilder.css';

// The trip plan builder (owner's dad's design, 2026-12-06), in the app's own
// design language (docs/design-language.md): where you're going, what you
// want to explore, the landmarks, then the plan. One builder for onboarding,
// the Itinerary and the Test tab. It never saves or navigates: "Start Your
// Visit" hands the trip to the host (onStart). The words live here.
//
// withCheckin (the Itinerary +, 2026-12-07): a fifth step after "Start Your
// Visit", the check-in at the first stop (TripCheckinStep, given the trip
// and checkinProps). Back from it returns to the plan. Onboarding keeps the
// four screens: it has its own check-in step.

// Leaflet only loads once someone reaches the plan.
const PlanMap = lazy(() => import('./PlanMap'));

const MAPR = {
  city: "Tell me where you're headed and I'll help you plan it.",
  categories: "Pick what you're into and I'll find the places that fit.",
  pick: "I put the places I'd start with at the top.",
  plan: "I put your stops in an order that keeps the travel short.",
};

const startCity = (id) => (id ? cityById(id) || planCityFor(id) : null);

function Chevron() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Cross() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function Check() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CityCard({ city, onPick }) {
  const catalog = usePlacePacksVersion();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cover = useMemo(() => cityCover(city), [city, catalog]);
  return (
    <button type="button" className="pb-city" onClick={() => onPick(city)}>
      <span className="pb-city-photo" aria-hidden="true">
        {cover && <LandmarkThumb landmark={cover} width="100%" height={112} />}
      </span>
      <span className="pb-city-name">{city.label}</span>
    </button>
  );
}

const CHECKIN_STEPS = [...PLAN_STEPS, 'checkin'];

export default function PlanBuilder({ mode = 'onboarding', initialCityId, onStart, onClose, onStepChange, withCheckin = false, checkinProps = {} }) {
  const catalog = usePlacePacksVersion();
  const steps = withCheckin ? CHECKIN_STEPS : PLAN_STEPS;
  const [city, setCity] = useState(() => startCity(initialCityId));
  const [step, setStep] = useState(() => (startCity(initialCityId) ? 1 : 0));
  const [categoryIds, setCategoryIds] = useState([]);
  const [pickedIds, setPickedIds] = useState([]);
  const [startAt, setStartAt] = useState(null);
  // The trip "Start Your Visit" handed over, for the check-in step.
  const [started, setStarted] = useState(null);
  const stepId = steps[step];

  const titleRef = useRef(null);
  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const mounted = useRef(false);
  const stepChange = useRef(onStepChange);
  stepChange.current = onStepChange;

  useEffect(() => {
    stepChange.current?.(stepId);
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    // A new screen starts at its top, and VoiceOver lands on its title.
    rootRef.current?.scrollTo?.(0, 0);
    titleRef.current?.focus({ preventScroll: true });
  }, [stepId]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const categories = useMemo(() => categoriesFor(city), [city, catalog]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const options = useMemo(() => recommendedLandmarks(city, categoryIds), [city, categoryIds, catalog]);
  const picks = useMemo(() => options.filter((l) => pickedIds.includes(l.id)), [options, pickedIds]);
  const trip = useMemo(
    () => (stepId === 'plan' && city ? buildTrip({ mode, city, categoryIds, picks, startAt: startAt || nextStartTime() }) : null),
    [stepId, mode, city, categoryIds, picks, startAt]
  );

  const chooseCity = (next) => {
    if (!next) return;
    if (next.id !== city?.id) {
      setCategoryIds([]);
      setPickedIds([]);
    }
    setCity(next);
    setStep(1);
  };
  const toggle = (list, setList, id) => setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const canNext = stepId === 'categories' ? categoryIds.length > 0 : stepId === 'pick' ? picks.length > 0 : false;
  const goNext = () => {
    if (!canNext) return;
    if (stepId === 'pick') setStartAt(nextStartTime());
    setStep((s) => Math.min(s + 1, PLAN_STEPS.length - 1));
  };
  const startVisit = () => {
    onStart?.(trip);
    if (!withCheckin) return;
    setStarted(trip);
    setStep(PLAN_STEPS.length);
  };
  const goBack = () => setStep((s) => Math.max(0, s - 1));

  const where = city?.label || '';
  const travelBy = tripTravelMode(trip?.stops || []);

  return (
    <div className="pb" data-mode={mode} ref={rootRef}>
      <div className="pb-top">
        {step > 0 ? (
          <button type="button" className="pb-back" onClick={goBack} aria-label="Back">
            <Chevron />
            <span>Back</span>
          </button>
        ) : (
          <span className="pb-top-spacer" />
        )}
        <div
          className="pb-progress"
          role="progressbar"
          aria-label={`Step ${step + 1} of ${steps.length}`}
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={step + 1}
        >
          {steps.map((id, i) => (
            <span key={id} className={`pb-progress-seg ${i <= step ? 'is-on' : ''}`} />
          ))}
        </div>
        {onClose ? (
          <button type="button" className="pb-close" onClick={onClose} aria-label="Close">
            <Cross />
          </button>
        ) : (
          <span className="pb-top-spacer" />
        )}
      </div>

      {stepId === 'checkin' && started && <TripCheckinStep {...checkinProps} trip={started} className="pb-checkin" titleRef={titleRef} />}

      <div className="pb-body" hidden={stepId === 'checkin'}>
        {stepId === 'city' && (
          <>
            <h1 className="pb-title" ref={titleRef} tabIndex={-1}>
              Where are you going?
            </h1>
            <MaprLine>{MAPR.city}</MaprLine>
            <div className="pb-search" ref={searchRef}>
              <RegionSearch region={null} onSelect={(r) => chooseCity(planCityFor(r?.id))} placeholder="Search for another city" />
            </div>
            <div className="pb-cities">
              {PLAN_CITIES.map((c) => (
                <CityCard key={c.id} city={c} onPick={chooseCity} />
              ))}
              {/* Any other app city: opens the search above (focusing it
                  opens its list). */}
              <button
                type="button"
                className="pb-city pb-city-other"
                onClick={() => {
                  const input = searchRef.current?.querySelector('input');
                  input?.scrollIntoView?.({ block: 'center' });
                  input?.focus();
                }}
              >
                <span className="pb-city-name">Pick another city</span>
              </button>
            </div>
          </>
        )}

        {stepId === 'categories' && (
          <>
            <h1 className="pb-title" ref={titleRef} tabIndex={-1}>
              What do you want to explore in {where}?
            </h1>
            <p className="pb-sub">Choose one or more.</p>
            <MaprLine>{MAPR.categories}</MaprLine>
            <div className="pb-cats">
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="pb-cat"
                  aria-pressed={categoryIds.includes(c.id)}
                  onClick={() => toggle(categoryIds, setCategoryIds, c.id)}
                >
                  <span className="pb-cat-icon" aria-hidden="true">
                    {c.icon}
                  </span>
                  <span className="pb-cat-label">{c.label}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {stepId === 'pick' && (
          <>
            <h1 className="pb-title" ref={titleRef} tabIndex={-1}>
              Pick the landmarks you want to visit.
            </h1>
            <p className="pb-sub">Recommended for {where}</p>
            <MaprLine>{MAPR.pick}</MaprLine>
            {options.length ? (
              <ul className="pb-picks">
                {options.map((l) => {
                  const on = pickedIds.includes(l.id);
                  return (
                    <li key={l.id}>
                      <button type="button" role="checkbox" aria-checked={on} className="pb-pick" onClick={() => toggle(pickedIds, setPickedIds, l.id)}>
                        <span className="pb-pick-photo" aria-hidden="true">
                          <LandmarkThumb landmark={l} size={56} />
                        </span>
                        <span className="pb-pick-text">
                          <span className="pb-pick-name">{l.name}</span>
                          <span className="pb-pick-meta">~{durationLabel(Number(l.typicalMinutes) || 45)}</span>
                        </span>
                        <span className={`pb-box ${on ? 'is-on' : ''}`} aria-hidden="true">
                          {on && <Check />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="pb-sub">Try another category.</p>
            )}
          </>
        )}

        {stepId === 'plan' && trip && (
          <>
            <h1 className="pb-title" ref={titleRef} tabIndex={-1}>
              {mode === 'itinerary' ? `${where} trip` : 'Your First Trip'}
            </h1>
            <p className="pb-where">{where}</p>
            <p className="pb-summary">{planSummary(trip)}</p>
            <MaprLine>{MAPR.plan}</MaprLine>
            <Suspense fallback={<div className="pb-map pb-map-loading" aria-hidden="true" />}>
              <PlanMap stops={trip.stops} />
            </Suspense>
            <ol className="pb-stops">
              {trip.stops.map((s, i) => {
                const at = trip.schedule[i];
                return (
                  <Fragment key={s.id}>
                    {i > 0 && at.travelMinutesFromPrev > 0 && (
                      <li className="pb-leg" aria-hidden="true">
                        {legLabel(at.travelMinutesFromPrev, travelBy)}
                      </li>
                    )}
                    <li className="pb-stop">
                      <span className="pb-stop-num">{i + 1}</span>
                      <span className="pb-stop-text">
                        <span className="pb-stop-name">{s.name}</span>
                        <span className="pb-stop-time">
                          {at.startLabel} · {durationLabel(at.minutes)}
                        </span>
                      </span>
                    </li>
                  </Fragment>
                );
              })}
            </ol>
          </>
        )}
      </div>

      {(stepId === 'categories' || stepId === 'pick') && (
        <div className="pb-foot">
          <button type="button" className="pb-primary pb-next" disabled={!canNext} onClick={goNext}>
            Next
          </button>
        </div>
      )}
      {stepId === 'plan' && trip && (
        <div className="pb-foot">
          <button type="button" className="pb-primary" onClick={startVisit}>
            Start Your Visit
          </button>
        </div>
      )}
    </div>
  );
}
