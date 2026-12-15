// Direct upload.wikimedia.org URLs for the share image (item 20): the MD5
// path Wikimedia files live under, standard thumbnail widths, PNG
// thumbnails for SVGs.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { commonsFileOf, commonsUploadUrls, md5 } from './commonsUpload';

describe('md5', () => {
  it('matches known digests and node:crypto, UTF-8 included', () => {
    expect(md5('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
    // Checked against Wikimedia 2026-12-15: /commons/c/c9/Crandon_Park_Modified.jpg
    expect(md5('Crandon_Park_Modified.jpg')).toBe('c9aee4f17e5134e233cac351b649ce4f');
    for (const s of ['Café_Ñ_(1).jpg', '"La_Flamme",_fresque_à_Central_Park.jpg', 'x'.repeat(130)]) {
      expect(md5(s)).toBe(createHash('md5').update(s).digest('hex'));
    }
  });
});

describe('commonsUploadUrls', () => {
  it('a Special:FilePath URL: 1920 and 1280 thumbnails, then the original', () => {
    expect(commonsUploadUrls('https://commons.wikimedia.org/wiki/Special:FilePath/Crandon_Park_Modified.jpg?width=1200')).toEqual([
      'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c9/Crandon_Park_Modified.jpg/1920px-Crandon_Park_Modified.jpg',
      'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c9/Crandon_Park_Modified.jpg/1280px-Crandon_Park_Modified.jpg',
      'https://upload.wikimedia.org/wikipedia/commons/c/c9/Crandon_Park_Modified.jpg',
    ]);
  });

  it('hashes the decoded name with underscores, and keeps commas in the path', () => {
    const name = '134-136_Long_Street,_Cape_Town.jpg';
    const h = createHash('md5').update(name).digest('hex');
    const urls = commonsUploadUrls('https://commons.wikimedia.org/wiki/Special:FilePath/134-136%20Long%20Street%2C%20Cape%20Town.jpg?width=1200');
    expect(urls[2]).toBe(`https://upload.wikimedia.org/wikipedia/commons/${h[0]}/${h.slice(0, 2)}/${name}`);
  });

  it('an SVG: PNG thumbnails only', () => {
    const urls = commonsUploadUrls('https://commons.wikimedia.org/wiki/Special:FilePath/Flag_of_Miami.svg');
    expect(urls).toHaveLength(2);
    for (const u of urls) expect(u).toMatch(/\/thumb\/.+\/Flag_of_Miami\.svg\/\d+px-Flag_of_Miami\.svg\.png$/);
  });

  it('an upload.wikimedia.org original or thumb, and a language Wikipedia file', () => {
    expect(commonsFileOf('https://upload.wikimedia.org/wikipedia/commons/thumb/c/c9/Crandon_Park_Modified.jpg/640px-Crandon_Park_Modified.jpg')).toEqual({ project: 'commons', file: 'Crandon_Park_Modified.jpg' });
    expect(commonsFileOf('https://en.wikipedia.org/wiki/Special:FilePath/Some_File.jpg')).toEqual({ project: 'en', file: 'Some_File.jpg' });
    expect(commonsUploadUrls('https://en.wikipedia.org/wiki/Special:FilePath/Some_File.jpg')[0]).toMatch(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/en\/thumb\//);
  });

  it('nothing for other hosts, TIFFs and junk', () => {
    expect(commonsUploadUrls('https://example.com/a.jpg')).toEqual([]);
    expect(commonsUploadUrls('https://commons.wikimedia.org/wiki/Special:FilePath/Scan.tif')).toEqual([]);
    expect(commonsUploadUrls('not a url')).toEqual([]);
  });
});
