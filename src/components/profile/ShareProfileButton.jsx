import { useState } from 'react';
import { referralLink } from '../../lib/referrals';

// Share Profile: your invite link (the same one as the Invite friends card),
// through the phone's share sheet, else copied. Cancelling the share sheet
// copies nothing.
export default function ShareProfileButton({ myUsername, className = 'pfx-btn' }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = referralLink(myUsername);
    const text = myUsername ? `Find me on Landmark Hunters: @${myUsername}` : 'Find me on Landmark Hunters';
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Landmark Hunters', text, url });
      } catch {
        /* cancelled */
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      /* clipboard blocked */
    }
  };
  return (
    <button type="button" className={className} onClick={share} aria-live="polite">
      {copied ? 'Link copied' : 'Share Profile'}
    </button>
  );
}
