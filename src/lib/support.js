// The support inbox, shared by Help (Contact support) and Legal (the Contact
// sections of the Privacy Policy and Terms). One address, one place to
// change it.
export const CONTACT_EMAIL = 'supportlandmarkhunters@gmail.com';

export const SUPPORT_SUBJECT = 'Landmark Hunters support';

// The footer a support email starts with: app version, platform and the
// account's uid when signed in. Never the person's email, name or anything
// else personal; they add that themselves if they want to.
export function supportFooter({ version, platform, uid } = {}) {
  const lines = ['', '', '---', `App version: ${version || 'unknown'}`, `Platform: ${platform || 'unknown'}`];
  if (uid) lines.push(`Account ID: ${uid}`);
  return lines.join('\n');
}

// A mailto link to the support inbox with the subject and footer filled in.
export function supportMailto(info = {}) {
  const subject = encodeURIComponent(SUPPORT_SUBJECT);
  const body = encodeURIComponent(supportFooter(info));
  return `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
}
