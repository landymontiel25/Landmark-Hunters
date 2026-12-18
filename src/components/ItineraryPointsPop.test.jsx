// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

const show = vi.fn();
vi.mock('../lib/ToastContext', () => ({ useToast: () => ({ show, dismiss: () => {} }) }));
const { default: ItineraryPointsPop, SHOW_MS } = await import('./ItineraryPointsPop');
const { ITINERARY_BONUS_EVENT } = await import('../lib/itineraryBonus');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const send = (detail) => act(async () => window.dispatchEvent(new CustomEvent(ITINERARY_BONUS_EVENT, { detail })));
let root;
const mount = async (props) => {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<ItineraryPointsPop {...props} />));
};
const pop = () => document.querySelector('[data-testid="itinerary-points-pop"]');

beforeEach(() => {
  document.body.innerHTML = '';
  show.mockClear();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  vi.useRealTimers();
});

describe('ItineraryPointsPop', () => {
  it('shows the server amount, then goes away', async () => {
    vi.useFakeTimers();
    await mount({ reduceMotion: false });
    expect(pop()).toBeNull();
    await send({ ok: true, awarded: 100 });
    expect(pop().textContent).toContain('+100 points');
    expect(pop().getAttribute('role')).toBe('status');
    expect(pop().hasAttribute('data-calm')).toBe(false);
    await act(async () => vi.advanceTimersByTime(SHOW_MS + 10));
    expect(pop()).toBeNull();
  });

  it('shows nothing for 0; a plain toast for the day limit or a held guest bonus', async () => {
    await mount({ reduceMotion: true });
    await send({ ok: true, awarded: 0, already: true, reason: 'already' });
    expect(pop()).toBeNull();
    expect(show).not.toHaveBeenCalled();
    await send({ ok: true, awarded: 0, reason: 'daily-limit' });
    expect(show).toHaveBeenCalledWith("You've earned itinerary points 3 times today. Plan more tomorrow for more points.", { tone: 'info', durationMs: 8000 });
    await send({ ok: true, awarded: 0, held: true });
    expect(show).toHaveBeenCalledTimes(2);
    expect(pop()).toBeNull();
  });

  it('Reduce Motion: the calm version', async () => {
    await mount({ reduceMotion: true });
    await send({ ok: true, awarded: 100 });
    expect(pop().hasAttribute('data-calm')).toBe(true);
  });
});
