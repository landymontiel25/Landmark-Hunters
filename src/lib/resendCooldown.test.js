// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  COOLDOWN_RESET_MS,
  afterSend,
  clearCooldowns,
  cooldownMessage,
  cooldownRemaining,
  formatWait,
  hashTarget,
  noteSent,
  remainingMs,
  waitAfterSend,
} from './resendCooldown';

const T0 = 1_800_000_000_000;
const S = 1000;

describe('waitAfterSend', () => {
  it('grows 30 s, 1 min, 2 min, 5 min, then one an hour', () => {
    expect([1, 2, 3, 4, 5, 6, 20].map(waitAfterSend)).toEqual([30, 60, 120, 300, 3600, 3600, 3600]);
  });
  it('is 0 before any send', () => {
    expect(waitAfterSend(0)).toBe(0);
    expect(waitAfterSend(undefined)).toBe(0);
  });
});

describe('remainingMs and afterSend', () => {
  it('nothing sent yet: no wait', () => {
    expect(remainingMs(null, T0)).toBe(0);
    expect(remainingMs({ junk: true }, T0)).toBe(0);
  });
  it('counts down from the step for the send count', () => {
    const one = afterSend(null, T0);
    expect(one).toEqual({ count: 1, last: T0 });
    expect(remainingMs(one, T0)).toBe(30 * S);
    expect(remainingMs(one, T0 + 10 * S)).toBe(20 * S);
    expect(remainingMs(one, T0 + 30 * S)).toBe(0);
    const five = { count: 5, last: T0 };
    expect(remainingMs(five, T0 + 60 * S)).toBe(59 * 60 * S);
  });
  it('starts over after a day with nothing sent', () => {
    const many = { count: 9, last: T0 };
    expect(remainingMs(many, T0 + COOLDOWN_RESET_MS)).toBe(0);
    expect(afterSend(many, T0 + COOLDOWN_RESET_MS)).toEqual({ count: 1, last: T0 + COOLDOWN_RESET_MS });
    expect(afterSend(many, T0 + 2 * 60 * 60 * S)).toEqual({ count: 10, last: T0 + 2 * 60 * 60 * S });
  });
});

describe('formatWait and cooldownMessage', () => {
  it('reads m:ss and rounds up', () => {
    expect(formatWait(80 * S)).toBe('1:20');
    expect(formatWait(4_001)).toBe('0:05');
    expect(formatWait(3600 * S)).toBe('60:00');
    expect(formatWait(0)).toBe('0:00');
  });
  it('says the wait in plain words, and nothing when there is none', () => {
    expect(cooldownMessage(80 * S)).toBe('You can ask for a new code in 1:20.');
    expect(cooldownMessage(80 * S, 'email')).toBe('You can ask for a new email in 1:20.');
    expect(cooldownMessage(0)).toBe('');
  });
});

describe('saved per target and per device', () => {
  beforeEach(() => clearCooldowns());

  it('waits for the same number, and for another number on this device', () => {
    noteSent('sms', '+13055550100', T0);
    expect(cooldownRemaining('sms', '+13055550100', T0 + 5 * S)).toBe(25 * S);
    expect(cooldownRemaining('sms', '+13055550199', T0 + 5 * S)).toBe(25 * S);
    expect(cooldownRemaining('sms', null, T0 + 5 * S)).toBe(25 * S);
  });

  it('the longer of the number and the device wins', () => {
    // Four texts to one number, then one to another: the second number has
    // sent once, but the device has sent five times.
    let t = T0;
    for (let i = 0; i < 4; i += 1) {
      noteSent('sms', '+13055550100', t);
      t += 300 * S;
    }
    noteSent('sms', '+13055550199', t);
    expect(cooldownRemaining('sms', '+13055550199', t)).toBe(3600 * S);
  });

  it('scopes do not share a wait', () => {
    noteSent('password-reset', 'a@b.co', T0);
    expect(cooldownRemaining('verify-email', 'uid1', T0)).toBe(0);
    expect(cooldownRemaining('password-reset', 'A@B.co ', T0)).toBe(30 * S);
  });

  it('is saved on this device, without the number itself', () => {
    noteSent('sms', '+13055550100', T0);
    const keys = Object.keys(localStorage).filter((k) => k.startsWith('lh.cooldown.v1.'));
    expect(keys.sort()).toEqual(['lh.cooldown.v1.sms.device', `lh.cooldown.v1.sms.t.${hashTarget('+13055550100')}`].sort());
    expect(JSON.stringify({ ...localStorage })).not.toContain('3055550100');
  });

  it('a bad saved value counts as nothing sent', () => {
    localStorage.setItem('lh.cooldown.v1.sms.device', 'not json');
    expect(cooldownRemaining('sms', null, T0)).toBe(0);
  });
});
