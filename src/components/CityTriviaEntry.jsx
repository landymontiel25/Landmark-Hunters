// "Play Park City trivia" under a city's trip on the Itinerary screen (item
// 21, 2026-12-18), below its guides: one full-width secondary button that
// opens the city's quiz (/trivia/:cityId, src/screens/TriviaQuiz.jsx). Shows
// only for a city with questions (scripts/trivia/<cityId>.questions.json)
// and, while CITY_TRIVIA_ON is off, only for the admin. Words only, no
// question-mark icon (owner, 2026-12-24).
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { showsCityTrivia, triviaCityName } from '../lib/triviaQuestions';
import { canonicalRegionId } from '../data/regions';
import './CityGuides.css';

export default function CityTriviaEntry({ regionId, className = '' }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const cityId = canonicalRegionId(regionId);
  if (!showsCityTrivia(cityId, user)) return null;
  const city = triviaCityName(cityId);
  return (
    <section className={`city-guides city-trivia ${className}`.trim()} aria-label={`${city} trivia`}>
      <button type="button" className="city-guide-btn" onClick={() => navigate(`/trivia/${cityId}`)}>
        <span className="city-guide-text">Play {city} trivia</span>
      </button>
    </section>
  );
}
