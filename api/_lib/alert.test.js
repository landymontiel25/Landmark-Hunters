import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ALERT_WINDOW_MS, reportApiError, resetAlertState } from './alert.js';

const env = { ALERT_WEBHOOK_URL: 'https://hooks.example.test/abc' };
const NOW = Date.parse('2026-12-31T12:00:00Z');
const okFetch = () => vi.fn(async () => ({ ok: true }));
const bodyOf = (fetchImpl, i = 0) => JSON.parse(fetchImpl.mock.calls[i][1].body);

beforeEach(() => resetAlertState());

describe('reportApiError', () => {
  it('does nothing when ALERT_WEBHOOK_URL is unset', async () => {
    const fetchImpl = okFetch();
    expect(await reportApiError('/api/plan-ai', new TypeError('x'), { env: {}, fetchImpl, nowMs: NOW })).toBe(false);
    expect(await reportApiError('/api/plan-ai', new TypeError('x'), { env: { ALERT_WEBHOOK_URL: '  ' }, fetchImpl, nowMs: NOW })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('posts a Slack and Discord compatible body to the webhook', async () => {
    const fetchImpl = okFetch();
    expect(await reportApiError('/api/plan-ai', new TypeError('boom'), { env, fetchImpl, nowMs: NOW })).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(env.ALERT_WEBHOOK_URL);
    expect(init.method).toBe('POST');
    const body = bodyOf(fetchImpl);
    expect(body.text).toBe(body.content);
    expect(body.text).toContain('/api/plan-ai');
    expect(body.text).toContain('TypeError');
    expect(body.text).toContain('1 since the last alert');
  });

  it('sends no message, query string or odd error name', async () => {
    const fetchImpl = okFetch();
    const err = new Error('user jane@example.com token=sk-secret');
    err.name = 'Bad name with jane@example.com';
    await reportApiError('/api/checkin?uid=abc123&token=sk-secret', err, { env, fetchImpl, nowMs: NOW });
    const { text } = bodyOf(fetchImpl);
    expect(text).not.toMatch(/jane|sk-secret|uid=|abc123/);
    expect(text).toContain('/api/checkin threw Error');
  });

  it('posts once per route per 10 minutes and counts what it held back', async () => {
    const fetchImpl = okFetch();
    await reportApiError('/api/a', new Error(), { env, fetchImpl, nowMs: NOW });
    expect(await reportApiError('/api/a', new Error(), { env, fetchImpl, nowMs: NOW + 1000 })).toBe(false);
    expect(await reportApiError('/api/a', new Error(), { env, fetchImpl, nowMs: NOW + ALERT_WINDOW_MS - 1 })).toBe(false);
    // Another route has its own window.
    expect(await reportApiError('/api/b', new Error(), { env, fetchImpl, nowMs: NOW + 2000 })).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(await reportApiError('/api/a', new RangeError(), { env, fetchImpl, nowMs: NOW + ALERT_WINDOW_MS })).toBe(true);
    expect(bodyOf(fetchImpl, 2).text).toContain('RangeError (3 since the last alert');
  });

  it('never throws when the webhook fails', async () => {
    const fetchImpl = vi.fn(async () => { throw new Error('network down'); });
    await expect(reportApiError('/api/a', new Error(), { env, fetchImpl, nowMs: NOW })).resolves.toBe(false);
    resetAlertState();
    await expect(reportApiError('/api/a', new Error(), { env, fetchImpl: vi.fn(async () => ({ ok: false })), nowMs: NOW })).resolves.toBe(false);
  });
});
