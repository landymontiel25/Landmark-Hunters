import { beforeEach, describe, expect, it, vi } from 'vitest';

const writes = [];
const fb = { db: {} };
vi.mock('./firebase', () => ({
  get db() {
    return fb.db;
  },
}));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => path.join('/'),
  serverTimestamp: () => 'SERVER_TIME',
  setDoc: async (path, data, opts) => {
    writes.push({ path, data, opts });
  },
}));
const { CITY_ARRIVED_MESSAGE, cityKeyFor, saveCityRequest } = await import('./cityRequests');

describe('CITY_ARRIVED_MESSAGE', () => {
  it('is the exact words the owner asked for', () => {
    expect(CITY_ARRIVED_MESSAGE).toBe("Good news, your city has been added to Landmark Hunters! Let's plan your first day and find hidden gems!");
  });
});

describe('cityKeyFor', () => {
  it('slugs the name and country code', () => {
    expect(cityKeyFor({ name: 'Austin', countryCode: 'US' })).toBe('austin-us');
    expect(cityKeyFor({ name: 'São Paulo', countryCode: 'br' })).toBe('sao-paulo-br');
    expect(cityKeyFor({ name: "  St. John's, NL ", countryCode: 'CA' })).toBe('st-john-s-nl-ca');
    expect(cityKeyFor({ name: 'Zürich' })).toBe('zurich');
  });

  it('always matches the rules pattern, and fits in 60', () => {
    for (const name of ['a'.repeat(200), 'Llanfair pwllgwyngyll gogerych wyrndrobwll llantysilio gogogoch', 'x--y', 'Ho Chi Minh City']) {
      const k = cityKeyFor({ name, countryCode: 'gb' });
      expect(k).toMatch(/^[a-z0-9-]{1,60}$/);
      expect(k.endsWith('-gb')).toBe(true);
      expect(k).not.toMatch(/--/);
    }
  });

  it('gives a name with no Latin letter or digit a stable hashed key', () => {
    const k = cityKeyFor({ name: '東京', countryCode: 'jp' });
    expect(k).toMatch(/^city-[a-z0-9]{7}-jp$/);
    expect(k).toMatch(/^[a-z0-9-]{1,60}$/);
    expect(cityKeyFor({ name: ' 東京 ', countryCode: 'JP' })).toBe(k);
    expect(cityKeyFor({ name: '東京' })).toBe(k.slice(0, -3));
    expect(cityKeyFor({ name: 'Москва', countryCode: 'ru' })).toMatch(/^city-[a-z0-9]{7}-ru$/);
    expect(cityKeyFor({ name: 'Москва', countryCode: 'ru' })).not.toBe(cityKeyFor({ name: 'Санкт-Петербург', countryCode: 'ru' }));
  });

  it("is '' only when there's no name", () => {
    expect(cityKeyFor({ name: '', countryCode: 'us' })).toBe('');
    expect(cityKeyFor({ name: '   ', countryCode: 'us' })).toBe('');
    expect(cityKeyFor({})).toBe('');
    expect(cityKeyFor()).toBe('');
  });
});

describe('saveCityRequest (a hometown not in the app yet)', () => {
  beforeEach(() => {
    writes.length = 0;
    fb.db = {};
  });

  it('overwrites city_requests/{uid} with the request and a server time', async () => {
    await saveCityRequest('u1', { cityKey: 'austin-us', cityLabel: 'Austin, Texas', country: 'United States' });
    expect(writes).toEqual([{ path: 'city_requests/u1', data: { uid: 'u1', cityKey: 'austin-us', cityLabel: 'Austin, Texas', country: 'United States', createdAt: 'SERVER_TIME' }, opts: undefined }]);
  });

  it('leaves country out when there is none', async () => {
    await saveCityRequest('u1', { cityKey: 'austin', cityLabel: ' Austin ' });
    await saveCityRequest('u1', { cityKey: 'austin', cityLabel: 'Austin', country: '' });
    expect(writes.map((w) => w.data)).toEqual([
      { uid: 'u1', cityKey: 'austin', cityLabel: 'Austin', createdAt: 'SERVER_TIME' },
      { uid: 'u1', cityKey: 'austin', cityLabel: 'Austin', createdAt: 'SERVER_TIME' },
    ]);
  });

  it('rejects what the rules would refuse, and writes nothing', async () => {
    const ok = { cityKey: 'austin-us', cityLabel: 'Austin' };
    const bad = [
      { ...ok, cityKey: '' },
      { ...ok, cityKey: 'Austin-US' },
      { ...ok, cityKey: 'a'.repeat(61) },
      { ...ok, cityKey: 'austin us' },
      { ...ok, cityKey: null },
      { ...ok, cityLabel: '' },
      { ...ok, cityLabel: '   ' },
      { ...ok, cityLabel: 'x'.repeat(81) },
      { ...ok, cityLabel: '<b>Austin</b>' },
      { ...ok, cityLabel: 42 },
      { ...ok, country: 'x'.repeat(61) },
      { ...ok, country: '<script>' },
      { ...ok, country: 7 },
    ];
    for (const r of bad) await expect(saveCityRequest('u1', r), JSON.stringify(r)).rejects.toThrow();
    await expect(saveCityRequest('u1')).rejects.toThrow();
    expect(writes).toHaveLength(0);
    await saveCityRequest('u1', { ...ok, cityLabel: 'I <3 Austin', cityKey: 'a'.repeat(60) });
    expect(writes).toHaveLength(1);
  });

  it('rejects without a signed-in uid or without Firebase, and writes nothing', async () => {
    const r = { cityKey: 'austin-us', cityLabel: 'Austin' };
    await expect(saveCityRequest('', r)).rejects.toThrow();
    await expect(saveCityRequest(null, r)).rejects.toThrow();
    fb.db = null;
    await expect(saveCityRequest('u1', r)).rejects.toThrow();
    expect(writes).toHaveLength(0);
  });
});
