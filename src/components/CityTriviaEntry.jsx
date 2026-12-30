// "Play the Park City quiz" at the top of that city's opened itinerary, solo
// (Itinerary.jsx) and group (GroupTrip.jsx) (item 21, 2026-12-18; moved to
// the top, owner 2026-12-25): one full-width secondary button that opens the
// city's quiz picker (/trivia/:cityId, src/screens/TriviaQuiz.jsx). Shows
// only for a city with questions (scripts/trivia/<cityId>.questions.json)
// and, while CITY_TRIVIA_ON is off, only for the admin. Words only, no
// question-mark icon (owner, 2026-12-24). Nothing for anyone while
// QUIZZES_ON is off (featureFlags.js, owner 2026-12-29; showsCityTrivia).
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { cityQuizPath, showsCityTrivia, triviaCityName } from '../lib/triviaQuestions';
import { canonicalRegionId } from '../data/regions';
import './CityGuides.css';

export default function CityTriviaEntry({ regionId, className = '' }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const cityId = canonicalRegionId(regionId);
  if (!showsCityTrivia(cityId, user)) return null;
  const city = triviaCityName(cityId);
  return (
    <section className={`city-guides city-trivia ${className}`.trim()} aria-label={`${city} quiz`}>
      <button type="button" className="city-guide-btn" onClick={() => navigate(cityQuizPath(cityId))}>
        <span className="city-guide-text">{cityId === 'park-city' ? 'Play the Park City category quizzes' : `Play the ${city} quiz`}</span>
      </button>
    </section>
  );
}
