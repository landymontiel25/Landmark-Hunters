import { displayPhotoUrl } from './commonsFilePath';
import { commonsUploadUrls } from './commonsUpload';
import { commonsCreditFor } from '../components/CommonsCredit';

// The share image (item 20, 2026-12-15): a 1080 x 1920 story-format PNG for
// a finished trip, a check-in or your profile, drawn on a canvas (no new
// dependencies). The background is the place's own stored photo (Wikimedia
// Commons and the like), only one whose author and license are on file, and
// the image then carries its "Photo: <author>, <license>" credit. Never a
// Google Places photo: Google's terms don't allow sending those out of the
// app (decision, 2026-12-15). No credited stored photo, or one that won't
// load or would taint the canvas (no CORS): a dark branded gradient instead,
// with no credit line. Over the photo: a dark gradient for legibility, white
// text (design-language: text on a photo is white on a dark gradient), the
// LH logo and the wordmark. Every number on it is one the caller passes in;
// a value that's missing leaves its line out, never a guess.

export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;
export const LOGO_SRC = '/logo.png';
export const SITE_LABEL = 'landmarkhunters.com';

const FONT_FAMILY = "Inter, system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif";
const font = (weight, size) => `${weight} ${size}px ${FONT_FAMILY}`;

// Instagram and Facebook draw their own bars over the top ~250 px and the
// bottom ~340 px of a story, so the logo and the text stay inside.
const SIDE = 80;
const LOGO_TOP = 200;
const LOGO_SIZE = 104;
const BLOCK_BOTTOM = 1560;
const FOOTER_BASELINE = 1700;
const CREDIT_FONT_SIZE = 28;
const CREDIT_LINE = 36;
const TEXT_WIDTH = STORY_WIDTH - SIDE * 2;
const PHOTO_TIMEOUT_MS = 8000;

// hunt: a place's own page shares it as the next one to go find (the hunt
// card), before anyone has checked in there.
const KICKER = { trip: 'Trip', checkin: 'Checked in', profile: 'Explorer', hunt: 'Next hunt' };

/** "Photo: <author>, <license>" for a stored photo's credit (as CommonsCredit words it), or null. */
export function photoCreditText(credit) {
  if (!credit) return null;
  return `Photo: ${credit.author || 'Wikimedia Commons'}${credit.license ? `, ${credit.license}` : ''}`;
}

const isCount = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** "December 15, 2026" (a Date, a timestamp or an ISO string; null when it isn't one). */
export function formatStoryDate(date) {
  const d = date instanceof Date ? date : date != null ? new Date(date) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

/**
 * The lines under the title, per variant, from real values only:
 *   trip:    { visited, stops?, points? }   "3 of 5 stops visited", "+250 points"
 *   checkin: { points?, city? }             "+100 points", "Miami"
 *   hunt:    { city? }                      "Miami"
 *   profile: { level?, rank?, points?, cities? }   "Level 4 · Adventurer", "1,250 points", "3 cities"
 *            (no rank name: "Level 4 · 1,250 points")
 */
export function storyStatLines(variant, data = {}) {
  const lines = [];
  if (variant === 'trip') {
    if (isCount(data.visited) && isCount(data.stops) && data.stops >= data.visited) lines.push(`${data.visited.toLocaleString('en-US')} of ${plural(data.stops, 'stop')} visited`);
    else if (isCount(data.visited)) lines.push(`${plural(data.visited, 'stop')} visited`);
    if (isCount(data.points) && data.points > 0) lines.push(`+${plural(data.points, 'point')}`);
  } else if (variant === 'checkin') {
    if (isCount(data.points) && data.points > 0) lines.push(`+${plural(data.points, 'point')}`);
    if (data.city) lines.push(String(data.city));
  } else if (variant === 'hunt') {
    if (data.city) lines.push(String(data.city));
  } else if (variant === 'profile') {
    const parts = [];
    const level = isCount(data.level) && data.level > 0;
    // A rank name (lib/ranks.js) gets the level line to itself: "Level 20 ·
    // Legendary Landmark Hunter" and the points together would overrun.
    if (level && data.rank) lines.push(`Level ${data.level} · ${data.rank}`);
    else if (level) parts.push(`Level ${data.level}`);
    if (isCount(data.points)) parts.push(plural(data.points, 'point'));
    if (parts.length) lines.push(parts.join(' · '));
    if (isCount(data.cities)) lines.push(plural(data.cities, 'city', 'cities'));
  }
  return lines;
}

// Breaks text into lines no wider than maxWidth (by `measure`), at most
// maxLines, the last one cut with an ellipsis when it doesn't all fit.
export function wrapLines(text, maxWidth, measure, maxLines = 3) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (let i = 0; i < words.length; i += 1) {
    const next = current ? `${current} ${words[i]}` : words[i];
    if (!current || measure(next) <= maxWidth) {
      current = next;
      continue;
    }
    lines.push(current);
    current = words[i];
    if (lines.length === maxLines) {
      current = null;
      break;
    }
  }
  if (current) lines.push(current);
  const all = words.join(' ');
  if (lines.length === maxLines && lines.join(' ') !== all) {
    let last = lines[maxLines - 1];
    while (last && measure(`${last}…`) > maxWidth) last = last.slice(0, -1).trimEnd();
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

/**
 * Where everything goes, before anything is drawn (kept apart from the
 * canvas so it can be tested). `data`:
 *   { variant: 'trip' | 'checkin' | 'profile' | 'hunt', title, photo?, date?, ...stats }
 * photo: { urls, credit } from storedPhoto(); its credit is laid out under
 * the text. Plan again without it when the photo isn't drawn.
 * `measure(font, text)` returns a width in px.
 */
export function storyPlan(data, measure) {
  const variant = KICKER[data?.variant] ? data.variant : 'checkin';
  const texts = [];
  const width = (f) => (t) => measure(f, t);

  // Top: the logo and the wordmark.
  const wordmarkFont = font(700, 44);
  texts.push({ text: 'Landmark Hunters', x: SIDE + LOGO_SIZE + 24, y: LOGO_TOP + LOGO_SIZE / 2 + 16, font: wordmarkFont });

  // The block above the footer, built top to bottom then moved down to it.
  const block = [];
  block.push({ text: KICKER[variant].toUpperCase(), font: font(600, 34), lineHeight: 44, letterSpacing: '0.08em', gapAfter: 16 });
  const titleFont = font(800, 96);
  const titleLines = wrapLines(data?.title || '', TEXT_WIDTH, width(titleFont), 3);
  titleLines.forEach((t, i) => block.push({ text: t, font: titleFont, lineHeight: 104, letterSpacing: '-0.02em', gapAfter: i === titleLines.length - 1 ? 28 : 0 }));
  for (const line of storyStatLines(variant, data)) block.push({ text: line, font: font(600, 48), lineHeight: 64 });
  const date = formatStoryDate(data?.date);
  if (date) block.push({ text: date, font: font(400, 38), lineHeight: 52, gapBefore: 12 });

  // The photo's credit, small but legible, right under the block (up to 3 lines).
  const creditText = photoCreditText(data?.photo?.credit);
  const creditFont = font(500, CREDIT_FONT_SIZE);
  const creditLines = creditText ? wrapLines(creditText, TEXT_WIDTH, width(creditFont), 3) : [];
  if (creditLines.length) {
    block.push({ text: creditLines[0], font: creditFont, lineHeight: CREDIT_LINE, gapBefore: 24, credit: true });
    for (const t of creditLines.slice(1)) block.push({ text: t, font: creditFont, lineHeight: CREDIT_LINE, credit: true });
  }

  const height = block.reduce((h, l) => h + (l.gapBefore || 0) + l.lineHeight + (l.gapAfter || 0), 0);
  let y = BLOCK_BOTTOM - height;
  for (const l of block) {
    y += l.gapBefore || 0;
    // Baseline about 0.78 of the way down the line box.
    texts.push({ text: l.text, x: SIDE, y: Math.round(y + l.lineHeight * 0.78), font: l.font, ...(l.letterSpacing ? { letterSpacing: l.letterSpacing } : {}), ...(l.credit ? { credit: true } : {}) });
    y += l.lineHeight + (l.gapAfter || 0);
  }

  texts.push({ text: SITE_LABEL, x: SIDE, y: FOOTER_BASELINE, font: font(500, 34) });

  // A stored photo is only drawn with its credit; the traveler's own
  // photo (own: true) needs none, it is theirs.
  const photoUrls = creditLines.length || data?.photo?.own ? [...new Set((data.photo.urls || []).filter((u) => typeof u === 'string' && u))] : [];
  return {
    width: STORY_WIDTH,
    height: STORY_HEIGHT,
    variant,
    photoUrls,
    logo: { x: SIDE, y: LOGO_TOP, size: LOGO_SIZE },
    texts,
  };
}

/**
 * The place's own stored photo for the share image: { urls, credit } (urls
 * to try, best first: the direct upload.wikimedia.org thumbnails and
 * original, which send CORS headers (commonsUpload.js), then
 * Special:FilePath as the tiles load it, whose redirect doesn't, last),
 * or null. Only a stored photo whose author and license are
 * on file (IMAGE_CREDITS or the place's own imageCredits), since it has to
 * be credited on the image. Never a Google Places photo (Google's terms), so
 * no lookup is ever made.
 */
export function storedPhoto(landmark) {
  const stored = landmark?.images?.[0] || null;
  if (!stored) return null;
  const credit = commonsCreditFor(landmark, stored);
  if (!credit) return null;
  return { urls: [...new Set([...commonsUploadUrls(stored), displayPhotoUrl(stored), stored].filter(Boolean))], credit };
}

/** The traveler's own photo of a place, for share images: no credit line. */
export function ownPhoto(url) {
  return url ? { urls: [url], own: true } : null;
}

// Shared with the achievement card (achievementCard.js).
export function browserCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function browserImage(src, { crossOrigin = false } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // Asked for with CORS, so drawing it keeps the canvas exportable; a
    // server that doesn't allow it fails the load instead of tainting.
    if (crossOrigin) img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image failed to load'));
    img.src = src;
  });
}

export const withTimeout = (p, ms) =>
  Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

export function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/png');
    } catch (e) {
      // A tainted canvas throws SecurityError here.
      reject(e);
    }
  });
}

// Scales the photo to cover the whole canvas, cropped from its center.
function drawCover(ctx, img, w, h) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return false;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, 0, 0, w, h);
  return true;
}

function drawGradientCard(ctx, w, h) {
  const base = ctx.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#2A1F05');
  base.addColorStop(0.45, '#14100A');
  base.addColorStop(1, '#050505');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  // A soft gold glow behind the logo: the brand, without a flood of color.
  const glow = ctx.createRadialGradient(w * 0.8, h * 0.18, 0, w * 0.8, h * 0.18, w * 0.9);
  glow.addColorStop(0, 'rgba(201,151,26,0.35)');
  glow.addColorStop(1, 'rgba(201,151,26,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
}

/** Draws a plan onto a 2D context. `photo` null draws the gradient card. */
export function drawStory(ctx, plan, { photo = null, logo = null } = {}) {
  const { width: w, height: h } = plan;
  ctx.clearRect?.(0, 0, w, h);
  const usedPhoto = !!photo && drawCover(ctx, photo, w, h);
  if (!usedPhoto) drawGradientCard(ctx, w, h);

  // The dark gradient: at the top for the logo, at the bottom for the text.
  const top = ctx.createLinearGradient(0, 0, 0, 520);
  top.addColorStop(0, 'rgba(0,0,0,0.55)');
  top.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, w, 520);
  const bottom = ctx.createLinearGradient(0, h, 0, h * 0.35);
  bottom.addColorStop(0, 'rgba(0,0,0,0.82)');
  bottom.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, h * 0.35, w, h * 0.65);

  if (logo) ctx.drawImage(logo, plan.logo.x, plan.logo.y, plan.logo.size, plan.logo.size);

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  for (const t of plan.texts) {
    ctx.font = t.font;
    if ('letterSpacing' in ctx) ctx.letterSpacing = t.letterSpacing || '0px';
    ctx.fillText(t.text, t.x, t.y);
  }
  return usedPhoto;
}

export async function loadFonts() {
  try {
    const fonts = typeof document !== 'undefined' ? document.fonts : null;
    if (!fonts?.load) return;
    await withTimeout(Promise.all([400, 500, 600, 700, 800].map((wt) => fonts.load(font(wt, 48)))), 2000);
  } catch {
    /* system font instead */
  }
}

/**
 * Renders the share image. Returns { blob, usedPhoto, plan }. `deps` swaps
 * the canvas and image loader (tests): { createCanvas(w, h), loadImage(src, { crossOrigin }) }.
 */
export async function renderStory(data, deps = {}) {
  const createCanvas = deps.createCanvas || browserCanvas;
  const loadImage = deps.loadImage || browserImage;
  await (deps.loadFonts || loadFonts)();
  const canvas = createCanvas(STORY_WIDTH, STORY_HEIGHT);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error("Couldn't make the image on this device.");
  const measure = (f, t) => {
    ctx.font = f;
    return ctx.measureText(t).width;
  };
  // Candidates in order: the traveler's own photo first, then the
  // landmark's stored photo (data.fallbackPhoto). First that loads wins.
  const candidates = [data?.photo, data?.fallbackPhoto].filter(Boolean);
  const planWithoutPhoto = () => storyPlan({ ...data, photo: null }, measure);
  let plan = planWithoutPhoto();

  const logoP = loadImage(LOGO_SRC).catch(() => null);
  let photo = null;
  for (const candidate of candidates) {
    const candidatePlan = storyPlan({ ...data, photo: candidate }, measure);
    for (const url of candidatePlan.photoUrls) {
      photo = await withTimeout(loadImage(url, { crossOrigin: true }), PHOTO_TIMEOUT_MS).catch(() => null);
      if (photo) break;
    }
    if (photo) { plan = candidatePlan; break; }
  }
  const logo = await logoP;
  let usedPhoto = drawStory(ctx, plan, { photo, logo });
  let blob = await canvasToBlob(canvas).catch((e) => {
    if (!usedPhoto) throw e;
    return null;
  });
  if (!blob) {
    // The photo tainted the canvas after all: the gradient card instead.
    plan = planWithoutPhoto();
    usedPhoto = drawStory(ctx, plan, { photo: null, logo });
    blob = await canvasToBlob(canvas);
  }
  return { blob, usedPhoto, plan };
}

/** The share image as a PNG Blob (see renderStory). */
export async function createShareImage(data, deps) {
  return (await renderStory(data, deps)).blob;
}
