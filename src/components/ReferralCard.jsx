import { useEffect, useState } from 'react';
import { REFERRER_BONUS_POINTS, REFERRED_BONUS_POINTS, referralLink, claimMyReferrals, referralNeed } from '../lib/referrals';
import PhoneVerify from './PhoneVerify';

// Profile's invite card: your link, Share and Copy, and how many friends
// signed up through it.
export default function ReferralCard({ uid, myUsername }) {
  const [copied, setCopied] = useState(false);
  const [counts, setCounts] = useState(null);
  const url = referralLink(myUsername);
  const text = myUsername
    ? `I'm on Landmark Hunters. Come join me! My name is ${myUsername}.`
    : `I'm on Landmark Hunters. Come join me!`;

  // One server call (api/referral-claim) answers both: what the server still
  // needs before it pays you both (a verified phone, then a verified
  // check-in), and how many friends joined through your link (friends still
  // a guest left out). Asked again after a phone is verified.
  const [need, setNeed] = useState(null);
  const recheck = () =>
    claimMyReferrals(uid).then((r) => {
      setNeed(referralNeed(r.results));
      setCounts({ joined: r.joined, paid: r.paid });
    });
  useEffect(() => {
    if (!uid) return undefined;
    let live = true;
    claimMyReferrals(uid).then((r) => {
      if (!live) return;
      setNeed(referralNeed(r.results));
      setCounts({ joined: r.joined, paid: r.paid });
    });
    return () => {
      live = false;
    };
  }, [uid]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      /* clipboard blocked */
    }
  };
  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Landmark Hunters', text, url });
        return;
      }
    } catch {
      /* cancelled the share sheet; do not also copy */
      return;
    }
    copy();
  };

  // Unknown (offline, a guest, the lookup failed): no count line at all,
  // never a 0.
  const joined = Number.isFinite(counts?.joined) ? counts.joined : null;
  return (
    <section className="rf-card" aria-label="Invite friends">
      <h2 className="rf-title">Invite friends</h2>
      <p className="rf-sub">
        You get {REFERRER_BONUS_POINTS} points for each new friend who signs up with your link, verifies their phone number and checks in somewhere. They get {REFERRED_BONUS_POINTS}.
      </p>
      <div className="rf-link" data-testid="rf-link">{url.replace(/^https:\/\//, '')}</div>
      <div className="rf-actions">
        <button type="button" className="rf-btn rf-btn-primary" onClick={share}>Share invite</button>
        <button type="button" className="rf-btn" onClick={copy} aria-live="polite">{copied ? 'Copied' : 'Copy link'}</button>
      </div>
      {need === 'phone' && (
        <div className="rf-need">
          <p className="rf-sub">You joined with a friend&apos;s link. Verify your phone number to unlock your {REFERRED_BONUS_POINTS} points, and your friend&apos;s {REFERRER_BONUS_POINTS}.</p>
          <PhoneVerify onDone={recheck} />
        </div>
      )}
      {need === 'checkin' && <p className="rf-sub rf-need">Check in at any place to unlock your {REFERRED_BONUS_POINTS} points, and your friend&apos;s {REFERRER_BONUS_POINTS}.</p>}
      {need === 'phone-used' && <p className="rf-sub rf-need">That phone number already unlocked a referral bonus.</p>}
      {joined != null && joined > 0 && (
        <p className="rf-count">
          {joined} {joined === 1 ? 'friend has' : 'friends have'} joined with your link.
        </p>
      )}
    </section>
  );
}
