import { leaveDashboard } from './leaveDashboard';

// Loads the dashboard's chunk. If it can't load (a stale deploy whose chunk
// is gone, say), the visitor goes to the public site instead of seeing the
// app's recovery card.
export function loadDashboardRoot(importer = () => import('./DashboardRoot.jsx')) {
  return importer().catch(() => {
    leaveDashboard();
    return { default: () => null };
  });
}
