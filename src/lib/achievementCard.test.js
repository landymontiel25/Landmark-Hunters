// @vitest-environment jsdom
// The achievement card (item 20, 2026-12-18): a 1080 x 1350 PNG after a
// check-in or a new itinerary, with only the real numbers it is given,
// stored photos only (credited), and the branded card when they fail.
import { describe, it, expect, vi } from 'vitest';
import { cardLines, cardPlan, collageTiles, photosCreditText, shortCreditText, BAND_COLOR, PHOTO_SHARE, renderAchievementCard, CARD_HEIGHT, CARD_WIDTH, WORDMARK_SRC } from './achievementCard';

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
    beginPath: () => {},
    roundRect: (...a) => calls.push({ op: 'roundRect', args: a, fillStyle: ctx.fillStyle }),
    fill: () => {},
    createLinearGradient: () => gradient(),
    createRadialGradient: (...a) => (calls.push({ op: 'radialGradient', args: a }), gradient()),
  };
  let exports = 0;
  const canvas = {
    width: 0,
    height: 0,
    getContext: (kind) => (kind === '2d' ? ctx : null),
    toBlob: vi.fn((cb, type) => {
      exports += 1;
      if (taintOnFirstExport && exports === 1) throw Object.assign(new Error('tainted'), { name: 'SecurityError' });
      cb(new Blob(['png'], { type }));
    }),
  };
  return { canvas, calls };
}

function deps({ failUrls = [], taint = false, noWordmark = false } = {}) {
  const fake = fakeCanvas({ taintOnFirstExport: taint });
  const wordmark = { naturalWidth: 272, naturalHeight: 90, src: 'wordmark' };
  const loadImage = vi.fn(async (src, opts) => {
    if (src === WORDMARK_SRC) {
      if (noWordmark) throw new Error('no');
      return wordmark;
    }
    if (failUrls.includes(src)) throw new Error('load failed');
    return { naturalWidth: 2000, naturalHeight: 1500, src, opts };
  });
  const createCanvas = vi.fn((w, h) => Object.assign(fake.canvas, { width: w, height: h }));
  return { fake, wordmark, d: { createCanvas, loadImage, loadFonts: async () => {} } };
}

const measure = (_f, t) => String(t).length * 20;
const textsOf = (plan) => plan.texts.map((t) => t.text);
const credit = (author) => ({ author, license: 'CC BY-SA 4.0' });
const photo = (url, author = 'Ana Pérez') => ({ urls: [url], credit: credit(author) });

describe('cardLines', () => {
  it('a check-in: kicker, place, points with the total, city and date', () => {
    expect(cardLines({ variant: 'checkin', title: 'Vizcaya', points: 100, total: 1250, city: 'Miami', date: new Date(2026, 11, 18) })).toEqual({
      kicker: 'Checked in at',
      title: 'Vizcaya',
      stats: ['+100 points · 1,250 total'],
      invite: null,
      meta: 'Miami · December 18, 2026',
    });
  });

  it('a check-in that paid nothing still shows the total; no total, just the points', () => {
    expect(cardLines({ variant: 'checkin', title: 'x', points: 0, total: 900 }).stats).toEqual(['900 points total']);
    expect(cardLines({ variant: 'checkin', title: 'x', points: 100, total: null }).stats).toEqual(['+100 points']);
    expect(cardLines({ variant: 'checkin', title: 'x' }).stats).toEqual([]);
  });

  it('a solo itinerary: the sentence, stops, the invite to make it a duo', () => {
    const l = cardLines({ variant: 'solo', city: 'Park City', stops: 5, date: new Date(2026, 11, 18) });
    expect(l.kicker).toBe('New itinerary');
    expect(l.title).toBe('I made a Park City itinerary on Landmark Hunters');
    expect(l.stats).toEqual(['5 stops']);
    expect(l.invite).toBe('Join me and we can make it a duo itinerary.');
    expect(l.meta).toBe('December 18, 2026');
  });

  it('a group itinerary: added, and I want to add you', () => {
    const l = cardLines({ variant: 'group', city: 'Abacos', stops: 1 });
    expect(l.kicker).toBe('Group itinerary');
    expect(l.title).toBe('I added an Abacos itinerary on Landmark Hunters');
    expect(l.stats).toEqual(['1 stop']);
    expect(l.invite).toBe('I want to add you.');
  });

  it('an itinerary leaves the points line off until the server says what it paid', () => {
    expect(cardLines({ variant: 'solo', city: 'Miami', stops: 3, total: 1250 }).stats).toEqual(['3 stops']);
    expect(cardLines({ variant: 'solo', city: 'Miami', stops: 3, points: 100, total: 1350 }).stats).toEqual(['3 stops', '+100 points · 1,350 total']);
  });
});

describe('cardPlan', () => {
  it('lays the lines out in order, inside the margins, above the footer', () => {
    const plan = cardPlan({ variant: 'checkin', title: 'Vizcaya Museum', points: 100, total: 1250, city: 'Miami', date: new Date(2026, 11, 18) }, measure);
    expect(plan.width).toBe(1080);
    expect(plan.height).toBe(1350);
    expect(textsOf(plan)).toEqual(['CHECKED IN AT', 'Vizcaya Museum', '+100 points · 1,250 total', 'Miami · December 18, 2026', 'landmarkhunters.com']);
    const footer = plan.texts[plan.texts.length - 1];
    for (const t of plan.texts.slice(0, -1)) expect(t.y).toBeLessThan(footer.y);
    for (const t of plan.texts) expect(measure(t.font, t.text)).toBeLessThanOrEqual(CARD_WIDTH - 72 * 2);
    // The plate and the text never meet.
    expect(plan.texts[0].y).toBeGreaterThan(plan.plate.y + plan.plate.h);
    expect(plan.bar.y).toBeLessThan(plan.texts[0].y);
  });

  it("the place's name as big as fits, at most three lines", () => {
    const wide = (f, t) => String(t).length * (/800 (112|92)px/.test(f) ? 60 : 20);
    const plan = cardPlan({ variant: 'checkin', title: 'A very long place name that goes on and on well past the lines it has', points: 10 }, wide);
    const title = plan.texts.filter((t) => /^800 /.test(t.font));
    expect(title.length).toBeLessThanOrEqual(3);
    expect(title[0].font).toMatch(/92px/);
    for (const t of plan.texts) expect(wide(t.font, t.text)).toBeLessThanOrEqual(CARD_WIDTH - 72 * 2);
  });

  it('an itinerary: sentence, stops, invite and date', () => {
    const plan = cardPlan({ variant: 'solo', city: 'Park City', stops: 5, date: new Date(2026, 11, 18) }, measure);
    const all = textsOf(plan).join(' | ');
    expect(textsOf(plan)[0]).toBe('NEW ITINERARY');
    expect(all).toContain('5 stops');
    expect(all).toContain('Join me and we can make it a duo itinerary.');
    expect(all).toContain('December 18, 2026');
    // The sentence is wrapped, not cut.
    const title = plan.texts.filter((t) => /^800 /.test(t.font)).map((t) => t.text).join(' ');
    expect(title).toBe('I made a Park City itinerary on Landmark Hunters');
  });

  it('credits every photo drawn, and lays out a collage of up to three', () => {
    const plan = cardPlan({ variant: 'solo', city: 'Miami', photos: [photo('a', 'A'), photo('b', 'B'), photo('c', 'C'), photo('d', 'D')] }, measure);
    expect(plan.tiles).toHaveLength(3);
    const creditText = plan.texts.filter((t) => t.credit).map((t) => t.text).join(' ');
    expect(creditText).toBe('Photos: A, B, C (CC BY-SA 4.0)');
    // A check-in draws one photo.
    expect(cardPlan({ variant: 'checkin', title: 'x', photos: [photo('a'), photo('b')] }, measure).tiles).toHaveLength(1);
    // No credit, no photo, unless it is the traveler's own.
    expect(cardPlan({ variant: 'checkin', title: 'x', photos: [{ urls: ['a'], credit: null }] }, measure).tiles).toHaveLength(0);
    const own = cardPlan({ variant: 'checkin', title: 'x', photos: [{ urls: ['mine.jpg'], own: true }] }, measure);
    expect(own.tiles).toHaveLength(1);
    expect(own.texts.some((t) => t.credit)).toBe(false);
  });
});

describe('the itinerary card: words on a solid band, never across the photos', () => {
  // About what Inter measures: 0.55 em a character.
  const inter = (f, t) => String(t).length * Number(/(\d+)px/.exec(f)[1]) * 0.55;
  const three = [photo('a', 'Leijurv'), photo('b', 'Richardmouser'), photo('c', 'Farragutful')];
  const cases = [
    { variant: 'solo', city: 'Park City', stops: 5, date: new Date(2026, 11, 18) },
    { variant: 'group', city: 'Park City', stops: 5, points: 100, total: 1450, date: new Date(2026, 11, 18) },
    { variant: 'solo', city: 'Lake Como and the villages around the lake', stops: 12, points: 100, total: 123456, date: new Date(2026, 11, 18) },
  ];

  it('the collage stays in the top part, and every line sits below it', () => {
    for (const c of cases) {
      const plan = cardPlan({ ...c, photos: three }, inter);
      expect(plan.photoHeight).toBeLessThanOrEqual(Math.round(CARD_HEIGHT * PHOTO_SHARE));
      for (const t of plan.tiles) expect(t.y + t.h).toBeLessThanOrEqual(plan.photoHeight);
      expect(plan.band).toEqual({ x: 0, y: plan.photoHeight, w: CARD_WIDTH, h: CARD_HEIGHT - plan.photoHeight, color: BAND_COLOR });
      for (const t of plan.texts) {
        const size = Number(/(\d+)px/.exec(t.font)[1]);
        // The top of each line (its cap height) is on the band, inside the card.
        expect(t.y - size).toBeGreaterThan(plan.photoHeight);
        expect(t.y).toBeLessThan(CARD_HEIGHT);
        expect(inter(t.font, t.text)).toBeLessThanOrEqual(CARD_WIDTH - 72 * 2);
      }
      // Lines never overlap.
      const ys = plan.texts.map((t) => t.y);
      expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    }
  });

  it('the usual card keeps the full 58% for its photos, with the plate on them', () => {
    const plan = cardPlan({ ...cases[0], photos: three }, inter);
    expect(plan.photoHeight).toBe(Math.round(CARD_HEIGHT * PHOTO_SHARE));
    expect(plan.plate.y + plan.plate.h).toBeLessThan(plan.photoHeight);
  });

  it('stops and points share a line, and the credit is one short line', () => {
    const plan = cardPlan({ ...cases[1], photos: three }, inter);
    expect(textsOf(plan)).toContain('5 stops · +100 points · 1,450 total');
    const credit = plan.texts.filter((t) => t.credit);
    expect(credit.map((t) => t.text)).toEqual(['Photos: Leijurv, Richardmouser, Farragutful (CC BY-SA 4.0)']);
  });

  it('a long credit takes two lines at 24 px or more', () => {
    const long = [photo('a', 'A photographer with a long name'), photo('b', 'Another photographer, studio'), photo('c', 'A third person with a long name')];
    const credit = cardPlan({ ...cases[0], photos: long }, inter).texts.filter((t) => t.credit);
    expect(credit.length).toBeLessThanOrEqual(2);
    for (const t of credit) expect(Number(/(\d+)px/.exec(t.font)[1])).toBeGreaterThanOrEqual(24);
  });

  it('words the short credit by license', () => {
    expect(shortCreditText([photo('a', 'A')])).toBe('Photo: A, CC BY-SA 4.0');
    expect(shortCreditText([{ credit: { author: 'A', license: 'CC0' } }, { credit: { author: 'B', license: 'CC BY 2.0' } }])).toBe('Photos: A (CC0), B (CC BY 2.0)');
    expect(shortCreditText([])).toBeNull();
  });
});

describe('collageTiles and photosCreditText', () => {
  it('tiles cover the card with a gap between them', () => {
    expect(collageTiles(1)).toEqual([{ x: 0, y: 0, w: CARD_WIDTH, h: CARD_HEIGHT }]);
    const two = collageTiles(2);
    expect(two[0].w + two[1].w + 6).toBe(CARD_WIDTH);
    const three = collageTiles(3);
    expect(three[0].h).toBe(CARD_HEIGHT);
    expect(three[1].h + three[2].h + 6).toBe(CARD_HEIGHT);
    expect(collageTiles(0)).toEqual([]);
  });

  it('words one or many credits', () => {
    expect(photosCreditText([photo('a', 'A')])).toBe('Photo: A, CC BY-SA 4.0');
    expect(photosCreditText([])).toBeNull();
  });
});

describe('renderAchievementCard', () => {
  it('draws a 1080 x 1350 PNG: the photo full bleed, the wordmark on its plate, white text', async () => {
    const { fake, wordmark, d } = deps();
    const { blob, usedPhoto } = await renderAchievementCard({ variant: 'checkin', title: 'Vizcaya', points: 100, total: 1250, photos: [photo('https://upload.example/v.jpg')] }, d);
    expect(d.createCanvas).toHaveBeenCalledWith(1080, 1350);
    expect(blob.type).toBe('image/png');
    expect(usedPhoto).toBe(true);
    expect(d.loadImage).toHaveBeenCalledWith('https://upload.example/v.jpg', { crossOrigin: true });
    const images = fake.calls.filter((c) => c.op === 'drawImage');
    expect(images[0].args.slice(4)).toEqual([0, 0, 1080, 1350]);
    expect(images.some((c) => c.img === wordmark)).toBe(true);
    const texts = fake.calls.filter((c) => c.op === 'fillText');
    expect(new Set(texts.map((t) => t.fillStyle))).toEqual(new Set(['#FFFFFF']));
    expect(texts.map((t) => t.text)).toEqual(expect.arrayContaining(['Vizcaya', '+100 points · 1,250 total', 'Photo: Ana Pérez, CC BY-SA 4.0']));
    // The plate is black.
    expect(fake.calls.find((c) => c.op === 'roundRect').fillStyle).toBe('#000000');
  });

  it('drops a photo that fails, and its credit; none left is the branded card', async () => {
    const { fake, d } = deps({ failUrls: ['b'] });
    const { plan, usedPhoto } = await renderAchievementCard({ variant: 'group', city: 'Miami', photos: [photo('a', 'A'), photo('b', 'B')] }, d);
    expect(usedPhoto).toBe(true);
    expect(plan.tiles).toHaveLength(1);
    expect(plan.texts.filter((t) => t.credit).map((t) => t.text)).toEqual(['Photo: A, CC BY-SA 4.0']);
    const none = deps({ failUrls: ['a'] });
    const out = await renderAchievementCard({ variant: 'solo', city: 'Miami', photos: [photo('a')] }, none.d);
    expect(out.usedPhoto).toBe(false);
    expect(none.fake.calls.some((c) => c.op === 'radialGradient')).toBe(true);
    expect(fake.calls.filter((c) => c.op === 'fillText').map((c) => c.text)).not.toContain('Photo: B, CC BY-SA 4.0');
  });

  it('redraws without the photo when it taints the canvas', async () => {
    const { fake, d } = deps({ taint: true });
    const { blob, usedPhoto, plan } = await renderAchievementCard({ variant: 'checkin', title: 'Vizcaya', photos: [photo('https://no-cors/p.jpg')] }, d);
    expect(usedPhoto).toBe(false);
    expect(blob.type).toBe('image/png');
    expect(plan.texts.some((t) => t.credit)).toBe(false);
    expect(fake.canvas.toBlob).toHaveBeenCalledTimes(2);
  });

  it('check-in: own photo first, landmark photo when the own one fails', async () => {
    const ok = deps();
    const first = await renderAchievementCard({ variant: 'checkin', title: 'Glitretind', photos: [{ urls: ['mine.jpg'], own: true }, photo('landmark.jpg')] }, ok.d);
    expect(first.usedPhoto).toBe(true);
    expect(ok.d.loadImage).toHaveBeenCalledWith('mine.jpg', { crossOrigin: true });
    expect(ok.d.loadImage).not.toHaveBeenCalledWith('landmark.jpg', { crossOrigin: true });
    expect(first.plan.texts.some((t) => t.credit)).toBe(false);
    const bad = deps({ failUrls: ['mine.jpg'] });
    const second = await renderAchievementCard({ variant: 'checkin', title: 'Glitretind', photos: [{ urls: ['mine.jpg'], own: true }, photo('landmark.jpg')] }, bad.d);
    expect(second.usedPhoto).toBe(true);
    expect(second.plan.texts.filter((t) => t.credit).map((t) => t.text)).toEqual(['Photo: Ana Pérez, CC BY-SA 4.0']);
  });

  it('writes the wordmark when its file does not load', async () => {
    const { fake, d } = deps({ noWordmark: true });
    await renderAchievementCard({ variant: 'solo', city: 'Miami' }, d);
    expect(fake.calls.filter((c) => c.op === 'fillText').map((c) => c.text)).toContain('Landmark Hunters');
  });
});
