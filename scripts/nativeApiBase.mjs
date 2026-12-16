// The native app's /api calls go to VITE_API_BASE_URL (src/lib/apiBase.js):
// its page origin is capacitor://localhost, which serves no API. A native
// production build without it shipped an app whose every API call failed
// (photos, ratings, Mapr), with only a console line to say so. So the build
// itself fails instead (2026-12-15). A native build is `npm run ios:sync`
// (npm names the script in npm_lifecycle_event) or any build with
// CAPACITOR_BUILD=1; the web build serves the API from its own origin and
// needs no base URL.
export function isNativeBuild(env) {
  return env.CAPACITOR_BUILD === '1' || /^(ios|android):/.test(env.npm_lifecycle_event || '');
}

/** Throws when a production native build has no usable API origin. */
export function checkNativeApiBase({ command, mode, env, viteEnv }) {
  if (command !== 'build' || mode !== 'production' || !isNativeBuild(env)) return;
  const base = String(viteEnv.VITE_API_BASE_URL || '').trim();
  if (!base) {
    throw new Error('VITE_API_BASE_URL is empty: a native build would call capacitor://localhost/api and every API call would fail. Set it to https://landmarkhunters.com (.env, or the workflow).');
  }
  if (!/^https:\/\/[^/\s]+/.test(base)) {
    throw new Error(`VITE_API_BASE_URL must be an https:// origin for a native build, got "${base}".`);
  }
}
