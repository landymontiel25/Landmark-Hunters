import { describe, it, expect, vi, afterEach } from 'vitest';

let native = false;
const getInfo = vi.fn();
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native } }));
vi.mock('@capacitor/app', () => ({ App: { getInfo: () => getInfo() } }));

afterEach(() => {
  native = false;
  getInfo.mockReset();
});

describe('build-time version globals (vite.config.js define, shared with vitest)', () => {
  it('are defined as strings', async () => {
    const pkg = (await import('../../package.json')).default;
    expect(typeof __APP_VERSION__).toBe('string');
    expect(__APP_VERSION__).toBe(pkg.version);
    expect(typeof __APP_BUILD__).toBe('string');
    expect(__APP_BUILD__.length).toBeGreaterThan(0);
    expect(Number.isNaN(Date.parse(__APP_BUILD_DATE__))).toBe(false);
  });
});

describe('getAppVersion', () => {
  it('reads the installed bundle in the app', async () => {
    native = true;
    getInfo.mockResolvedValueOnce({ name: 'Landmark Hunters', id: 'x', version: '1.0', build: '202612150300' });
    const { getAppVersion, formatAppVersion } = await import('./appVersion');
    const v = await getAppVersion();
    expect(v).toEqual({ platform: 'native', version: '1.0', build: '202612150300', buildDate: null });
    expect(formatAppVersion(v)).toBe('Version 1.0 (202612150300)');
  });

  it('uses the build-time values on the web, without asking the plugin', async () => {
    const { getAppVersion, formatAppVersion } = await import('./appVersion');
    const v = await getAppVersion();
    expect(v).toEqual({ platform: 'web', version: __APP_VERSION__, build: __APP_BUILD__, buildDate: __APP_BUILD_DATE__ });
    expect(formatAppVersion(v)).toBe(`Web ${__APP_VERSION__} (${__APP_BUILD__})`);
    expect(getInfo).not.toHaveBeenCalled();
  });

  it('falls back to the web values if the bundle read fails', async () => {
    native = true;
    getInfo.mockRejectedValueOnce(new Error('not implemented'));
    const { getAppVersion } = await import('./appVersion');
    await expect(getAppVersion()).resolves.toMatchObject({ platform: 'web', version: __APP_VERSION__ });
  });

  it('falls back to the web values if the bundle has no version', async () => {
    native = true;
    getInfo.mockResolvedValueOnce({});
    const { getAppVersion } = await import('./appVersion');
    await expect(getAppVersion()).resolves.toMatchObject({ platform: 'web' });
  });
});

describe('initialAppVersion', () => {
  it('is the web values on the web and empty in the app until the read lands', async () => {
    const { initialAppVersion } = await import('./appVersion');
    expect(initialAppVersion()).toMatchObject({ platform: 'web' });
    native = true;
    expect(initialAppVersion()).toBeNull();
  });
});

describe('versionWithBuild', () => {
  it('is the version and build alone, for the support email', async () => {
    const { versionWithBuild } = await import('./appVersion');
    expect(versionWithBuild({ platform: 'native', version: '1.0', build: '202612150300' })).toBe('1.0 (202612150300)');
    expect(versionWithBuild({ platform: 'native', version: '1.0', build: '' })).toBe('1.0');
    expect(versionWithBuild(null)).toBe('');
  });
});

describe('formatAppVersion', () => {
  it('leaves off an empty build', async () => {
    const { formatAppVersion } = await import('./appVersion');
    expect(formatAppVersion({ platform: 'native', version: '1.0', build: '' })).toBe('Version 1.0');
  });
});
