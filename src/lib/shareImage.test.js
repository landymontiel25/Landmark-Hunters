// @vitest-environment jsdom
// The share image (item 20): a 1080 x 1920 PNG with only the real data it's
// given, the place's own stored photo (credited on the image) when it loads
// with CORS, else the gradient. Never a Google Places photo.
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Any use of the Google photo lookup fails the test.
const google = vi.hoisted(() => ({ peek: vi.fn(), load: vi.fn() }));
vi.mock('./placePhoto', () => ({
  peekPlacePhoto: (...a) => google.peek(...a),
  loadPlacePhoto: (...a) => google.load(...a),
  placePhotoKey: () => null,
}));

import { createShareImage, ownPhoto, photoCreditText, renderStory, storedPhoto, storyPlan, storyStatLines, wrapLines, LOGO_SRC, STORY_HEIGHT, STORY_WIDTH } from './shareImage';
import { IMAGE_CREDITS } from '../data/imageCredits';

// A canvas stand-in: records what's drawn, measures 20 px per character.
function fakeCanvas({ taintOnFirstExport = false } = {}) {
  const calls = [];
  const gradient = () => ({ addColorStop: () => {} });
  const ctx = {
    font: '',
    fillStyle: '',
    measureText: (t) => ({ width: String(t).length * 20 }),
    fillText: (text, x, y) => calls.push({ op: 'fillText', text, x, y, font: ctx.font, fillStyle: ctx.fillStyle }),
    drawImage: (img, ...rest) => calls.push({ op: 'drawImage', img, args: rest }),
    fillRect: () => calls.push({ op: 'fillRect' }),
    clearRect: () => {},
    createLinearGradient: (...a) => (calls.push({ op: 'linearGradient', args: a }), gradient()),
    createRadialGradient: (...a) => (calls.push({ op: 'radialGradient', args: a }), gradient()),
  };
  let exports = 0;
  const canvas = {
    width: 0,
    height: 0,
    getContext: (kind) => (kind === '2d' ? ctx : null),
    toBlob: vi.fn((cb, type) => {
      exports += 1;
      if (taintOnFirstExport && exports === 1) throw Object.assign(new Error('The canvas has been tainted'), { name: 'SecurityError' });
      cb(new Blob(['png'], { type }));
    }),
  };
  return { canvas, ctx, calls };
}

function deps({ photo = 'ok', taint = false } = {}) {
  const fake = fakeCanvas({ taintOnFirstExport: taint });
  const photoImg = { naturalWidth: 2000, naturalHeight: 1500, src: 'photo' };
  const logoImg = { naturalWidth: 512, naturalHeight: 512, src: 'logo' };
  const loadImage = vi.fn(async (src, opts) => {
    if (src === LOGO_SRC) return logoImg;
    if (photo === 'fail') throw new Error('load failed');
    return { ...photoImg, src, opts };
  });
  const createCanvas = vi.fn((w, hgt) => {
    fake.canvas.width = w;
    fake.canvas.height = hgt;
    return fake.canvas;
  });
  return { fake, logoImg, d: { createCanvas, loadImage, loadFonts: async () => {} } };
}

const measure = (_font, t) => String(t).length * 20;
const textsOf = (plan) => plan.texts.map((t) => t.text);

const CREDIT = { author: 'Ana Pérez', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0', pageUrl: 'https://commons.wikimedia.org/wiki/File:Vizcaya.jpg' };
const PHOTO = { urls: ['https://upload.example/vizcaya.jpg'], credit: CREDIT };
const CREDIT_LINE = 'Photo: Ana Pérez, CC BY-SA 4.0';

beforeEach(() => {
  google.peek.mockClear();
  google.load.mockClear();
});

describe('storyPlan', () => {
  it('a check-in: the place, the points it paid, the city and the date', () => {
    const plan = storyPlan({ variant: 'checkin', title: 'Vizcaya Museum', points: 100, city: 'Miami', date: new Date(2026, 11, 15) }, measure);
    expect(plan.width).toBe(1080);
    expect(plan.height).toBe(1920);
    expect(textsOf(plan)).toEqual(['Landmark Hunters', 'CHECKED IN', 'Vizcaya Museum', '+100 points', 'Miami', 'December 15, 2026', 'landmarkhunters.com']);
  });

  it('leaves out what it was not given: no points line for a check-in that paid none, no date', () => {
    const plan = storyPlan({ variant: 'checkin', title: 'Vizcaya', points: 0 }, measure);
    expect(textsOf(plan)).toEqual(['Landmark Hunters', 'CHECKED IN', 'Vizcaya', 'landmarkhunters.com']);
    expect(textsOf(plan).join(' ')).not.toMatch(/point/);
  });

  it('a trip: name and stops, no points unless passed', () => {
    expect(storyStatLines('trip', { visited: 3, stops: 5 })).toEqual(['3 of 5 stops visited']);
    expect(storyStatLines('trip', { visited: 1 })).toEqual(['1 stop visited']);
    expect(storyStatLines('trip', { visited: 3, stops: 5, points: 250 })).toEqual(['3 of 5 stops visited', '+250 points']);
    const plan = storyPlan({ variant: 'trip', title: 'Miami', visited: 3, stops: 5 }, measure);
    expect(textsOf(plan)).toContain('TRIP');
    expect(textsOf(plan)).toContain('Miami');
  });

  it('a profile: username, level and points, cities, from real stats only', () => {
    expect(storyStatLines('profile', { level: 4, points: 1250, cities: 3 })).toEqual(['Level 4 · 1,250 points', '3 cities']);
    expect(storyStatLines('profile', { level: 1, points: 0, cities: 1 })).toEqual(['Level 1 · 0 points', '1 city']);
    // The rank name (lib/ranks.js) takes the level line to itself.
    expect(storyStatLines('profile', { level: 7, rank: 'Voyager', points: 1250, cities: 3 })).toEqual(['Level 7 · Voyager', '1,250 points', '3 cities']);
    // Missing or broken numbers drop their line instead of showing a guess.
    expect(storyStatLines('profile', { level: NaN, points: undefined, cities: null })).toEqual([]);
  });

  it('keeps every line inside the side margins and above the footer', () => {
    // About what Inter 800 at 96 px measures: 50 px a character.
    const wide = (f, t) => String(t).length * (/96px/.test(f) ? 50 : 20);
    const plan = storyPlan({ variant: 'checkin', title: 'A very long place name that goes on and on and on, well past three full lines of the big title text', points: 10 }, wide);
    const title = plan.texts.filter((t) => /800 96px/.test(t.font));
    expect(title.length).toBeLessThanOrEqual(3);
    expect(title[title.length - 1].text.endsWith('…')).toBe(true);
    for (const t of plan.texts) expect(wide(t.font, t.text)).toBeLessThanOrEqual(STORY_WIDTH - 80 * 2);
    const footer = plan.texts[plan.texts.length - 1];
    for (const t of plan.texts.slice(1, -1)) expect(t.y).toBeLessThan(footer.y);
  });

  it('keeps only real photo URLs, and only for a credited photo', () => {
    expect(storyPlan({ title: 'x', photo: { urls: ['https://a/1.jpg', '', null, 'https://a/1.jpg'], credit: CREDIT } }, measure).photoUrls).toEqual(['https://a/1.jpg']);
    expect(storyPlan({ title: 'x', photo: { urls: ['https://a/1.jpg'], credit: null } }, measure).photoUrls).toEqual([]);
    expect(storyPlan({ title: 'x', photo: ownPhoto('blob:mine') }, measure).photoUrls).toEqual(['blob:mine']);
    expect(ownPhoto(null)).toBeNull();
  });

  it("lays out the photo's credit under the text, above the footer", () => {
    const plan = storyPlan({ variant: 'checkin', title: 'Vizcaya', points: 100, photo: PHOTO }, measure);
    const credit = plan.texts.filter((t) => t.credit);
    expect(credit.map((t) => t.text)).toEqual([CREDIT_LINE]);
    const footer = plan.texts[plan.texts.length - 1];
    const points = plan.texts.find((t) => t.text === '+100 points');
    expect(credit[0].y).toBeGreaterThan(points.y);
    expect(credit[0].y).toBeLessThan(footer.y);
    // Legible: 28 px on a 1080 px wide story.
    expect(credit[0].font).toMatch(/28px/);
  });

  it('a long credit wraps whole, up to three lines', () => {
    const long = { ...CREDIT, author: 'A photographer with a very long name and a studio name after it, and more' };
    const plan = storyPlan({ title: 'x', photo: { urls: ['u'], credit: long } }, measure);
    const credit = plan.texts.filter((t) => t.credit);
    expect(credit.length).toBeGreaterThan(1);
    expect(credit.length).toBeLessThanOrEqual(3);
    for (const t of credit) expect(measure(t.font, t.text)).toBeLessThanOrEqual(STORY_WIDTH - 80 * 2);
  });

  it('words the credit as the app does', () => {
    expect(photoCreditText(CREDIT)).toBe(CREDIT_LINE);
    expect(photoCreditText({ author: '', license: 'Public domain' })).toBe('Photo: Wikimedia Commons, Public domain');
    expect(photoCreditText(null)).toBeNull();
  });
});

describe('wrapLines', () => {
  it('wraps by width and cuts the last line with an ellipsis', () => {
    const m = (t) => t.length * 10;
    expect(wrapLines('one two three', 1000, m)).toEqual(['one two three']);
    expect(wrapLines('one two three', 70, m)).toEqual(['one two', 'three']);
    const cut = wrapLines('aa bb cc dd ee', 50, m, 2);
    expect(cut).toHaveLength(2);
    expect(cut[1].endsWith('…')).toBe(true);
  });
});

describe('renderStory', () => {
  it('builds a 1080 x 1920 PNG over the place photo, asked for with CORS', async () => {
    const { fake, logoImg, d } = deps();
    const { blob, usedPhoto } = await renderStory({ variant: 'checkin', title: 'Vizcaya', points: 100, photo: PHOTO }, d);
    expect(d.createCanvas).toHaveBeenCalledWith(STORY_WIDTH, STORY_HEIGHT);
    expect(fake.canvas.width).toBe(1080);
    expect(fake.canvas.height).toBe(1920);
    expect(fake.canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/png');
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('image/png');
    expect(usedPhoto).toBe(true);
    expect(d.loadImage).toHaveBeenCalledWith('https://upload.example/vizcaya.jpg', { crossOrigin: true });
    const drawn = fake.calls.filter((c) => c.op === 'drawImage');
    expect(drawn[0].img.src).toBe('https://upload.example/vizcaya.jpg');
    // Covers the whole canvas.
    expect(drawn[0].args.slice(4)).toEqual([0, 0, 1080, 1920]);
    expect(drawn.some((c) => c.img === logoImg)).toBe(true);
    // White text only, on the dark gradient.
    const texts = fake.calls.filter((c) => c.op === 'fillText');
    expect(new Set(texts.map((t) => t.fillStyle))).toEqual(new Set(['#FFFFFF']));
    expect(texts.map((t) => t.text)).toEqual(expect.arrayContaining(['Vizcaya', '+100 points', 'Landmark Hunters']));
    // The stored photo is credited on the image.
    expect(texts.map((t) => t.text)).toContain(CREDIT_LINE);
  });

  it('falls back to the gradient card when the photo fails to load', async () => {
    const { fake, logoImg, d } = deps({ photo: 'fail' });
    const { blob, usedPhoto } = await renderStory({ variant: 'checkin', title: 'Vizcaya', photo: { urls: ['https://a/1.jpg', 'https://a/2.jpg'], credit: CREDIT } }, d);
    expect(usedPhoto).toBe(false);
    // No photo, no credit line.
    expect(fake.calls.filter((c) => c.op === 'fillText').map((c) => c.text)).not.toContain(CREDIT_LINE);
    expect(blob.type).toBe('image/png');
    // Both candidates tried, then nothing but the logo drawn as an image.
    expect(d.loadImage).toHaveBeenCalledWith('https://a/2.jpg', { crossOrigin: true });
    expect(fake.calls.filter((c) => c.op === 'drawImage').map((c) => c.img)).toEqual([logoImg]);
    expect(fake.calls.some((c) => c.op === 'radialGradient')).toBe(true);
  });

  it('redraws with the gradient when the photo taints the canvas', async () => {
    const { fake, d } = deps({ taint: true });
    const { blob, usedPhoto, plan } = await renderStory({ variant: 'checkin', title: 'Vizcaya', photo: { urls: ['https://no-cors.example/p.jpg'], credit: CREDIT } }, d);
    expect(usedPhoto).toBe(false);
    expect(blob.type).toBe('image/png');
    expect(fake.canvas.toBlob).toHaveBeenCalledTimes(2);
    expect(plan.texts.some((t) => t.credit)).toBe(false);
  });

  it('never loads a photo it was not given (the profile card)', async () => {
    const { d } = deps();
    const blob = await createShareImage({ variant: 'profile', title: '@ana', level: 2, points: 300, cities: 1 }, d);
    expect(blob.type).toBe('image/png');
    expect(d.loadImage.mock.calls.map((c) => c[0])).toEqual([LOGO_SRC]);
  });
});

describe('storedPhoto', () => {
  it('a stored photo with its credit on file: direct upload.wikimedia.org URLs first, Special:FilePath last', () => {
    const src = 'https://commons.wikimedia.org/wiki/Special:FilePath/Crandon_Park_Modified.jpg?width=1200';
    // The catalog has this one's credit (IMAGE_CREDITS comes first).
    const photo = storedPhoto({ name: 'Crandon Park', images: [src] });
    expect(photo.credit).toEqual(IMAGE_CREDITS[src]);
    expect(photo.urls).toEqual([
      'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c9/Crandon_Park_Modified.jpg/1920px-Crandon_Park_Modified.jpg',
      'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c9/Crandon_Park_Modified.jpg/1280px-Crandon_Park_Modified.jpg',
      'https://upload.wikimedia.org/wikipedia/commons/c/c9/Crandon_Park_Modified.jpg',
      src,
    ]);
  });

  it('an upload.wikimedia.org original: its thumbnails first, then the original, then Special:FilePath', () => {
    const src = 'https://upload.wikimedia.org/wikipedia/commons/c/c9/Crandon_Park_Modified.jpg';
    const photo = storedPhoto({ name: 'Crandon Park', images: [src], imageCredits: { [src]: CREDIT } });
    expect(photo.urls[0]).toMatch(/\/thumb\/c\/c9\/Crandon_Park_Modified\.jpg\/1920px-/);
    expect(photo.urls).toContain(src);
    expect(photo.urls[photo.urls.length - 1]).toMatch(/Special:FilePath/);
  });

  it("reads the catalog's credits (IMAGE_CREDITS)", () => {
    const [src, credit] = Object.entries(IMAGE_CREDITS)[0];
    const photo = storedPhoto({ name: 'x', images: [src] });
    expect(photo.credit).toEqual(credit);
    expect(photo.urls[0]).toMatch(/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/thumb\//);
    expect(photo.urls[photo.urls.length - 1]).toBe(src);
  });

  it('no stored photo, or one with no credit on file: nothing (the gradient card)', () => {
    expect(storedPhoto({ name: 'B', lat: 1, lng: 2 })).toBeNull();
    expect(storedPhoto({ name: 'C', images: ['https://example.com/uncredited.jpg'] })).toBeNull();
    expect(storedPhoto(null)).toBeNull();
  });

  it('never asks for, or uses, a Google Places photo', async () => {
    google.peek.mockReturnValue({ url: 'https://lh3.googleusercontent.com/places/abc' });
    google.load.mockResolvedValue({ url: 'https://lh3.googleusercontent.com/places/abc' });
    const place = { name: 'No stored photo', lat: 25.74, lng: -80.21 };
    expect(storedPhoto(place)).toBeNull();
    const { d } = deps();
    await renderStory({ variant: 'checkin', title: place.name, photo: storedPhoto(place) }, d);
    expect(google.peek).not.toHaveBeenCalled();
    expect(google.load).not.toHaveBeenCalled();
    expect(d.loadImage.mock.calls.map((c) => c[0])).toEqual([LOGO_SRC]);
    expect(d.loadImage.mock.calls.some((c) => /google/.test(c[0]))).toBe(false);
  });
});
