import { Link } from 'react-router-dom';
import GlassSheet from './GlassSheet';
import './MaprAiConsentSheet.css';

// The Mapr AI permission sheet (src/lib/aiConsent.js; owner, 2026-12-31).
// Shown the first time Mapr opens, and whenever someone with Mapr AI off
// asks Mapr something. It names what is sent and to whom before anything
// is: Allow turns Mapr AI on; Not now (or a swipe down) sends nothing and
// the rest of the app keeps working. Settings, Privacy, Mapr AI changes it
// later.
const AI_SENT = [
  'What you type to me, and any picture you add',
  'Your location while you use me (precise, so I can find places near you)',
  'Your taste: your ratings, saved interests and picks',
  'Your trips and itinerary stops',
  'Photos you add for a photo bonus, a photo mission or an offline check-in, so they can be checked',
];

const AI_RECIPIENTS = [
  'Meta Platforms (its Muse Spark model)',
  'Anthropic (its Claude models)',
];

// onAllow: Allow. onDecline: Not now, a swipe down, the backdrop or Escape.
// onLeave: the Privacy Policy link, which closes the sheet without an answer
// (it asks again next time).
export default function MaprAiConsentSheet({ onAllow, onDecline, onLeave }) {
  return (
    <GlassSheet onClose={onDecline} className="ai-consent-sheet" role="dialog" aria-modal="true" aria-labelledby="ai-consent-title">
      {(dismiss) => (
        <>
          <h2 id="ai-consent-title" className="ai-consent-title">
            Mapr uses AI
          </h2>
          <p className="ai-consent-lead">
            I&apos;m Mapr, the app&apos;s AI guide. To answer you, I send some of your info to the AI companies that run me.
          </p>
          <h3 className="ai-consent-label">What I send</h3>
          <ul className="ai-consent-list">
            {AI_SENT.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <h3 className="ai-consent-label">Who gets it</h3>
          <ul className="ai-consent-list">
            {AI_RECIPIENTS.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <p className="ai-consent-body">
            They may run a web search with your question to find current info.
          </p>
          <p className="ai-consent-body">
            If you choose Not now, nothing goes to them. The map, check-ins, guides and your itinerary all work the same.
            You can change this any time in Settings, under Mapr AI.{' '}
            <Link to="/legal?section=privacy" onClick={() => dismiss(onLeave)}>
              Privacy Policy
            </Link>
          </p>
          <div className="ai-consent-actions">
            <button type="button" className="btn btn-ghost" onClick={() => dismiss()}>
              Not now
            </button>
            <button type="button" className="btn btn-primary" onClick={onAllow}>
              Allow
            </button>
          </div>
        </>
      )}
    </GlassSheet>
  );
}
