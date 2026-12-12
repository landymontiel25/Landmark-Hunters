import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { toCandidate, scoreCandidate, pickBest, resultFor, licenseOk, matchEvidence, namesExactly } from './commonsMatch';

const page = (over = {}) => ({
  title: 'File:Corr Hall Villanova.jpg',
  imageinfo: [{ mime: 'image/jpeg', width: 2000, height: 1300, descriptionurl: 'https://commons.wikimedia.org/wiki/File:Corr_Hall_Villanova.jpg', extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' }, Artist: { value: '<a href="x">Jane Doe</a>' }, ImageDescription: { value: 'Corr Hall at Villanova University' } } }],
  ...over,
});
const lm = { region: 'villanova', id: 'corr-hall', name: 'Corr Hall' };

describe('commons matching', () => {
  it('accepts only public domain, CC0, CC BY and CC BY-SA', () => {
    for (const l of ['CC BY-SA 4.0', 'CC BY 2.0', 'CC0', 'Public domain']) expect(licenseOk(l)).toBe(true);
    for (const l of ['CC BY-NC 4.0', 'CC BY-ND 2.0', 'Fair use', '']) expect(licenseOk(l)).toBe(false);
  });

  it('drops small, portrait, non-jpeg and author-less files', () => {
    expect(toCandidate(page())).toBeTruthy();
    expect(toCandidate(page({ imageinfo: [{ ...page().imageinfo[0], width: 500, height: 400 }] }))).toBeNull();
    expect(toCandidate(page({ imageinfo: [{ ...page().imageinfo[0], width: 900, height: 2000 }] }))).toBeNull();
    expect(toCandidate(page({ imageinfo: [{ ...page().imageinfo[0], mime: 'image/svg+xml' }] }))).toBeNull();
    expect(toCandidate(page({ imageinfo: [{ ...page().imageinfo[0], extmetadata: { LicenseShortName: { value: 'CC BY 4.0' } } }] }))).toBeNull();
  });

  const AREA = /\b(villanova|coral gables|miami)\b/;
  const desc = (title, d, cats) =>
    toCandidate(page({ title, imageinfo: [{ ...page().imageinfo[0], extmetadata: { ...page().imageinfo[0].extmetadata, ImageDescription: { value: d }, Categories: { value: cats || '' } } }] }));

  it('scores the exact place and rejects a different one', () => {
    const c = toCandidate(page());
    expect(scoreCandidate(lm, c, 30)).toBeGreaterThan(0);
    expect(scoreCandidate(lm, c, null, AREA)).toBeGreaterThan(0);
    expect(scoreCandidate({ ...lm, name: 'Mendel Hall' }, c, 20, AREA)).toBe(0);
    expect(scoreCandidate({ ...lm, name: 'Hall' }, toCandidate(page({ title: 'File:Hall.jpg' })), 10, AREA)).toBe(0);
  });

  // Owner, 2026-12-11: every photo must show the place it's attached to.
  it('never takes a file geotagged more than 150 m away, whatever it says', () => {
    const c = toCandidate(page());
    expect(scoreCandidate(lm, c, 151, AREA)).toBe(0);
    expect(scoreCandidate(lm, c, 400, AREA)).toBe(0);
  });

  it('a photo taken near the place that names another place is not its photo (a station platform for a tennis center)', () => {
    const tennis = { region: 'miami', id: 'neil-schiff', name: 'Neil Schiff Tennis Center' };
    const station = desc('File:University Metrorail station platform.jpg', 'University station, Miami, Metrorail', 'Metrorail stations');
    expect(scoreCandidate(tennis, station, 40, AREA)).toBe(0);
  });

  it('naming the area is never enough: the whole name must appear, in order', () => {
    const park = { region: 'miami', id: 'gc', name: 'Coral Gables Garden Club Park' };
    const house = desc('File:White house Coral Gables.jpg', 'A house in Coral Gables, Miami', 'Coral Gables, Florida');
    expect(scoreCandidate(park, house, 30, AREA)).toBe(0);
    expect(scoreCandidate(park, house, null, AREA)).toBe(0);
    // Every word present but scattered is not the name either.
    const scattered = desc('File:Club house.jpg', 'Garden of the club at Coral Gables park', '');
    expect(scoreCandidate(park, scattered, 30, AREA)).toBe(0);
    const named = desc('File:IMG 1.jpg', 'Coral Gables Garden Club Park, Coral Gables', '');
    expect(scoreCandidate(park, named, 30, AREA)).toBeGreaterThan(0);
  });

  it('with no geotag, needs the exact name in the title or description (not just a category) and the area named', () => {
    const inDesc = toCandidate(page({ title: 'File:IMG_1234.jpg' }));
    expect(scoreCandidate(lm, inDesc, null, AREA)).toBeGreaterThan(0);
    expect(scoreCandidate(lm, inDesc, null, /\b(miami)\b/)).toBe(0);
    expect(scoreCandidate(lm, inDesc, null)).toBe(0);
    const inCategory = desc('File:IMG_1234.jpg', 'A building at Villanova University', 'Corr Hall');
    expect(scoreCandidate(lm, inCategory, null, AREA)).toBe(0);
    // A geotagged file may be named by its category.
    expect(scoreCandidate(lm, inCategory, 80, AREA)).toBeGreaterThan(0);
  });

  it('a one-word name needs 6+ letters and the geotag', () => {
    const vossen = { region: 'miami', id: 'v', name: 'Vossen' };
    const c = desc('File:Vossen Miami.jpg', 'Vossen, Miami', '');
    expect(scoreCandidate(vossen, c, null, AREA)).toBe(0);
    expect(scoreCandidate(vossen, c, 40, AREA)).toBeGreaterThan(0);
  });

  it('names the evidence: geotag, name, or nothing', () => {
    const c = toCandidate(page());
    expect(matchEvidence(lm, c, 30)).toBe('geotag');
    expect(matchEvidence(lm, c, null, AREA)).toBe('name');
    expect(matchEvidence(lm, c, 200, AREA)).toBeNull();
    expect(namesExactly('The Corr Hall', 'corr hall villanova')).toBe(true);
    expect(namesExactly('Corr Hall', 'hall corr')).toBe(false);
  });

  it("the photo finders' area words never contain an apostrophe (norm strips them, so \"fisherman's\" could never match)", () => {
    for (const f of ['scripts/find-pack-photos.mjs', 'scripts/find-commons-photos.mjs']) expect(fs.readFileSync(f, 'utf8').match(/\/\\b\([^/]*['’][^/]*\)\\b\//g), f).toBeNull();
  });

  it('builds a Special:FilePath result with credit fields', () => {
    const c = toCandidate(page());
    const best = pickBest(lm, [{ candidate: c, score: scoreCandidate(lm, c, 30), near: true }]);
    const r = resultFor(lm, best);
    expect(r).toMatchObject({ status: 'found', author: 'Jane Doe', license: 'CC BY-SA 4.0' });
    expect(r.imageUrl).toBe('https://commons.wikimedia.org/wiki/Special:FilePath/Corr_Hall_Villanova.jpg?width=1200');
    expect(resultFor(lm, null).status).toBe('none');
  });
});

describe('crediting stored Commons photos', () => {
  it('reads the file title from every stored URL shape', async () => {
    const { commonsFileFromUrl } = await import('./commonsMatch.js');
    expect(commonsFileFromUrl('https://commons.wikimedia.org/wiki/Special:FilePath/222%20Second%20Street.jpg?width=1200')).toEqual({
      wiki: 'commons', title: 'File:222 Second Street.jpg', name: '222_Second_Street.jpg', hash: null,
    });
    expect(
      commonsFileFromUrl('https://upload.wikimedia.org/wikipedia/commons/thumb/0/09/Aranjuez%2C_palacio%2C_2024_%2801%29.jpg/1280px-Aranjuez%2C_palacio%2C_2024_%2801%29.jpg?utm_source=commons.wikimedia.org'),
    ).toEqual({ wiki: 'commons', title: 'File:Aranjuez, palacio, 2024 (01).jpg', name: 'Aranjuez,_palacio,_2024_(01).jpg', hash: '0/09' });
    // SVG thumbs are PNG copies: the title comes from the file's own folder.
    expect(commonsFileFromUrl('https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Map.svg/800px-Map.svg.png').title).toBe('File:Map.svg');
    expect(commonsFileFromUrl('https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6e/Valle_de_los_Ca%C3%ADdos.jpg/1280px-Valle_de_los_Ca%C3%ADdos.jpg').title).toBe('File:Valle de los Caídos.jpg');
    expect(commonsFileFromUrl('https://upload.wikimedia.org/wikipedia/en/3/31/Newscafetitlecard.png?x=1')).toMatchObject({ wiki: 'en', title: 'File:Newscafetitlecard.png', hash: '3/31' });
  });

  it('refuses URLs that do not name one file', async () => {
    const { commonsFileFromUrl } = await import('./commonsMatch.js');
    expect(commonsFileFromUrl('https://upload.wikimedia.org/wikipedia/commons/1/2f/X.jpg')).toBeNull(); // hash folders disagree
    expect(commonsFileFromUrl('https://upload.wikimedia.org/wikipedia/commons/1/1d/X.jpg/extra')).toBeNull();
    expect(commonsFileFromUrl('https://commons.wikimedia.org/wiki/File:X.jpg')).toBeNull();
    expect(commonsFileFromUrl('https://example.com/X.jpg')).toBeNull();
    expect(commonsFileFromUrl('not a url')).toBeNull();
  });

  it('sorts rejected licenses: NC/ND, missing, or unknown; never passes NC or ND', async () => {
    const { licenseProblem } = await import('./commonsMatch.js');
    for (const l of ['CC BY-SA 4.0', 'CC BY 2.0', 'CC0', 'Public domain', 'CC BY-SA 3.0 de']) expect(licenseProblem(l)).toBeNull();
    for (const l of ['CC BY-NC 4.0', 'CC BY-ND 2.0', 'CC BY-NC-SA 3.0', 'CC BY-NC-ND 4.0']) expect(licenseProblem(l)).toBe('nc-nd');
    expect(licenseProblem('')).toBe('missing');
    for (const l of ['GFDL 1.2', 'Fair use', 'Attribution', 'FAL']) expect(licenseProblem(l)).toBe('unknown');
  });

  it('builds the credit in the stored shape', async () => {
    const { creditFields } = await import('./commonsMatch.js');
    expect(creditFields(page())).toEqual({
      author: 'Jane Doe', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', pageUrl: 'https://commons.wikimedia.org/wiki/File:Corr_Hall_Villanova.jpg',
    });
  });

  it('treats placeholder authors as missing', async () => {
    const { authorUnclear } = await import('./commonsMatch.js');
    for (const a of ['', 'Unknown author Unknown author', 'Unknown', 'see below', 'https://www.flickr.com/photos/x/', 'No machine-readable author provided. X assumed (based on copyright claims).']) expect(authorUnclear(a)).toBe(true);
    for (const a of ['Jane Doe', 'JJ Harrison ( https://www.jjharrison.com.au/ )', 'Metropolitan Transportation Authority']) expect(authorUnclear(a)).toBe(false);
  });
});

describe('license URL on a credit', () => {
  it('may be empty only for public domain and CC0', async () => {
    const { licenseUrlOptional, creditFields } = await import('./commonsMatch.js');
    for (const l of ['Public domain', 'Public Domain', 'PD-US', 'CC0']) expect(licenseUrlOptional(l)).toBe(true);
    for (const l of ['CC BY 2.0', 'CC BY-SA 4.0', 'CC-BY-SA-3.0', '', 'GFDL']) expect(licenseUrlOptional(l)).toBe(false);
    // A PD file with no LicenseUrl gives licenseUrl '', the stored convention.
    const pd = page({ imageinfo: [{ ...page().imageinfo[0], extmetadata: { LicenseShortName: { value: 'Public domain' }, Artist: { value: 'U.S. Department of Agriculture' } } }] });
    expect(creditFields(pd)).toMatchObject({ author: 'U.S. Department of Agriculture', license: 'Public domain', licenseUrl: '' });
    expect(licenseUrlOptional(creditFields(pd).license)).toBe(true);
  });
});
