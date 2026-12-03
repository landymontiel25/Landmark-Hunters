import { readPersisted } from './usePersistentState';

// The email last used to sign in on this device (SignInForm fills it in, so
// coming back only means typing a password). Never the password itself.
// firstLaunch.js also reads it: a device that remembers one has had a real
// account on it, so it is not a first run.
export const LAST_EMAIL_KEY = 'auth.lastEmail';

export function rememberedSignInEmail() {
  const v = readPersisted(LAST_EMAIL_KEY);
  return typeof v === 'string' && v ? v : '';
}
