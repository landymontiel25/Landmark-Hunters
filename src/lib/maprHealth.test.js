import { describe, it, expect, vi } from 'vitest';

// The Mapr provider card's calls (src/lib/maprHealth.js): signed-in
// headers, GET for the status and POST { live: true } for the live check,
// and a timeout that answers instead of hanging.
vi.mock('./apiBase', () => ({ API_BASE: '' }));
vi.mock('./apiAuth', () => ({ authHeaders: async () => ({ Authorization: 'Bearer t' }) }));
const { fetchMaprHealth, runLiveSparkTest } = await import('./maprHealth.js');

const ok = (body) => async () => ({ ok: true, status: 200, json: async () => body });

describe('maprHealth client', () => {
  it('GETs the status and POSTs the live check with the sign-in header', async () => {
    const fetchImpl = vi.fn(ok({ provider: 'spark' }));
    expect(await fetchMaprHealth({ fetchImpl })).toEqual({ ok: true, status: 200, body: { provider: 'spark' } });
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/mapr-health');
    expect(fetchImpl.mock.calls[0][1]).toMatchObject({ method: 'GET', headers: { Authorization: 'Bearer t' } });
    expect(fetchImpl.mock.calls[0][1].body).toBeUndefined();
    await runLiveSparkTest({ fetchImpl });
    expect(fetchImpl.mock.calls[1][1]).toMatchObject({ method: 'POST', body: '{"live":true}', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer t' } });
  });

  it('answers a timeout or a dropped connection with a plain message', async () => {
    const hang = (_url, { signal }) => new Promise((_r, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    expect(await runLiveSparkTest({ fetchImpl: hang, timeoutMs: 5 })).toEqual({ ok: false, status: 0, body: { error: 'That took too long. Check your connection and try again.' } });
    expect((await fetchMaprHealth({ fetchImpl: async () => { throw new TypeError('offline'); } })).body.error).toBe('No connection. Check your connection and try again.');
  });
});
