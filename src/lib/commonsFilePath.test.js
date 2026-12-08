import { describe, it, expect } from 'vitest';
import { commonsFilePathUrl, displayPhotoUrl, isWikimediaOriginal, photoAttempts } from './commonsFilePath';

const FP = 'https://commons.wikimedia.org/wiki/Special:FilePath/';

describe('commonsFilePathUrl', () => {
  it('derives FilePath?width=1200 from a Commons original', () => {
    expect(commonsFilePathUrl('https://upload.wikimedia.org/wikipedia/commons/a/ab/Paradise_Park.jpg')).toBe(`${FP}Paradise_Park.jpg?width=1200`);
  });

  it('decodes the file name once and encodes it once (no double encoding)', () => {
    const src = 'https://upload.wikimedia.org/wikipedia/commons/b/b0/View_west_along_Duomo_roof%2C_Milan.jpg';
    expect(commonsFilePathUrl(src)).toBe(`${FP}View_west_along_Duomo_roof%2C_Milan.jpg?width=1200`);
    expect(commonsFilePathUrl('https://upload.wikimedia.org/wikipedia/commons/1/12/Caf%C3%A9_%2850%25%29.jpg')).toBe(
      `${FP}Caf%C3%A9_(50%25).jpg?width=1200`
    );
  });

  it('takes the file name from a /thumb/ URL, not its sized copy, ignoring the query', () => {
    const src =
      'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b6/Galleria_Milano_%28179532365%29.jpeg/1280px-Galleria_Milano_%28179532365%29.jpeg?utm_source=en.wikipedia.org';
    expect(commonsFilePathUrl(src)).toBe(`${FP}Galleria_Milano_(179532365).jpeg?width=1200`);
    expect(commonsFilePathUrl('https://upload.wikimedia.org/wikipedia/commons/thumb/3/3f/Map.svg/1280px-Map.svg.png')).toBe(`${FP}Map.svg?width=1200`);
  });

  it("uses a wiki's own FilePath for its local files", () => {
    expect(commonsFilePathUrl('https://upload.wikimedia.org/wikipedia/en/3/31/Newscafetitlecard.png?utm_source=x')).toBe(
      'https://en.wikipedia.org/wiki/Special:FilePath/Newscafetitlecard.png?width=1200'
    );
  });

  it('is null for FilePath URLs, other hosts, odd paths and bad input', () => {
    expect(commonsFilePathUrl(`${FP}Park_City_Bridge.jpg?width=1200`)).toBeNull();
    expect(commonsFilePathUrl('https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg')).toBeNull();
    expect(commonsFilePathUrl('https://upload.wikimedia.org/wikipedia/commons/a/ab')).toBeNull();
    expect(commonsFilePathUrl('https://upload.wikimedia.org/wikipedia/commons/a/ab/%E0%A4%A.jpg')).toBeNull();
    expect(commonsFilePathUrl('not a url')).toBeNull();
    expect(commonsFilePathUrl(null)).toBeNull();
  });
});

describe('photoAttempts', () => {
  it('loads an original through FilePath first, then itself once', () => {
    const src = 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Steele_Mini_Park.jpg';
    expect(isWikimediaOriginal(src)).toBe(true);
    expect(photoAttempts(src)).toEqual([`${FP}Steele_Mini_Park.jpg?width=1200`, src]);
    expect(displayPhotoUrl(src)).toBe(`${FP}Steele_Mini_Park.jpg?width=1200`);
  });

  it('keeps a thumb as is, retrying once through FilePath', () => {
    const src = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/X.jpg/1280px-X.jpg';
    expect(isWikimediaOriginal(src)).toBe(false);
    expect(photoAttempts(src)).toEqual([src, `${FP}X.jpg?width=1200`]);
    expect(displayPhotoUrl(src)).toBe(src);
  });

  it('loads anything else once, as is', () => {
    const fp = `${FP}Park_City_Bridge.jpg?width=1200`;
    expect(photoAttempts(fp)).toEqual([fp]);
    expect(photoAttempts('https://example.com/a.jpg')).toEqual(['https://example.com/a.jpg']);
  });
});
