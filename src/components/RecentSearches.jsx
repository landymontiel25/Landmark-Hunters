import { useCallback, useState } from 'react';
import './RecentSearches.css';

// Tracks whether focus is anywhere inside a box (the search field or the
// recents under it), so tabbing from the field to a recent keeps the list
// open. Spread the handlers on the element around both.
export function useFocusWithin() {
  const [focused, setFocused] = useState(false);
  const onFocus = useCallback(() => setFocused(true), []);
  const onBlur = useCallback((e) => {
    if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
  }, []);
  return [focused, { onFocus, onBlur }];
}

// The recent searches under a search field that's focused and empty
// (lib/recentSearches.js). Plain buttons, so Tab and Enter work. Tapping one
// runs it (onPick(term)); the x removes one; Clear removes them all.
// inputRef: the field, focused again after a remove or Clear so the keyboard
// stays up and focus isn't lost with the removed button.
export default function RecentSearches({ items, onPick, onRemove, onClear, inputRef = null }) {
  if (!items?.length) return null;
  const refocus = () => inputRef?.current?.focus?.();
  // Keep focus in the field on press: on a phone the blur closes the
  // keyboard, the list hides and the tap is lost.
  const keepFocus = (e) => e.preventDefault();
  return (
    <div className="recent-searches" role="group" aria-label="Recent searches">
      <div className="recent-searches-head">
        <span className="recent-searches-label">Recent</span>
        <button
          type="button"
          className="recent-searches-clear"
          aria-label="Clear recent searches"
          onMouseDown={keepFocus}
          onClick={() => {
            onClear?.();
            refocus();
          }}
        >
          Clear
        </button>
      </div>
      <ul className="recent-searches-list">
        {items.map((term) => (
          <li key={term} className="recent-searches-row">
            <button type="button" className="recent-searches-term" onMouseDown={keepFocus} onClick={() => onPick?.(term)}>
              {term}
            </button>
            {onRemove && (
              <button
                type="button"
                className="recent-searches-remove"
                aria-label={`Remove ${term}`}
                onMouseDown={keepFocus}
                onClick={() => {
                  onRemove(term);
                  refocus();
                }}
              >
                <span aria-hidden="true">{'\u{2715}'}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
