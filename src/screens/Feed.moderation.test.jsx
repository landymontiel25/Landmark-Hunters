// @vitest-environment jsdom
// Report and Block on the Feed's tips (docs/moderation.md).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ reportTip: vi.fn(async () => ({ ok: true })), blockUser: vi.fn(async () => {}), logMyReport: vi.fn() }));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'me' } }) }));
vi.mock('../lib/FriendsContext', () => ({ useFriends: () => ({ myProfile: null }) }));
vi.mock('../lib/useFeedGate', () => ({ useFeedCity: () => 'philly' }));
vi.mock('../lib/useShownLogger', () => ({ useShownLogger: () => () => {} }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock('../components/ConfirmSheet', () => ({ useConfirm: () => ({ confirm: async () => true, node: null }) }));
vi.mock('../lib/tipsApi', () => ({ reportTip: (...a) => h.reportTip(...a) }));
vi.mock('../lib/blocks', () => ({ blockUser: (...a) => h.blockUser(...a) }));
vi.mock('../lib/myReports', () => ({ logMyReport: (...a) => h.logMyReport(...a) }));
vi.mock('../lib/feedApi', () => ({
  fetchFeed: async () => ({
    items: [
      { kind: 'tip', key: 'philly/bell', place: { id: 'bell', region: 'philly', name: 'Liberty Bell' }, tip: { authorUid: 'ann', authorName: 'ann', text: 'Go early.' } },
      { kind: 'tip', key: 'philly/mine', place: { id: 'mine', region: 'philly', name: 'My place' }, tip: { authorUid: 'me', authorName: 'me', text: 'Mine.' } },
    ],
  }),
}));

import Feed from './Feed';

let container;
let root;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
const mount = async () => {
  root = createRoot(container);
  await act(async () => root.render(<MemoryRouter><Feed /></MemoryRouter>));
  await act(async () => {});
};
const buttons = (t) => [...container.querySelectorAll('button')].filter((b) => b.textContent.trim() === t);

describe('Feed report and block', () => {
  it("reports someone else's tip (never your own) to api/tips, which queues it for a moderator", async () => {
    await mount();
    expect(buttons('Report')).toHaveLength(1);
    await act(async () => buttons('Report')[0].click());
    expect(h.reportTip).toHaveBeenCalledWith('ann_bell', 'offensive');
    expect(h.logMyReport).toHaveBeenCalledWith('me', expect.objectContaining({ kind: 'tip', targetId: 'ann_bell' }));
    expect(container.textContent).toContain('Reported ✓');
  });

  it('blocking the author drops their tips at once', async () => {
    await mount();
    await act(async () => buttons('Block')[0].click());
    expect(h.blockUser).toHaveBeenCalledWith('me', 'ann', 'ann');
    expect(container.textContent).not.toContain('Go early.');
    expect(container.textContent).toContain('Mine.');
  });
});
