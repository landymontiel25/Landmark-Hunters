// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { clearCooldowns } from '../lib/resendCooldown';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const MESSAGES = {
  used: 'This number is already used by another account.',
  'wrong-code': "That code didn't work. Check it and try again.",
  'invalid-number': "That number doesn't look right. Check it and try again.",
  'send-failed': "We couldn't send the text. Check your connection and try again.",
  'confirm-failed': "We couldn't check that code. Check your connection and try again.",
  'too-many': 'Too many tries. Wait a few minutes, then try again.',
  unavailable: "Phone verification isn't working right now. Try again in a minute.",
};
const phone = {
  sendPhoneCode: vi.fn(async () => ({ verificationId: 'vid-1' })),
  confirmPhoneCode: vi.fn(async () => ({ uid: 'u', phoneNumber: '+13055550100' })),
  // Like the real one: anything unmapped reads as the step that failed.
  phoneErrorKind: vi.fn((err, { phase = 'send' } = {}) => err?.kind || (phase === 'confirm' ? 'confirm-failed' : 'send-failed')),
};
vi.mock('../lib/phoneVerify', () => ({
  // Like the real one: 10 digits are US, E.164 passes through.
  normalizePhone: (input) => {
    const d = String(input || '').replace(/\D/g, '');
    if (String(input).trim().startsWith('+')) return d.length >= 8 ? `+${d}` : null;
    return d.length === 10 ? `+1${d}` : null;
  },
  sendPhoneCode: (...args) => phone.sendPhoneCode(...args),
  confirmPhoneCode: (...args) => phone.confirmPhoneCode(...args),
  phoneErrorKind: (...args) => phone.phoneErrorKind(...args),
  phoneErrorMessage: (kind) => MESSAGES[kind] || MESSAGES['send-failed'],
}));

let container;
let root;
beforeEach(() => {
  clearCooldowns();
  phone.sendPhoneCode.mockImplementation(async () => ({ verificationId: 'vid-1' }));
  phone.confirmPhoneCode.mockImplementation(async () => ({ uid: 'u', phoneNumber: '+13055550100' }));
});
afterEach(() => {
  vi.useRealTimers();
  act(() => root?.unmount());
  root = null;
  container?.remove();
  vi.clearAllMocks();
});

const kindError = (kind) => Object.assign(new Error(kind), { kind });

async function render(props = {}) {
  const { default: PhoneVerifyScreen } = await import('./PhoneVerifyScreen.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    root = createRoot(container);
    root.render(<PhoneVerifyScreen {...props} />);
  });
  return container;
}

const button = (el, text) => [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
// React tracks input values, so set it through the native setter.
function type(input, value) {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
async function sendTo(el, number = '305 555 0100') {
  await act(async () => type(el.querySelector('input[type="tel"]'), number));
  await act(async () => button(el, 'Send code').click());
}
async function enterCode(el, code) {
  await act(async () => type(el.querySelector('#pv-code'), code));
  await act(async () => button(el, 'Verify').click());
}

describe('PhoneVerifyScreen', () => {
  it('shows the headline, the body, the phone field and "Send code", in that order', async () => {
    const el = await render();
    const title = el.querySelector('h1');
    const body = el.querySelector('.pv-text');
    const input = el.querySelector('input');
    const send = button(el, 'Send code');
    expect(title.textContent).toBe('Verify your number');
    expect(body.textContent).toBe("We'll text you a code to confirm you're real.");
    expect(input.type).toBe('tel');
    expect(input.getAttribute('autocomplete')).toBe('tel');
    expect(send).toBeTruthy();
    const order = [title, body, input, send];
    for (let i = 1; i < order.length; i += 1) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // The web path's reCAPTCHA has a stable home.
    expect(el.querySelector('#phone-verify-recaptcha')).toBeTruthy();
  });

  // Owner, 2026-12-16: the forward button works the moment its field is
  // filled, and while it's off the reason sits right above it.
  it('"Send code" and "Verify" in onboarding: on as soon as the field is filled; while off, the reason shows beside them', async () => {
    const el = await render({ onGoBack: vi.fn() });
    expect(button(el, 'Send code').disabled).toBe(true);
    expect(el.querySelector('#pv-phone-why').textContent).toBe('Enter your phone number to get a code.');
    await act(async () => type(el.querySelector('input[type="tel"]'), '305 555 0100'));
    expect(button(el, 'Send code').disabled).toBe(false);
    expect(el.querySelector('#pv-phone-why').textContent).toBe('');
    await act(async () => button(el, 'Send code').click());
    expect(button(el, 'Verify').disabled).toBe(true);
    expect(el.querySelector('#pv-code-why').textContent).toBe('Enter the 6-digit code from the text.');
    await act(async () => type(el.querySelector('#pv-code'), '123456'));
    expect(button(el, 'Verify').disabled).toBe(false);
    expect(el.querySelector('#pv-code-why').textContent).toBe('');
  });

  // Profile and the old Onboarding.jsx pass no Go Back: as before, no
  // reason line.
  it('without Go Back (Profile), there is no reason line', async () => {
    const el = await render();
    expect(button(el, 'Send code').disabled).toBe(true);
    expect(el.querySelector('#pv-phone-why')).toBeNull();
    expect(el.querySelector('.oo-why')).toBeNull();
    await sendTo(el);
    expect(el.querySelector('#pv-code-why')).toBeNull();
    expect(el.querySelector('.oo-why')).toBeNull();
  });

  it('has no skip, close or later control', async () => {
    const el = await render();
    const labels = [...el.querySelectorAll('button, a')].map((b) => `${b.textContent} ${b.getAttribute('aria-label') || ''}`.toLowerCase());
    expect(labels.join('|')).not.toMatch(/skip|not now|later|close|cancel|×|✕/);
    await sendTo(el);
    const after = [...el.querySelectorAll('button, a')].map((b) => `${b.textContent} ${b.getAttribute('aria-label') || ''}`.toLowerCase());
    expect(after.join('|')).not.toMatch(/skip|not now|later|close|cancel|×|✕/);
  });

  it('"Send code" texts the number and moves to the 6-digit code', async () => {
    const el = await render();
    await sendTo(el);
    expect(phone.sendPhoneCode).toHaveBeenCalledWith('+13055550100', { recaptchaContainerId: 'phone-verify-recaptcha' });
    const code = el.querySelector('#pv-code');
    expect(code.getAttribute('inputmode')).toBe('numeric');
    expect(code.getAttribute('autocomplete')).toBe('one-time-code');
    expect(code.maxLength).toBe(6);
    expect(button(el, 'Verify')).toBeTruthy();
    expect(button(el, 'Resend code')).toBeTruthy();
    expect(button(el, 'Change number')).toBeTruthy();
    expect(button(el, 'Send code')).toBeFalsy();
  });

  it('a number that does not parse shows the error and sends nothing', async () => {
    const el = await render();
    await sendTo(el, '12');
    expect(phone.sendPhoneCode).not.toHaveBeenCalled();
    expect(el.querySelector('[role="alert"]').textContent).toBe(MESSAGES['invalid-number']);
  });

  it('a wrong code shows the error, keeps the code, and the next try succeeds', async () => {
    const onVerified = vi.fn();
    const el = await render({ onVerified });
    await sendTo(el);
    phone.confirmPhoneCode.mockImplementationOnce(async () => {
      throw kindError('wrong-code');
    });
    await enterCode(el, '111111');
    expect(el.querySelector('[role="alert"]').textContent).toBe("That code didn't work. Check it and try again.");
    expect(el.querySelector('#pv-code').value).toBe('111111');
    expect(button(el, 'Verify')).toBeTruthy();
    expect(onVerified).not.toHaveBeenCalled();

    await enterCode(el, '123456');
    expect(phone.confirmPhoneCode).toHaveBeenLastCalledWith('vid-1', '123456');
    expect(onVerified).toHaveBeenCalledTimes(1);
  });

  it('a dropped connection on Verify says the code check failed, and Verify stays tappable', async () => {
    const onVerified = vi.fn();
    const el = await render({ onVerified });
    await sendTo(el);
    const network = Object.assign(new Error('Firebase: Error (auth/network-request-failed).'), { code: 'auth/network-request-failed' });
    phone.confirmPhoneCode.mockImplementationOnce(async () => {
      throw network;
    });
    await enterCode(el, '123456');
    expect(phone.phoneErrorKind).toHaveBeenLastCalledWith(network, { phase: 'confirm' });
    expect(el.querySelector('[role="alert"]').textContent).toBe("We couldn't check that code. Check your connection and try again.");
    expect(el.textContent).not.toContain("We couldn't send the text");
    // No "Try again" resend here: the code is still good, so Verify retries.
    expect(button(el, 'Try again')).toBeFalsy();
    expect(el.querySelector('#pv-code').value).toBe('123456');
    expect(button(el, 'Verify').disabled).toBe(false);
    expect(onVerified).not.toHaveBeenCalled();

    await act(async () => button(el, 'Verify').click());
    expect(phone.confirmPhoneCode).toHaveBeenCalledTimes(2);
    expect(phone.confirmPhoneCode).toHaveBeenLastCalledWith('vid-1', '123456');
    expect(onVerified).toHaveBeenCalledTimes(1);
  });

  it('a failed send still reads as a failed send', async () => {
    const el = await render();
    phone.sendPhoneCode.mockImplementationOnce(async () => {
      throw Object.assign(new Error('network'), { code: 'auth/network-request-failed' });
    });
    await sendTo(el);
    expect(phone.phoneErrorKind).toHaveBeenLastCalledWith(expect.anything(), { phase: 'send' });
    expect(el.querySelector('[role="alert"]').textContent).toBe(MESSAGES['send-failed']);
  });

  it('a number already on another account says so', async () => {
    const onVerified = vi.fn();
    const el = await render({ onVerified });
    await sendTo(el);
    phone.confirmPhoneCode.mockImplementationOnce(async () => {
      throw kindError('used');
    });
    await enterCode(el, '123456');
    expect(el.textContent).toContain('This number is already used by another account.');
    expect(onVerified).not.toHaveBeenCalled();
    // They can put in a different number.
    await act(async () => button(el, 'Change number').click());
    expect(el.querySelector('input[type="tel"]')).toBeTruthy();
    expect(el.querySelector('[role="alert"]')).toBeFalsy();
  });

  it('a failed send shows the error and "Try again", which sends again', async () => {
    const el = await render();
    phone.sendPhoneCode.mockImplementationOnce(async () => {
      throw kindError('send-failed');
    });
    await sendTo(el);
    expect(el.querySelector('[role="alert"]').textContent).toBe(MESSAGES['send-failed']);
    const retry = button(el, 'Try again');
    expect(retry).toBeTruthy();
    await act(async () => retry.click());
    expect(phone.sendPhoneCode).toHaveBeenCalledTimes(2);
    expect(phone.sendPhoneCode).toHaveBeenLastCalledWith('+13055550100', { recaptchaContainerId: 'phone-verify-recaptcha' });
    expect(el.querySelector('#pv-code')).toBeTruthy();
    expect(button(el, 'Try again')).toBeFalsy();
  });

  it.each(['unavailable', 'too-many'])('"Try again" also shows for %s', async (kind) => {
    const el = await render();
    phone.sendPhoneCode.mockImplementationOnce(async () => {
      throw kindError(kind);
    });
    await sendTo(el);
    expect(el.querySelector('[role="alert"]').textContent).toBe(MESSAGES[kind]);
    expect(button(el, 'Try again')).toBeTruthy();
  });

  it('"Resend code" texts the same number again, once its wait is over', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    const el = await render();
    await sendTo(el);
    phone.sendPhoneCode.mockImplementationOnce(async () => ({ verificationId: 'vid-2' }));
    await act(async () => vi.advanceTimersByTime(30_000));
    await act(async () => button(el, 'Resend code').click());
    expect(phone.sendPhoneCode).toHaveBeenCalledTimes(2);
    expect(phone.sendPhoneCode).toHaveBeenLastCalledWith('+13055550100', { recaptchaContainerId: 'phone-verify-recaptcha' });
    await enterCode(el, '123456');
    expect(phone.confirmPhoneCode).toHaveBeenLastCalledWith('vid-2', '123456');
  });

  it('never throws: an error with no shape still shows a message', async () => {
    const el = await render();
    phone.sendPhoneCode.mockImplementationOnce(async () => {
      throw undefined;
    });
    await sendTo(el);
    expect(el.querySelector('[role="alert"]').textContent).toBe(MESSAGES['send-failed']);
  });
});

// The keyboard's Return key (item 18): "Send" on the number, "Done" on the
// code, and Return does what the button would.
describe('PhoneVerifyScreen Return key', () => {
  const pressEnter = async (input) => {
    input.focus();
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    });
  };

  it('labels the number\'s key "send" and the code\'s "done", keeping their keyboards', async () => {
    const el = await render();
    const tel = el.querySelector('#pv-phone');
    expect(tel.getAttribute('enterkeyhint')).toBe('send');
    expect(tel.getAttribute('inputmode')).toBe('tel');
    expect(tel.getAttribute('autocomplete')).toBe('tel');
    await sendTo(el);
    const code = el.querySelector('#pv-code');
    expect(code.getAttribute('enterkeyhint')).toBe('done');
    expect(code.getAttribute('inputmode')).toBe('numeric');
    expect(code.getAttribute('autocomplete')).toBe('one-time-code');
  });

  it('Return on the number sends the code, and Return on a full code verifies it', async () => {
    const onVerified = vi.fn();
    const el = await render({ onVerified });
    await act(async () => type(el.querySelector('#pv-phone'), '305 555 0100'));
    await pressEnter(el.querySelector('#pv-phone'));
    expect(phone.sendPhoneCode).toHaveBeenCalledWith('+13055550100', { recaptchaContainerId: 'phone-verify-recaptcha' });
    await act(async () => type(el.querySelector('#pv-code'), '123'));
    await pressEnter(el.querySelector('#pv-code'));
    expect(phone.confirmPhoneCode).not.toHaveBeenCalled();
    await act(async () => type(el.querySelector('#pv-code'), '123456'));
    await pressEnter(el.querySelector('#pv-code'));
    expect(phone.confirmPhoneCode).toHaveBeenCalledWith('vid-1', '123456');
    expect(onVerified).toHaveBeenCalledTimes(1);
  });

  describe('the wait between texts', () => {
    const wait = (el) => el.querySelector('.pv-wait');

    it('after a send, "Resend code" is off and says how long to wait, counting down', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      const el = await render();
      await sendTo(el);
      expect(button(el, 'Resend code').disabled).toBe(true);
      expect(wait(el).getAttribute('role')).toBe('status');
      expect(wait(el).textContent).toBe('You can ask for a new code in 0:30.');
      await act(async () => vi.advanceTimersByTime(10_000));
      expect(wait(el).textContent).toBe('You can ask for a new code in 0:20.');
      await act(async () => vi.advanceTimersByTime(20_000));
      expect(wait(el)).toBeNull();
      expect(button(el, 'Resend code').disabled).toBe(false);
    });

    it('grows after every text: 30 s, then 1 min, then 2 min', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      const el = await render();
      await sendTo(el);
      await act(async () => vi.advanceTimersByTime(30_000));
      await act(async () => button(el, 'Resend code').click());
      expect(wait(el).textContent).toBe('You can ask for a new code in 1:00.');
      await act(async () => vi.advanceTimersByTime(60_000));
      await act(async () => button(el, 'Resend code').click());
      expect(wait(el).textContent).toBe('You can ask for a new code in 2:00.');
      expect(phone.sendPhoneCode).toHaveBeenCalledTimes(3);
    });

    it('a different number on the same device still waits (Change number does not start over)', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      const el = await render();
      await sendTo(el);
      await act(async () => button(el, 'Change number').click());
      await act(async () => type(el.querySelector('input[type="tel"]'), '305 555 0199'));
      expect(button(el, 'Send code').disabled).toBe(true);
      expect(wait(el).textContent).toMatch(/^You can ask for a new code in 0:\d\d\.$/);
      expect(phone.sendPhoneCode).toHaveBeenCalledTimes(1);
    });

    it('survives closing the screen: a fresh screen for the same number still waits', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      let el = await render();
      await sendTo(el);
      act(() => root.unmount());
      container.remove();
      el = await render();
      await act(async () => type(el.querySelector('input[type="tel"]'), '305 555 0100'));
      expect(button(el, 'Send code').disabled).toBe(true);
      expect(wait(el).textContent).toBe('You can ask for a new code in 0:30.');
    });

    it('a failed send starts no wait', async () => {
      const el = await render();
      phone.sendPhoneCode.mockImplementationOnce(async () => {
        throw kindError('send-failed');
      });
      await sendTo(el);
      expect(wait(el)).toBeNull();
      expect(button(el, 'Try again').disabled).toBe(false);
    });
  });
});
