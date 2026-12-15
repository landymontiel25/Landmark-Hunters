// @vitest-environment jsdom
// Swipe a Mapr chat left to archive it (owner, 2026-12-15). Chats are never
// deleted, so archive needs no confirm; Undo brings it back.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { swipe, setReducedMotion } from './swipeTestUtils';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({
  chat: null,
  toast: { show: vi.fn(() => 0), dismiss: () => {} },
}));
vi.mock('../lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
vi.mock('../lib/ToastContext', () => ({ useToast: () => h.toast }));
vi.mock('../lib/MaprChatContext', () => ({ useMaprChat: () => h.chat }));
vi.mock('./AddMemberSheet', () => ({ default: () => null }));

import MaprChatsPanel from './MaprChatsPanel';

let container;
let root;
beforeEach(() => {
  setReducedMotion(false);
  h.toast.show.mockClear();
  h.chat = {
    chats: [
      { id: 'c1', title: 'Miami weekend', messages: [], ownerUid: 'u1', updatedAt: Date.now() - 60000 },
      { id: 'c2', title: 'Old trip', messages: [], ownerUid: 'u1', updatedAt: Date.now() - 90000, archivedUids: ['u1'] },
    ],
    projects: [],
    activeChat: { id: 'c1', projectId: null },
    openChat: vi.fn(),
    newChat: vi.fn(),
    renameChat: vi.fn(),
    archiveChat: vi.fn(async () => {}),
    moveChat: vi.fn(),
    syncError: null,
  };
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});
async function render(onClose = vi.fn()) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<MaprChatsPanel onClose={onClose} />));
}
const chatRow = (title) => [...document.querySelectorAll('.mapr-chat-row')].find((r) => r.textContent.includes(title));

describe('Mapr chats: swipe to archive', () => {
  it('a swipe archives at once (no confirm) and Undo unarchives', async () => {
    const onClose = vi.fn();
    await render(onClose);
    vi.useFakeTimers();
    try {
      await swipe(chatRow('Miami weekend').querySelector('.mapr-chat-open'), { dx: -240, click: true });
    } finally {
      vi.useRealTimers();
    }
    await act(async () => {});
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(h.chat.archiveChat).toHaveBeenCalledWith('c1', true);
    // The swipe didn't open the chat.
    expect(h.chat.openChat).not.toHaveBeenCalled();
    const [msg, opts] = h.toast.show.mock.calls.at(-1);
    expect(msg).toBe("Chat archived. It's under Archived.");
    await act(async () => opts.onAction());
    expect(h.chat.archiveChat).toHaveBeenLastCalledWith('c1', false);
  });

  it('the swipe button is gray (not red), and archived chats have no swipe', async () => {
    await render();
    const action = chatRow('Miami weekend').closest('.swipe-row').querySelector('.swipe-row-action');
    expect(action.textContent).toBe('Archive');
    expect(action.classList.contains('swipe-row-neutral')).toBe(true);
    // Open the Archived group: its chat has no swipe action.
    const toggle = [...document.querySelectorAll('.mapr-project-toggle')].find((b) => b.textContent.includes('Archived'));
    await act(async () => toggle.click());
    expect(chatRow('Old trip').closest('.swipe-row').querySelector('.swipe-row-actions')).toBeNull();
  });

  it('a tap still opens the chat', async () => {
    const onClose = vi.fn();
    await render(onClose);
    await act(async () => chatRow('Miami weekend').querySelector('.mapr-chat-open').click());
    expect(h.chat.openChat).toHaveBeenCalledWith('c1');
  });
});
