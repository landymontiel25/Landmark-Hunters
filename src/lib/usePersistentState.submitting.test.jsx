// @vitest-environment jsdom
// A draft whose submit is in flight belongs to that submit: the hook's
// debounced write of that same draft must not bring it back after the save
// cleared it, but a genuinely new edit (another screen on the same place)
// still saves. Marks belong to their owner.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import {
  usePersistentState,
  readPersisted,
  writePersisted,
  clearPersisted,
  markDraftSubmitting,
  unmarkDraftSubmitting,
  isDraftSubmitting,
  isSubmittedDraft,
} from './usePersistentState';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let set;
function Probe({ k }) {
  const [, setValue] = usePersistentState(k, null);
  set = setValue;
  return null;
}

const SENT = { tier: 'worth-trying', comment: 'good coffee', highlights: [] };

describe('usePersistentState while its draft is submitting', () => {
  let root;
  const mount = () => {
    root = createRoot(document.createElement('div'));
    act(() => root.render(<Probe k="d1" />));
  };
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    unmarkDraftSubmitting('d1');
    localStorage.clear();
    vi.useRealTimers();
  });

  it('skips the late write of the very draft that was sent (any key order, trailing spaces)', () => {
    vi.useFakeTimers();
    mount();
    act(() => set({ highlights: [], comment: 'good coffee ', tier: 'worth-trying' }));
    // The save starts and lands inside the 250 ms debounce, clearing the draft.
    const mark = markDraftSubmitting('d1', SENT);
    clearPersisted('d1');
    act(() => vi.advanceTimersByTime(300));
    expect(readPersisted('d1')).toBeUndefined();
    unmarkDraftSubmitting('d1', mark);
    expect(isDraftSubmitting('d1')).toBe(false);
  });

  it('a new, different edit during the window is saved', () => {
    vi.useFakeTimers();
    mount();
    const mark = markDraftSubmitting('d1', SENT);
    act(() => set({ ...SENT, tier: 'highly-recommend' }));
    act(() => vi.advanceTimersByTime(300));
    expect(readPersisted('d1')).toEqual({ ...SENT, tier: 'highly-recommend' });
    unmarkDraftSubmitting('d1', mark);
  });

  it("an edit back to empty doesn't wipe the copy a failed save would need", () => {
    vi.useFakeTimers();
    writePersisted('d1', SENT);
    mount();
    const mark = markDraftSubmitting('d1', SENT);
    act(() => set(null));
    act(() => vi.advanceTimersByTime(300));
    expect(readPersisted('d1')).toEqual(SENT);
    unmarkDraftSubmitting('d1', mark);
  });

  it('marks from two owners on one key: each releases only its own', () => {
    const quickRate = markDraftSubmitting('d1', SENT);
    const checkIn = markDraftSubmitting('d1', { ...SENT, tier: 'probably-skip' });
    expect(isSubmittedDraft('d1', SENT)).toBe(true);
    expect(isSubmittedDraft('d1', { ...SENT, tier: 'probably-skip' })).toBe(true);
    unmarkDraftSubmitting('d1', quickRate);
    // The check-in's mark still stands.
    expect(isDraftSubmitting('d1')).toBe(true);
    expect(isSubmittedDraft('d1', SENT)).toBe(false);
    expect(isSubmittedDraft('d1', { ...SENT, tier: 'probably-skip' })).toBe(true);
    unmarkDraftSubmitting('d1', quickRate); // twice: still only its own
    expect(isDraftSubmitting('d1')).toBe(true);
    unmarkDraftSubmitting('d1', checkIn);
    expect(isDraftSubmitting('d1')).toBe(false);
    // A mark with no draft blocks nothing by value.
    const plain = markDraftSubmitting('d1');
    expect(isDraftSubmitting('d1')).toBe(true);
    expect(isSubmittedDraft('d1', SENT)).toBe(false);
    unmarkDraftSubmitting('d1', plain);
  });
});
