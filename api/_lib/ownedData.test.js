// Guard (owner, 2026-12-31): every collection the app has is either an
// account's (wiped on delete and in "Export my data": the lists in
// ownedData.js) or listed in NOT_OWNED with the reason it isn't. A new
// collection in firestore.rules, or one the server writes with no rule,
// fails here until someone decides which it is.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BY_ID, BY_FIELD, BY_ID_PREFIX, EXPORT_SKIP, STEP_BY_STEP, NOT_OWNED, PHOTO_FOLDERS, UID_FOLDERS } from './ownedData.js';
import { FLAT_SUBCOLLECTIONS } from './accountExport.js';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

// Every `match` path in a rules file, nesting resolved: 'users/{uid}/private/{docId}'.
function rulesPaths(src) {
  const out = [];
  const stack = [];
  let depth = 0;
  for (const raw of src.split('\n')) {
    const line = raw.replace(/\/\/.*$/, '');
    const m = /^\s*match\s+(\S+)\s*\{/.exec(line);
    let rest = line;
    if (m) {
      const parent = stack.length ? stack[stack.length - 1].path : '';
      stack.push({ path: `${parent}${m[1]}`, depth });
      out.push(`${parent}${m[1]}`);
      depth++;
      rest = line.slice(m.index + m[0].length);
    }
    for (const ch of rest) {
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (stack.length && stack[stack.length - 1].depth === depth) stack.pop();
      }
    }
  }
  const prefix = /^\/databases\/\{database\}\/documents\/|^\/b\/\{bucket\}\/o\//;
  // A collection group match ({path=**}/private_places/...) adds no
  // collection: it reads ones matched elsewhere.
  return out.filter((p) => prefix.test(p)).map((p) => p.replace(prefix, '')).filter((p) => !p.includes('=**}'));
}

const firestorePaths = rulesPaths(read('firestore.rules'));
const topLevel = (paths) => [...new Set(paths.map((p) => p.split('/')[0]))];
// Subcollection names (any segment after the first collection).
const subNames = new Set(firestorePaths.flatMap((p) => p.split('/').filter((_, i) => i >= 2 && i % 2 === 0)));

// Collections the server reaches with no rule (firestore.rules denies
// every client): `.collection('x')` and `X_COLLECTION = 'x'` in api/ and
// src/, minus subcollections.
function serverCollections() {
  const names = new Set();
  const walk = (dir) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) {
        if (f !== 'node_modules') walk(p);
      } else if (/\.(js|jsx|mjs)$/.test(f) && !/\.test\.|testutil/.test(f)) {
        const src = readFileSync(p, 'utf8');
        for (const m of src.matchAll(/\.collection\('([a-z_]+)'\)/g)) names.add(m[1]);
        for (const m of src.matchAll(/_COLLECTION = '([a-z_]+)'/g)) names.add(m[1]);
      }
    }
  };
  walk(new URL('api', root).pathname);
  walk(new URL('src', root).pathname);
  // city_guide_text/{id}/chunks is matched by city_guide_text/{rest=**}.
  return [...names].filter((n) => !subNames.has(n) && n !== 'chunks');
}

const owned = new Set([...BY_ID, ...BY_FIELD.map(([c]) => c), ...BY_ID_PREFIX, ...STEP_BY_STEP]);

describe("every collection is an account's or says why not", () => {
  it('reads the rules (sanity: known collections and nesting are found)', () => {
    expect(topLevel(firestorePaths)).toEqual(expect.arrayContaining(['users', 'checkins', 'group_trips', 'landmark_quiz_scores']));
    expect(firestorePaths).toContain('group_trips/{tripId}/live_locations/{uid}');
    expect(firestorePaths).toContain('streaks/{pairId}/days/{dayId}/entries/{uid}');
  });

  it('each collection in firestore.rules is in an owned list or in NOT_OWNED', () => {
    const missing = topLevel(firestorePaths).filter((c) => !owned.has(c) && !NOT_OWNED[c]);
    expect(missing, 'add each to ownedData.js (wipe + export) or to NOT_OWNED with a reason').toEqual([]);
  });

  it('each collection the server writes with no rule is in an owned list or in NOT_OWNED', () => {
    const missing = serverCollections().filter((c) => !owned.has(c) && !NOT_OWNED[c]);
    expect(missing, 'add each to ownedData.js (wipe + export) or to NOT_OWNED with a reason').toEqual([]);
  });

  it('nothing is both owned and not owned, and every reason says something', () => {
    for (const c of Object.keys(NOT_OWNED)) expect(owned.has(c), c).toBe(false);
    for (const why of [...Object.values(NOT_OWNED), ...Object.values(EXPORT_SKIP)]) expect(why.length).toBeGreaterThan(10);
  });

  it('a big profile subcollection the export reads flat has nothing under it in the rules', () => {
    for (const name of FLAT_SUBCOLLECTIONS) {
      expect(firestorePaths.some((p) => p.startsWith(`users/{uid}/${name}/`)), name).toBe(true);
      expect(firestorePaths.filter((p) => p.startsWith(`users/{uid}/${name}/`) && p.split('/').length > 4), name).toEqual([]);
    }
  });

  it("each Storage folder in storage.rules is wiped, or is the app's", () => {
    const APP_FOLDERS = { guides: "a published city guide, the app's (ownedData.js UID_FOLDERS)" };
    // tip_photos/{uid}/ is removed by the tips step (post-tip.js deleteMine);
    // avatars/{uid}.jpg by name (accountWipe.js).
    const wiped = new Set([...PHOTO_FOLDERS, ...UID_FOLDERS, 'tip_photos', 'avatars']);
    const folders = topLevel(rulesPaths(read('storage.rules')));
    expect(folders.length).toBeGreaterThan(5);
    expect(folders.filter((f) => !wiped.has(f) && !APP_FOLDERS[f])).toEqual([]);
  });
});
