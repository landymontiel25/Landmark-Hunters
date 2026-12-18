// A dev-only harness for screenshots of item 20 (not part of the build;
// Vite serves it under `npm run dev` at /scripts/share-harness/). It uses
// the real celebration and the real share card, with fixed numbers instead
// of a server: nothing here signs in, writes or shares on its own.
//   ?view=checkin   the check-in celebration (after the blast)
//   ?view=solo      the solo itinerary celebration
//   ?view=group     the group itinerary celebration
//   ?view=cards     the three share cards side by side, full size on click
//   &theme=dark     dark mode (default light)
//   &calm=1         the Reduce Motion version
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/styles/theme.css';
import '../../src/styles/new-ui-live.css';
import AchievementCelebration from '../../src/components/AchievementCelebration';
import { createAchievementCard } from '../../src/lib/achievementCard';
import { SHARE_TITLE, shareText } from '../../src/lib/achievementCopy';
import { storedPhoto } from '../../src/lib/shareImage';
import { getRegion } from '../../src/data/regions';

const params = new URLSearchParams(window.location.search);
const view = params.get('view') || 'cards';
const calm = params.get('calm') === '1';
document.documentElement.setAttribute('data-theme', params.get('theme') === 'dark' ? 'dark' : 'light');
document.body.style.background = 'var(--nl-bg)';
document.body.style.color = 'var(--nl-text)';
document.body.style.margin = '0';

// Park City's first places with a credited stored photo.
const region = getRegion('park-city');
const withPhotos = (region?.landmarks || []).filter((l) => storedPhoto(l)).slice(0, 3);
const place = withPhotos[0] || { name: 'Park City Museum' };
const DATE = new Date(2026, 11, 18);
const TOTAL = 1350;

const cardData = {
  checkin: { variant: 'checkin', title: place.name, points: 100, total: TOTAL, city: 'Park City', date: DATE, photos: [storedPhoto(place)] },
  solo: { variant: 'solo', city: 'Park City', stops: 5, points: null, total: TOTAL, date: DATE, photos: withPhotos.map(storedPhoto) },
  group: { variant: 'group', city: 'Park City', stops: 5, points: 100, total: TOTAL + 100, date: DATE, photos: withPhotos.map(storedPhoto) },
};

function Cards() {
  const [urls, setUrls] = useState({});
  useEffect(() => {
    Object.entries(cardData).forEach(([k, d]) =>
      createAchievementCard(d).then((b) => setUrls((u) => ({ ...u, [k]: URL.createObjectURL(b) })))
    );
  }, []);
  return (
    <div style={{ display: 'flex', gap: 16, padding: 16, flexWrap: 'wrap', fontFamily: 'Inter, sans-serif' }}>
      {Object.keys(cardData).map((k) => (
        <figure key={k} style={{ margin: 0 }}>
          {urls[k] ? (
            <a href={urls[k]} target="_blank" rel="noreferrer">
              <img data-card={k} src={urls[k]} alt={k} width={432} height={540} style={{ display: 'block', borderRadius: 14 }} />
            </a>
          ) : (
            <div style={{ width: 432, height: 540 }}>Making {k}…</div>
          )}
          <figcaption style={{ fontSize: 13, marginTop: 6 }}>{k}</figcaption>
        </figure>
      ))}
    </div>
  );
}

function Celebration() {
  const kind = view === 'solo' || view === 'group' ? view : 'checkin';
  const d = cardData[kind];
  return (
    <AchievementCelebration
      kind={kind}
      place={kind === 'checkin' ? place.name : null}
      city="Park City"
      points={kind === 'checkin' ? 100 : null}
      total={TOTAL}
      reduceMotion={calm}
      getImage={() => createAchievementCard({ ...d, points: kind === 'checkin' ? 100 : null, total: TOTAL })}
      share={{ title: SHARE_TITLE, text: shareText(kind, { place: place.name, city: 'Park City' }), url: 'https://landmarkhunters.com/?ref=harness' }}
      onClose={() => {}}
    />
  );
}

createRoot(document.getElementById('root')).render(view === 'cards' ? <Cards /> : <Celebration />);
