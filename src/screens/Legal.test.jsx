// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import Legal from './Legal';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let container;
afterEach(() => document.body.removeChild(container));

describe('Legal back button', () => {
  it('goes home when the page was opened directly (no history)', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () =>
      createRoot(container).render(
        <MemoryRouter initialEntries={['/legal']}>
          <Routes>
            <Route path="/legal" element={<Legal />} />
            <Route path="/" element={<p>home screen</p>} />
          </Routes>
        </MemoryRouter>
      )
    );
    await act(async () => container.querySelector('button').click());
    expect(container.textContent).toContain('home screen');
  });
});

describe('Legal sections from Settings', () => {
  it.each(['terms', 'privacy'])('?section=%s scrolls to that section once on open', async (section) => {
    const scrolled = [];
    const orig = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this.id);
    };
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () =>
      createRoot(container).render(
        <MemoryRouter initialEntries={[`/legal?section=${section}`]}>
          <Routes>
            <Route path="/legal" element={<Legal />} />
          </Routes>
        </MemoryRouter>
      )
    );
    Element.prototype.scrollIntoView = orig;
    expect(scrolled).toEqual([`legal-${section}`]);
    expect(document.getElementById('legal-terms').textContent).toContain('Terms of Service');
    expect(document.getElementById('legal-privacy').textContent).toContain('Privacy Policy');
  });
});

describe('Legal content (App Store launch, 2026-12-31)', () => {
  it('names both AI providers, what is sent, and the Mapr AI switch', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () =>
      createRoot(container).render(
        <MemoryRouter initialEntries={['/legal']}>
          <Routes>
            <Route path="/legal" element={<Legal />} />
          </Routes>
        </MemoryRouter>
      )
    );
    const privacy = document.getElementById('legal-privacy').textContent;
    expect(privacy).toContain('Meta Platforms');
    expect(privacy).toContain('Muse Spark');
    expect(privacy).toContain('Anthropic');
    expect(privacy).toContain('Mapr AI');
    expect(privacy).toContain('Phone number');
    expect(privacy).toContain('offline check-ins');
    expect(privacy).toContain('Cookies and storage on your device');
    expect(privacy).toContain('Accessibility');
    expect(privacy).toContain('Orlando Montiel');
    const terms = document.getElementById('legal-terms').textContent;
    expect(terms).toContain('Purchases and refunds');
    expect(terms).toContain('reportaproblem.apple.com');
  });
});

// Purchases are verified by the server and saved to the account
// (2026-12-31): the policy and the iOS privacy manifest both say so.
describe('Purchases in the privacy policy and the privacy manifest', () => {
  it('the policy says what purchase data we keep and why', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () =>
      createRoot(container).render(
        <MemoryRouter initialEntries={['/legal']}>
          <Routes>
            <Route path="/legal" element={<Legal />} />
          </Routes>
        </MemoryRouter>
      )
    );
    expect(container.textContent).toContain('Purchases.');
    expect(container.textContent).toContain('purchase and subscription status');
    expect(container.textContent).toContain('only to unlock Pro');
  });

  it('PrivacyInfo.xcprivacy declares purchase history: linked, not tracking, app functionality', async () => {
    const { readFileSync } = await import('node:fs');
    const plist = readFileSync('ios/App/App/PrivacyInfo.xcprivacy', 'utf8');
    const entry = plist.split('<dict>').find((d) => d.includes('NSPrivacyCollectedDataTypePurchaseHistory'));
    expect(entry).toBeTruthy();
    expect(entry).toMatch(/NSPrivacyCollectedDataTypeLinked<\/key>\s*<true\/>/);
    expect(entry).toMatch(/NSPrivacyCollectedDataTypeTracking<\/key>\s*<false\/>/);
    expect(entry).toContain('NSPrivacyCollectedDataTypePurposeAppFunctionality');
    expect(entry).not.toContain('PurposeAnalytics');
    // Main's entries stay alongside it.
    expect(plist).toContain('NSPrivacyCollectedDataTypePhoneNumber');
    container = document.createElement('div');
    document.body.appendChild(container);
  });
});
