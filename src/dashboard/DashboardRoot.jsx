import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from '../lib/AuthContext';
import { useTheme } from '../lib/useTheme';
import { loadAccessList, bootstrapIfMissing, normalizeEmail } from './dashboardAccess';
import { leaveDashboard } from './leaveDashboard';
import DashboardPage from './DashboardPage.jsx';
import './dashboard.css';

// Shown only to a signed-in, verified email that's on the access list.
// Everyone else (signed out, unverified, not listed, read denied, any load
// error) goes to the public site.
export function DashboardGate() {
  const { user, loading } = useAuth();
  // The loaded list, tagged with whose sign-in it was loaded for, so a
  // different account never sees the last one's page.
  const [access, setAccess] = useState(null);
  const me = normalizeEmail(user?.email);

  useEffect(() => {
    if (loading) return undefined;
    if (!user || !me || !user.emailVerified) {
      leaveDashboard();
      return undefined;
    }
    let live = true;
    (async () => {
      try {
        let list = await loadAccessList();
        if (list === null) list = await bootstrapIfMissing(user);
        if (!live) return;
        if (Array.isArray(list) && list.includes(me)) setAccess({ email: me, emails: list });
        else leaveDashboard();
      } catch {
        if (live) leaveDashboard();
      }
    })();
    return () => {
      live = false;
    };
  }, [user, me, loading]);

  if (loading || !user?.emailVerified || !access || access.email !== me) {
    return (
      <div className="dash-loading" role="status">
        Loading
      </div>
    );
  }
  return <DashboardPage user={user} emails={access.emails} onEmailsChange={(emails) => setAccess({ email: me, emails })} />;
}

export default function DashboardRoot() {
  // Follows the app's Light / Dark live (the phone's, by default).
  const { theme: mode } = useTheme();
  useEffect(() => {
    document.title = 'Dashboard';
  }, []);
  return (
    <AuthProvider>
      <div className="dash" data-mode={mode}>
        <DashboardGate />
      </div>
    </AuthProvider>
  );
}
