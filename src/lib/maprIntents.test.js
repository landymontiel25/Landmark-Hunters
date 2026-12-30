import { describe, it, expect } from 'vitest';
import { asksToPlanTrip, OPENING_PLANNER } from './maprIntents';

describe('asksToPlanTrip (owner, 2026-12-29: "plan my trip for me" opens Plan Your Trip)', () => {
  it.each(['plan my trip for me', 'Plan my trip', 'can you plan our trip for us?', 'Please plan a trip for me', 'plan the whole trip', 'plan a trip for us', 'can you plan my trip?', 'help me plan my trip', 'plan my trip to Rome'])('"%s" opens it', (t) => {
    expect(asksToPlanTrip(t)).toBe(true);
  });

  it.each(['plan my day', 'Plan my afternoon in Hope Town', 'what should I do on my trip', "don't plan my trip, just tell me about lunch", 'tripping on plans', '', "help me plan my trip to Park City in March, what's the snow like?", 'plan my trip for me. what should I pack?', 'plan a trip for me to Park City in March with my kids', "Plan a trip for me. I'm in the mood for something chill."])('"%s" does not', (t) => {
    expect(asksToPlanTrip(t)).toBe(false);
  });

  it('Mapr says it in its own voice', () => {
    expect(OPENING_PLANNER).toBe('Opening Plan Your Trip for you.');
  });
});
