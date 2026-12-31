// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { HELP_FAQ } from './helpFaq';
import { CONTACT_EMAIL, SUPPORT_SUBJECT, SUPPORT_URL } from '../lib/support';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
afterEach(() => {
  container?.remove();
  document.body.innerHTML = '';
  vi.resetModules();
  vi.clearAllMocks();
});

async function renderHelp({ user = { uid: 'u123', email: 'private@example.com', displayName: 'Pat Private' }, platform = 'ios' } = {}) {
  vi.doMock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => platform !== 'web', getPlatform: () => platform } }));
  vi.doMock('@capacitor/app', () => ({ App: { getInfo: async () => ({ version: '1.0', build: '202612150300' }) } }));
  vi.doMock('../lib/AuthContext', () => ({ useAuth: () => ({ user }) }));
  const { default: Help } = await import('./Help.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    createRoot(container).render(
      <MemoryRouter initialEntries={['/help']}>
        <Routes>
          <Route path="/help" element={<Help />} />
          <Route path="/mapr" element={<p>mapr screen</p>} />
          <Route path="/report-bug" element={<p>report bug screen</p>} />
        </Routes>
      </MemoryRouter>
    );
  });
}

const questions = () => [...document.querySelectorAll('button.help-q')];
const contact = () => document.querySelector('[data-testid="help-contact"]');
const mailParams = () => {
  const href = contact().getAttribute('href');
  const [to, query] = href.split('?');
  return { to, params: new URLSearchParams(query) };
};

describe('Help screen', () => {
  it('lists every common question, all closed at first', async () => {
    await renderHelp();
    expect(questions().map((b) => b.querySelector('.st-row-title').textContent)).toEqual(HELP_FAQ.map((f) => f.q));
    for (const b of questions()) {
      expect(b.getAttribute('aria-expanded')).toBe('false');
      expect(document.getElementById(b.getAttribute('aria-controls')).hidden).toBe(true);
    }
  });

  it('opens and closes an answer when its question is tapped', async () => {
    await renderHelp();
    const [first, second] = questions();
    const panel = document.getElementById(first.getAttribute('aria-controls'));
    await act(async () => first.click());
    expect(first.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hidden).toBe(false);
    expect(panel.textContent).toContain(HELP_FAQ[0].a[0]);
    // Opening another leaves the first open.
    await act(async () => second.click());
    expect(first.getAttribute('aria-expanded')).toBe('true');
    expect(second.getAttribute('aria-expanded')).toBe('true');
    await act(async () => first.click());
    expect(first.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidden).toBe(true);
  });

  it('Contact support is a mailto to the shared support address with a subject and a footer of version, platform and uid', async () => {
    await renderHelp();
    const { to, params } = mailParams();
    expect(to).toBe(`mailto:${CONTACT_EMAIL}`);
    expect(params.get('subject')).toBe(SUPPORT_SUBJECT);
    const body = params.get('body');
    // The installed bundle's version and build, not package.json.
    expect(body).toContain('App version: 1.0 (202612150300)');
    expect(body).toContain('Platform: ios');
    expect(body).toContain('Account ID: u123');
    // Nothing personal beyond the uid.
    expect(body).not.toContain('private@example.com');
    expect(body).not.toContain('Pat Private');
  });

  it('leaves the account ID out when nobody is signed in', async () => {
    await renderHelp({ user: null, platform: 'web' });
    const body = mailParams().params.get('body');
    expect(body).toContain('Platform: web');
    // The web build's version and commit, from vite.config.js `define`.
    expect(body).toContain(`App version: ${__APP_VERSION__} (${__APP_BUILD__})`);
    expect(body).not.toContain('Account ID');
  });

  it('links the public support page, opened outside the app', async () => {
    await renderHelp({ user: null, platform: 'web' });
    expect(SUPPORT_URL).toBe('https://landmarkhunters.com/support');
    const a = document.querySelector('[data-testid="help-support-page"]');
    expect(a.getAttribute('href')).toBe(SUPPORT_URL);
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toContain('noopener');
    expect(a.querySelector('.st-row-title').textContent).toBe('Support page');
  });

  it('links Report a Bug and Ask Mapr to their screens', async () => {
    await renderHelp();
    const links = Object.fromEntries([...document.querySelectorAll('a.st-row')].map((a) => [a.querySelector('.st-row-title').textContent, a.getAttribute('href')]));
    expect(links['Report a Bug']).toBe('/report-bug');
    expect(links['Ask Mapr']).toBe('/mapr');
    await act(async () => [...document.querySelectorAll('a.st-row')].find((a) => a.getAttribute('href') === '/mapr').click());
    expect(document.body.textContent).toContain('mapr screen');
  });

  it('shows no em dashes anywhere on the screen, answers open', async () => {
    await renderHelp();
    for (const b of questions()) await act(async () => b.click());
    expect(container.textContent).not.toMatch(/—/);
  });
});
