// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
// Every root this file mounts, unmounted after each test so the "Forgot
// password?" wait's tick never outlives the test.
let roots = [];
afterEach(() => {
  act(() => roots.forEach((r) => r.unmount()));
  roots = [];
  container?.remove();
  vi.resetModules();
});

async function renderForm(signInEmail, { signUpEmail = vi.fn(), resetPassword = vi.fn(), props = {} } = {}) {
  vi.doMock('../lib/AuthContext', () => ({
    useAuth: () => ({ signInEmail, signUpEmail, signInWithGoogle: vi.fn(), resetPassword }),
  }));
  const { default: SignInForm } = await import('./SignInForm.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(
      <MemoryRouter>
        <SignInForm {...props} />
      </MemoryRouter>
    );
  });
}

const buttonWith = (text) => [...container.querySelectorAll('button')].find((b) => b.textContent.includes(text));

describe('SignInForm mode switch', () => {
  // Onboarding's sign-up step opens it in sign-up mode: the heading and the
  // buttons say sign up, never "Sign In" over a sign-up button.
  it('opened in sign-up mode, the heading and its buttons all say sign up', async () => {
    await renderForm(vi.fn(), { props: { initialMode: 'signup' } });
    const heading = container.querySelector('h1').textContent;
    expect(heading).toContain('Create Account');
    expect(heading).not.toContain('Sign In');
    expect(container.querySelector('form button[type="submit"]').textContent).toContain('Create Account');
    const google = buttonWith('with Google');
    if (google) expect(google.textContent).toContain('Sign up with Google');
  });


  it('retitles the screen and drops a stale sign-in error when switching to Create Account', async () => {
    await renderForm(vi.fn().mockRejectedValue({ code: 'auth/wrong-password' }));
    expect(container.querySelector('h1').textContent).toContain('Sign In');

    await act(async () => {
      container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(container.textContent).toContain("doesn't match");

    await act(async () => buttonWith('Create an Account').click());
    expect(container.querySelector('h1').textContent).toContain('Create Account');
    expect(container.textContent).not.toContain("doesn't match");
  });
});

// React-controlled inputs need the native setter plus an input event.
const type = (el, value) => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('SignInForm sign-up result (signUpEmail returns { user, switchedToExisting })', () => {
  const submitSignup = async () => {
    await act(async () => {
      type(container.querySelector('#name'), 'Ann');
      type(container.querySelector('#email'), 'a@b.co');
      type(container.querySelector('#password'), 'pw123456');
      container.querySelector('input[name="age-confirmed"]').click();
    });
    await act(async () => {
      container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  };

  it('a new (or linked) account starts onboarding', async () => {
    const onSignedUp = vi.fn();
    const onSwitchedToExisting = vi.fn();
    const signUpEmail = vi.fn(async () => ({ user: { uid: 'G' }, switchedToExisting: false }));
    await renderForm(vi.fn(), { signUpEmail, props: { initialMode: 'signup', onSignedUp, onSwitchedToExisting } });
    await submitSignup();
    expect(signUpEmail).toHaveBeenCalledWith('a@b.co', 'pw123456', 'Ann');
    expect(onSignedUp).toHaveBeenCalledTimes(1);
    expect(onSwitchedToExisting).not.toHaveBeenCalled();
  });

  it('an email that already has an account reports the switch instead', async () => {
    const onSignedUp = vi.fn();
    const onSwitchedToExisting = vi.fn();
    const signUpEmail = vi.fn(async () => ({ user: { uid: 'E' }, switchedToExisting: true }));
    await renderForm(vi.fn(), { signUpEmail, props: { initialMode: 'signup', onSignedUp, onSwitchedToExisting } });
    await submitSignup();
    expect(onSwitchedToExisting).toHaveBeenCalledTimes(1);
    expect(onSignedUp).not.toHaveBeenCalled();
  });
});

describe('SignInForm Go Back (onboarding, 2026-12-11)', () => {
  const goBack = () => container.querySelector('button.go-back');

  it('none without onGoBack (Profile)', async () => {
    await renderForm(vi.fn(), { props: { initialMode: 'signup' } });
    expect(goBack()).toBeNull();
  });

  it('left of Create Account, and off while the sign-up is in flight', async () => {
    let finish;
    const signUpEmail = vi.fn(() => new Promise((r) => (finish = r)));
    const onGoBack = vi.fn();
    await renderForm(vi.fn(), { signUpEmail, props: { initialMode: 'signup', onGoBack } });
    expect([...goBack().parentElement.children].map((b) => b.textContent)).toEqual(['Go Back', 'Create Account']);
    expect(goBack().disabled).toBe(false);
    await act(async () => {
      type(container.querySelector('#name'), 'Ann');
      type(container.querySelector('#email'), 'a@b.co');
      type(container.querySelector('#password'), 'pw123456');
      container.querySelector('input[name="age-confirmed"]').click();
    });
    await act(async () => {
      container.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(signUpEmail).toHaveBeenCalledTimes(1);
    expect(goBack().disabled).toBe(true);
    await act(async () => goBack().click());
    expect(onGoBack).not.toHaveBeenCalled();
    await act(async () => finish({ user: { uid: 'G' }, switchedToExisting: false }));
    expect(goBack().disabled).toBe(false);
    await act(async () => goBack().click());
    expect(onGoBack).toHaveBeenCalledTimes(1);
  });
});

// Onboarding keeps what's typed across Go Back (2026-12-14): the draft is
// reported as it changes and filled back in, never the password.
describe('SignInForm draft (onboarding Go Back)', () => {
  it('reports the name, email, mode and age box, never the password, and opens with them', async () => {
    const onDraft = vi.fn();
    await renderForm(vi.fn(), { props: { initialMode: 'signup', onDraft } });
    await act(async () => {
      type(container.querySelector('#name'), 'Ann');
      type(container.querySelector('#email'), 'a@b.co');
      type(container.querySelector('#password'), 'pw123456');
      container.querySelector('input[name="age-confirmed"]').click();
    });
    const draft = onDraft.mock.calls.at(-1)[0];
    expect(draft).toEqual({ mode: 'signup', name: 'Ann', email: 'a@b.co', ageConfirmed: true });
    expect(JSON.stringify(onDraft.mock.calls)).not.toContain('pw123456');
    container.remove();
    vi.resetModules();
    await renderForm(vi.fn(), { props: { initialMode: 'signup', draft } });
    expect(container.querySelector('#name').value).toBe('Ann');
    expect(container.querySelector('#email').value).toBe('a@b.co');
    expect(container.querySelector('#password').value).toBe('');
    expect(container.querySelector('input[name="age-confirmed"]').checked).toBe(true);
  });
});

// The keyboard's Next / Return key (item 18): Return moves to the next field
// and submits from the password, instead of submitting a half-filled form.
describe('SignInForm Return key', () => {
  const $ = (sel) => container.querySelector(sel);
  const pressEnter = async (el) => {
    el.focus();
    const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    await act(async () => {
      el.dispatchEvent(e);
    });
    return e;
  };

  it('sign-in: Enter on email focuses the password and sends nothing', async () => {
    const signInEmail = vi.fn(async () => {});
    await renderForm(signInEmail);
    await act(async () => type($('#email'), 'a@b.co'));
    const e = await pressEnter($('#email'));
    expect(e.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe($('#password'));
    expect(signInEmail).not.toHaveBeenCalled();
    expect($('#password').getAttribute('enterkeyhint')).toBe('go');
  });

  it('sign-in: Enter on the password signs in', async () => {
    const signInEmail = vi.fn(async () => {});
    await renderForm(signInEmail);
    await act(async () => {
      type($('#email'), 'a@b.co');
      type($('#password'), 'pw123456');
    });
    await pressEnter($('#password'));
    expect(signInEmail).toHaveBeenCalledWith('a@b.co', 'pw123456');
  });

  it('sign-up: Enter walks name -> email -> password, then creates the account', async () => {
    const signUpEmail = vi.fn(async () => ({ user: { uid: 'G' }, switchedToExisting: false }));
    await renderForm(vi.fn(), { signUpEmail, props: { initialMode: 'signup' } });
    expect($('#name').getAttribute('enterkeyhint')).toBe('next');
    expect($('#email').getAttribute('enterkeyhint')).toBe('next');
    expect($('#password').getAttribute('enterkeyhint')).toBe('go');
    expect($('#password').getAttribute('autocomplete')).toBe('new-password');
    await act(async () => {
      type($('#name'), 'Ann');
      type($('#email'), 'a@b.co');
      type($('#password'), 'pw123456');
      $('input[name="age-confirmed"]').click();
    });
    await pressEnter($('#name'));
    expect(document.activeElement).toBe($('#email'));
    await pressEnter($('#email'));
    expect(document.activeElement).toBe($('#password'));
    expect(signUpEmail).not.toHaveBeenCalled();
    await pressEnter($('#password'));
    expect(signUpEmail).toHaveBeenCalledWith('a@b.co', 'pw123456', 'Ann');
  });

  it('sign-up: Enter on the password keeps the age box required', async () => {
    const signUpEmail = vi.fn(async () => ({ user: { uid: 'G' }, switchedToExisting: false }));
    await renderForm(vi.fn(), { signUpEmail, props: { initialMode: 'signup' } });
    await act(async () => {
      type($('#name'), 'Ann');
      type($('#email'), 'a@b.co');
      type($('#password'), 'pw123456');
    });
    await pressEnter($('#password'));
    expect(signUpEmail).not.toHaveBeenCalled();
  });
});

// Sign in with Apple (SIGN_IN_WITH_APPLE, off until Apple and Firebase are
// set up). Off, the form is exactly what it was before the button existed:
// the snapshots were recorded from the form before Apple was added.
describe('SignInForm Sign in with Apple', () => {
  const renderWith = async ({ apple = null, native = false, signInWithApple = vi.fn(), props = {} } = {}) => {
    // The email remembered by an earlier test's sign-in would prefill the field.
    localStorage.clear();
    if (apple !== null) {
      vi.doMock('../lib/featureFlags', async (importOriginal) => ({ ...(await importOriginal()), SIGN_IN_WITH_APPLE: apple }));
    }
    vi.doMock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native } }));
    vi.doMock('../lib/AuthContext', () => ({
      useAuth: () => ({ signInEmail: vi.fn(), signUpEmail: vi.fn(), signInWithGoogle: vi.fn(), signInWithApple, resetPassword: vi.fn() }),
    }));
    const { default: SignInForm } = await import('./SignInForm.jsx');
    container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    roots.push(root);
    await act(async () => {
      root.render(
        <MemoryRouter>
          <SignInForm {...props} />
        </MemoryRouter>
      );
    });
  };
  afterEach(() => {
    vi.doUnmock('../lib/featureFlags');
    vi.doUnmock('@capacitor/core');
  });

  it.each([
    ['web, sign in', false, 'signin'],
    ['web, sign up', false, 'signup'],
    ['iPhone app, sign in', true, 'signin'],
    ['iPhone app, sign up', true, 'signup'],
  ])('flag off (%s): no Apple button, the form unchanged', async (_label, native, initialMode) => {
    await renderWith({ native, props: { initialMode } });
    expect(container.querySelector('.apple-signin-btn')).toBeNull();
    expect(container.textContent).not.toContain('Apple');
    // Google: the web has it, the iPhone app never does with the switch off.
    if (native) expect(buttonWith('with Google')).toBeUndefined();
    else expect(buttonWith('with Google')).toBeDefined();
    expect(container.innerHTML).toMatchSnapshot();
  });

  it('the switch is off in the code', async () => {
    const flags = await import('../lib/featureFlags');
    expect(flags.SIGN_IN_WITH_APPLE).toBe(false);
  });

  it.each([
    [false, 'signin', 'Sign in with Apple'],
    [false, 'signup', 'Continue with Apple'],
    [true, 'signin', 'Sign in with Apple'],
    [true, 'signup', 'Continue with Apple'],
  ])('flag on (native %s, %s): "%s", above Google, calls signInWithApple', async (native, initialMode, label) => {
    const signInWithApple = vi.fn(async () => ({ user: { uid: 'A' }, isNewUser: false }));
    await renderWith({ apple: true, native, signInWithApple, props: { initialMode } });
    const btn = container.querySelector('button.apple-signin-btn');
    expect(btn).not.toBeNull();
    expect(btn.textContent).toBe(label);
    expect(btn.getAttribute('type')).toBe('button');
    expect(btn.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    const google = buttonWith('with Google');
    // The iPhone app has no Google button; on the web Apple sits above it.
    if (native) expect(google).toBeUndefined();
    else expect(btn.compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await act(async () => btn.click());
    expect(signInWithApple).toHaveBeenCalledTimes(1);
  });

  it('flag on: a new Apple account starts onboarding, an existing one reports the switch, errors show friendly copy', async () => {
    const onSignedUp = vi.fn();
    const onSwitchedToExisting = vi.fn();
    const signInWithApple = vi
      .fn()
      .mockResolvedValueOnce({ user: { uid: 'N' }, isNewUser: true })
      .mockResolvedValueOnce({ user: { uid: 'E' }, isNewUser: false, switchedToExisting: true })
      .mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'apple/cancelled' }));
    await renderWith({ apple: true, signInWithApple, props: { initialMode: 'signup', onSignedUp, onSwitchedToExisting } });
    const btn = () => container.querySelector('button.apple-signin-btn');
    await act(async () => btn().click());
    expect(onSignedUp).toHaveBeenCalledTimes(1);
    await act(async () => btn().click());
    expect(onSwitchedToExisting).toHaveBeenCalledTimes(1);
    await act(async () => btn().click());
    expect(container.querySelector('[role="alert"]').textContent).toBe('Sign in with Apple was cancelled before it finished. Try again.');
  });
});

// "Forgot password?" waits a growing time between emails (lib/resendCooldown.js).
describe('SignInForm "Forgot password?" wait', () => {
  afterEach(() => vi.useRealTimers());

  it('after a reset email, the link is off and says how long to wait, and the wait grows', async () => {
    const { clearCooldowns } = await import('../lib/resendCooldown');
    clearCooldowns();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    const resetPassword = vi.fn(async () => {});
    await renderForm(vi.fn(), { resetPassword });
    const email = container.querySelector('#email');
    const setValue = (v) => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(email, v);
      email.dispatchEvent(new Event('input', { bubbles: true }));
    };
    await act(async () => setValue('a@b.co'));
    await act(async () => buttonWith('Forgot password?').click());
    expect(resetPassword).toHaveBeenCalledTimes(1);
    expect(buttonWith('Forgot password?').disabled).toBe(true);
    const status = () => [...container.querySelectorAll('[role="status"]')].map((n) => n.textContent).join(' ');
    expect(status()).toContain('You can ask for a new email in 0:30.');
    await act(async () => vi.advanceTimersByTime(30_000));
    expect(buttonWith('Forgot password?').disabled).toBe(false);
    await act(async () => buttonWith('Forgot password?').click());
    expect(resetPassword).toHaveBeenCalledTimes(2);
    expect(status()).toContain('You can ask for a new email in 1:00.');
  });
});
