import { beforeEach, describe, expect, it, vi } from 'vitest';

const writes = [];
vi.mock('./firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...path) => path.join('/'),
  setDoc: async (path, data, opts) => {
    writes.push({ path, data, opts });
  },
}));
const { HEARD_FROM, cleanHeardFromOther, saveHeardFrom } = await import('./heardFrom');

describe('"How did you hear about Landmark Hunters?" answers', () => {
  beforeEach(() => {
    writes.length = 0;
  });

  it("lists the owner's 13 answers in order", () => {
    expect(HEARD_FROM.map((o) => o.label)).toEqual(['T.V.', 'Airline', 'Airport', 'Hotel', 'Instagram', 'TikTok', 'Facebook', 'YouTube', 'Tour guide', 'Friend or family', 'Google search', 'App Store', 'Other']);
  });

  it('has Facebook (id facebook) and no News article or blog anywhere', async () => {
    expect(HEARD_FROM.find((o) => o.label === 'Facebook')?.id).toBe('facebook');
    expect(JSON.stringify(HEARD_FROM)).not.toMatch(/news|blog/i);
    await saveHeardFrom('u1', 'facebook');
    expect(writes[0].data).toMatchObject({ heardFrom: 'facebook' });
    await saveHeardFrom('u1', 'news-blog');
    expect(writes).toHaveLength(1);
  });

  it("saves a tap to the account's private doc, merged, never the public profile", async () => {
    await saveHeardFrom('u1', 'instagram');
    expect(writes).toHaveLength(1);
    expect(writes[0].path).toBe('users/u1/private/main');
    expect(writes[0].opts).toEqual({ merge: true });
    expect(writes[0].data).toEqual({ heardFrom: 'instagram', heardFromAt: expect.any(Number) });
  });

  it('saves Other with what they typed, cleaned', async () => {
    await saveHeardFrom('u1', 'other', '  A ski  instructor  ');
    expect(writes[0].data).toMatchObject({ heardFrom: 'other', heardFromOther: 'A ski instructor' });
    // Empty text: just "other".
    await saveHeardFrom('u1', 'other', '   ');
    expect(writes[1].data).not.toHaveProperty('heardFromOther');
    // Text only ever goes with Other.
    await saveHeardFrom('u1', 'hotel', 'ignored');
    expect(writes[2].data).not.toHaveProperty('heardFromOther');
  });

  it('never saves an unknown answer or without an account', async () => {
    await saveHeardFrom('u1', 'billboard');
    await saveHeardFrom(null, 'instagram');
    expect(writes).toEqual([]);
  });

  it('strips markup and control characters and caps the text at 100', () => {
    expect(cleanHeardFromOther('<script>alert(1)</script>')).toBe('script alert(1) /script');
    expect(cleanHeardFromOther('line\none\ttab')).toBe('line one tab');
    expect(cleanHeardFromOther('x'.repeat(300))).toHaveLength(100);
    expect(cleanHeardFromOther(undefined)).toBe('');
  });
});
