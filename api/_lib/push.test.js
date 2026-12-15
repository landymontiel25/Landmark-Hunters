import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fakeDb, fakeFieldValue, fakeFieldPath } from './fakeDb.testutil.js';
import { NOTIFICATION_TYPE_IDS, NOTIFICATION_SECTIONS } from '../../src/lib/alerts.js';

// The switches in Settings → Notifications are kept by the server in one
// place: sendPushToUser's `pref`. These tests check that every sender passes
// one, and that a switched-off type sends no push from any sender.

let db;
const sends = vi.hoisted(() => []);
vi.mock('firebase-admin/firestore', () => ({ FieldValue: fakeFieldValue, FieldPath: fakeFieldPath }));
vi.mock('./firebaseAdmin.js', () => ({
  adminDb: () => db,
  adminMessaging: async () => ({
    sendEachForMulticast: async (msg) => {
      sends.push(msg);
      return { successCount: msg.tokens.length, responses: msg.tokens.map(() => ({ success: true })) };
    },
  }),
}));
const { sendPushToUser } = await import('./push.js');
const { runCityArrivals } = await import('./cityArrivals.js');
const { sendAlert, nightlyAlerts } = await import('./alerts.js');
const { notifyOfflinePaid } = await import('../offline-checkin.js');

const NOW = Date.parse('2026-12-15T12:00:00Z');
const user = (uid, prefs) => ({
  [`users/${uid}`]: { pushNotificationsEnabled: true },
  [`users/${uid}/private/main`]: { pushTokens: { [`tok-${uid}`]: true }, ...(prefs ? { notificationPrefs: prefs } : {}) },
});
const inbox = (uid) => Object.entries(db.docs).filter(([k, v]) => k.startsWith('notifications/') && v.uid === uid).map(([, v]) => v);
const msg = (pref) => ({ title: 'Landmark Hunters', body: 'Hi.', ...(pref ? { pref } : {}) });

beforeEach(() => {
  sends.length = 0;
});

describe('every sendPushToUser call site passes a switch', () => {
  const API = join(__dirname, '..');
  const files = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      if (e.name === 'node_modules') return [];
      const p = join(dir, e.name);
      if (e.isDirectory()) return files(p);
      return /\.js$/.test(e.name) && !/\.test(util)?\.js$|\.testutil\.js$/.test(e.name) ? [p] : [];
    });
  // The test pushes are the only ones that ignore the switches: they check
  // the pipeline itself.
  const TEST_PUSHES = ['push-test.js', 'admin-test-push.js'];
  // The argument text of each call to `name(`, with nested parens matched.
  const callsOf = (src, name) => {
    const out = [];
    const re = new RegExp(`(?<![.\\w])${name}\\(`, 'g');
    let m;
    while ((m = re.exec(src))) {
      const before = src.slice(Math.max(0, m.index - 40), m.index);
      if (/(function|async function)\s+$/.test(before)) continue; // the definition
      let depth = 1;
      let i = m.index + m[0].length;
      for (; i < src.length && depth; i++) {
        if (src[i] === '(') depth++;
        else if (src[i] === ')') depth--;
      }
      out.push(src.slice(m.index + m[0].length, i - 1));
    }
    return out;
  };
  const sites = [];
  for (const f of files(API)) {
    const src = readFileSync(f, 'utf8');
    if (!src.includes('sendPushToUser')) continue;
    // Senders that take the push function as an injectable default
    // (`push = sendPushToUser`) call it by that name.
    const names = ['sendPushToUser', ...[...src.matchAll(/(\w+)\s*=\s*sendPushToUser\b/g)].map((x) => x[1])];
    for (const n of names) for (const args of callsOf(src, n)) sites.push({ file: relative(API, f), args });
  }

  it('finds the senders', () => {
    const found = new Set(sites.map((s) => s.file));
    for (const f of ['_lib/alerts.js', '_lib/cityArrivals.js', 'offline-checkin.js', 'close-streak-day.js', 'push-test.js', 'admin-test-push.js']) expect(found).toContain(f);
  });

  it('each call outside the test pushes names a pref, and a literal one is a real type', () => {
    for (const { file, args } of sites) {
      if (TEST_PUSHES.includes(file)) {
        expect(args, `${file} is a test push`).not.toMatch(/\bpref\s*:/);
        continue;
      }
      expect(args, `${file}: sendPushToUser(${args}) needs a pref`).toMatch(/\bpref\s*:/);
      const literal = args.match(/\bpref\s*:\s*'([^']*)'/);
      if (literal) expect(NOTIFICATION_TYPE_IDS).toContain(literal[1]);
    }
  });
});

describe('sendPushToUser and the switches', () => {
  it('sends when the type is on or never set (on by default)', async () => {
    db = fakeDb({ ...user('a'), ...user('b', { cityArrived: true }) });
    expect(await sendPushToUser('a', msg('cityArrived'))).toMatchObject({ sent: 1, reason: 'ok' });
    expect(await sendPushToUser('b', msg('cityArrived'))).toMatchObject({ sent: 1, reason: 'ok' });
    expect(sends).toHaveLength(2);
  });

  it.each(NOTIFICATION_TYPE_IDS)('%s off: no push', async (type) => {
    db = fakeDb(user('a', { [type]: false }));
    expect(await sendPushToUser('a', msg(type))).toEqual({ sent: 0, reason: 'type-off' });
    expect(sends).toHaveLength(0);
  });

  it('one switch off leaves the others alone', async () => {
    db = fakeDb(user('a', { levelUp: false }));
    expect((await sendPushToUser('a', msg('streakPartner'))).sent).toBe(1);
  });

  it('an unknown key sends nothing, so a typo cannot get around a switch', async () => {
    db = fakeDb(user('a'));
    expect(await sendPushToUser('a', msg('cityArrive'))).toEqual({ sent: 0, reason: 'unknown-pref' });
    expect(sends).toHaveLength(0);
  });

  it('a test push (no pref) goes out with every type off', async () => {
    db = fakeDb(user('a', Object.fromEntries(NOTIFICATION_TYPE_IDS.map((t) => [t, false]))));
    expect((await sendPushToUser('a', msg())).sent).toBe(1);
  });

  it('Push Notifications off still wins over a type that is on', async () => {
    db = fakeDb({ ...user('a'), 'users/a': { pushNotificationsEnabled: false } });
    expect(await sendPushToUser('a', msg('cityArrived'))).toEqual({ sent: 0, reason: 'disabled' });
  });

  it('firestore.rules lets the owner save exactly these switches', () => {
    const rules = readFileSync(join(__dirname, '../../firestore.rules'), 'utf8');
    const fn = rules.slice(rules.indexOf('function notificationPrefsOk'));
    const keys = [...fn.slice(0, fn.indexOf('}')).match(/hasOnly\(\[([^\]]*)\]/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
    expect(keys.sort()).toEqual([...NOTIFICATION_TYPE_IDS].sort());
  });

  it('Settings lists every type once', () => {
    const listed = NOTIFICATION_SECTIONS.flatMap((s) => s.types);
    expect([...listed].sort()).toEqual([...NOTIFICATION_TYPE_IDS].sort());
  });
});

describe('each sender: off means no push and no Notifications row; on means both', () => {
  const austinReq = { 'city_requests/u1': { uid: 'u1', cityKey: 'austin-us', cityLabel: 'Austin, Texas' } };
  const austin = { id: 'austin', name: 'Austin', city: 'Austin', state: 'Texas', country: 'USA', tagline: '', landmarks: [] };

  it('city arrived (cityArrived)', async () => {
    db = fakeDb({ ...user('u1', { cityArrived: false }), ...austinReq });
    expect(await runCityArrivals(db, { nowMs: NOW, regions: [austin] })).toMatchObject({ notified: 0, pushed: 0 });
    expect(inbox('u1')).toHaveLength(0);
    expect(sends).toHaveLength(0);
    // Settled, so it doesn't come back later.
    expect(db.docs['city_requests/u1']).toMatchObject({ notifiedAtMs: NOW, region: 'austin' });
    db = fakeDb({ ...user('u1'), ...austinReq });
    expect(await runCityArrivals(db, { nowMs: NOW, regions: [austin] })).toMatchObject({ notified: 1, pushed: 1 });
    expect(inbox('u1').map((n) => n.type)).toEqual(['city_arrived']);
    expect(sends).toHaveLength(1);
  });

  it('offline check-in synced (offlineCheckinPaid)', async () => {
    db = fakeDb(user('u6', { offlineCheckinPaid: false }));
    await notifyOfflinePaid(db, 'u6', { name: 'Hope Town', awarded: 100, landmarkId: 'hope-town', region: 'abacos' });
    expect(inbox('u6')).toHaveLength(0);
    expect(sends).toHaveLength(0);
    db = fakeDb(user('u6'));
    await notifyOfflinePaid(db, 'u6', { name: 'Hope Town', awarded: 100, landmarkId: 'hope-town', region: 'abacos' });
    expect(inbox('u6').map((n) => n.type)).toEqual(['offline_checkin_paid']);
    expect(sends).toHaveLength(1);
  });

  it('streak partner finished (streakPartner): a push only, no row either way', async () => {
    // close-streak-day.js sends it with pref 'streakPartner' (the guard
    // above); streakEndpoints.test.js checks the call itself.
    const partner = { title: 'x', body: 'y', data: { type: 'streak-partner-done' }, pref: 'streakPartner' };
    db = fakeDb(user('you', { streakPartner: false }));
    expect((await sendPushToUser('you', partner)).sent).toBe(0);
    db = fakeDb(user('you'));
    expect((await sendPushToUser('you', partner)).sent).toBe(1);
  });

  it.each(['tipWent', 'levelUp', 'newFollower', 'followTip', 'nearbyFind'])('discovery alert %s', async (group) => {
    db = fakeDb(user('fin', { [group]: false }));
    expect(await sendAlert(db, 'fin', group, { message: 'Hi.', push: true, nowMs: NOW })).toBe(false);
    expect(inbox('fin')).toHaveLength(0);
    expect(sends).toHaveLength(0);
    db = fakeDb(user('fin'));
    expect(await sendAlert(db, 'fin', group, { message: 'Hi.', push: true, nowMs: NOW })).toBe(true);
    expect(inbox('fin').map((n) => n.type)).toEqual([`discovery_${group}`]);
    expect(sends).toHaveLength(1);
  });

  it('Helpful marks (tipHelpful): in the app only, so off means no row', async () => {
    const helpful = { finderUid: 'fin', actorUid: 'a', tipId: 'fin_bell', landmarkId: 'liberty-bell', region: 'philly', kind: 'helpful' };
    db = fakeDb(user('fin', { tipHelpful: false }));
    await nightlyAlerts(db, { events: [helpful], nowMs: NOW });
    expect(inbox('fin')).toHaveLength(0);
    db = fakeDb(user('fin'));
    await nightlyAlerts(db, { events: [helpful], nowMs: NOW });
    expect(inbox('fin').map((n) => n.type)).toEqual(['discovery_tipHelpful']);
    expect(sends).toHaveLength(0);
  });
});
