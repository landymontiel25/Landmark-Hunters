import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sendAlert, resetSendAlertState, ALERT_COALESCE_MS } from './alert.js';

const ENV = { ALERT_WEBHOOK_URL: 'https://hooks.example/abc' };
beforeEach(() => resetSendAlertState());

describe('sendAlert', () => {
  it('does nothing at all when ALERT_WEBHOOK_URL is unset', async () => {
    const fetchImpl = vi.fn();
    expect(await sendAlert({ route: 'safety', kind: 'report', text: 'x' }, { fetchImpl, env: {} })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('posts { text } to the webhook, with the app user agent', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true }));
    expect(await sendAlert({ route: 'safety', kind: 'report', text: 'New report on a tip.' }, { fetchImpl, env: ENV })).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://hooks.example/abc');
    expect(init.method).toBe('POST');
    expect(init.headers['User-Agent']).toBe('LandmarkHunters-facts/1.0');
    expect(JSON.parse(init.body)).toEqual({ text: '[safety] report: New report on a tip.' });
  });

  it('never throws when the webhook fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = vi.fn(async () => {
      throw new Error('down');
    });
    expect(await sendAlert({ text: 'x' }, { fetchImpl, env: ENV })).toBe(false);
  });

  it('sends at most one alert per route and kind per window, and the next one counts what it held back', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true }));
    const send = (kind, nowMs) => sendAlert({ route: 'safety', kind, text: 'New report.' }, { fetchImpl, env: ENV, nowMs });
    expect(await send('report', 0)).toBe(true);
    for (let i = 1; i <= 50; i++) expect(await send('report', i * 1000)).toBe(false);
    // Another kind has its own window.
    expect(await send('held', 2000)).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(await send('report', ALERT_COALESCE_MS)).toBe(true);
    expect(JSON.parse(fetchImpl.mock.calls[2][1].body).text).toBe('[safety] report: New report. (+50 more since the last alert)');
    expect(await send('report', ALERT_COALESCE_MS + 1)).toBe(false);
  });

  it('keeps the held-back count when a post fails, and only a post that lands starts the window', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let ok = true;
    const fetchImpl = vi.fn(async () => {
      if (!ok) throw new Error('down');
      return { ok: true };
    });
    const send = (nowMs) => sendAlert({ route: 'safety', kind: 'report', text: 'New report.' }, { fetchImpl, env: ENV, nowMs });
    expect(await send(0)).toBe(true);
    for (let i = 1; i <= 3; i++) await send(i);
    ok = false;
    expect(await send(ALERT_COALESCE_MS)).toBe(false);
    // The failed post started no window: the next try goes at once and counts all of them.
    ok = true;
    expect(await send(ALERT_COALESCE_MS + 1)).toBe(true);
    expect(JSON.parse(fetchImpl.mock.calls.at(-1)[1].body).text).toBe('[safety] report: New report. (+4 more since the last alert)');
  });
});
