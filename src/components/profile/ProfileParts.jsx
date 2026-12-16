import { rankFor } from '../../lib/ranks';
import { bioText, homeCityLabel, safeExternalUrl, travelPrefChips } from '../../lib/profileLink';

// The pieces of a profile's header, shared by your own Profile and someone
// else's (screens/FriendProfile.jsx), so both read the same way (owner,
// 2026-12-08: Instagram / Snapchat order). Styles in screens/Profile.css.

// The rank card: level and rank name by landmarks visited (lib/ranks.js, the
// same level as Full Stats and the share image), the bar to the next rank,
// and lifetime points as points. visited / points: null while loading, NaN
// (or anything not a number) when it couldn't load.
export function RankBar({ visited, points = null }) {
  const pointsText = Number.isFinite(points) ? `${points.toLocaleString()} points` : null;
  if (visited == null) {
    return (
      <div className="pfx-level" aria-busy="true">
        <p className="pfx-level-line">Level</p>
        <div className="pfx-level-track" />
      </div>
    );
  }
  if (!Number.isFinite(visited)) {
    return (
      <div className="pfx-level">
        <p className="pfx-level-line">
          <strong>Level –</strong>
          {pointsText && <span>{pointsText}</span>}
        </p>
      </div>
    );
  }
  const rank = rankFor(visited);
  const { level, name, next, progress, toNext } = rank;
  const title = level > 0 ? `Level ${level} · ${name}` : name;
  const nextText = next ? `${toNext.toLocaleString()} more to ${next.name}` : 'Top level reached';
  return (
    <div className="pfx-level" data-rank-level={level}>
      <p className="pfx-level-line">
        <strong>{title}</strong>
        {pointsText && <span>{pointsText}</span>}
      </p>
      <div
        className="pfx-level-track"
        role="progressbar"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={next ? next.n - rank.n : 1}
        aria-valuenow={next ? rank.visited - rank.n : 1}
        aria-valuetext={nextText}
      >
        <div className="pfx-level-fill" style={{ width: `${progress * 100}%` }} />
      </div>
      <p className="pfx-level-next">{nextText}</p>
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
