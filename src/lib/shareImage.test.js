// @vitest-environment jsdom
// The share image (item 20): a 1080 x 1920 PNG with only the real data it's
// given, the place's real photo when it loads with CORS, else the gradient.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ peek: undefined, load: null }));
vi.mock('./placePhoto', () => ({
  peekPlacePhoto: () => h.peek,
  loadPlacePhoto: (...a) => h.load(...a),
}));

import { createShareImage, placePhotoUrls, renderStory, storyPlan, storyStatLines, wrapLines, LOGO_SRC, STORY_HEIGHT, STORY_WIDTH } from './shareImage';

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

beforeEach(() => {
  h.peek = undefined;
  h.load = vi.fn(async () => null);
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

  it('keeps only real photo URLs', () => {
    expect(storyPlan({ title: 'x', photoUrls: ['https://a/1.jpg', '', null, 'https://a/1.jpg'] }, measure).photoUrls).toEqual(['https://a/1.jpg']);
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
    const { blob, usedPhoto } = await renderStory({ variant: 'checkin', title: 'Vizcaya', points: 100, photoUrls: ['https://upload.example/vizcaya.jpg'] }, d);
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
  });

  it('falls back to the gradient card when the photo fails to load', async () => {
    const { fake, logoImg, d } = deps({ photo: 'fail' });
    const { blob, usedPhoto } = await renderStory({ variant: 'checkin', title: 'Vizcaya', photoUrls: ['https://a/1.jpg', 'https://a/2.jpg'] }, d);
    expect(usedPhoto).toBe(false);
    expect(blob.type).toBe('image/png');
    // Both candidates tried, then nothing but the logo drawn as an image.
    expect(d.loadImage).toHaveBeenCalledWith('https://a/2.jpg', { crossOrigin: true });
    expect(fake.calls.filter((c) => c.op === 'drawImage').map((c) => c.img)).toEqual([logoImg]);
    expect(fake.calls.some((c) => c.op === 'radialGradient')).toBe(true);
  });

  it('redraws with the gradient when the photo taints the canvas', async () => {
    const { fake, d } = deps({ taint: true });
    const { blob, usedPhoto } = await renderStory({ variant: 'checkin', title: 'Vizcaya', photoUrls: ['https://no-cors.example/p.jpg'] }, d);
    expect(usedPhoto).toBe(false);
    expect(blob.type).toBe('image/png');
    expect(fake.canvas.toBlob).toHaveBeenCalledTimes(2);
  });

  it('never loads a photo it was not given (the profile card)', async () => {
    const { d } = deps();
    const blob = await createShareImage({ variant: 'profile', title: '@ana', level: 2, points: 300, cities: 1 }, d);
    expect(blob.type).toBe('image/png');
    expect(d.loadImage.mock.calls.map((c) => c[0])).toEqual([LOGO_SRC]);
  });
});

describe('placePhotoUrls', () => {
  it("a stored photo first (as the tiles load it, then the original)", async () => {
    const src = 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Vizcaya.jpg';
    const urls = await placePhotoUrls({ name: 'Vizcaya', images: [src] });
    expect(urls[urls.length - 1]).toBe(src);
    expect(urls[0]).toMatch(/Special:FilePath/);
    expect(h.load).not.toHaveBeenCalled();
  });

  it("else the place-photo lookup's photo, else nothing", async () => {
    h.peek = { url: 'https://photos.example/known.jpg' };
    expect(await placePhotoUrls({ name: 'A', lat: 1, lng: 2 })).toEqual(['https://photos.example/known.jpg']);
    h.peek = undefined;
    h.load = vi.fn(async () => ({ url: 'https://photos.example/looked-up.jpg' }));
    expect(await placePhotoUrls({ name: 'B', lat: 1, lng: 2 })).toEqual(['https://photos.example/looked-up.jpg']);
    h.peek = null; // a definite "no photo"
    expect(await placePhotoUrls({ name: 'C', lat: 1, lng: 2 })).toEqual([]);
    expect(await placePhotoUrls(null)).toEqual([]);
  });
});
