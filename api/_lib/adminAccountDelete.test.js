import { describe, it, expect, vi } from 'vitest';
import { deleteAccountOnRequest, AUDIT_COLLECTION, uidHash } from './adminAccountDelete.js';

// A tiny Firestore: admin_pointer/current and the audit collection.
function fakeDb({ adminUid = 'admin1' } = {}) {
  const added = [];
  const db = {
    added,
    collection: (name) => ({
      doc: (id) => ({
        // adminUid null: no pointer doc; '': a pointer doc with no uid.
        get: async () => (name === 'admin_pointer' && id === 'current' && adminUid !== null ? { exists: true, data: () => (adminUid ? { uid: adminUid } : {}) } : { exists: false, data: () => undefined }),
      }),
      add: async (data) => {
        added.push({ name, data });
        return { id: `audit${added.length}` };
      },
    }),
  };
  return db;
}

const notFound = () => Object.assign(new Error('no user'), { code: 'auth/user-not-found' });
function fakeAuth(users = { u42: { uid: 'u42', email: 'sam@example.com', providerData: [{ providerId: 'password' }] } }) {
  return {
    getUser: vi.fn(async (uid) => {
      if (users[uid]) return users[uid];
      throw notFound();
    }),
    getUserByEmail: vi.fn(async (email) => {
      const u = Object.values(users).find((x) => x.email === email);
      if (u) return u;
      throw notFound();
    }),
    deleteUser: vi.fn(async () => {}),
  };
}
const okWipe = () => vi.fn(async () => ({ removed: { users: 1 }, errors: [] }));

describe('deleteAccountOnRequest (admin job, account deletion by email request)', () => {
  it('refuses a missing or mismatched confirmation before looking anything up', async () => {
    const db = fakeDb();
    const auth = fakeAuth();
    const wipe = okWipe();
    for (const confirm of [undefined, '', 'sam@example.co', 'u4']) {
      const out = await deleteAccountOnRequest(db, auth, { target: 'sam@example.com', confirm, reason: 'email request' }, { wipe });
      expect(out.status).toBe(400);
      expect(out.body.error).toMatch(/again, exactly/);
    }
    expect(auth.getUserByEmail).not.toHaveBeenCalled();
    expect(wipe).not.toHaveBeenCalled();
    expect(auth.deleteUser).not.toHaveBeenCalled();
    expect(db.added).toEqual([]);
  });

  it('needs a target and a reason', async () => {
    const wipe = okWipe();
    expect((await deleteAccountOnRequest(fakeDb(), fakeAuth(), { confirm: '', reason: 'x' }, { wipe })).status).toBe(400);
    expect((await deleteAccountOnRequest(fakeDb(), fakeAuth(), { target: 'u42', confirm: 'u42', reason: '  ' }, { wipe })).body.error).toMatch(/why/i);
    expect((await deleteAccountOnRequest(fakeDb(), fakeAuth(), { target: 'u42', confirm: 'u42', reason: 'x'.repeat(501) }, { wipe })).status).toBe(400);
    expect(wipe).not.toHaveBeenCalled();
  });

  it('by email: wipes the right uid, deletes the sign-in, writes the audit, returns no personal data', async () => {
    const db = fakeDb();
    const auth = fakeAuth();
    const wipe = okWipe();
    const bucket = { name: 'b' };
    const out = await deleteAccountOnRequest(db, auth, { target: ' Sam@Example.com ', confirm: 'Sam@Example.com', reason: 'Email request 2026-12-31' }, { wipe, bucket, now: Date.UTC(2026, 11, 31, 12) });
    expect(auth.getUserByEmail).toHaveBeenCalledWith('sam@example.com');
    expect(wipe).toHaveBeenCalledOnce();
    expect(wipe.mock.calls[0][1]).toBe('u42');
    expect(wipe.mock.calls[0][2]).toEqual({ bucket, deleteCheckins: false });
    expect(auth.deleteUser).toHaveBeenCalledWith('u42');
    expect(out).toEqual({ status: 200, body: { ok: true, failed: 0, authDeleted: true, auditId: 'audit1' } });
    expect(JSON.stringify(out)).not.toMatch(/u42|sam@/i);

    expect(db.added).toHaveLength(1);
    const { name, data } = db.added[0];
    expect(name).toBe(AUDIT_COLLECTION);
    expect(data).toEqual({
      adminUid: 'admin1',
      via: 'admin-dashboard',
      targetUidHash: uidHash('u42'),
      lookedUpBy: 'email',
      guest: false,
      reason: 'Email request 2026-12-31',
      outcome: 'deleted',
      failedSteps: 0,
      at: new Date(Date.UTC(2026, 11, 31, 12)),
    });
    expect(JSON.stringify(data)).not.toMatch(/u42|sam@/i);
    expect(uidHash('u42')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('by uid: a guest account has its check-ins deleted, as in the app', async () => {
    const auth = fakeAuth({ g1: { uid: 'g1', providerData: [] } });
    const wipe = okWipe();
    const db = fakeDb();
    const out = await deleteAccountOnRequest(db, auth, { target: 'g1', confirm: 'g1', reason: 'request' }, { wipe });
    expect(out.status).toBe(200);
    expect(auth.getUser).toHaveBeenCalledWith('g1');
    expect(wipe.mock.calls[0][1]).toBe('g1');
    expect(wipe.mock.calls[0][2].deleteCheckins).toBe(true);
    expect(db.added[0].data).toMatchObject({ lookedUpBy: 'uid', guest: true });
  });

  it('keeps the sign-in when a wipe step fails, and still writes the audit', async () => {
    const db = fakeDb();
    const auth = fakeAuth();
    const wipe = vi.fn(async () => ({ removed: {}, errors: ['reviews: boom', 'storage: boom'] }));
    const out = await deleteAccountOnRequest(db, auth, { target: 'u42', confirm: 'u42', reason: 'request' }, { wipe });
    expect(out.status).toBe(500);
    expect(out.body).toMatchObject({ ok: false, failed: 2, authDeleted: false });
    expect(JSON.stringify(out.body)).not.toMatch(/boom|u42/);
    expect(auth.deleteUser).not.toHaveBeenCalled();
    expect(db.added[0].data).toMatchObject({ outcome: 'wipe-errors', failedSteps: 2 });
  });

  it('answers 404 for an unknown account and never wipes', async () => {
    const db = fakeDb();
    const wipe = okWipe();
    const out = await deleteAccountOnRequest(db, fakeAuth(), { target: 'nobody@example.com', confirm: 'nobody@example.com', reason: 'request' }, { wipe });
    expect(out.status).toBe(404);
    expect(wipe).not.toHaveBeenCalled();
    expect(db.added).toEqual([]);
  });

  it("refuses the admin's own account", async () => {
    const db = fakeDb({ adminUid: 'u42' });
    const auth = fakeAuth();
    const wipe = okWipe();
    const out = await deleteAccountOnRequest(db, auth, { target: 'u42', confirm: 'u42', reason: 'request' }, { wipe });
    expect(out.status).toBe(409);
    expect(wipe).not.toHaveBeenCalled();
    expect(auth.deleteUser).not.toHaveBeenCalled();
  });

  it('fails closed when admin_pointer/current is missing or has no uid', async () => {
    for (const adminUid of [null, '']) {
      const db = fakeDb({ adminUid });
      const auth = fakeAuth();
      const wipe = okWipe();
      const out = await deleteAccountOnRequest(db, auth, { target: 'u42', confirm: 'u42', reason: 'request' }, { wipe });
      expect(out.status).toBe(409);
      expect(out.body.error).toMatch(/admin pointer/i);
      expect(wipe).not.toHaveBeenCalled();
      expect(auth.deleteUser).not.toHaveBeenCalled();
      expect(db.added).toEqual([]);
    }
  });

  it('writes an audit record with outcome error when the wipe throws, keeps the sign-in, answers 500', async () => {
    const db = fakeDb();
    const auth = fakeAuth();
    const wipe = vi.fn(async () => {
      throw new Error('firestore down for u42');
    });
    const out = await deleteAccountOnRequest(db, auth, { target: 'u42', confirm: 'u42', reason: 'request' }, { wipe });
    expect(out.status).toBe(500);
    expect(out.body).toMatchObject({ ok: false, authDeleted: false, auditId: 'audit1' });
    expect(JSON.stringify(out.body)).not.toMatch(/u42|firestore down/);
    expect(auth.deleteUser).not.toHaveBeenCalled();
    expect(db.added).toHaveLength(1);
    expect(db.added[0].name).toBe(AUDIT_COLLECTION);
    expect(db.added[0].data).toMatchObject({ adminUid: 'admin1', targetUidHash: uidHash('u42'), outcome: 'error', reason: 'request' });
  });
});
