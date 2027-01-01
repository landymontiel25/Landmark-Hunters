import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { isLocationAskHeld } from '../lib/locationPrimer';
import { useAuth } from '../lib/AuthContext';
import { useGeo } from '../lib/GeoContext';
import { readCityEntryState, saveCityEntryState, stepCityEntry } from '../lib/cityEntry';
import { showsCityTrivia, triviaCityName } from '../lib/triviaQuestions';
import { QUIZZES_ON } from '../lib/featureFlags';
import './CityQuizPrompt.css';

// "You're in Park City. Test your Park City knowledge?" on arriving in a
// city with a city quiz (owner, 2026-12-25). Mounted once in App.jsx. It
// runs while the app is open, on every live fix (GeoContext) and on coming
// back to the foreground (Capacitor App 'resume'). Nothing here can run
// while the app is closed: that needs native geofencing and local
// notifications, which the app doesn't have yet. cityEntry.js decides when
// it's an arrival.
const isOnboarding = () => typeof document !== 'undefined' && document.body.classList.contains('onboarding-open');

export function useOnboardingOpen() {
  const [open, setOpen] = useState(isOnboarding);
  useEffect(() => {
    const obs = new MutationObserver(() => setOpen(isOnboarding()));
    obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return open;
}

// Off with QUIZZES_ON (featureFlags.js, owner 2026-12-29): no prompt and no
// arrival tracking at all.
export default function CityQuizPrompt() {
  return QUIZZES_ON ? <CityQuizPromptOn /> : null;
}

function CityQuizPromptOn() {
  const { user } = useAuth();
  const { coords } = useGeo();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const onboarding = useOnboardingOpen();
  const [cityId, setCityId] = useState(null);

  // Saves the new state; returns the city to ask about, or null.
  const step = useCallback(
    (fix) => {
      const { state, promptCityId } = stepCityEntry(fix, readCityEntryState(), { canPrompt: (id) => showsCityTrivia(id, user) });
      saveCityEntryState(state);
      return promptCityId;
    },
    [user]
  );

  useEffect(() => {
    if (!coords) return;
    const arrived = step(coords);
    if (!arrived) return;
    setCityId(arrived);
  }, [coords, step]);

  // Back from the background: GeoContext's watch can take a while to report,
  // so ask for a fix now.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let handle = null;
    let gone = false;
    App.addListener('resume', () => {
      // Not while the location ask waits for its primer (locationPrimer.js).
      if (isLocationAskHeld()) return;
      Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 10000, maximumAge: 60 * 1000 })
        .then((pos) => {
          const arrived = step({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy });
          if (arrived) setCityId(arrived);
        })
        .catch(() => {});
    })
      .then((h) => {
        if (gone) h.remove();
        else handle = h;
      })
      .catch(() => {});
    return () => {
      gone = true;
      handle?.remove();
    };
  }, [step]);

  // Already playing that city's quiz: nothing to ask. (Set while rendering,
  // React's pattern for state that follows another value.)
  if (cityId && pathname === `/trivia/${cityId}`) setCityId(null);

  // Waits (rather than drops) while onboarding or a quiz is on screen.
  if (!cityId || onboarding || pathname.startsWith('/trivia/')) return null;

  const city = triviaCityName(cityId);
  const take = () => {
    setCityId(null);
    navigate(`/trivia/${cityId}`);
  };

  return (
    <div className="city-quiz-prompt" role="dialog" aria-labelledby="city-quiz-prompt-title">
      <p id="city-quiz-prompt-title" className="city-quiz-prompt-text">
        You're in {city}. Test your {city} knowledge?
      </p>
      <div className="city-quiz-prompt-actions">
        <button type="button" className="city-quiz-prompt-btn city-quiz-prompt-btn--primary" onClick={take}>
          Take the quiz
        </button>
        <button type="button" className="city-quiz-prompt-btn" onClick={() => setCityId(null)}>
          Not now
        </button>
      </div>
    </div>
  );
}
