// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// One stored copy of dashboard_access/admins, shared by reads and writes.
let stored = null;
let readError = null;
const setDocMock = vi.fn();
const updateMock = vi.fn();
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db, ...path) => path.join('/')),
  getDoc: vi.fn(async () => {
    if (readError) throw readError;
    return { exists: () => stored !== null, data: () => stored };
  }),
  runTransaction: vi.fn(async (_db, fn) =>
    fn({
      get: async () => ({ exists: () => stored !== null, data: () => stored }),
      set: (ref, data) => {
        setDocMock(ref, data);
        stored = data;
      },
      update: (ref, data) => {
        updateMock(ref, data);
        stored = { ...stored, ...data };
      },
    })
  ),
  serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
}));
vi.mock('../lib/firebase', () => ({ db: {}, firebaseEnabled: true }));
let auth = { user: null, loading: false };
vi.mock('../lib/AuthContext', () => ({ useAuth: () => auth, AuthProvider: ({ children }) => children }));
const leave = vi.fn();
vi.mock('./leaveDashboard', () => ({ leaveDashboard: () => leave() }));

const { default: DashboardRoot } = await import('./DashboardRoot.jsx');

const ME = 'landymontiel25@gmail.com';
const OTHER = 'omontiel5@gmail.com';
const signedIn = (email, emailVerified = true) => ({ user: { uid: 'u', email, emailVerified }, loading: false });

async function render() {
  const el = document.createElement('div');
  document.body.appendChild(el);
  await act(async () => createRoot(el).render(<DashboardRoot />));
  // Let the access-list read settle.
  await act(async () => {});
  return el;
}
const $ = (el, sel) => el.querySelector(sel);
const rows = (el) => [...el.querySelectorAll('[data-testid="dash-row"]')];
async function type(input, value) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function submit(el) {
  await act(async () => $(el, 'form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  await act(async () => {});
}

beforeEach(() => {
  stored = { emails: [ME, OTHER] };
  readError = null;
  auth = signedIn(ME);
  leave.mockClear();
  setDocMock.mockClear();
  updateMock.mockClear();
});
afterEach(() => (document.body.innerHTML = ''));

describe('dashboard gate', () => {
  it('shows a quiet loading state while auth loads, without bouncing', async () => {
    auth = { user: null, loading: true };
    const el = await render();
    expect($(el, '[role="status"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Who can open this page');
    expect(leave).not.toHaveBeenCalled();
  });
  it('a listed admin sees the page', async () => {
    const el = await render();
    expect($(el, 'h1').textContent).toBe('Dashboard');
    expect(el.textContent).toContain('Who can open this page');
    expect(el.textContent).toContain(`You're signed in as ${ME}`);
    expect(rows(el).map((r) => r.textContent)).toEqual([expect.stringContaining(ME), expect.stringContaining(OTHER)]);
    expect(leave).not.toHaveBeenCalled();
  });
  it('a signed-in user who is not on the list is sent to the public site', async () => {
    auth = signedIn('someone@example.com');
    const el = await render();
    expect(leave).toHaveBeenCalled();
    expect(el.textContent).not.toContain('Who can open this page');
  });
  it('a signed-out visitor is sent away', async () => {
    auth = { user: null, loading: false };
    await render();
    expect(leave).toHaveBeenCalled();
  });
  it('an unverified email is sent away, even when it is on the list', async () => {
    auth = signedIn(ME, false);
    await render();
    expect(leave).toHaveBeenCalled();
  });
  it('a denied read is sent away', async () => {
    readError = Object.assign(new Error('denied'), { code: 'permission-denied' });
    await render();
    expect(leave).toHaveBeenCalled();
  });
  it('any other load error is sent away', async () => {
    readError = new Error('offline');
    await render();
    expect(leave).toHaveBeenCalled();
  });
  it('a starting admin with no list yet creates it with exactly the two emails', async () => {
    stored = null;
    auth = signedIn(OTHER);
    const el = await render();
    expect(setDocMock).toHaveBeenCalledTimes(1);
    expect(setDocMock.mock.calls[0][1].emails).toEqual([ME, OTHER]);
    expect(el.textContent).toContain('Who can open this page');
    expect(leave).not.toHaveBeenCalled();
  });
  it("anyone else with no list yet doesn't create it and is sent away", async () => {
    stored = null;
    auth = signedIn('someone@example.com');
    await render();
    expect(setDocMock).not.toHaveBeenCalled();
    expect(leave).toHaveBeenCalled();
  });
});

describe('dashboard page', () => {
  it('marks your own row "You" with no Remove button; other rows have one', async () => {
    const el = await render();
    const [mine, theirs] = rows(el);
    expect(mine.textContent).toContain('You');
    expect(mine.querySelector('button')).toBeNull();
    expect(theirs.querySelector('button').getAttribute('aria-label')).toBe(`Remove ${OTHER}`);
  });
  it('has a labelled email field and Add button', async () => {
    const el = await render();
    const input = $(el, 'input[type="email"]');
    expect($(el, `label[for="${input.id}"]`).textContent).toBe('Add an account');
    expect($(el, 'button[type="submit"]').textContent).toBe('Add');
  });
  it('adds an email and shows it on the list', async () => {
    const el = await render();
    await type($(el, 'input[type="email"]'), ' New@Example.com ');
    await submit(el);
    expect(updateMock.mock.calls[0][1].emails).toEqual([ME, OTHER, 'new@example.com']);
    expect(rows(el)).toHaveLength(3);
    expect(el.textContent).toContain('Added.');
    expect($(el, 'input[type="email"]').value).toBe('');
  });
  it('removes another email', async () => {
    const el = await render();
    await act(async () => rows(el)[1].querySelector('button').click());
    await act(async () => {});
    expect(updateMock.mock.calls[0][1].emails).toEqual([ME]);
    expect(rows(el)).toHaveLength(1);
    expect(el.textContent).toContain('Removed.');
  });
  it('explains a duplicate or an invalid email inline', async () => {
    const el = await render();
    await type($(el, 'input[type="email"]'), 'OMONTIEL5@gmail.com');
    await submit(el);
    expect(el.textContent).toContain("That email's already on the list.");
    await type($(el, 'input[type="email"]'), 'nope');
    await submit(el);
    expect(el.textContent).toContain("That doesn't look like an email.");
    expect(updateMock).not.toHaveBeenCalled();
  });
});
