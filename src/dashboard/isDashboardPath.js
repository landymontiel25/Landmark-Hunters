// The web dashboard lives at /dashboard (a real path, not a # route), so
// main.jsx checks it before the app's HashRouter starts. The iOS app's
// paths never start with /dashboard.
export function isDashboardPath(pathname) {
  return pathname === '/dashboard' || pathname === '/dashboard/';
}
