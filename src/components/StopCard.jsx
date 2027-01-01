import { useId, useState } from 'react';
import CheckInButton from './CheckInButton';
import DirectionsButton from './DirectionsButton';
import LandmarkThumb from './LandmarkThumb';
import LandmarkQuizButton from './LandmarkQuizButton';
import { quizRegionOf, stopLandmarkId } from '../lib/quizHub';
import RatingsSection from './ratings/RatingsSection';
import { LandmarkGoogleRatingLine } from './ratings/GoogleRatingLine';
import { costLine, descriptionLine, timeLine } from '../lib/stopCard';
import { factBullets } from '../lib/factBullets';
import { missionOf } from '../lib/missions';
import { TargetIcon } from './HeadingIcons';
import { safeHref } from '../lib/safeHref';
import { privacyLine } from '../lib/privatePlaces';

// One stop on an itinerary (owner, 2026-11-14, 2026-11-15). In this order:
// a big photo; the name with Google's line under it ("⭐ 4.6 (2,340 reviews)
// Google Maps", or nothing when Google has none; owner, 2026-12-08,
// 2026-12-14); a super
// short description; the buttons (Directions,
// Check in; Book now removed, owner 2026-11-16); then "Show more". Show more
// opens, top first: Free or Needs a ticket, "Time Spent: ~x hr/min",
// 3 to 5 of the place's own facts as plain bullets with no heading (owner,
// 2026-12-09; they replaced Mapr's "Why you need to go" lines), the place's
// "Mission:" when it has one (the Abacos, owner 2026-11-16), the place's
// Google reviews (loaded only when you open it; each lookup is billed), and
// Remove from trip.
// "Take quiz" sits directly under Directions when the place has a quiz
// (LandmarkQuizButton, which renders nothing otherwise, so no gap; owner,
// 2026-12-24). Its tap stops there and never opens the place. It is the
// gold pill (take-quiz-btn, the same gold as the Landmarks tab's Check in and
// Take quiz), full width and 44 tall under Directions (owner, 2026-12-25).
// A stop you've checked in to shows done in green (owner, 2026-12-31, A16;
// 2027-01-01): a "Checked in" pill (white words and a check on green) under
// the name, its number circle and a solid green "Check in again" button
// (new-ui-live.css, --nl-done tokens). Its photo and card never turn green.

// Google's line under the name (GoogleRatingLine: the rating with its review
// count and Google's credit, a placeholder while it loads, or nothing when
// Google has none or its lookup failed; never a made-up number). A place found on the web has no
// catalog entry to look up, so it has no line.
function StopRating({ stop }) {
  return <LandmarkGoogleRatingLine landmark={stop} enabled={!stop.external} className="it-stop-rating" />;
}

// `community`: the app's own { avg, count } for the stop (RatingsContext),
// shown in Show more's Ratings section next to Google's.
export default function StopCard({ stop, visited, photo, onOpen, onDirectionsInApp, onRemove, checkIn, community = null }) {
  const [open, setOpen] = useState(false);
  // Mounted on the first open and kept, so closing and reopening doesn't
  // look anything up again.
  const [opened, setOpened] = useState(false);
  const panelId = useId();
  const time = timeLine(stop);
  const bullets = factBullets(stop, { min: 3, max: 5 });
  // The quiz goes by the catalog landmark (a cross-city stop's landmarkId),
  // graded in the quiz's own region.
  const quizId = stopLandmarkId(stop);
  const quizLandmark = stop.external && !stop.landmarkId ? null : quizId === stop.id ? stop : { ...stop, id: quizId };
  const toggle = () => {
    setOpen((o) => !o);
    setOpened(true);
  };

  return (
    <div className={`card it-stop ${visited ? 'visited' : ''}`}>
      <button type="button" className="it-stop-photo" onClick={onOpen} aria-label={`Open ${stop.name}`}>
        <LandmarkThumb landmark={stop} size={640} myPhoto={photo} />
      </button>
      <div className="it-stop-head">
        <h4 className="it-stop-name">
          <button type="button" onClick={onOpen}>
            {stop.name}
          </button>
        </h4>
        <StopRating stop={stop} />
        {/* Done, in words and a check, not by color alone: a white-on-green
            pill (owner, 2026-12-31, A16; 2027-01-01). */}
        {visited && (
          <p className="it-stop-done">
            <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
            Checked in
          </p>
        )}
      </div>
      <p className="it-stop-desc">{descriptionLine(stop)}</p>
      {/* One of My Places: said in words, not by color alone. */}
      {stop.private && (
        <p className="it-stop-private">
          <span aria-hidden="true">{'\u{1F512}'} </span>{privacyLine(stop)}
        </p>
      )}
      <div className="it-stop-actions">
        <div className="it-stop-dir">
          <DirectionsButton place={stop} name={stop.name} lat={stop.lat} lng={stop.lng} className="btn btn-ghost btn-sm" onInApp={onDirectionsInApp}>
            Directions
          </DirectionsButton>
          {quizLandmark && <LandmarkQuizButton landmark={quizLandmark} regionId={quizRegionOf(quizLandmark.id) ?? stop.regionId ?? stop.region} className="it-stop-quiz" />}
        </div>
        {!stop.external && checkIn && <CheckInButton landmark={stop} plain {...checkIn} />}
        {/* Opens the place's full page (owner, 2026-11-19). */}
        <button type="button" className="btn btn-ghost btn-sm it-stop-info" onClick={onOpen} aria-label={`Info for ${stop.name}`}>
          Info
        </button>
      </div>
      <button type="button" className="it-stop-more" aria-expanded={open} aria-controls={panelId} onClick={toggle}>
        <span>{open ? 'Show less' : 'Show more'}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <div className="it-stop-panel" id={panelId} data-open={open ? 'true' : undefined} inert={!open}>
        <div className="it-stop-panel-inner">
          {opened && (
            <>
              <ul className="it-stop-facts">
                <li>{stop.external ? 'Might need a ticket' : costLine(stop)}</li>
                {time && <li>{time}</li>}
              </ul>
              {/* The place's facts, no heading, before Mission (owner, 2026-12-09).
                  role="list": Safari drops list semantics when list-style is none. */}
              {bullets.length > 0 && (
                <ul className="it-stop-bullets" role="list">
                  {bullets.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              )}
              {missionOf(stop) && (
                <section className="it-stop-mission" aria-label="Mission">
                  <h5>
                    <TargetIcon />
                    Mission:
                  </h5>
                  <p>{missionOf(stop).text}</p>
                </section>
              )}
              {stop.external
                ? stop.url && (
                    <a className="it-stop-source" href={safeHref(stop.url)} target="_blank" rel="noreferrer">
                      Source {'↗'}
                    </a>
                  )
                : <RatingsSection landmark={stop} lhAgg={community} />}
              {/* A place not on the trip yet (Add Landmarks) has nothing to remove. */}
              {onRemove && (
                <button type="button" className="it-stop-remove" onClick={onRemove}>
                  Remove from trip
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
