// Anyone who can't open the dashboard goes to the public site (the Map).
// replace() keeps /dashboard out of their back history.
export function leaveDashboard() {
  window.location.replace('/');
}
