#!/usr/bin/env node
// Writes the published guides' title fixes (src/data/cityGuides.js
// GUIDE_TITLE_FIXES, owner, 2026-12-31) to their city_guides docs, so the
// stored title and download name match what the app already shows.
//
//   node scripts/guides-fixup.mjs           (dry run: prints the diff, writes nothing)
//   node scripts/guides-fixup.mjs --apply   (writes it)
//
// Today that is one doc: city_guides/g_e5f8172561bd0ed67d3d4139, "Most
// Photographed" -> "Most Photographed Landmarks" (and its fileName). Only
// title, fileName and updatedAt change; the PDF, its URL and its text stay.
// A doc that is missing, or already has the fixed values, is skipped.
//
// Credentials: FIREBASE_SERVICE_ACCOUNT (the service account JSON, as the
// API functions use) or GOOGLE_APPLICATION_CREDENTIALS. With
// FIRESTORE_EMULATOR_HOST set it talks to the emulator instead. The project
// is printed first.
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GUIDE_TITLE_FIXES } from '../src/data/cityGuides.js';

// The fields to change on one doc ({} when none): { field: [from, to] }.
export function fixupDiff(doc, fix) {
  const out = {};
  for (const [k, v] of Object.entries(fix || {})) if (doc?.[k] !== v) out[k] = [doc?.[k], v];
  return out;
}

async function adminFirestore() {
  const { initializeApp, cert, applicationDefault } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  const sa = process.env.FIREBASE_SERVICE_ACCOUNT;
  const app = sa
    ? initializeApp({ credential: cert(JSON.parse(sa)) })
    : initializeApp(process.env.FIRESTORE_EMULATOR_HOST ? { projectId: process.env.GCLOUD_PROJECT || 'demo-lh' } : { credential: applicationDefault() });
  const projectId = app.options.projectId || (sa ? JSON.parse(sa).project_id : process.env.GCLOUD_PROJECT || '(from GOOGLE_APPLICATION_CREDENTIALS)');
  return { db: getFirestore(app), FieldValue, projectId };
}

async function main(argv) {
  const apply = argv.includes('--apply');
  const { db, FieldValue, projectId } = await adminFirestore();
  console.log(`${apply ? 'Applying to' : 'Dry run against'} ${process.env.FIRESTORE_EMULATOR_HOST ? `the emulator (${process.env.FIRESTORE_EMULATOR_HOST})` : `project ${projectId}`}.`);
  let changes = 0;
  for (const [guideId, fix] of Object.entries(GUIDE_TITLE_FIXES)) {
    const ref = db.collection('city_guides').doc(guideId);
    const snap = await ref.get();
    if (!snap.exists) {
      console.log(`city_guides/${guideId}: not found, skipped.`);
      continue;
    }
    const diff = fixupDiff(snap.data(), fix);
    if (!Object.keys(diff).length) {
      console.log(`city_guides/${guideId}: already fixed.`);
      continue;
    }
    for (const [k, [from, to]] of Object.entries(diff)) console.log(`city_guides/${guideId}.${k}: ${JSON.stringify(from)} -> ${JSON.stringify(to)}`);
    changes++;
    if (apply) await ref.update({ ...Object.fromEntries(Object.entries(diff).map(([k, [, to]]) => [k, to])), updatedAt: FieldValue.serverTimestamp() });
  }
  console.log(apply ? `Done: ${changes} doc(s) updated.` : `Dry run: ${changes} doc(s) would change. Run again with --apply to write.`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  });
}
