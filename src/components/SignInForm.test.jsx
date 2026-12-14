// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
afterEach(() => {
  container?.remove();
  vi.resetModules();
});

async function renderForm(signInEmail, { signUpEmail = vi.fn(), props = {} } = {}) {
  vi.doMock('../lib/AuthContext', () => ({
    useAuth: () => ({ signInEmail, signUpEmail, signInWithGoogle: vi.fn(), resetPassword: vi.fn() }),
  }));
  const { default: SignInForm } = await import('./SignInForm.jsx');
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => {
    createRoot(container).render(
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
