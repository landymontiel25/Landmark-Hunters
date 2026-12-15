import { useState } from 'react';
import '../styles/motion-iconswap.css';

// An icon that changes state crossfades through a brief blur instead of
// popping (design-language §8, "Icon swap"). Every state's icon is rendered,
// stacked in one grid cell, so the box is always as big as the largest icon
// and nothing beside it moves. `state` picks the visible one; CSS does the
// rest (motion-iconswap.css). The first render never animates: transitions
// switch on only after `state` has changed once.
//
// Accessibility: hidden icons are always aria-hidden, so a button's name
// only ever reads the visible icon, exactly as the plain text did before.
// Pass `decorative` when the icon was aria-hidden already (an SVG beside an
// aria-label) to hide the visible one too.
export default function IconSwap({ state, icons, decorative = false, className = '' }) {
  // Set during render (React's "adjust state when a prop changes" pattern)
  // so the very commit that flips the icon already has transitions on.
  const [shown, setShown] = useState(state);
  const [animate, setAnimate] = useState(false);
  if (shown !== state) {
    setShown(state);
    setAnimate(true);
  }

  return (
    <span
      className={`icon-swap ${className}`.trim()}
      data-state={state}
      data-animate={animate ? 'true' : undefined}
      aria-hidden={decorative ? 'true' : undefined}
    >
      {Object.entries(icons).map(([key, icon]) => (
        <span
          key={key}
          className="icon-swap-item"
          data-active={key === state ? 'true' : 'false'}
          aria-hidden={key === state ? undefined : 'true'}
        >
          {icon}
        </span>
      ))}
    </span>
  );
}
