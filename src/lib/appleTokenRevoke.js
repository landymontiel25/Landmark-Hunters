import { revokeAccessToken } from 'firebase/auth';
import { auth } from './firebase';
import { appCheckHeaders } from './appCheck';

// Deleting an account that signs in with Apple revokes its Apple tokens too
// (App Review Guideline 5.1.1(v)), so the app no longer shows under the
// person's Apple ID > Sign in with Apple. Firebase does the revoking, for the
// signed-in user, so this runs after the reauth and before deleteUser:
// - web: the OAuth access token Apple's popup hands back (revokeAccessToken);
// - iPhone app: the one-time authorization code Apple's sheet hands back. The
//   JS SDK only sends access tokens, and the plugin's own revokeAccessToken
//   needs a native Firebase sign-in this app skips (skipNativeAuth), so the
//   code goes to the endpoint the Firebase iOS SDK uses for it
//   (accounts:revokeToken, tokenType CODE).
// Best effort: answers true when Firebase took it, false otherwise, and never
// throws, so a failed revoke never stops the deletion.
const REVOKE_URL = 'https://identitytoolkit.googleapis.com/v2/accounts:revokeToken';

export async function revokeAppleToken({ accessToken = '', authorizationCode = '' } = {}) {
  try {
    const user = auth?.currentUser;
    if (!user) return false;
    if (accessToken) {
      await revokeAccessToken(auth, accessToken);
      return true;
    }
    if (!authorizationCode) return false;
    const idToken = await user.getIdToken();
    const body = { providerId: 'apple.com', tokenType: 'CODE', token: authorizationCode, idToken };
    if (auth.tenantId) body.tenantId = auth.tenantId;
    const res = await fetch(`${REVOKE_URL}?key=${encodeURIComponent(auth.config?.apiKey || '')}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await appCheckHeaders()) },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`accounts:revokeToken answered ${res.status}`);
    return true;
  } catch (err) {
    console.error('Apple token revoke failed:', err?.code, err?.message);
    return false;
  }
}
