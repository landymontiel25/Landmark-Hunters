import { describe, it, expect } from 'vitest';
import { asksToPlanTrip, OPENING_PLANNER } from './maprIntents';

describe('asksToPlanTrip (owner, 2026-12-29: "plan my trip for me" opens Plan Your Trip)', () => {
  it.each(['plan my trip for me', 'Plan my trip', 'can you plan our trip for us?', 'Please plan a trip for me', 'plan the whole trip'])('"%s" opens it', (t) => {
    expect(asksToPlanTrip(t)).toBe(true);
  });

  it.each(['plan my day', 'Plan my afternoon in Hope Town', 'what should I do on my trip', "don't plan my trip, just tell me about lunch", 'tripping on plans', ''])('"%s" does not', (t) => {
    expect(asksToPlanTrip(t)).toBe(false);
  });

  it('Mapr says it in its own voice', () => {
    expect(OPENING_PLANNER).toBe('Opening Plan Your Trip for you.');
  });
});
