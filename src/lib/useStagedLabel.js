import { useEffect, useState } from 'react';

// Progress words for a wait the app can't skip (principle 9, design-language
// §8 "Optimistic actions"): the first label shows the moment the wait starts,
// and each later one takes over once its time has passed, so anything slower
// than 400 ms says what's happening instead of sitting on one word or a bare
// spinner. `stages` is [[0, 'Posting…'], [400, 'Checking you're here…'], ...],
// in order. Returns null while not active.
export function stageAt(stages, elapsedMs) {
  let label = null;
  for (const [at, text] of stages) {
    if (elapsedMs >= at) label = text;
    else break;
  }
  return label;
}

export function useStagedLabel(active, stages) {
  const [step, setStep] = useState(0);
  const key = stages.map(([at, text]) => `${at}:${text}`).join('|');
  useEffect(() => {
    setStep(0);
    if (!active) return undefined;
    // One timer per later stage, all counted from the start of this wait.
    const timers = stages.slice(1).map(([at], i) => setTimeout(() => setStep(i + 1), at));
    return () => timers.forEach(clearTimeout);
    // `key` stands in for `stages`, which is usually a fresh array each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, key]);
  if (!active) return null;
  return stages[Math.min(step, stages.length - 1)]?.[1] ?? null;
}
