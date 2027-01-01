// A person's picture in a squircle, or their gold initial when they have
// none (owner, 2026-11-14). `url` is users/{uid}.avatarURL. With
// fallback="person" (the header's profile button, owner 2027-01-01) a
// missing or broken photo shows a gray person silhouette instead.
import { useState } from 'react';

function PersonSilhouette() {
  return (
    <svg className="user-avatar-person" viewBox="0 0 24 24" width="100%" height="100%" focusable="false">
      <circle cx="12" cy="9" r="4.2" fill="currentColor" />
      <path d="M3.6 21.5c.9-4.1 4.2-6.6 8.4-6.6s7.5 2.5 8.4 6.6z" fill="currentColor" />
    </svg>
  );
}

export default function UserAvatar({ url, initial = '?', className = '', fallback = 'initial' }) {
  const [broken, setBroken] = useState(null);
  const show = url && broken !== url;
  const person = !show && fallback === 'person';
  return (
    <span className={`user-avatar ${show ? 'has-photo' : ''} ${person ? 'is-default' : ''} ${className}`.replace(/\s+/g, ' ').trim()} aria-hidden="true">
      {show ? <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setBroken(url)} /> : person ? <PersonSilhouette /> : initial}
    </span>
  );
}
