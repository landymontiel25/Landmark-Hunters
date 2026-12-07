import { lazy, Suspense } from 'react';
import DashboardErrorBoundary from './DashboardErrorBoundary.jsx';
import { loadDashboardRoot } from './loadDashboardRoot';

// The dashboard's own chunk. main.jsx imports only this file, so the public
// site never downloads the dashboard's code.
const DashboardRoot = lazy(() => loadDashboardRoot());

export default function LazyDashboardRoot() {
  return (
    <DashboardErrorBoundary>
      <Suspense fallback={null}>
        <DashboardRoot />
      </Suspense>
    </DashboardErrorBoundary>
  );
}
