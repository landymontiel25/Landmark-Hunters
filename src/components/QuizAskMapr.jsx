import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom';
import { getRegion } from '../data/regions';
import { quizAskText, saveQuizResume } from '../lib/quizResume';
import './QuizAskMapr.css';

// The gold four-point spark, Mapr's mark (the Mapr tab icon's sparkle).
function Spark({ size = 16 }) {
  return (
    <svg className="lq-ask-spark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M12 1c.9 6.1 3.9 9.1 11 11-7.1 1.9-10.1 4.9-11 11-.9-6.1-3.9-9.1-11-11 7.1-1.9 10.1-4.9 11-11z" />
    </svg>
  );
}

// "Ask Mapr about {place}" under a quiz question (owner, 2026-12-25), for
// the landmark quiz (LandmarkQuiz.jsx) and the city quiz (TriviaQuiz.jsx).
// It is only in the page once the question is answered, so it can never
// give the answer away: before that its room is kept by an empty spacer
// hidden from VoiceOver (nothing to focus or read), so nothing jumps when it
// shows. A tap keeps the quiz where it is (src/lib/quizResume.js, from
// `snapshot()`) and opens Mapr with the place as the question; Mapr's
// "Back to quiz" (MaprBackToQuiz) comes back to the same question.
//
// Outside a router (a bare test render) there is nowhere to go, so nothing
// shows.
export default function QuizAskMapr(props) {
  return useInRouterContext() ? <AskRow {...props} /> : null;
}

function AskRow({ landmark, regionId, answered, snapshot }) {
  const navigate = useNavigate();
  const location = useLocation();
  if (!landmark) return null;
  if (!answered) return <div className="lq-ask-slot" aria-hidden="true" />;
  const ask = () => {
    saveQuizResume({ ...snapshot(), path: `${location.pathname}${location.search}`, key: location.key });
    navigate('/mapr', { state: { ask: quizAskText(landmark.name, getRegion(regionId)?.name), fromQuiz: { label: 'Back to quiz' } } });
  };
  return (
    <div className="lq-ask-slot">
      <button type="button" className="lq-ask" onClick={ask}>
        <Spark />
        <span>Ask Mapr about {landmark.name}</span>
      </button>
    </div>
  );
}

// Mapr's way back to the quiz it was opened from: a quiet pill at the top of
// the chat, shown only on a visit that came from a quiz's Ask Mapr. Back is
// history back, so the quiz page comes back and restores its question.
export function MaprBackToQuiz({ label = 'Back to quiz' }) {
  const navigate = useNavigate();
  return (
    <div className="mapr-back-quiz-row">
      <button type="button" className="mapr-back-quiz" onClick={() => navigate(-1)}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
          <path d="m15 6-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {label}
      </button>
    </div>
  );
}
