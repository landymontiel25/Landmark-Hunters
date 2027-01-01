'use client';
import { useEffect, useState } from 'react';
import { AlertBanner } from './AlertBanner';

// Shown on every dashboard page while the session came from the emergency
// password (DASHBOARD_PASSWORD_FALLBACK, lib/auth.ts), so it is never
// mistaken for the normal sign-in or left on by accident.
export function FallbackBanner() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(document.cookie.split(';').some((c) => c.trim() === 'lh_admin_fallback=1'));
  }, []);
  if (!on) return null;
  return <AlertBanner items={['Signed in with the emergency password fallback, not your own account. Turn off DASHBOARD_PASSWORD_FALLBACK once Email link sign-in works.']} />;
}
