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

  it('never vanishes: "No ratings yet" when no source has data (owner, 2026-12-08)', async () => {
    hookState = done({ google: null, googleNoRating: true });
    await render(<RatingsSection landmark={landmark} flags={FLAGS_ON} />);
    expect(container.querySelector('.ratings-section h3').textContent).toBe('Ratings');
    expect(container.querySelector('.ratings-section').getAttribute('aria-busy')).toBeNull();
    expect(container.querySelector('.ratings-empty').textContent).toBe('No ratings yet');
    expect(rows()).toEqual([]);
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

  it('shows only the community row when Google has none', async () => {
    hookState = done({ google: null, googleNoRating: true });
    await render(<RatingsSection landmark={landmark} lhAgg={{ avg: 5, count: 1 }} flags={FLAGS_ON} />);
    expect(rows()).toEqual(['landmarkHunters']);
    expect(container.textContent).toContain('(1 rating)');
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

  it('shows the community average alone when Google has none, or its lookup failed', async () => {
    hookState = done({ google: null, googleNoRating: true });
    await render(<RatingsCardLine landmark={landmark} community={{ avg: 3, count: 1 }} flags={FLAGS_ON} />);
    expect(sourcesShown()).toEqual(['landmarkHunters']);
    expect(container.textContent).toBe('⭐ 3.0 · 1 Landmark Hunters rating');
    fresh();
    hookState = done({ google: null, googleNoRating: false, failed: true });
    await render(<RatingsCardLine landmark={landmark} community={{ avg: 3, count: 1 }} flags={FLAGS_ON} />);
    expect(sourcesShown()).toEqual(['landmarkHunters']);
  });

  it('says "No ratings yet" when there is neither, a failed lookup included', async () => {
    hookState = done({ google: null, googleNoRating: true });
    await render(<RatingsCardLine landmark={landmark} community={{ avg: 0, count: 0 }} flags={FLAGS_ON} />);
    expect(container.querySelector('.ratings-none').textContent).toBe('No ratings yet');
    fresh();
    hookState = done({ google: null, googleNoRating: false, failed: true });
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_ON} />);
    expect(sourcesShown()).toEqual(['none']);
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

  it('signed out (no lookup pending): the community average or "No ratings yet" at once', async () => {
    hookState = { ref: () => {}, status: 'off', sources: null };
    await render(<RatingsCardLine landmark={landmark} flags={FLAGS_ON} fetchOwn={false} />);
    expect(container.textContent).toBe('No ratings yet');
    fresh();
    await render(<RatingsCardLine landmark={landmark} community={LH} flags={FLAGS_ON} fetchOwn={false} />);
    expect(container.textContent).toBe('⭐ 4.2 · 7 Landmark Hunters ratings');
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
  it('shows the community average when Google has none (owner, 2026-12-08)', async () => {
    await render(<HeaderRating outside={done({ google: null, googleNoRating: true })} agg={{ avg: 4.8, count: 9 }} flags={FLAGS_ON} />);
    expect(container.textContent).toContain('4.8 · 9 Landmark Hunters ratings');
    expect(container.querySelector('[data-source="google"]')).toBeNull();
  });
  it('says "No ratings yet" when there is neither, and that Google couldn\'t load when the lookup failed', async () => {
    await render(<HeaderRating outside={done({ google: null, googleNoRating: true })} agg={null} flags={FLAGS_ON} />);
    expect(container.textContent).toBe('No ratings yet');
    fresh();
    await render(<HeaderRating outside={done({ google: null, googleNoRating: false, failed: true })} agg={{ avg: 0, count: 0 }} flags={FLAGS_ON} />);
    expect(container.textContent).toBe("Google Maps rating couldn't load");
    fresh();
    // With a community average, that shows instead.
    await render(<HeaderRating outside={done({ google: null, googleNoRating: false, failed: true })} agg={LH} flags={FLAGS_ON} />);
    expect(container.textContent).toContain('4.2 · 7 Landmark Hunters ratings');
  });
  it('shows a placeholder, not "No ratings yet", while Google loads', async () => {
    await render(<HeaderRating outside={{ status: 'loading', sources: null }} agg={null} flags={FLAGS_ON} />);
    expect(container.textContent).not.toContain('No ratings yet');
    expect(container.querySelector('.skeleton')).toBeTruthy();
  });
});

describe('MapPopupRating (pin popup on the Google map)', () => {
  it('shows the Google rating, or nothing when Google has none', async () => {
    hookState = done({ google: GOOGLE });
    await render(<MapPopupRating landmark={landmark} />);
    expect(container.textContent).toContain('⭐ 4.7');
    expect(container.querySelector('[aria-label="Google Maps"]')).toBeTruthy();
    hookState = done({ google: null });
    container.remove();
    container = document.createElement('div');
    document.body.appendChild(container);
    await render(<MapPopupRating landmark={landmark} />);
    expect(container.innerHTML).toBe('');
  });

  it('says "No ratings available" when Google has no rating for the place', async () => {
    hookState = done({ google: null, googleNoRating: true });
    await render(<MapPopupRating landmark={landmark} />);
    expect(container.textContent).toBe('No ratings available');
  });
});
