// "Test your Park City knowledge" beside the Landmarks heading (owner,
// 2026-12-25): a big gold pill in the "Plan your visit" look that opens the
// selected city's quiz (/trivia/:cityId, src/screens/TriviaQuiz.jsx). It
// names only a city with a quiz (scripts/trivia/<cityId>.questions.json) and,
// while CITY_TRIVIA_ON is off, shows only for the admin (showsCityTrivia).
// Nothing for anyone while QUIZZES_ON is off (featureFlags.js, 2026-12-29).
// No city, "All cities" or a city without a quiz: nothing.
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { showsCityTrivia, triviaCityName } from '../lib/triviaQuestions';
import { canonicalRegionId } from '../data/regions';

export default function CityQuizBubble({ cityId }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  if (!cityId || cityId === 'all') return null;
  const id = canonicalRegionId(cityId);
  if (!showsCityTrivia(id, user)) return null;
  return (
    <button type="button" className="btn btn-primary places-quiz-btn" onClick={() => navigate(`/trivia/${id}`)}>
      Test your {triviaCityName(id)} knowledge
    </button>
  );
}
