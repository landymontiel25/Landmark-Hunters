// "How did you hear about Landmark Hunters?" answers, in the owner's order
// (owner, 2026-12-02: Facebook added, News article or blog removed). The one
// list for the real onboarding step (screens/Onboarding.jsx) and the Test
// tab's Official Onboarding simulation, so they always match. No Firestore
// here: the simulation imports this and must never save anything.
// firestore.rules checks saved ids against this same list.
export const HEARD_FROM = [
  { id: 'tv', label: 'T.V.' },
  { id: 'airline', label: 'Airline' },
  { id: 'airport', label: 'Airport' },
  { id: 'hotel', label: 'Hotel' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'tour-guide', label: 'Tour guide' },
  { id: 'friend-family', label: 'Friend or family' },
  { id: 'google', label: 'Google search' },
  { id: 'app-store', label: 'App Store' },
  { id: 'other', label: 'Other' },
];

export const isHeardFromId = (id) => HEARD_FROM.some((o) => o.id === id);

// "Other": where they heard about us, in their own words (owner, 2026-12-02).
// Short, one line, plain text: no angle brackets or control characters, so
// it can never carry markup. firestore.rules checks the same limits.
export const HEARD_FROM_OTHER_MAX = 100;
export function cleanHeardFromOther(text) {
  return String(text ?? '')
    // eslint-disable-next-line no-control-regex -- stripping them is the point
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, HEARD_FROM_OTHER_MAX)
    .trim();
}
