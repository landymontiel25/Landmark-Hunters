// D6 (2026-12-31): "Verify your email to earn points" comes with a way to
// do it from where it's said.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./firebase', () => ({ auth: null }));
vi.mock('firebase/auth', () => ({ sendEmailVerification: vi.fn() }));

const { sendVerifyEmail, verifyEmailToastAction, VERIFY_SENT_MESSAGE } = await import('./verifyEmail.js');
const { clearCooldowns } = await import('./resendCooldown.js');
const { photoBonusToast } = await import('./photoBonus.js');

const ME = { uid: 'u1', email: 'a@b.co', emailVerified: false, isAnonymous: false };

beforeEach(() => clearCooldowns());

describe('sendVerifyEmail', () => {
  it('sends to the signed-in account and then waits like Settings does', async () => {
    const send = vi.fn(async () => {});
    expect(await sendVerifyEmail({ current: ME, send, now: 1000 })).toEqual({ ok: true, message: VERIFY_SENT_MESSAGE });
    expect(send).toHaveBeenCalledWith(ME);
    const again = await sendVerifyEmail({ current: ME, send, now: 2000 });
    expect(again.ok).toBe(false);
    expect(again.message).toMatch(/new email in/);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('nothing to send for a guest, no account, or an email already verified', async () => {
    const send = vi.fn();
    expect((await sendVerifyEmail({ current: null, send })).ok).toBe(false);
    expect((await sendVerifyEmail({ current: { ...ME, isAnonymous: true }, send })).ok).toBe(false);
    expect(await sendVerifyEmail({ current: { ...ME, emailVerified: true }, send })).toEqual({ ok: true, message: 'Your email is already verified.' });
    expect(send).not.toHaveBeenCalled();
  });

  it('a failed send says so', async () => {
    const send = vi.fn(async () => {
      throw Object.assign(new Error('x'), { code: 'auth/network-request-failed' });
    });
    const out = await sendVerifyEmail({ current: ME, send });
    expect(out.ok).toBe(false);
    expect(out.message).toMatch(/^Couldn't send it right now/);
  });

  it('the photo bonus toast for an unverified account carries the action', () => {
    expect(photoBonusToast({ awarded: 0, reason: 'unverified' })).toMatchObject({ message: 'Verify your email to earn points.', verify: true });
    const action = verifyEmailToastAction({ show: vi.fn() });
    expect(action.actionLabel).toBe('Send verification email');
    expect(typeof action.onAction).toBe('function');
  });
});
