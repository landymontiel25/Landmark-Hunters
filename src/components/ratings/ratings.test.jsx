// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

// Drive the hook's states and the logo check directly.
let hookState;
let logo = 'ok';
let lastOpts;
vi.mock('../../lib/useLandmarkRatings', () => ({
  useLandmarkRatings: (_l, opts) => {
    lastOpts = opts;
    return hookState;
  },
}));
vi.mock('./useImageAvailable', () => ({ useImageAvailable: () => logo }));

import RatingsSection from './RatingsSection';
import RatingsCardLine from './RatingsCardLine';
import HeaderRating from './HeaderRating';
import MapPopupRating from './MapPopupRating';

const landmark = { id: 'liberty-bell-center', regionId: 'philly', name: 'Liberty Bell Center' };
const GOOGLE = {
  rating: 4.7,
  count: 1234,
  url: 'https://maps.google.com/?cid=1',
  snippets: [{ text: 'Worth the line.', author: 'Ana', authorUrl: 'https://www.google.com/maps/contrib/1', url: 'https://www.google.com/maps/reviews/1', when: '2 weeks ago' }],
};
const done = (sources) => ({ ref: () => {}, status: 'done', sources });
const FLAGS_OFF = { cardLine: true, landmarkHunters: false };
const FLAGS_ON = { cardLine: true, landmarkHunters: true };

let container;
beforeEach(() => {
  logo = 'ok';
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => container.remove());
const render = async (el) => act(async () => createRoot(container).render(el));
const rows = () => [...container.querySelectorAll('.ratings-row')].map((r) => r.dataset.source);
const fresh = () => {
  container.remove();
  container = document.createElement('div');
  document.body.appendChild(container);
};
const LH = { avg: 4.2, count: 7 };
// The accessible name a screen reader gets for a labelled element: role="img"
// with an aria-label, its visible children read as one image.
const named = (name) => [...container.querySelectorAll('[role="img"][aria-label]')].find((n) => n.getAttribute('aria-label') === name) || null;

describe('RatingsSection (detail screen)', () => {
  it('shows a loading state', async () => {
    hookState = { ref: () => {}, status: 'loading', sources: null };
    await render(<RatingsSection landmark={landmark} flags={FLAGS_OFF} />);
    expect(container.querySelector('.ratings-section[aria-busy="true"]')).toBeTruthy();
    expect(container.textContent).toContain('Loading ratings');
  });

  it('shows one row per source, with snippets, attribution and See reviews links', async () => {
    hookState = done({ google: GOOGLE });
    await render(<RatingsSection landmark={landmark} flags={FLAGS_OFF} />);
    expect(rows()).toEqual(['google']);
    expect(container.querySelector('[aria-label="Google Maps"]')).toBeTruthy();
    expect(container.querySelector('[aria-label="Google Maps"]').getAttribute('translate')).toBe('no');
    expect(container.textContent).toContain('1,234');
    expect(container.textContent).toContain('Worth the line.');
    const see = [...container.querySelectorAll('a.ratings-see-all')].map((a) => a.href);
    expect(see).toEqual([GOOGLE.url]);
    expect(container.querySelector('a.ratings-author').href).toBe('https://www.google.com/maps/contrib/1');
  });

  it('never vanishes: "No Google reviews yet", as on every other surface, when Google has none (owner, 2026-12-08)', async () => {
    hookState = done({ google: null, googleNoRating: true });
    await render(<RatingsSection landmark={landmark} flags={FLAGS_ON} />);
    expect(container.querySelector('.ratings-section h3').textContent).toBe('Ratings');
    expect(container.querySelector('.ratings-section').getAttribute('aria-busy')).toBeNull();
    expect(container.querySelector('.ratings-google-empty[data-source="none"]').textContent).toBe('No Google reviews yet');
    expect(container.querySelector('.ratings-empty')).toBeNull();
    expect(rows()).toEqual([]);
  });

  it('signed out: "Sign in to see Google reviews", never "No Google reviews yet", beside the community row', async () => {
    hookState = done({ google: null, googleNoRating: false, signedOut: true });
    await render(<RatingsSection landmark={landmark} lhAgg={LH} flags={FLAGS_ON} />);
    expect(container.querySelector('.ratings-google-empty[data-source="signedOut"]').textContent).toBe('Sign in to see Google reviews');
    expect(container.textContent).not.toContain('No Google reviews yet');
    expect(rows()).toEqual(['landmarkHunters']);
  });

  it('"No ratings yet" only when there is no Google answer to show and no community row', async () => {
    hookState = { ref: () => {}, status: 'off', sources: null };
    await render(<RatingsSection landmark={landmark} flags={FLAGS_ON} />);
    expect(container.querySelector('.ratings-empty').textContent).toBe('No ratings yet');
    expect(container.querySelector('.ratings-google-empty')).toBeNull();
  });

  it('says Google couldn\'t load when the lookup failed, and still shows the section', async () => {
    hookState = done({ google: null, googleNoRating: false, failed: true });
    await render(<RatingsSection landmark={landmark} lhAgg={LH} flags={FLAGS_ON} />);
    expect(rows()).toEqual(['landmarkHunters']);
    expect(container.textContent).toContain("Google Maps ratings couldn't load.");
    expect(container.querySelector('.ratings-empty')).toBeNull();
  });

  it('a failed lookup with no community rating shows only the failure note, not "No ratings yet"', async () => {
    hookState = done({ google: null, googleNoRating: false, failed: true });
    await render(<RatingsSection landmark={landmark} flags={FLAGS_ON} />);
    expect(container.querySelector('.ratings-section h3').textContent).toBe('Ratings');
    expect(container.querySelector('.ratings-failed').textContent).toBe("Google Maps ratings couldn't load. Try again later.");
    expect(container.textContent).not.toContain('No ratings yet');
    expect(container.textContent).not.toContain('No Google reviews yet');
  });

  it('shows the Landmark Hunters row next to Google\'s, out of 5 with its count', async () => {
    hookState = done({ google: GOOGLE });
    await render(<RatingsSection landmark={landmark} lhAgg={LH} flags={FLAGS_ON} />);
    expect(rows()).toEqual(['google', 'landmarkHunters']);
    const lh = container.querySelector('[data-source="landmarkHunters"]');
    expect(lh.textContent).toContain('Landmark Hunters');
    expect(lh.textContent).toContain('4.2');
    expect(lh.textContent).toContain('(7 ratings)');
    expect(lh.textContent).toContain('I loved it counts as 5, Ok as 3, Not for me as 1');
    const label = named('Rated 4.2 out of 5 by 7 Landmark Hunters');
    expect(label).toBeTruthy();
    expect(lh.contains(label)).toBe(true);
    expect(label.querySelector('[aria-hidden="true"]')).toBeNull();
  });

  it('shows "No Google reviews yet" and the community row when Google has none', async () => {
    hookState = done({ google: null, googleNoRating: true });
    await render(<RatingsSection landmark={landmark} lhAgg={{ avg: 5, count: 1 }} flags={FLAGS_ON} />);
    expect(rows()).toEqual(['landmarkHunters']);
    expect(container.textContent).toContain('(1 rating)');
    expect(container.querySelector('.ratings-google-empty').textContent).toBe('No Google reviews yet');
    expect(container.querySelector('.ratings-empty')).toBeNull();
  });

  it('shows the community row while Google loads', async () => {
    hookState = { ref: () => {}, status: 'loading', sources: null };
    await render(<RatingsSection landmark={landmark} lhAgg={LH} flags={FLAGS_ON} />);
    expect(container.querySelector('.ratings-section[aria-busy="true"]')).toBeTruthy();
    expect(rows()).toEqual(['landmarkHunters']);
    expect(container.querySelector('.ratings-empty')).toBeNull();
  });

  it('keeps the Landmark Hunters row off while its flag is off', async () => {
    hookState = done({ google: GOOGLE });
    await render(<RatingsSection landmark={landmark} lhAgg={LH} flags={FLAGS_OFF} />);
    expect(rows()).toEqual(['google']);
  });
});

describe('Google review excerpts under the Google row (owner, 2026-12-08)', () => {
  const snip = (n, rating) => ({
    text: `Review ${n} text.`,
    rating,
    author: `Reviewer ${n}`,
    authorUrl: `https://www.google.com/maps/contrib/${n}`,
    url: `https://www.google.com/maps/reviews/${n}`,
    when: `${n} weeks ago`,
  });

  it('shows up to 3 excerpts with name, star rating, time and text', async () => {
    const snippets = [snip(1, 5), snip(2, 4), snip(3, 2), snip(4, 1)];
    hookState = done({ google: { ...GOOGLE, snippets } });
    await render(<RatingsSection landmark={landmark} flags={FLAGS_OFF} />);
    const items = [...container.querySelectorAll('[data-source="google"] .ratings-snippet')];
    expect(items).toHaveLength(3);
    items.forEach((li, i) => {
      const n = i + 1;
      const author = li.querySelector('a.ratings-author');
      expect(author.textContent).toBe(`Reviewer ${n}`);
      expect(author.href).toBe(`https://www.google.com/maps/contrib/${n}`);
      expect(li.querySelector('.ratings-snippet-stars').getAttribute('aria-label')).toBe(`Rated ${snippets[i].rating} out of 5`);
      expect(li.textContent).toContain(`${n} weeks ago`);
      expect(li.querySelector('.ratings-quote').textContent).toBe(`Review ${n} text.`);
    });
    expect(container.textContent).not.toContain('Reviewer 4');
    // Google attribution and the ordering note stay visible.
    expect(container.querySelector('[aria-label="Google Maps"]')).toBeTruthy();
    expect(container.querySelector('.ratings-note').textContent).toContain("Google doesn't verify reviews.");
  });

  it('shows no excerpts, and no ordering note, when Google sent none', async () => {
    hookState = done({ google: { ...GOOGLE, snippets: [] } });
    await render(<RatingsSection landmark={landmark} flags={FLAGS_OFF} />);
    expect(rows()).toEqual(['google']);
    expect(container.querySelector('.ratings-snippets')).toBeNull();
    expect(container.querySelector('.ratings-snippet')).toBeNull();
    expect(container.querySelector('.ratings-note')).toBeNull();
    expect(container.querySelector('a.ratings-see-all').href).toBe(GOOGLE.url);
  });
});

describe('RatingsCardLine (Landmarks card and search result, owner 2026-12-08)', () => {
  const sourcesShown = () => [...container.querySelectorAll('[data-source]')].map((n) => n.dataset.source);

  it('shows a placeholder, not a blank, while Google loads', async () => {
    hookState = { ref: () => {}, status: 'loading', sources: null };
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_ON} />);
    expect(sourcesShown()).toEqual(['pending']);
    expect(container.querySelector('.skeleton')).toBeTruthy();
    expect(container.textContent).not.toContain('No ratings yet');
  });

  it('shows the Google rating with a star, count and "Google Maps"', async () => {
    hookState = done({ google: GOOGLE });
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_ON} />);
    const g = container.querySelector('[data-source="google"]');
    expect(g.textContent).toContain('⭐ 4.7');
    expect(g.textContent).toContain('(1,234 reviews)');
    expect(g.querySelector('[aria-label="Google Maps"]')).toBeTruthy();
    expect(sourcesShown()).toEqual(['google']);
  });

  it('shows Google\'s rating and the Landmark Hunters average with its count, each in its own tag', async () => {
    hookState = done({ google: GOOGLE });
    await render(<RatingsCardLine landmark={landmark} community={{ avg: 4.25, count: 12 }} flags={FLAGS_ON} />);
    expect(sourcesShown()).toEqual(['google', 'landmarkHunters']);
    const lh = container.querySelector('[data-source="landmarkHunters"]');
    expect(lh.textContent).toBe('⭐ 4.3 · 12 Landmark Hunters ratings');
    expect(named('Rated 4.3 out of 5 by 12 Landmark Hunters')).toBe(lh);
    expect(lh.querySelector('[aria-hidden="true"]')).toBeNull();
    // Google's credit stays inside Google's own tag.
    expect(lh.querySelector('[aria-label="Google Maps"], .gmp-attribution')).toBeNull();
  });

  it('says "No Google reviews yet" beside the community average when Google has none, and that it couldn\'t load when the lookup failed', async () => {
    hookState = done({ google: null, googleNoRating: true });
    await render(<RatingsCardLine landmark={landmark} community={{ avg: 3, count: 1 }} flags={FLAGS_ON} />);
    expect(sourcesShown()).toEqual(['none', 'landmarkHunters']);
    expect(container.textContent).toBe('No Google reviews yet⭐ 3.0 · 1 Landmark Hunters rating');
    fresh();
    hookState = done({ google: null, googleNoRating: false, failed: true });
    await render(<RatingsCardLine landmark={landmark} community={{ avg: 3, count: 1 }} flags={FLAGS_ON} />);
    expect(sourcesShown()).toEqual(['failed', 'landmarkHunters']);
    expect(container.textContent).toBe("Google Maps rating couldn't load⭐ 3.0 · 1 Landmark Hunters rating");
  });

  it('says "No Google reviews yet" when there is neither; a failed lookup says it couldn\'t load', async () => {
    hookState = done({ google: null, googleNoRating: true });
    await render(<RatingsCardLine landmark={landmark} community={{ avg: 0, count: 0 }} flags={FLAGS_ON} />);
    expect(container.querySelector('.ratings-none').textContent).toBe('No Google reviews yet');
    fresh();
    hookState = done({ google: null, googleNoRating: false, failed: true });
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_ON} />);
    expect(sourcesShown()).toEqual(['failed']);
    expect(container.textContent).toBe("Google Maps rating couldn't load");
    expect(container.textContent).not.toContain('No Google reviews yet');
  });

  it("the placeholder wears the answered tag's box, so nothing moves when the rating lands", async () => {
    hookState = { ref: () => {}, status: 'loading', sources: null };
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_ON} />);
    const pending = container.querySelector('[data-source="pending"]');
    fresh();
    hookState = done({ google: GOOGLE });
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_ON} />);
    const answered = container.querySelector('[data-source="google"]');
    for (const c of answered.classList) expect(pending.classList.contains(c)).toBe(true);
  });

  it('with Google\'s switch off: the community average, else "No ratings yet", never a lookup', async () => {
    hookState = { ref: () => {}, status: 'off', sources: null };
    await render(<RatingsCardLine landmark={landmark} community={LH} flags={{ cardLine: false, landmarkHunters: true }} />);
    expect(lastOpts.enabled).toBe(false);
    expect(sourcesShown()).toEqual(['landmarkHunters']);
    fresh();
    await render(<RatingsCardLine landmark={landmark} flags={{ cardLine: false, landmarkHunters: true }} />);
    expect(sourcesShown()).toEqual(['none']);
  });

  it('keeps the community tag off while its flag is off', async () => {
    hookState = done({ google: null, googleNoRating: true });
    await render(<RatingsCardLine landmark={landmark} community={LH} flags={FLAGS_OFF} />);
    expect(sourcesShown()).toEqual(['none']);
  });
});

describe('RatingsCardLine: fetchOwn false (Landmarks list, owner 2026-11-10)', () => {
  it('never looks itself up and shows what the list preloaded', async () => {
    hookState = { ref: () => {}, status: 'off', sources: null };
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_ON} fetchOwn={false} pending />);
    expect(lastOpts.enabled).toBe(false);
    // The list's lookup is on its way: a placeholder.
    expect(container.querySelector('[data-source="pending"]')).toBeTruthy();
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_ON} fetchOwn={false} preloaded={{ google: GOOGLE }} />);
    expect(container.textContent).toContain('4.7');
  });

  it('signed out: "Sign in to see Google reviews", with the community average when there is one, at once', async () => {
    hookState = { ref: () => {}, status: 'off', sources: null };
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_ON} fetchOwn={false} signedOut pending />);
    expect(container.textContent).toBe('Sign in to see Google reviews');
    expect(container.querySelector('[data-source="signedOut"]')).toBeTruthy();
    fresh();
    await render(<RatingsCardLine landmark={landmark} community={LH} flags={FLAGS_ON} fetchOwn={false} signedOut />);
    expect(container.textContent).toBe('Sign in to see Google reviews⭐ 4.2 · 7 Landmark Hunters ratings');
    fresh();
    // A lookup that wasn't made because you're signed out says the same.
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_ON} fetchOwn={false} preloaded={{ google: null, googleNoRating: false, signedOut: true }} />);
    expect(container.textContent).toBe('Sign in to see Google reviews');
  });

  it('signed out, a card that looks itself up never asks', async () => {
    hookState = { ref: () => {}, status: 'off', sources: null };
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_ON} signedOut />);
    expect(lastOpts.enabled).toBe(false);
  });

  it('no lookup pending and not signed out: "No Google reviews yet"', async () => {
    hookState = { ref: () => {}, status: 'off', sources: null };
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_ON} fetchOwn={false} />);
    expect(container.textContent).toBe('No Google reviews yet');
  });
});

describe('GoogleAttribution', () => {
  it('shows the official Google Maps logo, labelled "Google Maps", once its files exist', async () => {
    hookState = done({ google: GOOGLE });
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_OFF} />);
    const logoEl = container.querySelector('.gmp-logo');
    expect(logoEl.getAttribute('aria-label')).toBe('Google Maps');
    expect(logoEl.querySelectorAll('img')).toHaveLength(2);
  });
  it('falls back to the exact text "Google Maps" while the logo files are missing', async () => {
    logo = 'missing';
    hookState = done({ google: GOOGLE });
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_OFF} />);
    expect(container.querySelector('.gmp-attribution').textContent).toBe('Google Maps');
    expect(container.textContent).toContain('(1,234 reviews)');
  });
});

describe('HeaderRating (under the landmark title)', () => {
  it('shows the Google rating with a star, count and "Google Maps", and the community average', async () => {
    await render(<HeaderRating outside={done({ google: GOOGLE })} agg={{ avg: 4, count: 2 }} flags={FLAGS_ON} />);
    const g = container.querySelector('[data-source="google"]');
    expect(g.textContent).toContain('4.7');
    expect(g.textContent).toContain('(1,234 reviews)');
    expect(g.querySelector('[aria-label="Google Maps"]')).toBeTruthy();
    expect(container.querySelector('[data-source="landmarkHunters"]').textContent).toContain('4.0 · 2 Landmark Hunters ratings');
    expect(named('Rated 4.0 out of 5 by 2 Landmark Hunters')).toBe(container.querySelector('[data-source="landmarkHunters"]'));
    expect(container.textContent).not.toContain('No ratings yet');
  });
  it('shows "No Google reviews yet" and the community average when Google has none (owner, 2026-12-08)', async () => {
    await render(<HeaderRating outside={done({ google: null, googleNoRating: true })} agg={{ avg: 4.8, count: 9 }} flags={FLAGS_ON} />);
    expect(container.textContent).toContain('4.8 · 9 Landmark Hunters ratings');
    expect(container.querySelector('[data-source="none"]').textContent).toBe('No Google reviews yet');
    expect(container.querySelector('[data-source="google"]')).toBeNull();
  });
  it('says "No Google reviews yet" when there is neither, and that Google couldn\'t load when the lookup failed', async () => {
    await render(<HeaderRating outside={done({ google: null, googleNoRating: true })} agg={null} flags={FLAGS_ON} />);
    expect(container.textContent).toBe('No Google reviews yet');
    fresh();
    await render(<HeaderRating outside={done({ google: null, googleNoRating: false, failed: true })} agg={{ avg: 0, count: 0 }} flags={FLAGS_ON} />);
    expect(container.textContent).toBe("Google Maps rating couldn't load");
    fresh();
    // With a community average, that shows beside it.
    await render(<HeaderRating outside={done({ google: null, googleNoRating: false, failed: true })} agg={LH} flags={FLAGS_ON} />);
    expect(container.textContent).toBe("Google Maps rating couldn't load⭐4.2 · 7 Landmark Hunters ratings");
  });
  it('a landmark with no lookup (status off, e.g. no region) shows nothing for Google', async () => {
    await render(<HeaderRating outside={{ status: 'off', sources: null }} agg={null} flags={FLAGS_ON} />);
    expect(container.querySelector('.google-rating-line')).toBeNull();
    expect(container.textContent).toBe('');
    fresh();
    await render(<HeaderRating outside={{ status: 'off', sources: null }} agg={LH} flags={FLAGS_ON} />);
    expect(container.textContent).toBe('⭐4.2 · 7 Landmark Hunters ratings');
  });
  it('signed out: "Sign in to see Google reviews", beside the community average', async () => {
    await render(<HeaderRating outside={done({ google: null, googleNoRating: false, signedOut: true })} agg={LH} flags={FLAGS_ON} />);
    expect(container.querySelector('[data-source="signedOut"]').textContent).toBe('Sign in to see Google reviews');
    expect(container.textContent).toBe('Sign in to see Google reviews⭐4.2 · 7 Landmark Hunters ratings');
  });
  it('shows a placeholder, not "No ratings yet", while Google loads', async () => {
    await render(<HeaderRating outside={{ status: 'loading', sources: null }} agg={null} flags={FLAGS_ON} />);
    expect(container.textContent).not.toContain('No ratings yet');
    expect(container.querySelector('.skeleton')).toBeTruthy();
  });
});

describe('MapPopupRating (pin popup on the Google map)', () => {
  it('shows the Google rating with its review count and "Google Maps"', async () => {
    hookState = done({ google: GOOGLE });
    await render(<MapPopupRating landmark={landmark} />);
    expect(container.textContent).toBe('⭐ 4.7 (1,234 reviews) ');
    expect(container.querySelector('[aria-label="Google Maps"]')).toBeTruthy();
    expect(lastOpts.lazy).toBe(false);
  });

  it('says "No Google reviews yet" when Google has no rating, or its lookup gave none', async () => {
    hookState = done({ google: null, googleNoRating: true });
    await render(<MapPopupRating landmark={landmark} />);
    expect(container.textContent).toBe('No Google reviews yet');
    fresh();
    hookState = done({ google: null });
    await render(<MapPopupRating landmark={landmark} />);
    expect(container.textContent).toBe('No Google reviews yet');
  });

  it('signed out: "Sign in to see Google reviews"', async () => {
    hookState = done({ google: null, googleNoRating: false, signedOut: true });
    await render(<MapPopupRating landmark={landmark} />);
    expect(container.textContent).toBe('Sign in to see Google reviews');
  });

  it('holds the line with a placeholder while Google loads, never a blank', async () => {
    hookState = { ref: () => {}, status: 'loading', sources: null };
    await render(<MapPopupRating landmark={landmark} />);
    expect(container.querySelector('.map-popup-rating[data-source="pending"] .skeleton')).toBeTruthy();
    expect(container.textContent).toBe('Loading Google Maps rating');
  });
});
