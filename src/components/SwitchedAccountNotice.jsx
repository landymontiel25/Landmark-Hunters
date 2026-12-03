import { useEffect } from 'react';
import { markFirstRunDone } from '../lib/firstLaunch';

// A guest (iPhone app, before sign-up) signed up with an email or Google
// that already had an account, so they're signed into that one now. The
// guest's check-in, ratings and held points stay on the guest account
// (AuthContext); this says so plainly. Shown by Onboarding's sign-up step
// and by Profile's form.
export default function SwitchedAccountNotice({ onDone }) {
  useEffect(() => {
    markFirstRunDone();
  }, []);
  return (
    <div className="lab-center nav-clear">
      <h1 className="screen-title">You're signed in to your existing account</h1>
      <p className="screen-subtitle" role="status">
        You already had an account, so you're now signed in to it. What you did just now (your check-in, ratings and
        points) wasn't added to it.
      </p>
      <button type="button" className="btn btn-primary btn-block" onClick={onDone}>
        Explore the map {'\u{2192}'}
      </button>
    </div>
  );
}
