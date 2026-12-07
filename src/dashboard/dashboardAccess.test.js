import { describe, it, expect, vi, beforeEach } from 'vitest';

// The access list is one doc: dashboard_access/admins. The mock keeps it in
// `stored` so reads, the bootstrap and the transactions all see one copy.
let stored = null;
let readError = null;
const setDocMock = vi.fn();
const updateMock = vi.fn();
vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db, ...path) => path.join('/')),
  getDoc: vi.fn(async () => {
    if (readError) throw readError;
    return { exists: () => stored !== null, data: () => stored };
  }),
  runTransaction: vi.fn(async (_db, fn) => {
    if (readError) throw readError;
    const tx = {
      get: async () => ({ exists: () => stored !== null, data: () => stored }),
      set: (ref, data) => {
        setDocMock(ref, data);
        stored = data;
      },
      update: (ref, data) => {
        updateMock(ref, data);
        stored = { ...stored, ...data };
      },
    };
    return fn(tx);
  }),
  serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
}));
vi.mock('../lib/firebase', () => ({ db: {}, firebaseEnabled: true }));

const access = await import('./dashboardAccess');
const { STARTING_EMAILS, loadAccessList, bootstrapIfMissing, addEmail, removeEmail, normalizeEmail, isValidEmail, DashboardAccessError } = access;

const me = { email: 'Landymontiel25@gmail.com', emailVerified: true };

beforeEach(() => {
  stored = null;
  readError = null;
  setDocMock.mockClear();
  updateMock.mockClear();
});

describe('normalizeEmail and isValidEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  A@B.Co ')).toBe('a@b.co');
    expect(normalizeEmail(null)).toBe('');
  });
  it('accepts a basic email shape only', () => {
    expect(isValidEmail('a@b.co')).toBe(true);
    for (const bad of ['', 'a', 'a@b', '@b.co', 'a b@c.co', 'a@b.co x']) expect(isValidEmail(bad)).toBe(false);
  });
});

describe('loadAccessList', () => {
  it('returns the emails, or null when the doc is missing', async () => {
    expect(await loadAccessList()).toBeNull();
    stored = { emails: ['a@b.co'] };
    expect(await loadAccessList()).toEqual(['a@b.co']);
  });
  it('throws a typed error when the read is denied', async () => {
    readError = Object.assign(new Error('denied'), { code: 'permission-denied' });
    const err = await loadAccessList().catch((e) => e);
    expect(err).toBeInstanceOf(DashboardAccessError);
    expect(err.code).toBe('permission-denied');
  });
});

describe('bootstrapIfMissing', () => {
  it('creates the doc with exactly the two starting emails for a starting admin', async () => {
    const list = await bootstrapIfMissing(me);
    expect(list).toEqual(STARTING_EMAILS);
    expect(STARTING_EMAILS).toEqual(['landymontiel25@gmail.com', 'omontiel5@gmail.com']);
    expect(setDocMock).toHaveBeenCalledTimes(1);
    expect(setDocMock.mock.calls[0][0]).toBe('dashboard_access/admins');
    expect(setDocMock.mock.calls[0][1]).toEqual({
      emails: ['landymontiel25@gmail.com', 'omontiel5@gmail.com'],
      updatedAt: 'SERVER_TIMESTAMP',
      updatedBy: 'landymontiel25@gmail.com',
    });
  });
  it("doesn't create it for anyone else", async () => {
    expect(await bootstrapIfMissing({ email: 'someone@example.com', emailVerified: true })).toBeNull();
    expect(await bootstrapIfMissing({ email: 'omontiel5@gmail.com', emailVerified: false })).toBeNull();
    expect(await bootstrapIfMissing(null)).toBeNull();
    expect(setDocMock).not.toHaveBeenCalled();
  });
  it("doesn't overwrite a doc that already exists", async () => {
    stored = { emails: ['landymontiel25@gmail.com', 'x@y.co'] };
    expect(await bootstrapIfMissing(me)).toEqual(['landymontiel25@gmail.com', 'x@y.co']);
    expect(setDocMock).not.toHaveBeenCalled();
  });
});

describe('addEmail and removeEmail', () => {
  beforeEach(() => {
    stored = { emails: [...STARTING_EMAILS] };
  });
  it('adds a normalized email and writes the full list, updatedAt and updatedBy', async () => {
    const list = await addEmail('  New@Example.com ', me);
    expect(list).toEqual([...STARTING_EMAILS, 'new@example.com']);
    expect(updateMock).toHaveBeenCalledWith('dashboard_access/admins', {
      emails: [...STARTING_EMAILS, 'new@example.com'],
      updatedAt: 'SERVER_TIMESTAMP',
      updatedBy: 'landymontiel25@gmail.com',
    });
  });
  it('rejects a duplicate or an invalid email without writing', async () => {
    expect((await addEmail('OMONTIEL5@gmail.com', me).catch((e) => e)).code).toBe('duplicate');
    expect((await addEmail('not an email', me).catch((e) => e)).code).toBe('invalid-email');
    expect(updateMock).not.toHaveBeenCalled();
  });
  it('caps the list at 50', async () => {
    stored = { emails: Array.from({ length: 50 }, (_, i) => `u${i}@example.com`) };
    expect((await addEmail('one@more.co', me).catch((e) => e)).code).toBe('too-many');
  });
  it('removes another email', async () => {
    const list = await removeEmail('omontiel5@gmail.com', me);
    expect(list).toEqual(['landymontiel25@gmail.com']);
    expect(updateMock).toHaveBeenCalledWith('dashboard_access/admins', {
      emails: ['landymontiel25@gmail.com'],
      updatedAt: 'SERVER_TIMESTAMP',
      updatedBy: 'landymontiel25@gmail.com',
    });
  });
  it("won't remove your own email", async () => {
    expect((await removeEmail('LandyMontiel25@gmail.com', me).catch((e) => e)).code).toBe('self-remove');
    expect(updateMock).not.toHaveBeenCalled();
  });
  it('reports a missing list or an email that is not on it', async () => {
    expect((await removeEmail('nobody@example.com', me).catch((e) => e)).code).toBe('not-listed');
    stored = null;
    expect((await addEmail('a@b.co', me).catch((e) => e)).code).toBe('missing');
  });
});
