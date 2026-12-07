import { describe, it, expect } from 'vitest';
import { toCandidate, scoreCandidate, pickBest, resultFor, licenseOk } from './commonsMatch';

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

  it('scores the exact place and rejects a different one', () => {
    const c = toCandidate(page());
    expect(scoreCandidate(lm, c, null)).toBeGreaterThan(0);
    expect(scoreCandidate({ ...lm, name: 'Mendel Hall' }, c, 20)).toBe(0);
    expect(scoreCandidate({ ...lm, name: 'Hall' }, toCandidate(page({ title: 'File:Hall.jpg' })), 10)).toBe(0);
  });

  it('needs location evidence when the name is only in the description', () => {
    const c = toCandidate(page({ title: 'File:IMG_1234.jpg' }));
    expect(scoreCandidate(lm, c, null)).toBe(0);
    expect(scoreCandidate(lm, c, 80)).toBeGreaterThan(0);
    expect(scoreCandidate(lm, c, 400)).toBe(0);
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

describe('localEnough (imported places)', () => {
  const area = /\b(miami|coral gables)\b/;
  const cand = (text) => ({ text, titleNorm: text });
  it('accepts a nearby geotag', async () => {
    const { localEnough } = await import('./commonsMatch.js');
    expect(localEnough({ name: 'Vossen' }, cand('lois vossen portrait'), 40, area)).toBe(true);
  });
  it('rejects a one-word name without a geotag', async () => {
    const { localEnough } = await import('./commonsMatch.js');
    expect(localEnough({ name: 'Vossen' }, cand('jeffrey jones lois vossen miami'), null, area)).toBe(false);
  });
  it('needs the area named for a far photo', async () => {
    const { localEnough } = await import('./commonsMatch.js');
    expect(localEnough({ name: 'Cinema 6' }, cand('moultrie stadium cinema 6'), null, area)).toBe(false);
    expect(localEnough({ name: 'Bass Museum' }, cand('miami beach bass museum of art building'), null, area)).toBe(true);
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
