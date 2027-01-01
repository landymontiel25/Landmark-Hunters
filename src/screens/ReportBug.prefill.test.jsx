// @vitest-environment jsdom
// "Report a problem with this place" opens Report a Bug with its title
// filled in. Left untouched, that title is not kept as a draft; once you
// write something, it is.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1', email: 'a@b.c' }, firebaseEnabled: true }) }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ myUsername: 'me' }) }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => ({ show: () => 0 }), runOptimistic: async () => {} }));
vi.mock('../lib/bugReports', () => ({
  submitBugReport: vi.fn(),
  getPendingBugReports: vi.fn(async () => []),
  resolveBugReport: vi.fn(),
  dismissBugReport: vi.fn(),
}));

import ReportBug from './ReportBug';
import { readPersisted } from '../lib/usePersistentState';

let container;
let root;
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
  vi.useRealTimers();
});

async function mount() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[{ pathname: '/report-bug', state: { reportTitle: 'Problem with Vizcaya' } }]}>
        <ReportBug />
      </MemoryRouter>
    )
  );
}

function type(el, value) {
  const set = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('Report a Bug prefill', () => {
  it('fills the title, and an untouched prefill is not saved as a draft', async () => {
    vi.useFakeTimers();
    await mount();
    expect(container.querySelector('#br-title').value).toBe('Problem with Vizcaya');
    await act(async () => vi.advanceTimersByTime(1000));
    expect(readPersisted('bugReport.u1')).toBeUndefined();
    // Leave and come back: no "Draft restored".
    act(() => root.unmount());
    container.remove();
    await mount();
    expect(container.textContent).not.toContain('Draft restored');
  });

  it('once something is written, it is kept as a draft', async () => {
    vi.useFakeTimers();
    await mount();
    await act(async () => type(container.querySelector('#br-description'), 'The pin is in the bay.'));
    await act(async () => vi.advanceTimersByTime(1000));
    expect(readPersisted('bugReport.u1')).toMatchObject({ title: 'Problem with Vizcaya', description: 'The pin is in the bay.' });
  });
});
