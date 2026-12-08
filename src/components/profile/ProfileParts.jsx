import { levelProgress } from '../../lib/level';
import { bioText, homeCityLabel, safeExternalUrl, travelPrefChips } from '../../lib/profileLink';

// The pieces of a profile's header, shared by your own Profile and someone
// else's (screens/FriendProfile.jsx), so both read the same way (owner,
// 2026-12-08: Instagram / Snapchat order). Styles in screens/Profile.css.

// Level, the bar to the next level and lifetime points (lib/level.js, the
// same numbers as Full Stats). points: null while loading, '–' when it
// couldn't load.
export function LevelBar({ points }) {
  if (points == null) {
    return (
      <div className="pfx-level" aria-busy="true">
        <p className="pfx-level-line">Level</p>
        <div className="pfx-level-track" />
      </div>
    );
  }
  if (!Number.isFinite(points)) {
    return (
      <div className="pfx-level">
        <p className="pfx-level-line">
          <strong>Level –</strong>
        </p>
      </div>
    );
  }
  const { level, pointsIntoLevel, pointsForNextLevel, pct } = levelProgress(points);
  const toNext = Math.max(0, pointsForNextLevel - pointsIntoLevel);
  return (
    <div className="pfx-level">
      <p className="pfx-level-line">
        <strong>Level {level}</strong>
        <span>{points.toLocaleString()} points</span>
      </p>
      <div
        className="pfx-level-track"
        role="progressbar"
        aria-label={`Level ${level}`}
        aria-valuemin={0}
        aria-valuemax={pointsForNextLevel}
        aria-valuenow={pointsIntoLevel}
        aria-valuetext={`${toNext.toLocaleString()} points to level ${level + 1}`}
      >
        <div className="pfx-level-fill" style={{ width: `${pct * 100}%` }} />
      </div>
      <p className="pfx-level-next">
        {toNext.toLocaleString()} points to level {level + 1}
      </p>
    </div>
  );
}

// One row of counts. items: [{ id, label, value, onClick?, hint? }]; a count
// with onClick opens its list, one without is plain text.
export function CountsRow({ items, label = 'Counts' }) {
  return (
    <div className="pfx-counts" role="group" aria-label={label}>
      {items.map((it) => {
        const body = (
          <>
            <span className="pfx-count-num">{it.value}</span>
            <span className="pfx-count-label">{it.label}</span>
          </>
        );
        return it.onClick ? (
          <button key={it.id} type="button" className="pfx-count pfx-count-btn" data-count={it.id} aria-label={it.hint || `${it.value} ${it.label}`} onClick={it.onClick}>
            {body}
          </button>
        ) : (
          <div key={it.id} className="pfx-count" data-count={it.id}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

// The bio, the one link, then the home city (city only) and travel
// preferences as chips, all from Edit Profile. Empty: nothing, or for your
// own profile a quiet "Add a bio" that opens Edit Profile (onAdd).
export function ProfileBio({ bio, link, homeCity = '', travelPrefs = [], onAdd = null }) {
  const text = bioText(bio);
  const url = safeExternalUrl(link);
  const city = homeCityLabel(homeCity);
  const prefs = travelPrefChips(travelPrefs);
  const extras =
    city || prefs.length ? (
      <div className="pfx-about">
        {city && (
          <p className="pfx-home">
            <span aria-hidden="true">{'\u{1F4CD}'} </span>
            <span className="visually-hidden">Home city: </span>
            {city}
          </p>
        )}
        {prefs.length > 0 && (
          <ul className="pfx-prefs" aria-label="Travel preferences">
            {prefs.map((p) => (
              <li key={p.id} className="pfx-pref">
                {p.icon && <span aria-hidden="true">{p.icon} </span>}
                {p.label}
              </li>
            ))}
          </ul>
        )}
      </div>
    ) : null;
  if (!text && !url) {
    return (
      <>
        {onAdd && (
          <button type="button" className="pfx-bio-add" onClick={onAdd}>
            Add a bio
          </button>
        )}
        {extras}
      </>
    );
  }
  return (
    <div className="pfx-bio">
      {text && <p className="pfx-bio-text">{text}</p>}
      {url && (
        <a className="pfx-bio-link" href={url.href} target="_blank" rel="noopener noreferrer nofollow">
          {url.label}
        </a>
      )}
      {extras}
    </div>
  );
}

// The content tabs under the badges: Check-ins, Map, Photos.
export function ProfileTabs({ tabs, current, onChange }) {
  return (
    <div className="pfx-tabs" role="tablist" aria-label="Profile content">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          id={`pfx-tab-${t.id}`}
          aria-selected={current === t.id}
          aria-controls={`pfx-panel-${t.id}`}
          className={`pfx-tab${current === t.id ? ' is-on' : ''}`}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
