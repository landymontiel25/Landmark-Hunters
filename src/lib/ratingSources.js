// Outside ratings on landmarks (docs/ratings.md): which sources exist, the
// switches that turn parts on and off, and small shared helpers. Pure, no
// Firebase imports, so the server (api/landmark-ratings.js) reads it too.

// The sources the endpoint asks, in display order. Each one needs its own
// ID per landmark (src/data/ratingSourceIds.json, filled by
// scripts/match-rating-sources.mjs) and its own server key.
export const OUTSIDE_SOURCES = ['google'];

export const SOURCE_LABELS = {
  google: 'Google Maps',
  landmarkHunters: 'Landmark Hunters',
};

export const RATINGS_FLAGS = {
  // The one-line ratings on each landmark card (Landmarks tab). Every card
  // that scrolls into view costs one call per source, and the terms forbid
  // caching ratings, so this is the switch to turn off if billing climbs.
  cardLine: true,
  // The app's own landmark_ratings average ("⭐ 4.3 · 12 Landmark Hunters
  // ratings") on every landmark card, search result and landmark page, next
  // to Google's (owner, 2026-12-08; it was off from 2026-11-08).
  landmarkHunters: true,
};

// The one empty state wherever ratings show: a card, a search result, the
// rating under a landmark's title and its Ratings section (owner, 2026-12-08:
// never a blank or a vanishing section).
export const NO_RATINGS_TEXT = 'No ratings yet';
// When Google's lookup failed (the landmark page; a card says "No ratings yet").
export const GOOGLE_FAILED_TEXT = "Google Maps rating couldn't load";

// Short review quotes per source on the detail screen.
export const MAX_SNIPPETS = 2;
export const SNIPPET_MAX_CHARS = 220;

// "1,234" for review counts.
export function formatCount(n) {
  return Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '';
}

// "1 review", "134,418 reviews".
export function formatReviews(n) {
  return Number.isFinite(n) ? `${formatCount(n)} ${Math.round(n) === 1 ? 'review' : 'reviews'}` : '';
}

// "1 rating", "12 ratings".
export function formatRatings(n) {
  return Number.isFinite(n) ? `${formatCount(n)} ${Math.round(n) === 1 ? 'rating' : 'ratings'}` : '';
}

// True when the app's own average ({ avg, count } from landmark_ratings) has
// something to show. Each rating is one of three tiers stored as stars (I
// loved it 5, Ok 3, Not for me 1; ratingFlow.js TIERS), so avg is out of 5.
export const hasCommunity = (agg) => !!agg && Number.isFinite(agg.avg) && Number.isFinite(agg.count) && agg.count > 0 && agg.avg > 0;

// "4.3 · 12 Landmark Hunters ratings".
export function formatCommunity(agg) {
  const n = Math.round(agg.count);
  return `${agg.avg.toFixed(1)} · ${formatCount(n)} Landmark Hunters ${n === 1 ? 'rating' : 'ratings'}`;
}

// Read aloud: "Rated 4.3 out of 5 by 12 Landmark Hunters".
export function communityLabel(agg) {
  const n = Math.round(agg.count);
  return `Rated ${agg.avg.toFixed(1)} out of 5 by ${formatCount(n)} ${n === 1 ? 'Landmark Hunter' : 'Landmark Hunters'}`;
}

// The key a landmark's IDs are stored under: "region/id".
export function ratingKey(regionId, landmarkId) {
  return regionId && landmarkId ? `${regionId}/${landmarkId}` : null;
}

// Cut a review to SNIPPET_MAX_CHARS on a word boundary, with an ellipsis.
export function trimSnippet(text, max = SNIPPET_MAX_CHARS) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, '')}…`;
}

// True when a source result has something to show.
export const hasRating = (r) => !!r && Number.isFinite(r.rating) && Number.isFinite(r.count) && r.count > 0;
