import { describe, it, expect } from 'vitest';
import { subjectOf, strength, isTaxon, stillOk, fileUrl, fileKey, candidatesNear, pickNearest, pickByTier, entryFor } from './find-fallback-photos.mjs';

const page = (title, { lat = 25.8, lon = -80.2, width = 1600, height = 1000, mime = 'image/jpeg', license = 'CC BY-SA 4.0', artist = 'Jane Doe', categories = '', cats = [] } = {}) => ({
  title,
  coordinates: [{ lat, lon }],
  categories: cats.map((c) => ({ ns: 14, title: `Category:${c}` })),
  imageinfo: [{ mime, width, height, descriptionurl: `https://commons.wikimedia.org/wiki/${title}`, extmetadata: { Artist: { value: artist }, LicenseShortName: { value: license }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' }, Categories: { value: categories } } }],
});

describe('find-fallback-photos helpers', () => {
  const subject = (title, cats = []) => {
    const [x] = candidatesNear([page(title, { cats })], 25.8, -80.2);
    return x ? x.subject : { ok: false };
  };
  const MIAMI = /\b(miami|wynwood)\b/;

  it('rejects files whose title or visible categories show a non-place subject', () => {
    expect(subject('File:Miami locator map.png').ok).toBe(false);
    expect(subject('File:Coat of arms of Madrid.png').ok).toBe(false);
    expect(subject('File:Ground floor plan.jpg').ok).toBe(false);
    expect(subject('File:Portrait of a man.jpg').ok).toBe(false);
    expect(subject('File:IMG 2041.jpg', ['Strigidae', 'Owls in Florida']).ok).toBe(false);
    expect(subject('File:DSC 1.jpg', ['Lepidoptera of Florida']).ok).toBe(false);
    expect(subject('File:Lunch.jpg').ok).toBe(false);
    expect(subject('File:Elevator buttons.jpg').ok).toBe(false);
    expect(subject('File:DSC 2.jpg', ['Interiors of shops in Miami']).ok).toBe(false);
    expect(subject('File:Mattias Ekström 2015-08-02 001.jpg', ['Automobile racing in rain']).ok).toBe(false);
    expect(subject('File:ISS050-E-30634 - View of Earth.jpg', ['ISS Expedition 50 Crew Earth Observations (dump)']).ok).toBe(false);
    expect(subject('File:Red Mass 2012 (11222999335).jpg', ['Red Mass', 'Villanova University']).ok).toBe(false);
    expect(subject('File:Princeton Railroad Station, Key Biscayne, FL HABS FLA,13-KYBI,1- (sheet 1 of 5).png').ok).toBe(false);
    expect(subject('File:Crocodylus acutus2.jpg').ok).toBe(false);
    expect(subject('File:Thalasseus maximus (Royal Tern) 56.jpg').ok).toBe(false);
    expect(subject('File:IMG 9.jpg', ['Tahina spectabilis']).ok).toBe(false);
    expect(isTaxon('File:IMG 1.jpg', ['Laridae'])).toBe(true);
    expect(isTaxon('File:CyanthilliumC5.jpg', ['Cyanthillium cinereum (fruit)'])).toBe(true);
    expect(isTaxon('File:CocosSeedling.jpg', ['Cocos nucifera (seedlings)'])).toBe(true);
    expect(isTaxon('File:Batchelor buttons.jpg', ['Centaurea cyanus in California'])).toBe(true);
    expect(isTaxon('File:Crandon Park - panoramio.jpg', ['Arecaceae in Miami-Dade County, Florida', 'Crandon Park beach'])).toBe(false);
    expect(isTaxon('File:Market street. Philadelphia - panoramio.jpg', ['Turquoise facades'])).toBe(false);
    expect(isTaxon('File:Miami florida. (23969339004).jpg', ['Miami, Florida skyline in the 2010s'])).toBe(false);
  });

  it('marks street, building and neighborhood photos as preferred, and names why', () => {
    const c = { titleNorm: 'wynwood miami fl usa panoramio 1', cats: ['streets in wynwood', 'october 2025 in miami'] };
    expect(subjectOf(c, MIAMI)).toEqual({ ok: true, no: [], yes: ['streets', 'wynwood', 'miami'] });
    expect(subjectOf({ titleNorm: 'img 1', cats: [] }, MIAMI)).toEqual({ ok: true, no: [], yes: [] });
    // A dated category names the city on any photo taken there: not a signal.
    expect(subjectOf({ titleNorm: 'crocs store', cats: ['october 2025 in miami'] }, MIAMI).yes).toEqual([]);
    expect(subjectOf({ titleNorm: 'director emmanuel prado', cats: [] }, MIAMI).ok).toBe(false);
    expect(subjectOf({ titleNorm: 'planet hollywood', cats: [] }, null).ok).toBe(true);
  });

  it('builds the stored URL and a key that matches other URL forms of the file', () => {
    const url = fileUrl("File:Joe's Stone Crab.jpg");
    expect(url).toBe('https://commons.wikimedia.org/wiki/Special:FilePath/Joe%27s_Stone_Crab.jpg?width=1200');
    expect(fileKey(url)).toBe(fileKey("File:Joe's Stone Crab.jpg"));
    expect(fileKey('https://upload.wikimedia.org/wikipedia/commons/a/ab/Joe%27s_Stone_Crab.jpg')).toBe(fileKey(url));
    expect(fileKey('/landmarks/local.jpg')).toBe(fileKey('File:/landmarks/local.jpg'));
  });

  it('keeps only usable photos, nearest first', () => {
    const list = candidatesNear(
      [
        page('File:Far street.jpg', { lat: 25.81 }),
        page('File:Near street.jpg', { lat: 25.8001 }),
        page('File:Nc photo.jpg', { license: 'CC BY-NC 2.0' }),
        page('File:Tall photo.jpg', { width: 900, height: 1600 }),
        page('File:Small photo.jpg', { width: 640, height: 480 }),
        page('File:Area map.jpg'),
        page('File:Svg thing.svg', { mime: 'image/svg+xml' }),
        page('File:No author.jpg', { artist: '' }),
        page('File:Pd no author.jpg', { lat: 25.805, artist: '', license: 'Public domain' }),
      ],
      25.8,
      -80.2,
    );
    expect(list.map((x) => x.candidate.title)).toEqual(['File:Near street.jpg', 'File:Pd no author.jpg', 'File:Far street.jpg']);
    expect(list[0].distanceM).toBe(11);
  });

  it('prefers a file nobody uses, and reuses one only when nothing else is left', () => {
    const list = candidatesNear([page('File:A.jpg'), page('File:B.jpg', { lat: 25.801 })], 25.8, -80.2);
    expect(pickNearest(list, new Set()).candidate.title).toBe('File:A.jpg');
    const used = new Set([fileKey('File:A.jpg')]);
    expect(pickNearest(list, used)).toMatchObject({ reused: false, candidate: { title: 'File:B.jpg' } });
    used.add(fileKey('File:B.jpg'));
    expect(pickNearest(list, used)).toMatchObject({ reused: true, candidate: { title: 'File:A.jpg' } });
    expect(pickNearest([], used)).toBe(null);
  });

  it('ranks a preferred subject ahead of a nearer neutral one, but a fresh file ahead of a used one', () => {
    const list = candidatesNear([page('File:IMG 1.jpg'), page('File:Main street.jpg', { lat: 25.8005 })], 25.8, -80.2);
    expect(pickNearest(list, new Set()).candidate.title).toBe('File:Main street.jpg');
    expect(pickNearest(list, new Set([fileKey('File:Main street.jpg')]))).toMatchObject({ reused: false, candidate: { title: 'File:IMG 1.jpg' } });
  });

  it('ranks a place word above a region name alone within a tier', () => {
    const list = candidatesNear([page('File:IMG 1.jpg', { cats: ['Wynwood'] }), page('File:Main street.jpg', { lat: 25.8005 })], 25.8, -80.2, /\bwynwood\b/);
    expect(list.map(strength)).toEqual([1, 2]);
    expect(pickNearest(list, new Set()).candidate.title).toBe('File:Main street.jpg');
  });

  it('takes a preferred subject from a farther tier before a neutral one nearby', () => {
    const list = candidatesNear([page('File:IMG 1.jpg'), page('File:Ocean Drive street.jpg', { lat: 25.83 })], 25.8, -80.2);
    expect(pickByTier(list, new Set())).toMatchObject({ tier: 5000, pick: { candidate: { title: 'File:Ocean Drive street.jpg' } } });
  });

  it('skips a file already shown REUSE_CAP times while another usable file is left', () => {
    const list = candidatesNear([page('File:Main street.jpg'), page('File:Ocean Drive street.jpg', { lat: 25.83 })], 25.8, -80.2);
    expect(pickByTier(list, new Map([[fileKey('File:Main street.jpg'), 2]]))).toMatchObject({ tier: 250, pick: { reused: true, candidate: { title: 'File:Main street.jpg' } } });
    expect(pickByTier(list, new Map([[fileKey('File:Main street.jpg'), 3]]))).toMatchObject({ tier: 5000, pick: { reused: false } });
    expect(pickByTier(list.slice(0, 1), new Map([[fileKey('File:Main street.jpg'), 3]]))).toMatchObject({ tier: 250, pick: { overCap: true } });
  });

  it('picks within the first tier that has a usable photo, reusing only inside that tier', () => {
    // ~110 m and ~3.3 km from the landmark.
    const list = candidatesNear([page('File:Near.jpg', { lat: 25.801 }), page('File:Far.jpg', { lat: 25.83 })], 25.8, -80.2);
    expect(pickByTier(list, new Set())).toMatchObject({ tier: 250, pick: { candidate: { title: 'File:Near.jpg' } } });
    expect(pickByTier(list, new Set([fileKey('File:Near.jpg')]))).toMatchObject({ tier: 250, pick: { reused: true } });
    expect(pickByTier(list.slice(1), new Set())).toMatchObject({ tier: 5000, pick: { reused: false } });
    expect(pickByTier([], new Set())).toBe(null);
  });

  it('re-tests stored picks against the current rules', () => {
    const base = { status: 'found', region: 'miami', tier: 250, fileTitle: 'File:Main street.jpg', categories: ['Streets in Miami'] };
    expect(stillOk(base)).toBe(true);
    expect(stillOk({ ...base, fileTitle: 'File:Thalasseus maximus (Royal Tern) 56.jpg', categories: ['Thalasseus maximus'] })).toBe(false);
    // An Abacos text-search pick must name Abaco, not only the Bahamas.
    expect(stillOk({ ...base, region: 'abacos', tier: 'search', fileTitle: 'File:Clouds over the Bahamas.jpg', categories: [] })).toBe(false);
    expect(stillOk({ ...base, region: 'abacos', tier: 'search', fileTitle: 'File:Great Guana Cay.jpg', categories: [] })).toBe(true);
    expect(stillOk({ status: 'none' })).toBe(true);
  });

  it('writes found and none entries', () => {
    const l = { id: 'x', region: 'miami', source: 'core:landmarks.miami.js', name: 'X' };
    const [pick] = candidatesNear([page('File:A b.jpg')], 25.8, -80.2);
    expect(entryFor(l, { ...pick, reused: false }, 250)).toMatchObject({
      id: 'x', status: 'found', imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/A_b.jpg?width=1200', fileTitle: 'File:A b.jpg', distanceM: 0, author: 'Jane Doe', license: 'CC BY-SA 4.0', tier: 250, subjectReason: 'neutral: no rejected subject, no preferred one',
    });
    expect(entryFor(l, null, null, 'nothing')).toMatchObject({ id: 'x', status: 'none', why: 'nothing' });
  });
});
