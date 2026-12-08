import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// The billed-route gate (App Check, rate limits, daily quota) has its own
// tests; these are about what's sent to Google.
vi.mock('./_lib/billedGuard.js', () => ({ guardBilledRequest: async () => true }));
vi.mock('./_lib/cors.js', () => ({ withCors: (h) => h }));

const { default: handler } = await import('./places-autocomplete.js');

const realFetch = globalThis.fetch;
let sent;

async function call(body) {
  let status;
  let json;
  const res = {
    status(s) {
      status = s;
      return this;
    },
    json(j) {
      json = j;
    },
  };
  await handler({ method: 'POST', body, headers: {} }, res);
  return { status, json };
}

beforeEach(() => {
  process.env.GOOGLE_PLACES_API_KEY = 'k';
  sent = null;
  globalThis.fetch = vi.fn(async (url, init) => {
    sent = JSON.parse(init.body);
    return {
      ok: true,
      json: async () => ({
        suggestions: [{ placePrediction: { placeId: 'p1', text: { text: 'Austin, TX, USA' }, structuredFormat: { mainText: { text: 'Austin' }, secondaryText: { text: 'TX, USA' } } } }],
      }),
    };
  });
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.GOOGLE_PLACES_API_KEY;
});

describe('places-autocomplete', () => {
  it('an address search sends no type filter, as before', async () => {
    const { status, json } = await call({ input: 'Austin', sessionToken: 't' });
    expect(status).toBe(200);
    expect(sent).toEqual({ input: 'Austin', sessionToken: 't' });
    expect(json.suggestions).toEqual([{ placeId: 'p1', primary: 'Austin', secondary: 'TX, USA' }]);
  });

  it('citiesOnly: true asks Google for cities only', async () => {
    await call({ input: 'Austin', sessionToken: 't', citiesOnly: true });
    expect(sent.includedPrimaryTypes).toEqual(['(cities)']);
  });

  it('only a real true turns it on', async () => {
    await call({ input: 'Austin', citiesOnly: 'true' });
    expect(sent.includedPrimaryTypes).toBeUndefined();
  });
});
