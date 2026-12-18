import { browserCanvas, browserImage, canvasToBlob, formatStoryDate, loadFonts, photoCreditText, SITE_LABEL, withTimeout, wrapLines } from './shareImage';
import { cardKicker, cardPointsLine, itineraryCardInvite, itineraryCardTitle, stopsLine } from './achievementCopy';

// The achievement card (item 20, owner 2026-12-18): a 1080 x 1350 (4:5)
// PNG made after every check-in and every new itinerary, sized for WhatsApp
// and the feed (the 9:16 story stays in shareImage.js). Drawn on a canvas,
// no new dependencies, laid out apart from the drawing so the lines can be
// tested.
//   checkin:   the place's own stored photo full bleed, "CHECKED IN AT",
//              the place's name big, "+100 points · 1,250 total", the city
//              and the date.
//   itinerary: up to three stop photos as a collage (or the first one, or
//              none), "NEW ITINERARY" or "GROUP ITINERARY", "I made a Park
//              City itinerary on Landmark Hunters", "5 stops", the points
//              line once the server has said what it paid, the invite and
//              the date.
// Same photo rules as the story: only a stored photo whose author and
// license are on file (storedPhoto), credited on the image, loaded with
// CORS; never a Google Places photo. No photo, one that fails, or one that
// taints the canvas: the dark branded card instead, with no credit. Text is
// white on a dark gradient (design-language: text on photos), Inter only.
// The Landmark Hunters wordmark sits on its own black plate, top left (the
// dark-mode file, shown as is). Every number is one the caller passes in,
// from the server; a missing one leaves its line out.

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
export const WORDMARK_SRC = '/brand/landmark-hunters-logo-dark.png';

const FONT_FAMILY = "Inter, system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif";
const font = (weight, size) => `${weight} ${size}px ${FONT_FAMILY}`;

const SIDE = 72;
const TEXT_WIDTH = CARD_WIDTH - SIDE * 2;
const BLOCK_BOTTOM = 1212;
const FOOTER_BASELINE = 1282;
const GAP = 6;
const PHOTO_TIMEOUT_MS = 8000;
// The wordmark file is 272 x 90; drawn at 300 wide on a black plate.
const WORDMARK = { w: 300, h: 99 };
const PLATE = { x: 56, y: 56, padX: 18, padY: 12, r: 26 };
const GOLD = '#C9971A';

export const CARD_VARIANTS = ['checkin', 'solo', 'group'];
const variantOf = (v) => (CARD_VARIANTS.includes(v) ? v : 'checkin');

/** Where the photos go: 1 full bleed, 2 side by side, 3 one tall and two stacked. */
export function collageTiles(n, w = CARD_WIDTH, h = CARD_HEIGHT) {
  if (n <= 0) return [];
  if (n === 1) return [{ x: 0, y: 0, w, h }];
  if (n === 2) {
    const half = (w - GAP) / 2;
    return [
      { x: 0, y: 0, w: half, h },
      { x: half + GAP, y: 0, w: half, h },
    ];
  }
  const big = Math.round(w * 0.62);
  const rest = w - big - GAP;
  const half = (h - GAP) / 2;
  return [
    { x: 0, y: 0, w: big, h },
    { x: big + GAP, y: 0, w: rest, h: half },
    { x: big + GAP, y: half + GAP, w: rest, h: half },
  ];
}

/** "Photo: A, CC BY-SA 4.0" for one, "Photos: A, CC BY-SA 4.0; B, CC0" for more. */
export function photosCreditText(photos = []) {
  const parts = photos.map((p) => photoCreditText(p?.credit)).filter(Boolean);
  if (!parts.length) return null;
  if (parts.length === 1) return parts[0];
  return `Photos: ${parts.map((t) => t.replace(/^Photo: /, '')).join('; ')}`;
}

/**
 * The lines on the card, top to bottom (no layout), per variant:
 *   checkin: { title, points?, total?, city?, date? }
 *   solo / group: { city?, stops?, points?, total?, date? }  (points null: not known)
 */
export function cardLines(data = {}) {
  const variant = variantOf(data.variant);
  const date = formatStoryDate(data.date);
  if (variant === 'checkin') {
    return {
      kicker: cardKicker('checkin'),
      title: String(data.title || ''),
      stats: [cardPointsLine({ points: data.points, total: data.total })].filter(Boolean),
      invite: null,
      meta: [data.city, date].filter(Boolean).join(' · ') || null,
    };
  }
  return {
    kicker: cardKicker(variant),
    title: itineraryCardTitle(variant, data.city),
    stats: [stopsLine(data.stops), cardPointsLine({ points: data.points, total: data.total, needsPoints: true })].filter(Boolean),
    invite: itineraryCardInvite(variant),
    meta: date,
  };
}

// The biggest title size whose lines fit: the place's name as big as it
// can go, never more than three lines (four for an itinerary's sentence).
function fitTitle(text, measure, sizes, maxLines) {
  for (let i = 0; i < sizes.length; i += 1) {
    const size = sizes[i];
    const f = font(800, size);
    const last = i === sizes.length - 1;
    const lines = wrapLines(text, TEXT_WIDTH, (t) => measure(f, t), last ? maxLines : maxLines - 1);
    if (last || !lines[lines.length - 1]?.endsWith('…')) return { font: f, size, lines };
  }
  return null;
}

/**
 * Where everything goes. `data`: { variant, ...cardLines' data, photos? }
 * where photos are the storedPhoto() results to draw (only those that
 * loaded; plan again without the ones that did not). `measure(font, text)`.
 */
export function cardPlan(data, measure) {
  const variant = variantOf(data?.variant);
  const photos = (data?.photos || []).filter((p) => p && p.credit).slice(0, variant === 'checkin' ? 1 : 3);
  const lines = cardLines({ ...data, variant });
  const width = (f) => (t) => measure(f, t);

  const block = [];
  block.push({ bar: true, lineHeight: 8, gapAfter: 28 });
  block.push({ text: lines.kicker.toUpperCase(), font: font(600, 32), lineHeight: 40, letterSpacing: '0.12em', gapAfter: 14 });
  const title = variant === 'checkin' ? fitTitle(lines.title, measure, [112, 92], 3) : fitTitle(lines.title, measure, [84, 72], 4);
  const titleLine = Math.round(title.size * 1.06);
  title.lines.forEach((t, i) => block.push({ text: t, font: title.font, lineHeight: titleLine, letterSpacing: '-0.02em', gapAfter: i === title.lines.length - 1 ? 26 : 0 }));
  for (const s of lines.stats) block.push({ text: s, font: font(700, 46), lineHeight: 60 });
  if (lines.invite) {
    const inviteFont = font(500, 38);
    wrapLines(lines.invite, TEXT_WIDTH, width(inviteFont), 2).forEach((t, i) => block.push({ text: t, font: inviteFont, lineHeight: 50, gapBefore: i === 0 ? 6 : 0 }));
  }
  if (lines.meta) block.push({ text: lines.meta, font: font(500, 34), lineHeight: 46, gapBefore: 8 });

  const creditText = photosCreditText(photos);
  const creditFont = font(500, 26);
  const creditLines = creditText ? wrapLines(creditText, TEXT_WIDTH, width(creditFont), 3) : [];
  creditLines.forEach((t, i) => block.push({ text: t, font: creditFont, lineHeight: 34, gapBefore: i === 0 ? 22 : 0, credit: true }));

  const texts = [];
  let bar = null;
  const height = block.reduce((h, l) => h + (l.gapBefore || 0) + l.lineHeight + (l.gapAfter || 0), 0);
  let y = BLOCK_BOTTOM - height;
  for (const l of block) {
    y += l.gapBefore || 0;
    if (l.bar) bar = { x: SIDE, y: Math.round(y), w: 72, h: 8 };
    else texts.push({ text: l.text, x: SIDE, y: Math.round(y + l.lineHeight * 0.78), font: l.font, ...(l.letterSpacing ? { letterSpacing: l.letterSpacing } : {}), ...(l.credit ? { credit: true } : {}) });
    y += l.lineHeight + (l.gapAfter || 0);
  }
  texts.push({ text: SITE_LABEL, x: SIDE, y: FOOTER_BASELINE, font: font(500, 30) });

  const plate = { x: PLATE.x, y: PLATE.y, w: WORDMARK.w + PLATE.padX * 2, h: WORDMARK.h + PLATE.padY * 2, r: PLATE.r };
  return {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    variant,
    lines,
    tiles: collageTiles(photos.length),
    photos,
    bar,
    plate,
    wordmark: { x: plate.x + PLATE.padX, y: plate.y + PLATE.padY, w: WORDMARK.w, h: WORDMARK.h },
    // Drawn only when the wordmark file does not load.
    wordmarkFallback: { text: 'Landmark Hunters', x: plate.x + PLATE.padX, y: plate.y + plate.h / 2 + 14, font: font(800, 40) },
    texts,
  };
}

// Scales an image to cover a box, cropped from its center.
function drawCover(ctx, img, { x, y, w, h }) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return false;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
  return true;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath?.();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else if (typeof ctx.moveTo === 'function') {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath?.();
  }
  if (typeof ctx.fill === 'function') ctx.fill();
  else ctx.fillRect(x, y, w, h);
}

function drawBrandBackground(ctx, w, h) {
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#2A1F05');
  base.addColorStop(0.5, '#14100A');
  base.addColorStop(1, '#050505');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(w * 0.82, h * 0.2, 0, w * 0.82, h * 0.2, w * 0.9);
  glow.addColorStop(0, 'rgba(201,151,26,0.38)');
  glow.addColorStop(1, 'rgba(201,151,26,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
}

/** Draws a plan. `images`: one loaded image per plan.tiles entry (none: the branded card). */
export function drawCard(ctx, plan, { images = [], wordmark = null } = {}) {
  const { width: w, height: h } = plan;
  ctx.clearRect?.(0, 0, w, h);
  let usedPhoto = false;
  if (plan.tiles.length && images.length === plan.tiles.length) {
    // The gaps between tiles are black.
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    plan.tiles.forEach((t, i) => {
      if (drawCover(ctx, images[i], t)) usedPhoto = true;
    });
  }
  if (!usedPhoto) drawBrandBackground(ctx, w, h);

  // Dark gradients: a light one at the top for the plate, a deep one under the text.
  const top = ctx.createLinearGradient(0, 0, 0, 340);
  top.addColorStop(0, 'rgba(0,0,0,0.5)');
  top.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, w, 340);
  const from = Math.round(h * 0.22);
  const bottom = ctx.createLinearGradient(0, h, 0, from);
  bottom.addColorStop(0, 'rgba(0,0,0,0.88)');
  bottom.addColorStop(0.5, 'rgba(0,0,0,0.62)');
  bottom.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, from, w, h - from);

  // The wordmark on its black plate.
  ctx.fillStyle = '#000000';
  roundRect(ctx, plan.plate.x, plan.plate.y, plan.plate.w, plan.plate.h, plan.plate.r);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (wordmark) ctx.drawImage(wordmark, plan.wordmark.x, plan.wordmark.y, plan.wordmark.w, plan.wordmark.h);
  else {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = plan.wordmarkFallback.font;
    ctx.fillText(plan.wordmarkFallback.text, plan.wordmarkFallback.x, plan.wordmarkFallback.y);
  }

  // The gold mark over the kicker: progress, the brand's one accent. Never text.
  if (plan.bar) {
    ctx.fillStyle = GOLD;
    roundRect(ctx, plan.bar.x, plan.bar.y, plan.bar.w, plan.bar.h, plan.bar.h / 2);
  }

  ctx.fillStyle = '#FFFFFF';
  for (const t of plan.texts) {
    ctx.font = t.font;
    if ('letterSpacing' in ctx) ctx.letterSpacing = t.letterSpacing || '0px';
    ctx.fillText(t.text, t.x, t.y);
  }
  return usedPhoto;
}

async function loadPhoto(photo, loadImage) {
  const urls = [...new Set((photo?.urls || []).filter((u) => typeof u === 'string' && u))];
  for (const url of urls) {
    const img = await withTimeout(loadImage(url, { crossOrigin: true }), PHOTO_TIMEOUT_MS).catch(() => null);
    if (img) return img;
  }
  return null;
}

/**
 * Renders the card. Returns { blob, usedPhoto, plan }. `data.photos`: the
 * storedPhoto() results to try (nulls skipped). `deps` swaps the canvas and
 * loader (tests): { createCanvas, loadImage, loadFonts }.
 */
export async function renderAchievementCard(data, deps = {}) {
  const createCanvas = deps.createCanvas || browserCanvas;
  const loadImage = deps.loadImage || browserImage;
  await (deps.loadFonts || loadFonts)();
  const canvas = createCanvas(CARD_WIDTH, CARD_HEIGHT);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error("Couldn't make the image on this device.");
  const measure = (f, t) => {
    ctx.font = f;
    return ctx.measureText(t).width;
  };
  const variant = variantOf(data?.variant);
  const wanted = (data?.photos || []).filter((p) => p && p.credit && p.urls?.length).slice(0, variant === 'checkin' ? 1 : 3);
  const wordmarkP = loadImage(WORDMARK_SRC).catch(() => null);
  const loaded = (await Promise.all(wanted.map((p) => loadPhoto(p, loadImage).then((img) => (img ? { img, photo: p } : null))))).filter(Boolean);
  const wordmark = await wordmarkP;

  // Only the photos that loaded are drawn, and only they are credited.
  let plan = cardPlan({ ...data, photos: loaded.map((l) => l.photo) }, measure);
  let usedPhoto = drawCard(ctx, plan, { images: loaded.map((l) => l.img), wordmark });
  let blob = await canvasToBlob(canvas).catch((e) => {
    if (!usedPhoto) throw e;
    return null;
  });
  if (!blob) {
    // A photo tainted the canvas after all: the branded card instead.
    plan = cardPlan({ ...data, photos: [] }, measure);
    usedPhoto = drawCard(ctx, plan, { images: [], wordmark });
    blob = await canvasToBlob(canvas);
  }
  return { blob, usedPhoto, plan };
}

/** The card as a PNG Blob (see renderAchievementCard). */
export async function createAchievementCard(data, deps) {
  return (await renderAchievementCard(data, deps)).blob;
}
