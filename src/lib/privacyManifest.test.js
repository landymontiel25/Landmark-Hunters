import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// The iPhone app's Info.plist and privacy manifest (docs/privacy-labels.md):
// no "Always" location string, the export-compliance key set, every purpose
// string filled in, and the collected data types the Privacy Policy names.
const read = (rel) => readFileSync(fileURLToPath(new URL(`../../ios/App/App/${rel}`, import.meta.url)), 'utf8');
const info = read('Info.plist');
const manifest = read('PrivacyInfo.xcprivacy');

// The <string> value right after <key>name</key> (top-level keys only need this).
const stringFor = (xml, key) => {
  const m = new RegExp(`<key>${key}</key>\\s*<string>([\\s\\S]*?)</string>`).exec(xml);
  return m ? m[1] : null;
};
const boolFor = (xml, key) => {
  const m = new RegExp(`<key>${key}</key>\\s*<(true|false)\\s*/>`).exec(xml);
  return m ? m[1] === 'true' : null;
};

describe('Info.plist', () => {
  it('asks only for While Using location (no Always string)', () => {
    expect(info).not.toContain('NSLocationAlwaysAndWhenInUseUsageDescription');
    expect(info).not.toContain('NSLocationAlwaysUsageDescription');
    expect(stringFor(info, 'NSLocationWhenInUseUsageDescription')).toBeTruthy();
  });

  it("doesn't claim the check-in radius it no longer enforces", () => {
    expect(stringFor(info, 'NSLocationWhenInUseUsageDescription')).not.toMatch(/confirm you're at a landmark/i);
  });

  it('declares standard encryption only', () => {
    expect(boolFor(info, 'ITSAppUsesNonExemptEncryption')).toBe(false);
  });

  it('fills in every purpose string', () => {
    const keys = [...info.matchAll(/<key>(NS[A-Za-z]+UsageDescription)<\/key>/g)].map((m) => m[1]);
    expect(keys).toEqual(expect.arrayContaining(['NSLocationWhenInUseUsageDescription', 'NSCameraUsageDescription', 'NSPhotoLibraryUsageDescription', 'NSPhotoLibraryAddUsageDescription']));
    for (const k of keys) expect(stringFor(info, k)?.trim().length, k).toBeGreaterThan(20);
  });
});

describe('PrivacyInfo.xcprivacy', () => {
  const types = [...manifest.matchAll(/<key>NSPrivacyCollectedDataType<\/key>\s*<string>([^<]+)<\/string>/g)].map((m) => m[1]);

  it('declares every data type the Privacy Policy says we collect', () => {
    for (const t of ['EmailAddress', 'PhoneNumber', 'Name', 'PhysicalAddress', 'PreciseLocation', 'PhotosorVideos', 'OtherUserContent', 'UserID', 'DeviceID', 'ProductInteraction', 'OtherDataTypes']) {
      expect(types).toContain(`NSPrivacyCollectedDataType${t}`);
    }
  });

  it('lists each type once, none used for tracking', () => {
    expect(new Set(types).size).toBe(types.length);
    expect(boolFor(manifest, 'NSPrivacyTracking')).toBe(false);
    expect(manifest).not.toMatch(/<key>NSPrivacyCollectedDataTypeTracking<\/key>\s*<true\s*\/>/);
  });
});
