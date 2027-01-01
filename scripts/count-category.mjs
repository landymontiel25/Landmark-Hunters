// How many places each app region shows under one category chip, after the
// catalog's load-time normalization (src/data/regions.js normalizeLandmark:
// shops, markets, zoos and theaters leave Nightlife; restaurants that are
// also bars join it). Counts hand-written landmarks and the shipped place
// packs (public/places) together, the way the app sees them once every pack
// has loaded.
//   node scripts/count-category.mjs [category]
//   (default local-life, the Nightlife chip)
// A place counts when the category is any of its categories (the Landmarks
// list and the Map's category bar both match on any category).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// regionsList: [{ id, landmarks }]. Returns [{ region, primary, any }] in
// list order: `primary` places have the category first, `any` anywhere.
export function countCategory(regionsList, category = 'local-life') {
  return regionsList.map((r) => {
    const cats = r.landmarks.map((l) => l.categories || []);
    return {
      region: r.id,
      primary: cats.filter((c) => c[0] === category).length,
      any: cats.filter((c) => c.includes(category)).length,
    };
  });
}

// The catalog with every pack registered, as the app has it after loading.
export async function loadCatalogWithPacks(root = process.cwd()) {
  const { REGIONS, registerPlaces } = await import('../src/data/regions.js');
  const { PLACE_PACKS } = await import('../src/data/placePacks.manifest.js');
  for (const p of PLACE_PACKS) registerPlaces(JSON.parse(fs.readFileSync(path.join(root, 'public', p.file), 'utf8')));
  return REGIONS;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const category = process.argv[2] || 'local-life';
  const rows = countCategory(await loadCatalogWithPacks(), category);
  console.log(`region\t${category} (first)\t${category} (any)`);
  for (const r of rows) console.log(`${r.region}\t${r.primary}\t${r.any}`);
}
