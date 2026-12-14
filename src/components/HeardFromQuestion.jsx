import { useState } from 'react';
import { HEARD_FROM, HEARD_FROM_OTHER_MAX } from '../lib/heardFromOptions';
import HeardFromIcon from './HeardFromIcon';
import { GoBackRow } from './GoBack';

// "How did you hear about Landmark Hunters?": the one screen for the real
// onboarding step (screens/Onboarding.jsx, which saves) and the Test tab's
// Official Onboarding simulation (which saves nothing). It only reports what
// was picked; the caller decides what happens.
//   onAnswer(id)              one tap on any answer but Other
//   onAnswer('other', text)   Other, then Save (text may be empty)
//   onSkip()                  Skip, always there, Other's box open or not
//   onGoBack()                optional: Go Back, left of Skip (onboarding)
//   initialAnswer             optional { id, other }: the answer given before
//                             (onboarding's Go Back from the next screen),
//                             shown picked, Other's box open with its words
export default function HeardFromQuestion({ onAnswer, onSkip, onGoBack = null, initialAnswer = null }) {
  const [otherOpen, setOtherOpen] = useState(initialAnswer?.id === 'other');
  const [otherText, setOtherText] = useState(initialAnswer?.id === 'other' ? initialAnswer.other || '' : '');
  return (
    <div className="lab-center nav-clear heard-from">
      <h1 className="screen-title">How did you hear about Landmark Hunters?</h1>
      <p className="screen-subtitle">One tap. It's optional.</p>
      <div className="chip-grid heard-from-options" role="group" aria-label="How did you hear about Landmark Hunters?">
        {HEARD_FROM.map((o) => {
          const on = o.id === 'other' ? otherOpen : o.id === initialAnswer?.id;
          return (
            <button
              key={o.id}
              type="button"
              className={`chip heard-from-option${on ? ' selected' : ''}`}
              aria-pressed={on}
              onClick={() => (o.id === 'other' ? setOtherOpen(true) : onAnswer(o.id))}
            >
              <HeardFromIcon id={o.id} />
              <span className="heard-from-label">{o.label}</span>
            </button>
          );
        })}
      </div>
      {otherOpen && (
        <form
          className="heard-from-other"
          style={{ marginTop: 16 }}
          onSubmit={(e) => {
            e.preventDefault();
            onAnswer('other', otherText);
          }}
        >
          <input
            className="rating-comment heard-from-other-input"
            type="text"
            name="heard-from-other"
            autoComplete="off"
            autoCapitalize="sentences"
            aria-label="Where did you hear about us?"
            placeholder="Where did you hear about us?"
            maxLength={HEARD_FROM_OTHER_MAX}
            value={otherText}
            onChange={(e) => setOtherText(e.target.value)}
            autoFocus
          />
          <button type="submit" className="btn btn-primary btn-block" style={{ marginTop: 12 }}>
            Save
          </button>
        </form>
      )}
      <div style={{ marginTop: 14 }}>
        <GoBackRow onBack={onGoBack}>
          <button type="button" className="btn btn-ghost btn-block" onClick={onSkip}>
            Skip
          </button>
        </GoBackRow>
      </div>
    </div>
  );
}
