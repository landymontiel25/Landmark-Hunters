import { useEffect, useId, useRef, useState } from 'react';
import { makeSessionToken, searchPlaces } from '../lib/places';
import { cityOptions } from '../lib/citySearch';
import './CitySearch.css';

// Google is only asked after this pause in typing, and from this many letters.
const SEARCH_DELAY_MS = 300;
const MIN_REMOTE = 2;

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

// One searchable city dropdown (a combobox; onboarding's hometown step,
// 2026-12-07): the cities already in Landmark Hunters first (all of them
// before anything's typed), then, from 2 letters, real-world cities from
// Google Places (cities only, through our own proxy). Offline, or when
// Google fails, the app's own cities still work and nothing else shows.
// onPick(option): { supported: true, id, label } for an app city, or
// { supported: false, label, detail, suggestion } for a Google one.
// onClear(): the text was edited after a pick, so that pick no longer
// stands (the host drops it until the next pick).
// note: a line under the field (the host's reply to the pick), read out
// when it changes.
// initial: { key, label }, a city already picked (onboarding's Go Back back
// to the hometown step), shown in the field as if just picked.
export default function CitySearch({ label = 'Your city', placeholder = 'Search for your city', onPick, onClear, note = '', initial = null }) {
  const uid = useId();
  const inputId = `${uid}-input`;
  const listId = `${uid}-list`;
  const [query, setQuery] = useState(() => initial?.label || '');
  // Typed since the last pick: a picked city's name in the field doesn't
  // filter the list.
  const [typed, setTyped] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [pickedKey, setPickedKey] = useState(() => (initial?.label ? initial.key : null));
  // Google's answer and the query it was for, so an old answer never shows
  // under a newer query.
  const [remote, setRemote] = useState({ q: '', list: [] });
  const token = useRef(makeSessionToken());
  const wrap = useRef(null);
  const listRef = useRef(null);

  const q = typed ? query.trim() : '';
  const wantsRemote = q.length >= MIN_REMOTE && !isOffline();
  const loading = wantsRemote && remote.q !== q;
  const options = cityOptions(q, remote.q === q ? remote.list : []);

  useEffect(() => {
    if (!wantsRemote) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      searchPlaces(q, null, token.current, { citiesOnly: true }).then(
        (list) => live && setRemote({ q, list: Array.isArray(list) ? list : [] }),
        // Quietly: the app's own cities are still there.
        () => live && setRemote({ q, list: [] })
      );
    }, SEARCH_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, wantsRemote]);

  useEffect(() => {
    const away = (e) => {
      if (wrap.current && !wrap.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, []);

  useEffect(() => {
    if (active < 0 || !listRef.current) return;
    listRef.current.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  const pick = (o) => {
    setPickedKey(o.key);
    setQuery(o.label);
    setTyped(false);
    setOpen(false);
    setActive(-1);
    // A pick ends Google's billing session; the next search starts a new one.
    if (!o.supported) token.current = makeSessionToken();
    onPick?.(o);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(options.length ? (e.key === 'ArrowDown' ? 0 : options.length - 1) : -1);
        return;
      }
      if (!options.length) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i < 0 ? (step > 0 ? 0 : options.length - 1) : (i + step + options.length) % options.length));
    } else if (e.key === 'Enter') {
      if (!open) return;
      const o = options[active] || (q ? options[0] : null);
      if (o) {
        e.preventDefault();
        pick(o);
      }
    } else if (e.key === 'Escape') {
      if (!open) return;
      // Only the list closes, not a full-screen view around it.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      setActive(-1);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const supported = options.filter((o) => o.supported);
  const others = options.filter((o) => !o.supported);
  const row = (o, i) => (
    <div
      key={o.key}
      id={`${uid}-opt-${i}`}
      data-index={i}
      role="option"
      aria-selected={o.key === pickedKey}
      className={`cs-option${i === active ? ' active' : ''}`}
      onMouseDown={(e) => e.preventDefault()}
      onMouseEnter={() => setActive(i)}
      onClick={() => pick(o)}
    >
      <span className="cs-option-name">{o.label}</span>
      {o.detail && <span className="cs-option-detail">{o.detail}</span>}
    </div>
  );

  return (
    <div className="city-search" ref={wrap}>
      <label className="cs-label" htmlFor={inputId}>
        {label}
      </label>
      <div className="cs-field">
        <input
          id={inputId}
          className="cs-input"
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${uid}-opt-${active}` : undefined}
          autoComplete="off"
          autoCapitalize="words"
          spellCheck={false}
          enterKeyHint="search"
          placeholder={placeholder}
          value={query}
          onFocus={(e) => {
            e.target.select();
            setOpen(true);
          }}
          onClick={(e) => {
            // Back in a picked city's field: select it, so typing replaces it.
            if (!open && !typed) e.target.select();
            setOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setTyped(true);
            // The field no longer shows the picked city: drop the pick.
            if (pickedKey) {
              setPickedKey(null);
              onClear?.();
            }
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={onKeyDown}
        />
        <div className="cs-popup" hidden={!open}>
          <div id={listId} role="listbox" aria-label={label} className="cs-list" ref={listRef}>
            {supported.length > 0 && (
              <div role="group" aria-labelledby={`${uid}-g1`}>
                <div id={`${uid}-g1`} role="presentation" className="cs-group">
                  In Landmark Hunters
                </div>
                {supported.map((o) => row(o, options.indexOf(o)))}
              </div>
            )}
            {others.length > 0 && (
              <div role="group" aria-labelledby={`${uid}-g2`}>
                <div id={`${uid}-g2`} role="presentation" className="cs-group">
                  Other cities
                </div>
                {others.map((o) => row(o, options.indexOf(o)))}
              </div>
            )}
          </div>
          <p className="cs-status" role="status">
            {loading ? 'Searching cities\u{2026}' : options.length === 0 ? 'No cities match.' : ''}
          </p>
        </div>
      </div>
      <p className="cs-note" role="status" aria-live="polite">
        {note}
      </p>
    </div>
  );
}
