// Finds a free-licensed Wikimedia Commons photo for every landmark that has no
// stored photo, using the free Commons API (no key). Run on a machine with
// internet access:
//   node scripts/find-commons-photos.mjs out/            # writes out/commons.found.json
//   node scripts/apply-commons-photos.mjs out/           # edits the landmark data + credits
//   node scripts/find-commons-photos.mjs --places scripts/osm-import/data/miami/staged.json scripts/osm-import/data/miami/
//                                                        # OSM import: build-packs.mjs applies the results
//                                                        # (--region philly for another import region)
// Then review the diff (git diff) before committing. Safe to re-run: landmarks
// already found in the output file are skipped, so an interrupted run resumes.
// A photo is only chosen when the file names THIS place exactly AND is
// geotagged within 150 m, or, with no geotag, its title or description names
// the place exactly (and the file names the place's area too, so a namesake
// elsewhere is never taken). Naming the area alone, or being taken nearby
// alone, is never enough (owner, 2026-12-11; matchEvidence in
// src/lib/commonsMatch.js). Otherwise the place is left for Google. Review
// every match by eye before applying: it is mandatory (docs/photos.md).
import fs from 'node:fs';
import path from 'node:path';
import { ALL_LANDMARKS } from '../src/data/regions.js';
import { toCandidate, scoreCandidate, pickBest, resultFor, NEAR_METERS } from '../src/lib/commonsMatch.js';
import { regionFromArgs } from './osm-import/regions.js';
import { commonsApi as api } from './commons-api.mjs';

// --places <file.json>: run over those places (the OSM import's staged list)
// instead of the catalog's photo-less landmarks. Imported places must also
// name their import region's area when matched without a geotag
// (osm-import/regions.js).
const args = process.argv.slice(2);
const AREA = regionFromArgs(args).area;
const placesArg = args.indexOf('--places');
const placesFile = placesArg >= 0 ? args.splice(placesArg, 2)[1] : null;
const outDir = args[0] || 'out';
// Catalog landmarks get the same namesake guard as imported places
// (owner, 2026-11-16): a file matched by its name with no geotag must also
// name the landmark's area. It is never enough on its own (2026-12-11). Without it "Campus Corner"
// (Villanova) took a photo of Campus Corner in Norman, Oklahoma, and
// Villanova's halls took Harvard's and Seattle's. Text is normalized
// (lowercase, no accents or punctuation) before it's tested.
const PHILLY_AREA = /\b(philadelphia|philly|villanova|radnor|wayne|rosemont|bryn mawr|haverford|ardmore|narberth|wynnewood|merion|conshohocken|manayunk|roxborough|east falls|fishtown|kensington|northern liberties|old city|society hill|center city|rittenhouse|fairmount|university city|south philly|passyunk|delaware county|montgomery county|main line)\b/;
const CATALOG_AREA = {
  miami: /\b(miami|coral gables|key biscayne|coconut grove|little havana|wynwood|brickell|south beach|virginia key|pinecrest|doral|hialeah|westchester|kendall|sweetwater|dade|biscayne|surfside|bal harbour|aventura|north miami|homestead)\b/,
  'san-francisco': /\b(san francisco|sf|mission district|north beach|chinatown|soma|hayes valley|castro|haight|richmond district|sunset district|marina|pacific heights|nob hill|russian hill|dogpatch|jackson square|presidio|golden gate park|embarcadero|fishermans wharf|noe valley|bernal heights|potrero hill|japantown|mission bay)\b/,
  'silicon-valley': /\b(palo alto|menlo park|atherton|woodside|portola valley|los altos|mountain view|sunnyvale|cupertino|santa clara|san jose|stanford|silicon valley)\b/,
  philly: PHILLY_AREA,
  villanova: PHILLY_AREA,
  nyc: /\b(new york|nyc|manhattan|brooklyn|queens|bronx|staten island|harlem)\b/,
  'cape-town': /\b(cape town|western cape|table mountain|south africa)\b/,
  madrid: /\b(madrid)\b/,
  'el-escorial': /\b(escorial|san lorenzo)\b/,
  aranjuez: /\b(aranjuez)\b/,
  milan: /\b(milan|milano|monza|lombardy|lombardia)\b/,
  'lake-como': /\b(como|lago di como|bellagio|varenna|menaggio|tremezzo|cernobbio|lecco)\b/,
  abacos: /\b(abaco|abacos|hope town|elbow cay|man o war|guana|green turtle|new plymouth|marsh harbour|bahamas)\b/,
  frankfurt: /\b(frankfurt)\b/,
  paris: /\b(paris)\b/,
  switzerland: /\b(switzerland|schweiz|suisse|svizzera|kandersteg|bern|zurich|geneve|geneva|genf|basel|luzern|lucerne|interlaken|zermatt|lausanne)\b/,
  'park-city': /\b(park city|deer valley|canyons village|canyons resort|kimball junction|snyderville|summit county utah|jordanelle|empire canyon|silver lake village)\b/,
};
// No area words (Formula 1 circuits are worldwide): only a geotagged file counts.
const NOWHERE = /(?!)/;
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'commons.found.json');
const meters = (a, b, c, d) => {
  const r = (x) => (x * Math.PI) / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
};
const IMAGEINFO = { prop: 'imageinfo|coordinates', iiprop: 'url|extmetadata|size|mime', colimit: 'max' };

// Two requests per landmark: files geotagged within 150 m, and files whose
// text has the exact name, each returned with its image details and geotag.
async function candidatesFor(l) {
  const geo = await api({ action: 'query', generator: 'geosearch', ggscoord: `${l.lat}|${l.lng}`, ggsradius: '150', ggsnamespace: '6', ggslimit: '30', ...IMAGEINFO });
  const search = await api({ action: 'query', generator: 'search', gsrsearch: `"${l.name}"`, gsrnamespace: '6', gsrlimit: '10', ...IMAGEINFO });
  const out = new Map();
  for (const res of [geo, search]) {
    for (const page of Object.values(res.query?.pages || {})) {
      const c = toCandidate(page);
      if (!c) continue;
      // Any geotag counts, from either lookup: a name search hit taken far
      // away is another place's photo (matchEvidence rejects it).
      const co = page.coordinates?.[0];
      const dist = co ? meters(l.lat, l.lng, co.lat, co.lon) : null;
      const prev = out.get(page.title);
      if (!prev || (dist != null && (prev.near == null || dist < prev.near))) out.set(page.title, { candidate: c, near: dist });
    }
  }
  return [...out.values()];
}

const done = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : [];
const have = new Map(done.map((r) => [`${r.region}/${r.id}`, r]));
// Imported places run the small categories first, food (the biggest) last.
const source = placesFile
  ? JSON.parse(fs.readFileSync(placesFile, 'utf8')).sort((a, b) => (a.categories?.[0] === 'food') - (b.categories?.[0] === 'food'))
  : ALL_LANDMARKS;
const todo = source.filter((l) => !(l.images && l.images.length)).map((l) => ({ ...l, region: l.regionId || l.region }));
let n = 0;
// One place at a time: Commons rate-limits bursts (three at once failed a
// third of the lookups).
const CONCURRENCY = 1;
// Re-runs retry only lookups that failed; a real "no photo" result stays.
const queue = todo.filter((l) => {
  const prev = have.get(`${l.region}/${l.id}`);
  return !prev || (prev.status !== 'found' && /^lookup failed/.test(prev.why || ''));
});
async function worker() {
  for (let l = queue.shift(); l; l = queue.shift()) await findOne(l);
}
async function findOne(l) {
  const key = `${l.region}/${l.id}`;
  let result;
  try {
    const cands = await candidatesFor(l);
    const area = placesFile ? AREA : CATALOG_AREA[l.region] || NOWHERE;
    const scored = cands.map((c) => ({ candidate: c.candidate, near: c.near != null && c.near <= NEAR_METERS, score: scoreCandidate(l, c.candidate, c.near, area) }));
    result = resultFor(l, pickBest(l, scored));
    if (result.status === 'found') result.near = undefined;
  } catch (e) {
    result = { region: l.region, id: l.id, name: l.name, status: 'none', why: `lookup failed: ${e.message}` };
  }
  have.set(key, result);
  if (++n % 10 === 0) fs.writeFileSync(outFile, JSON.stringify([...have.values()], null, 1));
  console.log(`${result.status === 'found' ? 'FOUND' : 'none '} ${key}${result.status === 'found' ? `  ${result.fileTitle}` : ''}`);
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
fs.writeFileSync(outFile, JSON.stringify([...have.values()], null, 1));
const all = [...have.values()];
console.log(`\nfound ${all.filter((r) => r.status === 'found').length}, none ${all.filter((r) => r.status !== 'found').length}. Next: node scripts/apply-commons-photos.mjs ${outDir}`);
