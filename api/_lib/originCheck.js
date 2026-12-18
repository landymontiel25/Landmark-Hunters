// Origin check for the Google-billed routes (security pass, attack 9,
// 2026-12-18): a browser request whose Origin header isn't one of ours gets
// 403 before anything is billed, so another website can't spend our Google
// quota through its visitors' browsers.
//
// This only stops browser-based abuse. Browsers set Origin themselves and a
// page can't change it, but a script (curl, a server) can send any Origin it
// likes, or none. A request with no Origin header is let through: browsers
// leave it off same-origin GETs (the web app's photo and place-details
// calls), and so do server-to-server calls. The real control against
// scripts is App Check in enforce mode (APP_CHECK_MODE=enforce in Vercel,
// docs/rate-limits.md), plus the sign-in, burst limits and daily caps in
// billedGuard.js.
//
// Allowed:
//   https://landmarkhunters.com, https://www.landmarkhunters.com  the website
//   capacitor://localhost, https://localhost       the iOS / Android app (cors.js)
//   https://landmark-hunters.vercel.app             the project's own Vercel domain
//   https://$VERCEL_URL, https://$VERCEL_BRANCH_URL this deployment's own
//     preview domains (Vercel sets both on every deployment), so a preview
//     build's pages can call its own API
//   http://localhost:<port>, http://127.0.0.1:<port>  only off Vercel or in
//     `vercel dev` (VERCEL_ENV=development), never on a deployed site
const FIXED = new Set([
  'https://landmarkhunters.com',
  'https://www.landmarkhunters.com',
  'capacitor://localhost',
  'https://localhost',
  'https://landmark-hunters.vercel.app',
]);
const LOCAL_DEV = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

const hostOnly = (v) =>
  String(v || '')
    .trim()
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '')
    .toLowerCase();

export function originAllowed(origin, env = process.env) {
  const o = String(origin).trim().toLowerCase();
  if (FIXED.has(o)) return true;
  for (const v of [env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL]) {
    const host = hostOnly(v);
    if (host && o === `https://${host}`) return true;
  }
  const localDev = !env.VERCEL || env.VERCEL_ENV === 'development';
  return localDev && LOCAL_DEV.test(o);
}

export const BAD_ORIGIN = { error: "Requests from this website aren't allowed.", code: 'bad-origin' };

/**
 * Sends 403 and returns true when the request carries an Origin header that
 * isn't ours; false (send nothing) when there's no Origin or it's allowed.
 */
export function refuseBadOrigin(req, res, env = process.env) {
  const origin = req.headers?.origin;
  if (origin == null || origin === '' || originAllowed(origin, env)) return false;
  res.status(403).json(BAD_ORIGIN);
  return true;
}
