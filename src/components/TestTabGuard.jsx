import { Navigate } from 'react-router-dom';
import useTestAccess from '../lib/useTestAccess';
import { ScreenSkeleton } from './Skeleton';

// The /test routes' gate (owner, 2026-12-25: only the owner and his dad
// open the Test tab, decided on the server, api/test-access.js). While the
// answer is on its way: the quiet loading screen. Not allowed: straight back
// to the Map, and the lab is never rendered.
export default function TestTabGuard({ children }) {
  const { checking, allowed } = useTestAccess();
  if (checking) return <ScreenSkeleton />;
  if (!allowed) return <Navigate to="/" replace />;
  return children;
}
