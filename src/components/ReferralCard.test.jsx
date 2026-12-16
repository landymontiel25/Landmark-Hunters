// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// The phone check, as a button that finishes it.
vi.mock('./PhoneVerify', () => ({ default: ({ onDone }) => <button type="button" className="pv-done" onClick={onDone}>Verified</button> }));
const claim = vi.fn(async () => ({ results: [], joined: 2, paid: 1 }));
vi.mock('../lib/referrals', () => ({
  claimMyReferrals: (...a) => claim(...a),
  referralNeed: (results) => (results.some((r) => r.reason === 'needs-phone') ? 'phone' : null),
  REFERRER_BONUS_POINTS: 100,
  REFERRED_BONUS_POINTS: 50,
  referralLink: (u) => `https://landmarkhunters.com/?ref=${u}`,
}));
const ReferralCard = (await import('./ReferralCard')).default;

let root;
let el;
afterEach(async () => {
  await act(async () => root?.unmount());
  el?.remove();
  claim.mockReset();
  claim.mockImplementation(async () => ({ results: [], joined: 2, paid: 1 }));
});
async function render() {
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<ReferralCard uid="u1" myUsername="sam" />));
  return el;
}

describe('ReferralCard', () => {
  it('shows the link and joined count, and shares it', async () => {
    const share = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    await render();
    expect(el.querySelector('[data-testid="rf-link"]').textContent).toBe('landmarkhunters.com/?ref=sam');
    expect(el.textContent).toContain('2 friends have joined');
    // The referrer earns 100 per new friend; the friend keeps 50.
    expect(el.textContent).toContain('You get 100 points for each new friend who signs up with your link');
    expect(el.textContent).toContain('They get 50.');
    await act(async () => el.querySelector('.rf-btn-primary').click());
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://landmarkhunters.com/?ref=sam' }));
  });

  it("no count line when the counts can't be fetched (offline, a guest, a failed lookup), never a 0", async () => {
    claim.mockImplementation(async () => ({ results: [], joined: null, paid: null }));
    await render();
    expect(el.querySelector('.rf-count')).toBeNull();
    expect(el.textContent).not.toMatch(/joined with your link/);
  });

  it('asks again after the phone is verified, counts included', async () => {
    claim.mockImplementationOnce(async () => ({ results: [{ side: 'referred', paid: false, reason: 'needs-phone' }], joined: null, paid: null }));
    claim.mockImplementationOnce(async () => ({ results: [], joined: 1, paid: 0 }));
    await render();
    expect(el.querySelector('.rf-count')).toBeNull();
    await act(async () => el.querySelector('.pv-done').click());
    expect(claim).toHaveBeenCalledTimes(2);
    expect(el.querySelector('.pv-done')).toBeNull();
    expect(el.querySelector('.rf-count').textContent).toContain('1 friend has joined');
  });
});
