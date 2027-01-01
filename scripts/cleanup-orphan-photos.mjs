// Finds (and with --apply, deletes) photo files in Storage that no Firestore
// doc points at any more: a check-in, rating, tip or landmark photo whose
// doc was deleted, or an upload that was never attached (D6, 2026-12-31).
// The rules (api/_lib/orphanPhotos.js) are conservative: a file is kept if
// its path appears in any string of any doc in any top-level collection,
// and files younger than --min-age-days (default 7) are never touched.
//
// A DRY RUN unless --apply: it only prints what it would delete. Not a
// cron on purpose: a wrong delete can't be undone, so a person reads the
// dry run first. It reads every doc in every top-level collection once
// (one Firestore read each) and lists every file in the four folders.
//
// Usage (needs the Admin service account; never paste its value anywhere):
//   FIREBASE_SERVICE_ACCOUNT="$(cat key.json)" VITE_FIREBASE_STORAGE_BUCKET=<bucket> \
//     node scripts/cleanup-orphan-photos.mjs [--apply] [--min-age-days=7] [--limit=500]
import { adminDb, adminBucket } from '../api/_lib/firebaseAdmin.js';
import { ORPHAN_FOLDERS, DEFAULT_MIN_AGE_DAYS, collectPaths, findOrphans } from '../api/_lib/orphanPhotos.js';

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const apply = process.argv.includes('--apply');
const minAgeDays = Number(arg('min-age-days') ?? DEFAULT_MIN_AGE_DAYS);
const limit = Number(arg('limit') ?? 500);
if (!Number.isFinite(minAgeDays) || minAgeDays < 1) throw new Error('--min-age-days must be 1 or more.');
if (!Number.isFinite(limit) || limit < 1) throw new Error('--limit must be 1 or more.');

const db = adminDb();
const bucket = await adminBucket();
if (!bucket) throw new Error('VITE_FIREBASE_STORAGE_BUCKET is not set.');

// Every path any doc mentions, page by page so a big collection never sits
// in memory whole.
const referenced = new Set();
for (const col of await db.listCollections()) {
  let last = null;
  for (;;) {
    let q = col.orderBy('__name__').limit(500);
    if (last) q = q.startAfter(last);
    const snap = await q.get();
    for (const d of snap.docs) collectPaths(d.data(), referenced);
    if (snap.size < 500) break;
    last = snap.docs[snap.docs.length - 1];
  }
}

const files = [];
for (const folder of ORPHAN_FOLDERS) {
  const [list] = await bucket.getFiles({ prefix: `${folder}/` });
  for (const f of list) files.push({ path: f.name, createdMs: Date.parse(f.metadata?.timeCreated), size: Number(f.metadata?.size) || 0, file: f });
}

const orphans = findOrphans({ files, referenced, minAgeMs: minAgeDays * 24 * 60 * 60 * 1000 }).slice(0, limit);
const mb = (orphans.reduce((n, f) => n + f.size, 0) / 1024 / 1024).toFixed(1);
console.log(`${files.length} files scanned, ${referenced.size} paths referenced, ${orphans.length} orphans older than ${minAgeDays} days (${mb} MB)${orphans.length === limit ? `, first ${limit} only` : ''}.`);
for (const f of orphans) console.log(`  ${apply ? 'delete' : 'would delete'} ${f.path} (${new Date(f.createdMs).toISOString().slice(0, 10)})`);
if (!apply) {
  console.log('Dry run: nothing deleted. Add --apply to delete these.');
  process.exit(0);
}
let failed = 0;
for (const f of orphans) {
  await f.file.delete().catch((e) => {
    failed++;
    console.error(`  could not delete ${f.path}: ${e?.message || e}`);
  });
}
console.log(`Deleted ${orphans.length - failed} of ${orphans.length}.`);
process.exit(failed ? 1 : 0);
