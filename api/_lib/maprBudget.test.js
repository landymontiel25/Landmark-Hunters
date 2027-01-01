// Mapr chat's time budget (owner, 2026-12-31): each call's timeout, the
// floors for a retry, a tool round and the Claude fallback, and the
// deadline that ends a hung call.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { CALL_SAFETY_MS, FIRST_CALL_CAP_MS, CALL_CAP_MS, isTimeUp, maprBudget, MaprTimeUp, MAPR_BUDGET_MS, timingLine, withDeadline } from './maprBudget.js';

const at = (elapsed) => maprBudget(0, { now: () => elapsed });

describe('maprBudget', () => {
  it('is about 45 s, with the first call capped at 35 s and later ones at 30 s', () => {
    expect(MAPR_BUDGET_MS).toBe(45_000);
    expect(at(0).callMs(true)).toBe(FIRST_CALL_CAP_MS);
    expect(at(0).callMs(false)).toBe(CALL_CAP_MS);
  });

  it('gives a call only the time left, less the safety margin', () => {
    expect(at(20_000).callMs(false)).toBe(25_000 - CALL_SAFETY_MS);
    expect(at(38_000).callMs(false)).toBe(5_000);
    // Under 5 s isn't worth a call.
    expect(at(39_000).callMs(false)).toBe(0);
    expect(at(50_000).callMs(true)).toBe(0);
  });

  it('allows a retry only with 15 s left, a tool round with 10 s, the Claude fallback with 20 s', () => {
    expect(at(30_000).roomForRetry()).toBe(true);
    expect(at(30_001).roomForRetry()).toBe(false);
    expect(at(35_000).roomForRound()).toBe(true);
    expect(at(35_001).roomForRound()).toBe(false);
    expect(at(25_000).roomForFallback()).toBe(true);
    expect(at(25_001).roomForFallback()).toBe(false);
  });

  it('knows a timeout from any other failure', () => {
    expect(isTimeUp(new MaprTimeUp())).toBe(true);
    expect(isTimeUp(Object.assign(new Error('Request timed out.'), { name: 'APIConnectionTimeoutError' }))).toBe(true);
    expect(isTimeUp(Object.assign(new Error('bad request'), { status: 400 }))).toBe(false);
  });

  it('writes one timing line with provider, model, each call and the total, nothing else', () => {
    expect(
      timingLine({ outcome: 'timeout', provider: 'spark', model: 'muse-spark-1.3', calls: [{ provider: 'spark', ms: 35000, timedOut: true }], totalMs: 35100 })
    ).toBe('mapr timing outcome=timeout provider=spark model=muse-spark-1.3 calls=spark:35000! modelMs=35000 totalMs=35100');
  });
});

describe('withDeadline', () => {
  afterEach(() => vi.useRealTimers());

  it('ends a hung call at its deadline and aborts it', async () => {
    vi.useFakeTimers();
    let signal;
    const p = withDeadline(1000, (opts) => {
      signal = opts.signal;
      expect(opts.timeout).toBe(1000);
      return new Promise(() => {});
    });
    const seen = expect(p).rejects.toBeInstanceOf(MaprTimeUp);
    await vi.advanceTimersByTimeAsync(1000);
    await seen;
    expect(signal.aborted).toBe(true);
  });

  it('passes a call that finishes in time straight through', async () => {
    await expect(withDeadline(1000, async () => 'ok')).resolves.toBe('ok');
  });
});
