// Applies find-fallback-photos.mjs results: sets `fallbackImage` (a nearby
// Commons photo of the surroundings) on landmarks that still have no photo of
// their own, and stores its credit.
//   node scripts/apply-fallback-photos.mjs <out.json> [--only-missing]
// Core landmarks: `fallbackImage: '<url>',` goes right after the landmark's
// `images: [...]` line in src/data/landmarks.<file>.js (after the id line
// when there is none), and the credit into src/data/imageCredits.js.
// Pack places: place.fallbackImage and place.imageCredits[url] in
// public/places/<region>/*.json (minified, no trailing newline).
// A landmark that has gained a real photo since the lookup ran is skipped.
// --only-missing: also skip landmarks that already have a fallbackImage
// (by default an existing one is replaced).
import fs from 'node:fs';
import path from 'node:path';
import { licenseOk, licenseProblem, authorUnclear } from '../src/lib/commonsMatch.js';
import { ALL_LANDMARKS } from '../src/data/regions.js';

const args = process.argv.slice(2);
const onlyMissing = args.includes('--only-missing');
const resultFile = args.find((a) => !a.startsWith('--'));
if (!resultFile) throw new Error('usage: apply-fallback-photos.mjs <out.json> [--only-missing]');

const DATA = path.resolve('src/data');
const results = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
const have = new Map(ALL_LANDMARKS.map((l) => [`${l.regionId || l.region}/${l.id}`, l]));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const credit = (r) => ({ author: String(r.author || '').slice(0, 200), license: r.license, licenseUrl: r.licenseUrl || '', pageUrl: r.pageUrl || '' });

const rejected = [];
const skipped = { hasPhoto: 0, hasFallback: 0 };
const core = [];
const pack = [];
for (const r of results) {
  if (r.status !== 'found') continue;
  const key = `${r.region}/${r.id}`;
  const why = (m) => rejected.push(`${key}: ${m}`);
  if (!/^https:\/\/commons\.wikimedia\.org\/wiki\/Special:FilePath\/[^\s"'\\]+$/.test(r.imageUrl || '')) { why('bad imageUrl'); continue; }
  if (!/\.(jpe?g|png)(\?|$)/i.test(r.imageUrl)) { why('not jpg/png'); continue; }
  if (!licenseOk(r.license)) { why(`license ${r.license || '(none)'}: ${licenseProblem(r.license)}`); continue; }
  if (!/^(public domain|cc0|pd)/i.test(String(r.license).trim()) && authorUnclear(r.author)) { why('license needs an author'); continue; }
  if (String(r.source || '').startsWith('core:')) core.push(r);
  else if (String(r.source || '').startsWith('pack:')) pack.push(r);
  else why(`unknown source ${r.source}`);
}

// Core landmark files: minimal text edits.
const credits = {};
let coreApplied = 0;
const byFile = new Map();
for (const r of core) {
  const f = path.join(DATA, r.source.slice('core:'.length));
  if (!byFile.has(f)) byFile.set(f, []);
  byFile.get(f).push(r);
}
for (const [f, list] of byFile) {
  if (!fs.existsSync(f)) { for (const r of list) rejected.push(`${r.region}/${r.id}: ${path.basename(f)} not found`); continue; }
  let src = fs.readFileSync(f, 'utf8');
  let dirty = false;
  for (const r of list) {
    const key = `${r.region}/${r.id}`;
    if (have.get(key)?.images?.length) { skipped.hasPhoto++; continue; }
    // An id line may end in a comment: id: 'wolfsonian-fiu', // rank 21
    const m = new RegExp(`^(\\s*)id: ['"]${esc(r.id)}['"],[^\\n]*\\n`, 'm').exec(src);
    if (!m) { rejected.push(`${key}: id line not found in ${path.basename(f)}`); continue; }
    const start = m.index + m[0].length;
    const end = src.slice(start).search(/\n {2}\}/);
    const block = src.slice(start, end < 0 ? undefined : start + end);
    const img = /^\s*images: \[([^\]]*)\],[^\n]*\n/m.exec(block);
    if (img && img[1].trim()) { skipped.hasPhoto++; continue; }
    const lit = `fallbackImage: '${r.imageUrl}',`;
    const old = /^(\s*)fallbackImage: [^\n]*\n/m.exec(block);
    let next;
    if (old) {
      if (onlyMissing) { skipped.hasFallback++; continue; }
      next = block.slice(0, old.index) + `${old[1]}${lit}\n` + block.slice(old.index + old[0].length);
    } else if (img) {
      const at = img.index + img[0].length;
      next = block.slice(0, at) + `${m[1]}${lit}\n` + block.slice(at);
    } else {
      next = `${m[1]}${lit}\n` + block;
    }
    src = src.slice(0, start) + next + src.slice(start + block.length);
    credits[r.imageUrl] = credit(r);
    dirty = true;
    coreApplied++;
  }
  if (dirty) fs.writeFileSync(f, src);
}

// Credits file: merge with what is there (same format apply-commons-photos.mjs writes).
if (Object.keys(credits).length) {
  const credFile = path.join(DATA, 'imageCredits.js');
  let existing = {};
  if (fs.existsSync(credFile)) existing = (await import(`${credFile}?t=${Date.now()}`)).IMAGE_CREDITS || {};
  Object.assign(existing, credits);
  const body = Object.entries(existing).sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n');
  fs.writeFileSync(credFile, `// Author and license for stored Wikimedia Commons photos (keyed by image URL).\n// Written by scripts/apply-commons-photos.mjs; shown under the photo by LandmarkPostcard.\nexport const IMAGE_CREDITS = {\n${body}\n};\n`);
}

// Pack files: the place is looked up by id, first in the file the lookup saw,
// then anywhere in its region (pack file names change when packs are rehashed).
const fileCache = new Map();
const loadFile = (p) => {
  if (!fileCache.has(p)) fileCache.set(p, { data: JSON.parse(fs.readFileSync(p, 'utf8')), dirty: false });
  return fileCache.get(p);
};
const placesOf = (data) => (Array.isArray(data) ? data : data.places || []);
function findPlace(r) {
  const first = r.source.slice('pack:'.length);
  const dir = path.join('public/places', r.region);
  const files = [first, ...(fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith('.json')).map((n) => path.join(dir, n)) : [])];
  for (const p of files) {
    if (!fs.existsSync(p)) continue;
    const entry = loadFile(p);
    const place = placesOf(entry.data).find((x) => x.id === r.id);
    if (place) return { entry, place };
  }
  return null;
}
let packApplied = 0;
for (const r of pack) {
  const key = `${r.region}/${r.id}`;
  const hit = findPlace(r);
  if (!hit) { rejected.push(`${key}: not found in public/places/${r.region}`); continue; }
  const { entry, place } = hit;
  if (place.images?.length) { skipped.hasPhoto++; continue; }
  if (place.fallbackImage && onlyMissing) { skipped.hasFallback++; continue; }
  place.fallbackImage = r.imageUrl;
  place.imageCredits = { ...(place.imageCredits || {}), [r.imageUrl]: credit(r) };
  entry.dirty = true;
  packApplied++;
}
// Pack files are minified single-line JSON, no trailing newline (as
// apply-pack-photos.mjs writes them).
for (const [p, entry] of fileCache) if (entry.dirty) fs.writeFileSync(p, JSON.stringify(entry.data));

console.log(JSON.stringify({ found: results.filter((r) => r.status === 'found').length, coreApplied, packApplied, skipped, rejectedCount: rejected.length, rejected: rejected.slice(0, 50) }, null, 1));
