#!/usr/bin/env node
// Takes temporary, dated content out of the published guides (owner,
// 2026-12-31): a guide carries only what stays true. docs/guides.md
// "Temporary content audit" has the list and why each item is temporary.
//
//   node scripts/guides-scrub-temporary.mjs            dry run: reads, prints the diff, writes nothing
//   node scripts/guides-scrub-temporary.mjs --apply    writes it
//
// For each guide in SCRUBS it
//   (a) rewrites its Mapr text (city_guide_text/{id}/chunks/{n}) without the
//       temporary lines, so Mapr never repeats them as current, and
//   (b) when a guide's page is wholly temporary (the Winter Edition's
//       Holiday-Week Calendar, if nothing evergreen shares its page; the
//       static copy has "Pick Your Day" under it, and then only the text
//       loses the calendar), writes a new PDF without it to the same
//       Storage path (guides/{cityId}/{id}.pdf, the same download token, so
//       the stored url keeps working), after copying the old file to
//       guides_backup/{id}-{timestamp}.pdf, and updates pageCount, sizeBytes,
//       sha256 and updatedAt on city_guides/{id}.
// Before --apply overwrites any text, the old chunks are saved twice: a JSON
// file in ~/.landmark-hunters/guides-text-backup/ (GUIDES_BACKUP_DIR to
// change it; outside the repo) and guides_text_backup/{id}-{stamp} with its
// chunks/{n} in Firestore (no client rule, so server only).
// Temporary lines on pages that are otherwise evergreen stay in the PDF
// (no fake redaction); they are listed in docs/guides.md for the owner to
// re-export.
//
// Credentials: FIREBASE_SERVICE_ACCOUNT (the service account JSON, as the API
// functions use) or GOOGLE_APPLICATION_CREDENTIALS, and
// VITE_FIREBASE_STORAGE_BUCKET. The project is printed first. Nothing here
// runs in tests: the text and PDF steps are pure and tested with fixtures
// (scripts/guides-scrub-temporary.test.js).
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// A sentence that holds `core` (a RegExp source), within one page.
const sentenceWith = (core) => ({ sentence: new RegExp(core, 'i') });

export const SCRUBS = {
  g_a37fd43d3b2fb43a6862bef8: {
    title: 'Park City Winter Edition',
    pages: [
      {
        page: 17,
        why: "Holiday-Week Calendar: one week's dated rows (Dec 24 to about Jan 3-4); its annual rows stay, undated",
        is: /Holiday[-\s]?Week Calendar|H O L I D A Y - W E E K/i,
        // The static copy of this guide has "Pick Your Day" (evergreen) on
        // the same page. If the published one does too, only the calendar
        // comes out of the text, and the PDF page stays for a re-export.
        evergreen: /Pick Your Day|P I C K Y O U R D A Y/i,
        from: /^.*(?:H O L I D A Y - W E E K|HOLIDAY-WEEK CALENDAR|Holiday-Week Calendar).*$/m,
        to: /^.*(?:P I C K Y O U R D A Y|PICK YOUR DAY|Pick Your Day).*$/m,
        // What the calendar says now, as in the redacted static PDF.
        replaceWith: [
          'L A N D M A R K H U N T E R S · P A R K C I T Y · H O L I D A Y - W E E K C A L E N D A R',
          'Holiday-Week Calendar',
          "The week between Christmas and New Year's is the busiest of the winter. Check each event on the day.",
          'When What Where',
          'Christmas Eve Christmas Eve Torchlight Parade - skiers carry lights down the slope at sunset Canyons Village',
          'Christmas Day Park City Museum is closed Main Street',
          "New Year's Eve New Year's Eve parties and fireworks - check the resort calendar for times Canyons Village and around town",
          'Some evenings Silver Sky Nights: live music, hot chocolate and fireworks Canyons Village Forum',
        ].join('\n'),
      },
    ],
    edits: [
      { ...sentenceWith(String.raw`parade[^.!?]*\bsunset on\s+December\s+30\b`), why: 'a one-off event date (Dec 30 torchlight parade)' },
      {
        find: /^[^\n]*The Snowglobe Stroll\.[^\n]*\buntil early January\.[^\n]*\n(?:(?:💡|Tip:)[^\n]*(?:\n|$))?/gm,
        replace: '',
        why: 'a one-off event window (Snowglobe Stroll until early January)',
      },
      {
        find: /\b(?:from|for)\s+Dec(?:ember)?\.?\s+26\s*(?:to|-|–)\s*Jan(?:uary)?\.?\s+2\b/gi,
        // The same words as the redacted static PDF (pages 8 and 13).
        replace: (m) => (/^from/i.test(m) ? "over Christmas and New Year's" : "for the week between Christmas and New Year's"),
        why: 'specific dates for advice that holds every year (book dinners early in the holiday week)',
      },
      { ...sentenceWith(String.raw`was not on the list of open lifts on opening day`), why: "one season's lift status (Quicksilver on opening day)" },
    ],
  },
  g_9695dab5e8edf062a5b48efd: {
    title: 'Top 8 Articles',
    edits: [
      { ...sentenceWith(String.raw`[\d,]+\s+views\s+when\s+checked\s+on\s+\d{1,2}\s+[A-Z][a-z]+\s+\d{4}`), why: 'a view count as of one day' },
      { find: /\bthe two published guides\b/gi, replace: 'the published guides', why: 'a count that changes as guides are published' },
    ],
  },
};

// ---------------------------------------------------------------- text --

// The guide text as the dropper stores it (api/_lib/guideDropper.js
// guideTextOf): "--- Page n ---" then the page, pages split by a blank line.
export function splitPages(text) {
  const parts = String(text || '').split(/^--- Page (\d+) ---\n?/m);
  const lead = parts[0];
  const pages = [];
  for (let i = 1; i < parts.length; i += 2) pages.push({ n: Number(parts[i]), body: parts[i + 1].replace(/\n\n$/, '') });
  return { lead, pages };
}
export const joinPages = ({ lead, pages }) => lead + pages.map((p) => `--- Page ${p.n} ---\n${p.body}`).join('\n\n');

// A line that starts a new item: a bullet, a checkbox, "1." or an emoji.
const ITEM_START = /^(?:[-*•]|\[ ?\]|\d+[.)]\s|\p{Extended_Pictographic})/u;
// A short line with no closing punctuation is a heading, not part of the
// sentence under it.
const isHeading = (line) => line.trim().length > 0 && line.trim().length < 45 && !/[.!?,;:]$/.test(line.trim());
const MAX_SENTENCE = 400;

// The span [start, end) of the sentence around index i in body: back to the
// last sentence end, blank line, item start or heading, and on to the next
// sentence end, blank line or item start. "in.", "a.m." and "p.m." don't end
// a sentence.
export function sentenceSpan(body, i, len) {
  let start = 0;
  const before = body.slice(0, i);
  for (const m of before.matchAll(/(?<!\b(?:in|[ap]\.m))[.!?]["”’)]?(?:[ \t]+|\n)|\n\n+/g)) start = m.index + m[0].length;
  // A line break before i where the next line starts an item, or the line
  // before is a heading, is a start too.
  let nl = before.lastIndexOf('\n');
  while (nl >= start) {
    const lineStart = body.lastIndexOf('\n', nl - 1) + 1;
    const prevLine = body.slice(lineStart, nl);
    const next = body.slice(nl + 1);
    if (ITEM_START.test(next) || isHeading(prevLine)) {
      start = nl + 1;
      break;
    }
    nl = body.lastIndexOf('\n', nl - 1);
  }
  const after = body.slice(i + len);
  let end = body.length;
  const stop = after.match(/(?<!\b(?:in|[ap]\.m))[.!?]["”’)]?(?=\s|$)|\n\n|\n(?=(?:[-*•]|\[ ?\]|\d+[.)]\s|\p{Extended_Pictographic}))/u);
  if (stop) end = i + len + stop.index + (/^[.!?]/.test(stop[0]) ? stop[0].length : 0);
  // Take the space after it, or the line break when the sentence was the line.
  const tail = body.slice(end).match(/^[ \t]+|^\n(?=\n)|^\n/);
  if (tail && (start === 0 || body[start - 1] === '\n' || /^[ \t]/.test(tail[0]))) end += tail[0].length;
  return [start, end];
}

// A temporary page: all of it (wholePage), or, when it also holds evergreen
// content, only the block from its `from` line to its `to` line.
export const wholePage = (pageSpec, body) => !pageSpec.evergreen.test(body);

// Scrubs one guide's text: takes out each temporary page (renumbering the
// rest) or its temporary block, then applies each edit on every page.
// Returns the new text, each change (page, before, after, why), the edits
// that matched nothing, the sentences too long to remove safely (left
// alone), and the PDF pages to drop (1-based, wholly temporary only).
export function scrubText(text, scrub) {
  const { lead, pages } = splitPages(text);
  const changes = [];
  const missing = [];
  const tooLong = [];
  const drop = new Set();
  for (const d of scrub.pages || []) {
    const p = pages.find((x) => x.n === d.page);
    if (!p || !d.is.test(p.body)) throw new Error(`Page ${d.page} isn't the page expected (${d.why}). Nothing changed.`);
    if (wholePage(d, p.body)) {
      drop.add(d.page);
      changes.push({ page: d.page, before: p.body, after: '', why: `whole page: ${d.why}` });
      continue;
    }
    const from = p.body.match(d.from);
    const to = p.body.match(d.to);
    if (!from || !to || to.index <= from.index) throw new Error(`Page ${d.page}: couldn't find where the temporary part starts and ends. Nothing changed.`);
    changes.push({ page: d.page, before: p.body.slice(from.index, to.index), after: d.replaceWith || '', why: `part of the page (the rest is evergreen, so the PDF page stays): ${d.why}` });
    p.body = p.body.slice(0, from.index) + (d.replaceWith ? `${d.replaceWith}\n` : '') + p.body.slice(to.index);
  }
  const kept = pages.filter((p) => !drop.has(p.n)).map((p, i) => ({ ...p, from: p.n, n: i + 1 }));
  for (const e of scrub.edits || []) {
    let hits = 0;
    for (const p of kept) {
      if (e.find) {
        p.body = p.body.replace(e.find, (m) => {
          hits++;
          const after = typeof e.replace === 'function' ? e.replace(m) : e.replace;
          changes.push({ page: p.from, before: m, after, why: e.why });
          return after;
        });
        continue;
      }
      for (;;) {
        const m = e.sentence.exec(p.body);
        if (!m) break;
        const [s, t] = sentenceSpan(p.body, m.index, m[0].length);
        const cut = p.body.slice(s, t);
        if (cut.trim().length > MAX_SENTENCE) {
          tooLong.push({ page: p.from, text: cut.trim(), why: e.why });
          break;
        }
        hits++;
        changes.push({ page: p.from, before: cut.trim(), after: '', why: e.why });
        p.body = p.body.slice(0, s) + p.body.slice(t);
      }
    }
    if (!hits) missing.push(e.why);
  }
  for (const p of kept) p.body = p.body.replace(/[ \t]+$/gm, '');
  return { text: joinPages({ lead, pages: kept }), changes, missing, tooLong, pageCount: kept.length, dropPages: [...drop].sort((x, y) => x - y) };
}

// A readable diff of the changes for the dry run.
export function describeChanges(id, scrub, result) {
  const out = [`${id} (${scrub.title}): ${result.changes.length} change(s), ${result.pageCount} page(s) after`];
  for (const c of result.changes) {
    const before = c.before.replace(/\s+/g, ' ').slice(0, 300);
    out.push(`  page ${c.page} (${c.why})`);
    out.push(`    - ${before}${c.before.length > 300 ? ' ...' : ''}`);
    if (c.after) out.push(`    + ${c.after}`);
  }
  for (const m of result.missing) out.push(`  not found (check by hand): ${m}`);
  for (const t of result.tooLong) out.push(`  too long to cut safely, left alone, page ${t.page} (${t.why}): ${t.text.slice(0, 200)}`);
  return out.join('\n');
}

// ----------------------------------------------------------------- PDF --

// A new PDF with the given pages (1-based) left out. Only the kept pages'
// objects are copied, so the removed pages' pictures don't ride along.
export async function dropPdfPages(bytes, dropPages) {
  const { PDFDocument } = await import('pdf-lib');
  const src = await PDFDocument.load(bytes, { updateMetadata: false });
  const drop = new Set(dropPages);
  const keep = src.getPageIndices().filter((i) => !drop.has(i + 1));
  if (keep.length === src.getPageCount()) throw new Error('None of those pages are in the PDF.');
  const out = await PDFDocument.create({ updateMetadata: false });
  for (const page of await out.copyPages(src, keep)) out.addPage(page);
  const title = src.getTitle();
  if (title) out.setTitle(title);
  const author = src.getAuthor();
  if (author) out.setAuthor(author);
  return out.save();
}

// Writes a small caption line on a page (1-based), for a photo credit that
// has to stay with its photo when the page that printed it is removed. Used
// once for the static Ski Guide's Canyons Village credit, which
// scripts/guides-redact-static.py then set again in the guide's Open Sans.
export async function drawCaption(bytes, pageNo, text, { x, y, size = 6.5 } = {}) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const page = doc.getPage(pageNo - 1);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText(text, { x, y, size, font, color: rgb(0.3, 0.29, 0.27) });
  return doc.save();
}

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

// ---------------------------------------------------------- production --

async function admin() {
  const { initializeApp, cert, applicationDefault } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  const { getStorage } = await import('firebase-admin/storage');
  const sa = process.env.FIREBASE_SERVICE_ACCOUNT;
  const app = initializeApp({ credential: sa ? cert(JSON.parse(sa)) : applicationDefault() });
  const projectId = app.options.projectId || (sa ? JSON.parse(sa).project_id : process.env.GCLOUD_PROJECT || '(from GOOGLE_APPLICATION_CREDENTIALS)');
  const bucketName = process.env.VITE_FIREBASE_STORAGE_BUCKET;
  if (!bucketName) throw new Error('Set VITE_FIREBASE_STORAGE_BUCKET (in .env).');
  return { db: getFirestore(app), bucket: getStorage(app).bucket(bucketName), FieldValue, projectId };
}

async function main(apply) {
  const { readPdf, chunksOf } = await import('../api/_lib/guideDropper.js');
  const { db, bucket, FieldValue, projectId } = await admin();
  console.log(`Project: ${projectId}. ${apply ? 'APPLYING.' : 'Dry run: nothing is written.'}\n`);
  for (const [id, scrub] of Object.entries(SCRUBS)) {
    const guideRef = db.collection('city_guides').doc(id);
    const textRef = db.collection('city_guide_text').doc(id);
    const guide = (await guideRef.get()).data();
    if (!guide || guide.status !== 'live') {
      console.log(`${id} (${scrub.title}): not live, skipped.\n`);
      continue;
    }
    const chunkSnap = await textRef.collection('chunks').get();
    const chunkDocs = chunkSnap.docs.sort((a, b) => Number(a.id) - Number(b.id));
    const before = chunkDocs.map((d) => d.data().text || '').join('');
    const result = scrubText(before, scrub);
    console.log(describeChanges(id, scrub, result));

    let pdf = null;
    if (result.dropPages.length) {
      const path = `guides/${guide.cityId}/${id}.pdf`;
      const file = bucket.file(path);
      const [bytes] = await file.download();
      if (sha256(bytes) !== guide.sha256) throw new Error(`${path} doesn't match the doc's sha256. Stopped before any write.`);
      const old = await readPdf(bytes);
      const specs = scrub.pages.filter((d) => result.dropPages.includes(d.page));
      for (const d of specs) {
        const body = old.pages[d.page - 1] || '';
        if (!d.is.test(body) || !wholePage(d, body)) throw new Error(`PDF page ${d.page} isn't the page expected. Stopped before any write.`);
      }
      const next = Buffer.from(await dropPdfPages(bytes, result.dropPages));
      const check = await readPdf(next);
      if (check.pageCount !== old.pageCount - specs.length || check.pages.some((p) => specs.some((d) => d.is.test(p)))) {
        throw new Error('The new PDF did not come out as expected. Stopped before any write.');
      }
      pdf = { path, file, next, pageCount: check.pageCount, sizeBytes: next.length, sha256: sha256(next) };
      console.log(`  PDF ${path}: ${old.pageCount} -> ${pdf.pageCount} pages, ${bytes.length} -> ${pdf.sizeBytes} bytes`);
    } else if (scrub.pages?.length) {
      console.log('  PDF left as is: no page is wholly temporary. If this guide is the same file as the static copy in public/guides/, that copy is redacted: Replace it in the PDF DROPPER with that file.');
    }
    console.log('');
    if (!apply || (!result.changes.length && !pdf)) continue;

    // The old text first, twice: a local JSON file outside the repo and a
    // Firestore copy (guides_text_backup/{id}-{stamp}, server only).
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dir = process.env.GUIDES_BACKUP_DIR || path.join(os.homedir(), '.landmark-hunters', 'guides-text-backup');
    mkdirSync(dir, { recursive: true });
    const local = path.join(dir, `${id}-${stamp}.json`);
    const textDoc = (await textRef.get()).data() || {};
    writeFileSync(local, JSON.stringify({ guideId: id, textDoc, chunks: chunkDocs.map((d) => ({ id: d.id, text: d.data().text || '' })) }, null, 2));
    const backupRef = db.collection('guides_text_backup').doc(`${id}-${stamp}`);
    const bb = db.batch();
    bb.set(backupRef, { guideId: id, pageCount: textDoc.pageCount ?? null, chunks: chunkDocs.length, createdAt: FieldValue.serverTimestamp() });
    chunkDocs.forEach((d) => bb.set(backupRef.collection('chunks').doc(d.id), { text: d.data().text || '' }));
    await bb.commit();
    console.log(`  text backed up to ${local} and guides_text_backup/${id}-${stamp}`);

    if (pdf) {
      const backup = `guides_backup/${id}-${new Date().toISOString().replace(/[:.]/g, '-')}.pdf`;
      await pdf.file.copy(bucket.file(backup));
      const [meta] = await pdf.file.getMetadata();
      // The same download token, so city_guides.url keeps working.
      await pdf.file.save(pdf.next, {
        resumable: false,
        contentType: 'application/pdf',
        metadata: {
          contentType: 'application/pdf',
          contentDisposition: meta.contentDisposition,
          cacheControl: meta.cacheControl,
          metadata: { ...(meta.metadata || {}) },
        },
      });
      console.log(`  backed up to ${backup}, new PDF written`);
    }
    const chunks = chunksOf(result.text);
    const b = db.batch();
    chunks.forEach((text, i) => b.set(textRef.collection('chunks').doc(String(i)), { text }));
    chunkDocs.slice(chunks.length).forEach((d) => b.delete(d.ref));
    b.set(textRef, { pageCount: result.pageCount, chunks: chunks.length, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    if (pdf) b.update(guideRef, { pageCount: pdf.pageCount, sizeBytes: pdf.sizeBytes, sha256: pdf.sha256, updatedAt: FieldValue.serverTimestamp() });
    await b.commit();
    console.log(`  ${id}: text${pdf ? ', PDF and guide doc' : ''} written\n`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.includes('--apply')).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
