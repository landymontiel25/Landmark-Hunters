import { describe, expect, it } from 'vitest';
import { PITCHES } from './officialOnboardingPitches';

// The swipe-card lines follow the fact rules (review, 2026-12-09). BANNED and
// RANKING are the ones in src/data/miamiFacts.test.js; PITCH_OPINION adds the
// opinion words these lines used to lean on. A historical first or only
// ("America's first zoo", "Lake Como's only island") stays.
const BANNED =
  /\b(best|famous|world-famous|iconic|must-see|amazing|hidden gem|charming|stunning|legendary|renowned|spectacular|beloved|favou?rites?|delicious|popular)\b|[–—$]|^Address:|\b(opening|business|operating|happy|peak|visiting|weekday|weekend) hours?\b|\bhours (of operation|vary)\b|\b24[- ]hours? (a day|daily|club|cafe|café|diner|restaurant|sidewalk|service|location|spot|bar|eatery|store)|\bopen 24\b|\bopens? (daily|from|until|late|around the clock|at)\b|\bcloses? at\b|until midnight|24\/7|\b[ap]\.m\.|\b\d{1,2}(:\d\d)? ?[ap]m\b|\b(ranked|rankings?|rated|ratings?)\b|\bcosts?\b|\bfees?\b/i;
const RANKING = /^(?!Inscription:).*(?:\b(?:largest|biggest|oldest|tallest|longest|highest|busiest|smallest|newest|highest-grossing)\b|\b(?:second|third|fourth|fifth)-(?:largest|oldest|tallest|biggest)\b|\bone of the (?:\w+est|most|largest)\b|\b(?:among|some of) the (?:\w+est|most)\b|\b(?:bills|billed|describes|described|calls) (?:itself |it )?as (?:the |an? )?(?:\w+'s )?(?:first|only|oldest|largest|most|original)\b)/i;
const PITCH_OPINION =
  /\bmost\b|\bgreatest\b|\bloudest\b|\bgrand(?:er|est)?\b(?! (?:Prix|Central)\b)|\binstitution\b|\bmonumental\b|\bhuge\b|\bmassive\b|\bextraordinary\b|\bknown for\b|\bworth a look\b|\breal slice\b|\bin the league of\b/i;

describe('Official Onboarding pitches', () => {
  it('have no rankings or opinion words', () => {
    for (const [id, text] of Object.entries(PITCHES))
      for (const re of [BANNED, RANKING, PITCH_OPINION]) expect(re.test(text), `${id}: ${text}`).toBe(false);
  });

  it('catch the lines they replaced and keep a historical first or only', () => {
    const bad = [
      "Miami-Dade's oldest standing structure, built in 1825.",
      "Miami's most famous street, in the league of Fifth Avenue or Park Avenue.",
      "The world's largest collection of Art Deco buildings, about 800 of them.",
      "One of the lake's best viewpoints.",
      'A Miami Beach institution since 1913.',
      "Like London's Burlington Arcade but grander.",
      'One of the NFL\'s loudest crowds.',
    ];
    for (const f of bad) expect([BANNED, RANKING, PITCH_OPINION].some((re) => re.test(f)), f).toBe(true);
    const good = ["America's first zoo (1874), older than the Bronx Zoo.", "Lake Como's only island.", "A 1933 Art Deco hall, Philly's Grand Central.", 'Home of the Italian Grand Prix.'];
    for (const f of good) expect([BANNED, RANKING, PITCH_OPINION].some((re) => re.test(f)), f).toBe(false);
  });
});
