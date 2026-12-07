// Adds the missing author/license credits for Wikimedia photos the catalog
// already uses (App Store 3.6, content rights). Every Commons URL stored in
// src/data/landmarks.*.js (every image slot, Special:FilePath links and
// upload.wikimedia.org /thumb/ copies alike) that has no entry in
// src/data/imageCredits.js is looked up on Commons, and a credit is written
// only when it is certain:
//   - the URL names exactly one file that Commons has under that name (no
//     redirect, no rename, the upload path's hash matches),
//   - its license passes commonsMatch's licenseOk (public domain, CC0, CC BY,
//     CC BY-SA; never NC or ND),
//   - author and file page are there, and a license URL (public domain and
//     CC0 may have none; it's stored as '' like the existing entries).
// Everything else goes to scripts/commons-credit-review-needed.md, grouped by
// reason. Which photo a landmark uses is never changed here.
//   node scripts/backfill-commons-credits.mjs --dry-run   # reports only, writes nothing
//   node scripts/backfill-commons-credits.mjs             # writes the credits + review list
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { authorUnclear, commonsFileFromUrl, creditFields, licenseOk, licenseProblem, licenseUrlOptional } from '../src/lib/commonsMatch.js';
import { commonsApi } from './commons-api.mjs';

const DRY = process.argv.includes('--dry-run');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'src/data');
const CREDIT_FILE = path.join(DATA, 'imageCredits.js');
const REVIEW_FILE = path.join(ROOT, 'scripts/commons-credit-review-needed.md');
const WIKIMEDIA = /^https?:\/\/[^/]*(wikimedia|wikipedia)\.org\//;

// Every landmark image, by data file ("city"). A file may export the same
// list twice (Miami's BASE + missions copy), so ids are counted once.
const cities = [];
const uses = new Map(); // url -> [{ city, id, name, slot }]
for (const f of fs.readdirSync(DATA).filter((n) => /^landmarks\.[a-z0-9]+\.js$/.test(n) && !n.includes('.test.')).sort()) {
  const city = f.slice('landmarks.'.length, -3);
  const mod = await import(path.join(DATA, f));
  const seen = new Map();
  for (const list of Object.values(mod).filter(Array.isArray)) for (const l of list) if (l?.id && !seen.has(l.id)) seen.set(l.id, l);
  const landmarks = [...seen.values()].map((l) => ({ id: l.id, name: l.name, images: l.images || [] }));
  cities.push({ city, landmarks });
  for (const l of landmarks)
    l.images.forEach((url, i) => {
      if (!WIKIMEDIA.test(url)) return;
      if (!uses.has(url)) uses.set(url, []);
      uses.get(url).push({ city, id: l.id, name: l.name, slot: i + 1 });
    });
}

const loadCredits = async () => (await import(`${CREDIT_FILE}?t=${Date.now()}`)).IMAGE_CREDITS || {};
const credits = await loadCredits();

function coverage(have, label) {
  const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : '-');
  const row = (name, urls, firsts) => {
    const u = urls.filter((x) => have[x]).length;
    const f = firsts.filter((x) => have[x]).length;
    return `${name.padEnd(16)} ${String(urls.length).padStart(6)} ${String(u).padStart(9)} ${pct(u, urls.length).padStart(7)}   ${String(firsts.length).padStart(9)} ${String(f).padStart(9)} ${pct(f, firsts.length).padStart(7)}`;
  };
  const allUrls = [];
  const allFirsts = [];
  const lines = [];
  for (const { city, landmarks } of cities) {
    const urls = [...new Set(landmarks.flatMap((l) => l.images.filter((u) => WIKIMEDIA.test(u))))];
    const firsts = landmarks.map((l) => l.images.find((u) => WIKIMEDIA.test(u))).filter(Boolean);
    allUrls.push(...urls);
    allFirsts.push(...firsts);
    lines.push(row(city, urls, firsts));
  }
  console.log(`\n=== ${label} coverage ===`);
  console.log(`${'city'.padEnd(16)} ${'urls'.padStart(6)} ${'credited'.padStart(9)} ${''.padStart(7)}   ${'landmarks'.padStart(9)} ${'1st cred'.padStart(9)}`);
  console.log(lines.join('\n'));
  console.log(row('ALL', [...new Set(allUrls)], allFirsts));
  console.log('(urls = unique Commons/Wikimedia photo URLs; landmarks = landmarks with a Commons photo; 1st cred = their first Commons photo has a credit)');
}

coverage(credits, 'BEFORE');

// --- look up every uncredited URL ---------------------------------------
const REASONS = {
  disallowed: 'License outside the allowed set (PD / CC0 / CC BY / CC BY-SA) — re-check or replace',
  missing: 'File missing or deleted on its wiki',
  redirect: 'Redirect or ambiguous title (the URL does not name exactly one current file)',
  author: 'Missing or unclear author (empty, unknown, "see below", only a URL, or Commons\' "no machine-readable author" guess)',
  authorLong: 'Author credit longer than 200 characters (would be cut off)',
  licenseUnparseable: 'Unparseable license (no license metadata on the file)',
  licenseUrl: 'Missing license URL (CC BY / CC BY-SA)',
  localWiki: 'File hosted on a local wiki (e.g. /wikipedia/en/), not Commons',
  badUrl: 'URL is not a recognizable Wikimedia file URL',
  failed: 'Lookup failed (API error) — re-run the script',
};
const review = []; // { url, reason, found }
const added = {};

const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const byWiki = new Map(); // wiki -> Map(title -> [{ url, file }])
for (const url of uses.keys()) {
  if (credits[url]) continue;
  const file = commonsFileFromUrl(url);
  if (!file) {
    review.push({ url, reason: 'badUrl', found: '' });
    continue;
  }
  // Upload paths are /<a>/<ab>/ from the md5 of the file name.
  if (file.hash && !md5(file.name).startsWith(file.hash.split('/')[1])) {
    review.push({ url, reason: 'redirect', found: `upload path hash ${file.hash} does not match ${file.title}` });
    continue;
  }
  if (!byWiki.has(file.wiki)) byWiki.set(file.wiki, new Map());
  const t = byWiki.get(file.wiki);
  if (!t.has(file.title)) t.set(file.title, []);
  t.get(file.title).push({ url, file });
}

// Up to 50 titles per request, kept short enough for a GET URL.
function batches(titles) {
  const out = [];
  let cur = [];
  let len = 0;
  for (const t of titles) {
    const l = encodeURIComponent(t).length + 3;
    if (cur.length && (cur.length >= 50 || len + l > 6000)) {
      out.push(cur);
      cur = [];
      len = 0;
    }
    cur.push(t);
    len += l;
  }
  if (cur.length) out.push(cur);
  return out;
}

// One batch -> Map(asked title -> { page, redirectedTo }), following
// imageinfo continuation so every page gets its metadata.
// endpoint: another wiki's API for files hosted there (undefined = Commons).
async function lookup(titles, endpoint) {
  const base = { action: 'query', titles: titles.join('|'), prop: 'imageinfo', iiprop: 'url|extmetadata|mime|size', iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl', redirects: '1' };
  const pages = new Map();
  const normalized = new Map();
  const redirects = new Map();
  let cont = {};
  for (;;) {
    const res = await commonsApi({ ...base, ...cont }, endpoint);
    for (const n of res.query?.normalized || []) normalized.set(n.from, n.to);
    for (const r of res.query?.redirects || []) redirects.set(r.from, r.to);
    for (const p of Object.values(res.query?.pages || {})) {
      const prev = pages.get(p.title);
      pages.set(p.title, prev?.imageinfo ? prev : p);
    }
    if (!res.continue) break;
    cont = res.continue;
  }
  const out = new Map();
  for (const t of titles) {
    const n = normalized.get(t) || t;
    const r = redirects.get(n);
    out.set(t, { page: pages.get(r || n), redirectedTo: r || null });
  }
  return out;
}

const short = (s, n = 90) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const foundText = (title, f) => `${title}; license "${f.license || '-'}"; author "${short(f.author || '-')}"; licenseUrl ${f.licenseUrl || '-'}; page ${f.pageUrl || '-'}`;

function judge(url, file, hit, wiki) {
  const page = hit?.page;
  if (hit?.redirectedTo) return review.push({ url, reason: 'redirect', found: `${file.title} redirects to ${hit.redirectedTo}` });
  const ii = page?.imageinfo?.[0];
  if (!page || page.missing !== undefined || page.invalid !== undefined || !ii) {
    return review.push({ url, reason: 'missing', found: `${file.title}: ${page?.invalid !== undefined ? 'invalid title' : 'no such file'}${page?.imagerepository ? ` (repository: ${page.imagerepository})` : ''}` });
  }
  const f = creditFields(page);
  const problem = licenseProblem(f.license);
  // A local-wiki file is never credited automatically; one under a license
  // Commons would not take (fair use, ...) goes on the must-replace list.
  if (wiki !== 'commons') {
    const bad = problem === 'nc-nd' || problem === 'unknown';
    return review.push({ url, reason: bad ? 'disallowed' : 'localWiki', license: f.license, found: `${bad ? 'on a local wiki, license not allowed: ' : ''}${wiki}.wikipedia.org ${foundText(page.title, f)}` });
  }
  // The file Commons serves for this title must be the one in the URL
  // (file names always start with a capital there).
  const served = commonsFileFromUrl(ii.url || '');
  if (!served || served.wiki !== 'commons' || served.name !== file.name.charAt(0).toUpperCase() + file.name.slice(1) || (file.hash && served.hash !== file.hash) || !ii.descriptionurl) {
    return review.push({ url, reason: 'redirect', found: `${file.title} is served as ${ii.url || '-'}` });
  }
  if (problem === 'missing') return review.push({ url, reason: 'licenseUnparseable', found: foundText(page.title, f) });
  if (problem) return review.push({ url, reason: 'disallowed', license: f.license, found: `${problem === 'nc-nd' ? 'NC/ND' : 'not an allowed license'}: ${foundText(page.title, f)}` });
  if (authorUnclear(f.author)) return review.push({ url, reason: 'author', found: foundText(page.title, f) });
  if (f.author.length > 200) return review.push({ url, reason: 'authorLong', found: foundText(page.title, f) });
  if (!f.licenseUrl && !licenseUrlOptional(f.license)) return review.push({ url, reason: 'licenseUrl', found: foundText(page.title, f) });
  if (!licenseOk(f.license)) throw new Error(`license gate mismatch for ${url}`); // never admit what licenseOk rejects
  added[url] = { author: f.author, license: f.license, licenseUrl: f.licenseUrl, pageUrl: ii.descriptionurl };
}

for (const [wiki, titles] of byWiki) {
  const endpoint = wiki === 'commons' ? undefined : `https://${wiki}.wikipedia.org/w/api.php`;
  for (const batch of batches([...titles.keys()])) {
    let hits;
    try {
      hits = await lookup(batch, endpoint);
    } catch (e) {
      for (const t of batch) for (const { url } of titles.get(t)) review.push({ url, reason: 'failed', found: `${t}: ${e.message}` });
      continue;
    }
    for (const t of batch) for (const { url, file } of titles.get(t)) judge(url, file, hits.get(t), wiki);
    process.stderr.write('.');
  }
}
process.stderr.write('\n');

// --- write -------------------------------------------------------------
const after = { ...credits, ...added };
const reasonOrder = Object.keys(REASONS);
const counts = Object.fromEntries(reasonOrder.map((r) => [r, review.filter((x) => x.reason === r).length]).filter(([, n]) => n));

if (!DRY) {
  // Same layout apply-commons-photos.mjs writes: one line per URL, sorted, so
  // existing lines stay byte-for-byte and the diff is additions only.
  const before = fs.readFileSync(CREDIT_FILE, 'utf8');
  const body = Object.entries(after).sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n');
  const text = `// Author and license for stored Wikimedia Commons photos (keyed by image URL).\n// Written by scripts/apply-commons-photos.mjs; shown under the photo by LandmarkPostcard.\nexport const IMAGE_CREDITS = {\n${body}\n};\n`;
  const kept = new Set(text.split('\n'));
  const lost = before.split('\n').filter((l) => !kept.has(l));
  if (lost.length) throw new Error(`would change existing credit lines: ${lost.slice(0, 3).join(' | ')}`);
  fs.writeFileSync(CREDIT_FILE, text);

  const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
  // The outside-the-set section opens with its licenses and what each needs.
  const licenseSummary = () => {
    const n = new Map();
    for (const x of review.filter((y) => y.reason === 'disallowed')) n.set(x.license || '(none)', (n.get(x.license || '(none)') || 0) + 1);
    const list = [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([l, c]) => `- ${l}: ${c}`).join('\n');
    return (
      `Licenses in this section (URLs):\n\n${list}\n\n` +
      `"Attribution", Flickr "No restrictions" and "Copyrighted free use" files may only need their license re-checked on Commons ` +
      `(they may carry an allowed license the metadata doesn't name). GFDL, FAL and fair use files need replacing.\n\n`
    );
  };
  const sections = reasonOrder
    .filter((r) => counts[r])
    .map((r) => {
      const rows = review
        .filter((x) => x.reason === r)
        .flatMap((x) => uses.get(x.url).map((u) => ({ ...u, url: x.url, found: x.found })))
        .sort((a, b) => a.city.localeCompare(b.city) || a.id.localeCompare(b.id) || a.slot - b.slot)
        .map((u) => `| ${cell(u.city)} | ${cell(u.id)} | ${cell(u.name)} | ${u.slot} | ${cell(u.url)} | ${cell(u.found)} |`);
      return `## ${REASONS[r]} (${counts[r]} URLs)\n\n${r === 'disallowed' ? licenseSummary() : ''}| City | Landmark id | Name | Slot | URL | Found |\n| --- | --- | --- | --- | --- | --- |\n${rows.join('\n')}\n`;
    });
  fs.writeFileSync(
    REVIEW_FILE,
    `# Commons photos that still need a credit\n\nWritten by \`node scripts/backfill-commons-credits.mjs\` (${new Date().toISOString().slice(0, 10)}). ` +
      `These stored Wikimedia photo URLs got no automatic credit in src/data/imageCredits.js. ` +
      `Each needs a person to check it, and every photo under "Disallowed license" must be replaced (NC and ND are never allowed). ` +
      `Slot is the photo's position in the landmark's images (1 = first).\n\n${sections.join('\n')}`,
  );
}

coverage(after, DRY ? 'AFTER (dry run, nothing written)' : 'AFTER');
console.log(`\nnew credits: ${Object.keys(added).length}${DRY ? ' (dry run, not written)' : ` written to ${path.relative(ROOT, CREDIT_FILE)}`}`);
console.log(`review list: ${review.length} URLs${DRY ? '' : ` in ${path.relative(ROOT, REVIEW_FILE)}`}`);
for (const [r, n] of Object.entries(counts)) console.log(`  ${String(n).padStart(5)}  ${REASONS[r]}`);
