import { useCallback, useEffect, useState } from 'react';
import { cooldownMessage, cooldownRemaining, noteSent } from './resendCooldown';

// The growing wait from lib/resendCooldown.js for one button. Ticks once a
// second while there's a wait, so the message counts down.
// Returns { waiting, remaining, message, markSent }: disable the button while
// `waiting`, show `message` beside it, and call markSent() once a send went
// out (markSent(otherTarget) when the target was only known at send time).
export function useResendCooldown(scope, target, thing = 'code') {
  // Bumped to re-render: once a second while waiting, and after a send.
  const [, setTick] = useState(0);
  const remaining = cooldownRemaining(scope, target || null, Date.now());

  useEffect(() => {
    if (remaining <= 0) return undefined;
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [remaining > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const markSent = useCallback(
    (sentTo) => {
      noteSent(scope, (sentTo ?? target) || null);
      setTick((n) => n + 1);
    },
    [scope, target]
  );

  return { waiting: remaining > 0, remaining, message: cooldownMessage(remaining, thing), markSent };
}
