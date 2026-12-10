import { describe, it, expect, vi } from 'vitest';
import { fakeDb, fakeFieldValue } from './fakeDb.testutil.js';

vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue }));

const { stampVerifiedVisit } = await import('./verifiedVisit.js');

const checkin = (over = {}) => ({ userId: 'me', landmarkId: 'bell', visited: true, ratingOnly: false, ...over });
const review = (over = {}) => ({ userId: 'me', landmarkId: 'bell', stars: 5, ratingTier: 'highly-recommend', ...over });

describe('stampVerifiedVisit', () => {
  it('stamps the review when a verified check-in is there', async () => {
    const db = fakeDb({ 'checkins/me_bell': checkin({ presence: { verified: true } }), 'reviews/me_bell': review() });
    expect(await stampVerifiedVisit(db, 'me', 'bell')).toBe(true);
    expect(db.docs['reviews/me_bell'].verifiedVisit).toBe(true);
    expect(db.docs['reviews/me_bell'].verifiedVisitAt).toBeTruthy();
    expect(db.docs['reviews/me_bell'].stars).toBe(5);
  });

  it('counts a verified repeat visit', async () => {
    const db = fakeDb({
      'checkins/me_bell': checkin({ presence: { verified: false, reason: 'too-far' } }),
      'checkins/me_bell_2': checkin({ presence: { verified: true } }),
      'reviews/me_bell': review(),
    });
    expect(await stampVerifiedVisit(db, 'me', 'bell')).toBe(true);
    expect(db.docs['reviews/me_bell'].verifiedVisit).toBe(true);
  });

  it('does not stamp for an unverified, rating-only, missing or other place/person check-in', async () => {
    for (const docs of [
      { 'checkins/me_bell': checkin({ presence: { verified: false, reason: 'too-far' } }) },
      { 'checkins/me_bell': checkin() },
      { 'checkins/me_bell': checkin({ ratingOnly: true, presence: { verified: true } }) },
      { 'checkins/me_bell': checkin({ visited: false, presence: { verified: true } }) },
      {},
      { 'checkins/me_other': checkin({ landmarkId: 'other', presence: { verified: true } }) },
      { 'checkins/you_bell': checkin({ userId: 'you', presence: { verified: true } }) },
    ]) {
      const db = fakeDb({ ...docs, 'reviews/me_bell': review() });
      expect(await stampVerifiedVisit(db, 'me', 'bell')).toBe(false);
      expect(db.docs['reviews/me_bell'].verifiedVisit).toBeUndefined();
      expect(db.writes).toEqual([]);
    }
  });

  it('does nothing when there is no review yet', async () => {
    const db = fakeDb({ 'checkins/me_bell': checkin({ presence: { verified: true } }) });
    expect(await stampVerifiedVisit(db, 'me', 'bell')).toBe(false);
    expect(db.docs['reviews/me_bell']).toBeUndefined();
    expect(db.writes).toEqual([]);
  });

  it('leaves an existing stamp alone (no rewrite, and never removed)', async () => {
    const stamped = review({ verifiedVisit: true, verifiedVisitAt: 123 });
    const db = fakeDb({ 'checkins/me_bell': checkin({ presence: { verified: true } }), 'reviews/me_bell': stamped });
    expect(await stampVerifiedVisit(db, 'me', 'bell')).toBe(true);
    expect(db.writes).toEqual([]);
    const db2 = fakeDb({ 'reviews/me_bell': stamped });
    expect(await stampVerifiedVisit(db2, 'me', 'bell')).toBe(false);
    expect(db2.docs['reviews/me_bell'].verifiedVisit).toBe(true);
    expect(db2.writes).toEqual([]);
  });

  it('refuses empty ids', async () => {
    const db = fakeDb({});
    expect(await stampVerifiedVisit(db, '', 'bell')).toBe(false);
    expect(await stampVerifiedVisit(db, 'me', null)).toBe(false);
  });
});
