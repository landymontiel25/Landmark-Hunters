import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

// The app's version and build, read from the real build, never typed by hand.
// On the iPhone app they come from the installed bundle (App.getInfo():
// CFBundleShortVersionString and CFBundleVersion, which nightly TestFlight
// stamps with a timestamp). On the web they are baked in at build time by
// vite.config.js `define`: package.json's version and the short commit.

/* global __APP_VERSION__, __APP_BUILD__, __APP_BUILD_DATE__ */
export const WEB_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
export const WEB_BUILD = typeof __APP_BUILD__ === 'string' ? __APP_BUILD__ : 'dev';
export const WEB_BUILD_DATE = typeof __APP_BUILD_DATE__ === 'string' ? __APP_BUILD_DATE__ : null;

// What shows before the async read lands: the web values, which are always
// there and never wrong for the web.
export function webAppVersion() {
  return { platform: 'web', version: WEB_VERSION, build: WEB_BUILD, buildDate: WEB_BUILD_DATE };
}

// What to show on first paint: the web values on the web (known at once),
// null in the app until the bundle read lands.
export function initialAppVersion() {
  return Capacitor.isNativePlatform() ? null : webAppVersion();
}

// "Version 1.0 (202612150300)" in the app, "Web 1.0.0 (abc1234)" on the web.
export function formatAppVersion({ platform, version, build }) {
  const label = platform === 'native' ? 'Version' : 'Web';
  return build ? `${label} ${version} (${build})` : `${label} ${version}`;
}

// "1.0 (202612150300)": the version and build alone, for the support email.
export function versionWithBuild(v) {
  if (!v) return '';
  return v.build ? `${v.version} (${v.build})` : v.version;
}

// Resolves to { platform, version, build, buildDate }. Never throws: if the
// native read fails it falls back to the web values.
export async function getAppVersion() {
  if (!Capacitor.isNativePlatform()) return webAppVersion();
  try {
    const info = await App.getInfo();
    if (!info?.version) return webAppVersion();
    return { platform: 'native', version: String(info.version), build: info.build ? String(info.build) : '', buildDate: null };
  } catch {
    return webAppVersion();
  }
}
