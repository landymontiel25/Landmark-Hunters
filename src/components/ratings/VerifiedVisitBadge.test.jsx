// @vitest-environment jsdom
// "Verified visit" on a rating or review: only for verifiedVisit === true (a
// field only the server writes), and verified reviews sort first.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot } from 'react-dom/client';
import { act } from 'react';

import VerifiedVisitBadge from './VerifiedVisitBadge';
import { isVerifiedVisit, sortReviewsVerifiedFirst } from '../../lib/verifiedVisitSort';
import { visitBadge } from '../../lib/visitProof';

let container;
let root;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
const render = async (el) => act(async () => root.render(el));

describe('VerifiedVisitBadge', () => {
  it('shows "Verified visit" with an accessible name when verifiedVisit is true (radius on)', async () => {
    await render(<VerifiedVisitBadge review={{ verifiedVisit: true }} proven />);
    const badge = container.querySelector('.verified-visit-badge');
    expect(badge).toBeTruthy();
    expect(badge.textContent).toContain('Verified visit');
    expect(badge.getAttribute('role')).toBe('img');
    expect(badge.getAttribute('aria-label')).toBe('Verified visit');
  });

  it('says "Checked in", never "Verified visit", while check-ins are on the honor system (radius off, D3)', async () => {
    await render(<VerifiedVisitBadge review={{ verifiedVisit: true }} proven={false} />);
    const badge = container.querySelector('.verified-visit-badge');
    expect(badge.textContent).toContain('Checked in');
    expect(badge.textContent).not.toContain('Verified');
    expect(badge.getAttribute('aria-label')).toBe('Checked in');
  });

  it('follows the shipped switch by default', async () => {
    await render(<VerifiedVisitBadge review={{ verifiedVisit: true }} />);
    expect(container.querySelector('.verified-visit-badge').getAttribute('aria-label')).toBe(visitBadge());
  });

  it.each([
    ['false', { verifiedVisit: false }],
    ['missing', {}],
    ['the string "true"', { verifiedVisit: 'true' }],
    ['1', { verifiedVisit: 1 }],
    ['an object', { verifiedVisit: {} }],
    ['no review', null],
    ['undefined review', undefined],
  ])('renders nothing when verifiedVisit is %s', async (_name, review) => {
    await render(<VerifiedVisitBadge review={review} />);
    expect(container.innerHTML).toBe('');
    expect(isVerifiedVisit(review)).toBe(false);
  });

  it('is never worked out from other client fields', async () => {
    await render(<VerifiedVisitBadge review={{ visited: true, ratingOnly: false, presence: { verified: true }, verified: true }} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('sortReviewsVerifiedFirst', () => {
  it('puts verified reviews first and keeps the order otherwise', () => {
    const list = [
      { id: 'a' },
      { id: 'b', verifiedVisit: true },
      { id: 'c', verifiedVisit: 'true' },
      { id: 'd', verifiedVisit: false },
      { id: 'e', verifiedVisit: true },
      { id: 'f' },
    ];
    expect(sortReviewsVerifiedFirst(list).map((r) => r.id)).toEqual(['b', 'e', 'a', 'c', 'd', 'f']);
    // The input is left as it was.
    expect(list.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('leaves a list with no verified reviews in its order', () => {
    const list = [{ id: 'x' }, { id: 'y', verifiedVisit: 1 }, { id: 'z' }];
    expect(sortReviewsVerifiedFirst(list).map((r) => r.id)).toEqual(['x', 'y', 'z']);
  });

  it('handles an empty or missing list', () => {
    expect(sortReviewsVerifiedFirst([])).toEqual([]);
    expect(sortReviewsVerifiedFirst(null)).toEqual([]);
    expect(sortReviewsVerifiedFirst(undefined)).toEqual([]);
  });
});
