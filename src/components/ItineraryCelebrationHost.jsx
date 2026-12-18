import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { getRegion } from '../data/regions';
import { storedPhoto } from '../lib/shareImage';
import { createAchievementCard } from '../lib/achievementCard';
import { SHARE_TITLE, shareText } from '../lib/achievementCopy';
import { bonusAmount, serverTotalPoints, setItineraryCelebrationOpen, ITINERARY_BONUS_EVENT, ITINERARY_CELEBRATE_EVENT } from '../lib/achievements';
import { referralLink } from '../lib/referrals';
import AchievementCelebration from './AchievementCelebration';

// Shows the new itinerary celebration (item 20) whenever celebrateItinerary
// (lib/achievements.js) is called: after Start Your Visit in the
// Itinerary's planner (solo) and when a group trip is made (TripSetup, or a
// solo itinerary turned into one, here or in Mapr). Mounted once in
// App.jsx, so it stays up across the navigation to a new group trip. The
// total is read from the server on open; the itinerary bonus event (item 19,
// lib/itineraryBonus.js) adds the server's paid amount and reads the total
// again, after the award. While this is open, ItineraryPointsPop doesn't
// pop too. Nothing is shared without a tap on Share.

// A stop as the share card needs it: the catalog's own landmark when it is
// there (its stored photo and credits), else the stop as given.
function landmarkFor(stop) {
  if (!stop) return null;
  const rid = stop.regionId ?? stop.region;
  const full = rid && stop.id ? getRegion(rid)?.landmarks?.find((l) => l.id === stop.id) : null;
  if (full) return full;
  return stop.images ? stop : stop.image ? { ...stop, images: [stop.image] } : stop;
}

export default function ItineraryCelebrationHost() {
  const { user } = useAuth();
  const { myUsername } = useFriends();
  const [open, setOpen] = useState(null);
  const [total, setTotal] = useState(undefined);
  const seq = useRef(0);
  // The total being read, for the card to wait on.
  const totalP = useRef(Promise.resolve(null));
  const userRef = useRef(user);
  userRef.current = user;

  const readTotal = (id) => {
    setTotal(undefined);
    totalP.current = serverTotalPoints(userRef.current);
    totalP.current.then((t) => {
      if (seq.current === id) setTotal(t);
    });
  };

  useEffect(() => {
    const onCelebrate = (e) => {
      const d = e?.detail || {};
      seq.current += 1;
      const id = seq.current;
      setOpen({ ...d, id, imageKey: 0 });
      readTotal(id);
    };
    // The bonus (item 19) lands after the celebration opened: the points
    // line comes on and the total is read again, once the server has paid.
    const onBonus = (e) => {
      const n = bonusAmount(e?.detail);
      if (n == null) return;
      setOpen((o) => (o ? { ...o, awarded: n, imageKey: (o.imageKey || 0) + 1 } : o));
      readTotal(seq.current);
    };
    window.addEventListener(ITINERARY_CELEBRATE_EVENT, onCelebrate);
    window.addEventListener(ITINERARY_BONUS_EVENT, onBonus);
    return () => {
      window.removeEventListener(ITINERARY_CELEBRATE_EVENT, onCelebrate);
      window.removeEventListener(ITINERARY_BONUS_EVENT, onBonus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // While it's up, ItineraryPointsPop leaves the paid bonus to it.
  const isOpen = !!open;
  useEffect(() => {
    setItineraryCelebrationOpen(isOpen);
    return () => setItineraryCelebrationOpen(false);
  }, [isOpen]);

  if (!open) return null;
  const city = open.cityName || getRegion(open.regionId)?.name || null;
  const kind = open.kind === 'group' ? 'group' : 'solo';
  const guest = !user || user.isAnonymous === true;
  const getImage = async () =>
    createAchievementCard({
      variant: kind,
      city,
      stops: open.stopCount,
      points: open.awarded,
      total: await totalP.current,
      date: Date.now(),
      photos: (open.stops || []).map(landmarkFor).map(storedPhoto).filter(Boolean).slice(0, 3),
    });
  return (
    <AchievementCelebration
      // A new itinerary starts fresh; the bonus landing redraws the card.
      key={open.id}
      kind={kind}
      city={city}
      points={open.awarded}
      total={total}
      getImage={getImage}
      imageKey={open.imageKey}
      share={{ title: SHARE_TITLE, text: shareText(kind, { city }), url: referralLink(guest ? null : myUsername) }}
      onClose={() => setOpen(null)}
    />
  );
}
