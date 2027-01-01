import { useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { progressTier } from '../components/OnboardingSteps';
import MallLab from './MallLab';
import TasteProfileLab from './TasteProfileLab';
import RatingSliderLab from './RatingSliderLab';
import OfficialOnboardingLab from './OfficialOnboardingLab';
import HometownTransitionLab from './HometownTransitionLab';
import PlannerLab from './PlannerLab';
import RanksLab from './RanksLab';
import PdfDropper from '../components/PdfDropper';
import MaprHealthCard from '../components/MaprHealthCard';
import CrashTestCard from '../components/CrashTestCard';
import AnimationLab from './AnimationLab';

export { progressTier };

// The Test tab's sandbox (owner and dad only, gated by TestTabGuard). Official Onboarding
// (OfficialOnboardingLab.jsx) is the Planner-first flow (owner, 2026-11-11).
// The UI, New UI, Planner tutorial, Game tutorial and Itinerary tutorial
// sub-tabs were removed (2026-12-07). Nothing in any test is saved, except
// what PDF DROPPER publishes (owner, 2026-12-25).
// The Test tab's sub-tabs, shown as floating bubbles above the test. Add an
// entry here (and render it below) for each new test.
const TESTS = [
  { id: 'slider', label: 'Rating slider' },
  { id: 'malls', label: 'Malls' },
  { id: 'official', label: 'Official Onboarding' },
  // The Hometown Transition, on its own since it moved out of Official
  // Onboarding (owner, 2026-12-02; HometownTransitionLab.jsx).
  { id: 'hometown', label: 'Hometown Transition' },
  { id: 'taste', label: 'Explorer Profile' },
  { id: 'planner', label: 'Planner launch' },
  // The level ladder by landmarks visited and its badges (2026-12-16,
  // RanksLab.jsx): the real Profile rank card and badge grid.
  { id: 'ranks', label: 'Ranks' },
  // Publish a PDF guide to a city (owner, 2026-12-25; PdfDropper.jsx,
  // docs/guides.md). Unlike the other tests, this one is live: what it
  // publishes shows in the app's Guides and Mapr.
  { id: 'pdf', label: 'PDF DROPPER' },
  // Which AI Mapr chat runs on, Muse Spark's last error, and a live Spark
  // check (owner, 2026-12-29; MaprHealthCard.jsx, api/mapr-health.js).
  { id: 'mapr', label: 'Mapr provider' },
  // The app open animation, the logo slam, played on demand exactly as on
  // a cold launch (owner, 2026-12-30; AnimationLab.jsx, LaunchIntro.jsx).
  { id: 'animation', label: 'Animation' },
  // Crashlytics status plus "Send test error" and "Test crash" (D7,
  // 2026-12-31; CrashTestCard.jsx, docs/crash-reporting.md). Only here,
  // behind TestTabGuard, never anywhere a regular account can reach.
  { id: 'crash', label: 'Crash reporting' },
];

export default function OnboardingLab() {
  const { user, loading: authLoading } = useAuth();
  const [test, setTest] = useState('slider');

  if (authLoading) return null;
  // Who may open it is TestTabGuard's job (App.jsx, api/test-access.js:
  // the owner and the accounts in TEST_TAB_EMAILS, owner, 2026-12-25).

  const testTabs = (
    <div className="lab-tabs" role="tablist" aria-label="Tests">
      {TESTS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={test === t.id}
          className={`lab-tab ${test === t.id ? 'active' : ''}`}
          onClick={() => setTest(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );

  if (test === 'slider') {
    return (
      <div>
        {testTabs}
        <RatingSliderLab />
      </div>
    );
  }

  if (test === 'malls') {
    return (
      <div>
        {testTabs}
        <MallLab uid={user?.uid} />
      </div>
    );
  }

  if (test === 'planner') {
    return (
      <div>
        {testTabs}
        <PlannerLab />
      </div>
    );
  }

  // Official Onboarding (owner, 2026-11-11): the Planner-first flow.
  if (test === 'official') {
    return (
      <div>
        {testTabs}
        <OfficialOnboardingLab />
      </div>
    );
  }

  if (test === 'hometown') {
    return (
      <div>
        {testTabs}
        <HometownTransitionLab />
      </div>
    );
  }

  if (test === 'ranks') {
    return (
      <div>
        {testTabs}
        <RanksLab />
      </div>
    );
  }

  if (test === 'pdf') {
    return (
      <div>
        {testTabs}
        <PdfDropper />
      </div>
    );
  }

  if (test === 'mapr') {
    return (
      <div>
        {testTabs}
        <MaprHealthCard />
      </div>
    );
  }

  if (test === 'animation') {
    return (
      <div>
        {testTabs}
        <AnimationLab />
      </div>
    );
  }

  if (test === 'crash') {
    return (
      <div>
        {testTabs}
        <CrashTestCard />
      </div>
    );
  }

  if (test === 'taste') {
    return (
      <div>
        {testTabs}
        <TasteProfileLab />
      </div>
    );
  }

  return testTabs;
}
