import './ComposerLimit.css';

// How long one Mapr message can be (security audit, 2026-12-18). The
// server refuses anything far past this (api/plan-ai.js MAX_MESSAGE_CHARS)
// rather than cutting it silently, so the composer says where the limit is.
export const MAPR_MESSAGE_MAX = 500;
// The counter shows from here, so the limit never comes as a surprise.
export const MAPR_COUNTER_FROM = 400;
export const LIMIT_LINE = "That's the 500 character limit.";
// Mapr's reply when the server refuses a message as too long (413), if the
// server sent no words of its own. Same as api/plan-ai.js TOO_LONG_MESSAGE.
export const TOO_LONG_REPLY = "That message is too long for me. Keep it under 500 characters and I'll take a look.";

// Under a Mapr composer: "450 of 500" from 400 characters, and a plain
// line once the text is at the limit (typed up to it, or a paste cut to
// it). The status line is always in the page so VoiceOver reads it the
// moment it fills.
export default function ComposerLimit({ length = 0, className = '' }) {
  const atLimit = length >= MAPR_MESSAGE_MAX;
  const counting = length >= MAPR_COUNTER_FROM;
  return (
    <div className={`composer-limit ${className}`.trim()} hidden={!counting}>
      <p className="composer-limit-line" role="status">
        {atLimit ? LIMIT_LINE : ''}
      </p>
      {counting && (
        <span className="composer-limit-count">
          {Math.min(length, MAPR_MESSAGE_MAX)} of {MAPR_MESSAGE_MAX}
        </span>
      )}
    </div>
  );
}
