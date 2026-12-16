import { describe, it, expect } from 'vitest';
import { checkNativeApiBase, isNativeBuild } from './nativeApiBase.mjs';

const native = { npm_lifecycle_event: 'ios:sync' };
const run = (over) => () => checkNativeApiBase({ command: 'build', mode: 'production', env: native, viteEnv: {}, ...over });

// 2026-12-15: the nightly TestFlight build took VITE_API_BASE_URL from a
// masked secret, so nobody could check it, and an empty one only logged.
describe('native build API origin', () => {
  it('fails a production native build with no VITE_API_BASE_URL', () => {
    expect(run()).toThrow(/VITE_API_BASE_URL is empty/);
    expect(run({ viteEnv: { VITE_API_BASE_URL: '   ' } })).toThrow(/empty/);
  });

  it('fails one that is not an https origin', () => {
    expect(run({ viteEnv: { VITE_API_BASE_URL: 'capacitor://localhost' } })).toThrow(/https/);
  });

  it('passes with the public origin', () => {
    expect(run({ viteEnv: { VITE_API_BASE_URL: 'https://landmarkhunters.com' } })).not.toThrow();
  });

  it('leaves the web build, dev server and tests alone', () => {
    expect(run({ env: { npm_lifecycle_event: 'build' } })).not.toThrow();
    expect(run({ command: 'serve' })).not.toThrow();
    expect(run({ mode: 'test' })).not.toThrow();
  });

  it('knows a native build by its npm script or CAPACITOR_BUILD=1', () => {
    expect(isNativeBuild({ npm_lifecycle_event: 'ios:sync' })).toBe(true);
    expect(isNativeBuild({ CAPACITOR_BUILD: '1' })).toBe(true);
    expect(isNativeBuild({ npm_lifecycle_event: 'build' })).toBe(false);
  });

  it('the nightly TestFlight workflow sets the public origin in plain text, not from a secret', async () => {
    const { readFileSync } = await import('node:fs');
    const yml = readFileSync(new URL('../.github/workflows/nightly-testflight.yml', import.meta.url), 'utf8');
    expect(yml).toMatch(/VITE_API_BASE_URL: https:\/\/landmarkhunters\.com\s*$/m);
    expect(yml).not.toMatch(/VITE_API_BASE_URL: \$\{\{\s*secrets/);
  });
});
