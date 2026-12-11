import { siAppstore, siFacebook, siGoogle, siInstagram, siTiktok, siYoutube } from 'simple-icons';

// The icon to the left of each "How did you hear about Landmark Hunters?"
// answer (owner, 2026-12-11). Brand logos come from the simple-icons npm
// package (CC0, bundled, never hotlinked), drawn inline in the brand color.
// TikTok's brand color is black, which disappears on the dark theme, so it
// takes the pill's text color instead (TikTok's logo comes in black or white).
// Everything else is an emoji. Decorative only: the label is the name.
const HEARD_FROM_BRANDS = {
  instagram: { path: siInstagram.path, color: `#${siInstagram.hex}` },
  tiktok: { path: siTiktok.path, color: 'currentColor' },
  facebook: { path: siFacebook.path, color: `#${siFacebook.hex}` },
  youtube: { path: siYoutube.path, color: `#${siYoutube.hex}` },
  google: { path: siGoogle.path, color: `#${siGoogle.hex}` },
  'app-store': { path: siAppstore.path, color: `#${siAppstore.hex}` },
};

const HEARD_FROM_EMOJI = {
  tv: '\u{1F4FA}',
  airline: '\u{2708}\u{FE0F}',
  airport: '\u{1F6EB}',
  hotel: '\u{1F3E8}',
  'tour-guide': '\u{1F9ED}',
  'friend-family': '\u{1F465}',
  other: '\u{1F4AC}',
};

export default function HeardFromIcon({ id }) {
  const brand = HEARD_FROM_BRANDS[id];
  if (brand) {
    return (
      <span className="chip-icon heard-from-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" focusable="false" data-brand={id}>
          <path d={brand.path} fill={brand.color} />
        </svg>
      </span>
    );
  }
  const emoji = HEARD_FROM_EMOJI[id];
  if (!emoji) return null;
  return (
    <span className="chip-icon heard-from-icon" aria-hidden="true">
      {emoji}
    </span>
  );
}
