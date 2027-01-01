import { useState } from 'react';
import { getRegion } from '../data/regions';
import { landmarkShareLink } from '../lib/landmarkShare';
import { createShareImage, storedPhoto } from '../lib/shareImage';
import { ShareIcon } from './ShareLandmarkButton';
import ShareImageSheet from './ShareImageSheet';

// The hunt card on a place's page: the story-format image (shareImage.js,
// variant 'hunt': "Next hunt", the place's name and city over its own
// credited stored photo, never Google's) and the place's link, together.
// In the iPhone app the share sheet gets both, the PNG as a file and the
// link as its url (shareStories.js); "Share link only" sends the link alone.
// What goes out, kept apart from the button so it can be tested.
export function huntCardPayload(landmark, regionId) {
  const city = getRegion(regionId)?.name;
  return {
    image: {
      variant: 'hunt',
      title: landmark.name,
      ...(city ? { city } : {}),
      photo: storedPhoto(landmark),
    },
    share: {
      title: landmark.name,
      text: `${landmark.name}${city ? `, ${city}` : ''} on Landmark Hunters`,
      url: landmarkShareLink(landmark, regionId) || undefined,
    },
  };
}

export default function ShareHuntCardButton({ landmark, regionId, className = 'btn btn-ghost' }) {
  const [open, setOpen] = useState(false);
  const payload = huntCardPayload(landmark, regionId);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`Share the hunt card for ${landmark.name}`}>
        <ShareIcon size={18} /> Share
      </button>
      {open && <ShareImageSheet getImage={() => createShareImage(payload.image)} share={payload.share} linkOnly onClose={() => setOpen(false)} />}
    </>
  );
}
