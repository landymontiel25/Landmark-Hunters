// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

const getReplies = vi.fn();
const addReply = vi.fn();
vi.mock('../lib/reviews', () => ({
  getReplies: (...a) => getReplies(...a),
  addReply: (...a) => addReply(...a),
  deleteReply: vi.fn(),
}));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ myUsername: 'me' }) }));
const toastShow = vi.fn();
const reportContent = vi.fn(async () => ({ ok: true }));
const logMyReport = vi.fn();
let hidden = new Set();
vi.mock('../lib/safetyApi', () => ({
  loadHiddenPeople: async () => hidden,
  withoutHidden: (items, uidOf, set) => items.filter((x) => !set.has(uidOf(x))),
  reportContent: (...a) => reportContent(...a),
}));
vi.mock('../lib/myReports', () => ({ logMyReport: (...a) => logMyReport(...a) }));
vi.mock('./ConfirmSheet', () => ({ useConfirm: () => ({ confirm: async () => true, node: null }) }));
vi.mock('../lib/ToastContext', () => ({
  useToast: () => ({ show: toastShow }),
  runOptimistic: async ({ apply, commit }) => {
    apply();
    await commit();
  },
}));

import ReviewReplies from './ReviewReplies';

let container;
afterEach(() => document.body.removeChild(container));

describe('ReviewReplies', () => {
  it('a posted reply is not left faded/undeletable when the refresh fails', async () => {
    getReplies.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('offline'));
    addReply.mockResolvedValue('real1');
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () =>
      createRoot(container).render(<ReviewReplies reviewId="r1" currentUser={{ uid: 'me' }} reviewAuthorUid="x" />)
    );
    await act(async () => container.querySelector('button').click());
    const input = container.querySelector('input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    await act(async () => {
      setter.call(input, 'hello');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () =>
      container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    );
    expect(container.textContent).toContain('hello');
    expect([...container.querySelectorAll('button')].some((b) => b.textContent === 'Delete')).toBe(true);
  });

  const open = async (props = {}) => {
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => createRoot(container).render(<ReviewReplies reviewId="r1" currentUser={{ uid: 'me' }} reviewAuthorUid="x" {...props} />));
    await act(async () => container.querySelector('button').click());
  };
  const type = async (text) => {
    const input = container.querySelector('input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    await act(async () => {
      setter.call(input, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  };

  it('leaves out replies from anyone on the other side of a block, either way', async () => {
    hidden = new Set(['blocker', 'blocked']);
    getReplies.mockResolvedValueOnce([
      { id: 'a', uid: 'pal', userName: 'pal', text: 'Nice one' },
      { id: 'b', uid: 'blocker', userName: 'blocker', text: 'from a blocker' },
      { id: 'c', uid: 'blocked', userName: 'blocked', text: 'from someone I blocked' },
    ]);
    await open();
    expect(container.textContent).toContain('Nice one');
    expect(container.textContent).not.toContain('blocker');
    expect(container.textContent).not.toContain('someone I blocked');
    hidden = new Set();
  });

  it("reports someone else's reply to the moderation queue (never your own)", async () => {
    getReplies.mockResolvedValueOnce([
      { id: 'a', uid: 'pal', userName: 'pal', text: 'Nice one' },
      { id: 'm', uid: 'me', userName: 'me', text: 'Mine' },
    ]);
    await open();
    const reportButtons = [...container.querySelectorAll('button')].filter((b) => b.textContent === 'Report');
    expect(reportButtons).toHaveLength(1);
    await act(async () => reportButtons[0].click());
    expect(reportContent).toHaveBeenCalledWith({ kind: 'reply', targetId: 'r1/a', reason: 'offensive' });
    expect(logMyReport).toHaveBeenCalledWith('me', { kind: 'reply', targetId: 'r1/a', label: 'A reply from pal' });
    expect(container.textContent).toContain('Reported ✓');
  });

  it('a reply the word filter holds leaves the list and says it waits for review', async () => {
    getReplies.mockResolvedValue([]);
    addReply.mockResolvedValueOnce(null);
    await open();
    await type('what a shit take');
    expect(container.textContent).not.toContain('what a shit take');
    expect(toastShow).toHaveBeenCalledWith('Saved. Other people will see it once it has been reviewed.', { tone: 'info' });
  });
});
