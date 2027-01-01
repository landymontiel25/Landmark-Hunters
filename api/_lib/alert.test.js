import { describe, it, expect, vi } from 'vitest';
import { sendAlert } from './alert.js';

describe('sendAlert', () => {
  it('does nothing at all when ALERT_WEBHOOK_URL is unset', async () => {
    const fetchImpl = vi.fn();
    expect(await sendAlert({ route: 'safety', kind: 'report', text: 'x' }, { fetchImpl, env: {} })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('posts { text } to the webhook, with the app user agent', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true }));
    expect(await sendAlert({ route: 'safety', kind: 'report', text: 'New report on a tip.' }, { fetchImpl, env: { ALERT_WEBHOOK_URL: 'https://hooks.example/abc' } })).toBe(true);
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
    expect(await sendAlert({ text: 'x' }, { fetchImpl, env: { ALERT_WEBHOOK_URL: 'https://hooks.example/abc' } })).toBe(false);
  });
});
