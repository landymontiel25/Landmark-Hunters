// @vitest-environment jsdom
// D7: the "Test crash" button lives only in the Test tab, behind
// TestTabGuard, so an account that isn't allowed never sees it; and it is
// disabled while crash reporting is off.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let access = { checking: false, allowed: false };
vi.mock('../lib/useTestAccess', () => ({ default: () => access }));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1', email: 'a@b.c' }, loading: false }) }));
// The Test tab's other sub-tabs are not under test here.
for (const m of ['../screens/MallLab', '../screens/TasteProfileLab', '../screens/RatingSliderLab', '../screens/OfficialOnboardingLab', '../screens/HometownTransitionLab', '../screens/PlannerLab', '../screens/RanksLab', './PdfDropper', './MaprHealthCard', '../screens/AnimationLab']) {
  vi.doMock(m, () => ({ default: () => null }));
}
const sent = [];
vi.mock('../lib/crashReporting', () => ({
  crashReportingActive: () => false,
  sendTestError: async () => (sent.push('error'), { ok: true }),
  sendTestCrash: async () => (sent.push('crash'), { ok: true }),
}));

import TestTabGuard from './TestTabGuard';
import CrashTestCard from './CrashTestCard';
const { default: OnboardingLab } = await import('../screens/OnboardingLab');

let container;
let root;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
});

function mount(node) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(node));
  return container;
}

const testRoute = (
  <MemoryRouter initialEntries={['/test']}>
    <Routes>
      <Route path="/" element={<p>map</p>} />
      <Route path="/test" element={<TestTabGuard><OnboardingLab /></TestTabGuard>} />
    </Routes>
  </MemoryRouter>
);

const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent === text);

describe('Test crash button', () => {
  it('is never shown to an account that may not open the Test tab', () => {
    access = { checking: false, allowed: false };
    const el = mount(testRoute);
    expect(el.textContent).toBe('map');
    expect(el.textContent).not.toMatch(/Crash reporting|Test crash/);
  });

  it('is in the Test tab for an allowed account, under "Crash reporting"', () => {
    access = { checking: false, allowed: true };
    const el = mount(testRoute);
    const tab = button(el, 'Crash reporting');
    expect(tab).toBeTruthy();
    act(() => tab.click());
    expect(button(el, 'Test crash')).toBeTruthy();
    expect(button(el, 'Send test error')).toBeTruthy();
  });

  it('is disabled while crash reporting is off, and says so', () => {
    const el = mount(<CrashTestCard active={false} />);
    expect(button(el, 'Test crash').disabled).toBe(true);
    expect(button(el, 'Send test error').disabled).toBe(true);
    expect(el.querySelector('[data-testid="crash-flag"]').textContent).toBe('Off');
    expect(el.textContent).toContain('nothing is collected');
  });

  it('when live, asks before crashing, and Cancel sends nothing', () => {
    sent.length = 0;
    const el = mount(<CrashTestCard active />);
    act(() => button(el, 'Test crash').click());
    expect(el.querySelector('[role="group"]').getAttribute('aria-label')).toBe('Confirm test crash');
    act(() => button(el, 'Cancel').click());
    expect(sent).toEqual([]);
    act(() => button(el, 'Test crash').click());
    act(() => button(el, 'Crash the app now').click());
    expect(sent).toEqual(['crash']);
  });
});
