// A name shown to OTHER people (leaderboards, the feed, community finders):
// never an email address or a phone number (security audit attack 13,
// 2026-12-18). Old accounts' names could be their whole email (displayName
// once fell back to it) and check-ins and tips copied that name, so these
// copies are checked on the way out. Anything that looks like one reads as
// the fallback instead; an @handle ("@landy") is fine.
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE = /\+?\d[\d\s().-]{5,}\d/;

export function looksPrivate(name) {
  if (typeof name !== 'string') return false;
  if (EMAIL.test(name)) return true;
  const m = name.match(PHONE);
  return !!m && m[0].replace(/\D/g, '').length >= 7;
}

export function publicName(name, fallback = 'Explorer') {
  const s = typeof name === 'string' ? name.trim() : '';
  if (!s || looksPrivate(s)) return fallback;
  return s;
}
