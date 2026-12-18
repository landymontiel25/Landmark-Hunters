// "Play Park City trivia" under a city's trip on the Itinerary screen (item
// 21, 2026-12-18), below its guides: one full-width secondary button that
// opens the city's quiz (/trivia/:cityId, src/screens/TriviaQuiz.jsx). Shows
// only for a city with questions (scripts/trivia/<cityId>.questions.json)
// and, while CITY_TRIVIA_ON is off, only for the admin.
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
        <svg className="city-guide-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path
            d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6M12 16.8v.2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="city-guide-text">Play {city} trivia</span>
      </button>
    </section>
  );
}
