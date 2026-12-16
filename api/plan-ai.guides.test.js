// The first time a traveler asks Mapr about a city with guides (Park City),
// Mapr answers in full and then adds one recommendation of the downloadable
// guides as its own last paragraph, with `guide` in the response for the
// app's download buttons. Once per city per traveler (a transaction on
// users/{uid}/private/main, or the app's own list with no account), never
// for a group, never for a city without guides (api/_lib/cityGuides.js).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PARK_CITY_GUIDE_PDF } from './_lib/parkCityGuide.js';
import { PARK_CITY_TOWN_GUIDE_PDF } from './_lib/parkCityTownGuide.js';
import { parkCityRules } from './_lib/parkCityGuideAsk.js';

const h = vi.hoisted(() => ({ account: { uid: 'u1' }, db: null }));
const requests = [];
let replies = [];
vi.mock('./_lib/aiGuard.js', () => ({ guardAiRequest: async () => h.account }));
vi.mock('./_lib/aiCallLog.js', () => ({ logAiCall: async () => {} }));
vi.mock('./_lib/cors.js', () => ({ withCors: (fn) => fn }));
vi.mock('./_lib/firebaseAdmin.js', () => ({
  adminDb: () => {
    if (!h.db) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set');
    return h.db;
  },
}));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = {
      create: async (req) => {
        requests.push(JSON.parse(JSON.stringify(req)));
        return replies.shift();
      },
    };
  },
}));

const { default: handler } = await import('./plan-ai.js');
const { CITY_GUIDES, claimGuideLine, GUIDE_CAP, withoutGuideLines } = await import('./_lib/cityGuides.js');

const LINE = 'For a more detailed overview, we also offer complimentary Park City guides, the City Guide and the Ski Guide, which you may download below.';
const ITEMS = [
  { title: 'City Guide', url: PARK_CITY_TOWN_GUIDE_PDF },
  { title: 'Ski Guide', url: PARK_CITY_GUIDE_PDF },
];

// A Firestore stand-in: docs by path, and transactions run one at a time
// (Firestore retries a transaction whose read changed; running them in turn
// gives the same result).
function fakeDb() {
  const docs = new Map();
  const ref = (path) => ({
    path,
    collection: (c) => ({ doc: (d) => ref(`${path}/${c}/${d}`) }),
  });
  let queue = Promise.resolve();
  const db = {
    docs,
    sets: [],
    collection: (c) => ({ doc: (d) => ref(`${c}/${d}`) }),
    runTransaction(fn) {
      const run = queue.then(() =>
        fn({
          get: async (r) => ({ exists: docs.has(r.path), data: () => docs.get(r.path) }),
          set: (r, data, opts) => {
            db.sets.push({ path: r.path, data, opts });
            const cur = docs.get(r.path) || {};
            docs.set(r.path, opts?.merge ? { ...cur, ...data, guideRecommended: { ...cur.guideRecommended, ...data.guideRecommended } } : data);
          },
        })
      );
      queue = run.catch(() => {});
      return run;
    },
  };
  return db;
}

async function ask(content, extra = {}) {
  let json;
  const res = { status() { return this; }, json(j) { json = j; } };
  await handler({ method: 'POST', body: { messages: [{ role: 'user', content }], caps: [GUIDE_CAP], ...extra } }, res);
  return json;
}
const say = (reply) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ reply, stops: [] }) }], usage: {} });
const ANSWER = 'Powder Monkey is a blue run off the Bonanza Express.';

describe('Mapr recommends the Park City guides once', () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'test';
    requests.length = 0;
    replies = [];
    h.account = { uid: 'u1' };
    h.db = fakeDb();
  });

  it('first Park City question: the full answer, then the line as its own last paragraph, and the guide field', async () => {
    replies = [say(ANSWER)];
    const json = await ask('how do I ski Powder Monkey?', { regionIds: ['park-city'] });
    expect(json.reply).toBe(`${ANSWER}\n\n${LINE}`);
    expect(json.reply.split(LINE)).toHaveLength(2);
    expect(json.guide).toEqual({ city: 'park-city', items: ITEMS });
    expect(h.db.docs.get('users/u1/private/main').guideRecommended['park-city']).toEqual(expect.any(Number));
  });

  it('second Park City question: the answer only, no line and no guide field', async () => {
    replies = [say(ANSWER), say('Mid-Mountain Lodge sits on the Pioneer lift.')];
    await ask('how do I ski Powder Monkey?', { regionIds: ['park-city'] });
    const json = await ask('what is Mid-Mountain Lodge?', { regionIds: ['park-city'] });
    expect(json.reply).toBe('Mid-Mountain Lodge sits on the Pioneer lift.');
    expect(json.reply).not.toContain(LINE);
    expect(json.guide).toBeUndefined();
  });

  it('takes out a copy of the line the model repeats from earlier in the chat', async () => {
    replies = [say(ANSWER), say(`Mid-Mountain Lodge sits on the Pioneer lift.\n\n${LINE}`)];
    await ask('how do I ski Powder Monkey?', { regionIds: ['park-city'] });
    const json = await ask('what is Mid-Mountain Lodge?', { regionIds: ['park-city'] });
    expect(json.reply).toBe('Mid-Mountain Lodge sits on the Pioneer lift.');
    expect(json.guide).toBeUndefined();
  });

  it('a city without a guide: no line, no guide field, no word "guide" added', async () => {
    replies = [say('Vizcaya is a villa and gardens on Biscayne Bay.')];
    const json = await ask('tell me about Vizcaya', { regionIds: ['miami'] });
    expect(json.reply).toBe('Vizcaya is a villa and gardens on Biscayne Bay.');
    expect(json.reply).not.toMatch(/guide/i);
    expect(json.guide).toBeUndefined();
    expect(h.db.sets).toHaveLength(0);
  });

  it('a group request: no line, no guide field, no flag written', async () => {
    replies = [say(ANSWER)];
    const json = await ask('how do I ski Powder Monkey?', { regionIds: ['park-city'], requestFor: 'group' });
    expect(json.reply).toBe(ANSWER);
    expect(json.guide).toBeUndefined();
    expect(h.db.sets).toHaveLength(0);
  });

  it('an app without the download buttons gets no line', async () => {
    replies = [say(ANSWER)];
    const json = await ask('how do I ski Powder Monkey?', { regionIds: ['park-city'], caps: [] });
    expect(json.reply).toBe(ANSWER);
    expect(json.guide).toBeUndefined();
  });

  it('no account: the app\'s own list decides (line when Park City is not on it, none when it is)', async () => {
    h.account = {};
    replies = [say(ANSWER), say(ANSWER)];
    const first = await ask('how do I ski Powder Monkey?', { regionIds: ['park-city'], guidesShown: [] });
    expect(first.reply).toBe(`${ANSWER}\n\n${LINE}`);
    expect(first.guide).toEqual({ city: 'park-city', items: ITEMS });
    const again = await ask('how do I ski Powder Monkey?', { regionIds: ['park-city'], guidesShown: ['park-city'] });
    expect(again.reply).toBe(ANSWER);
    expect(again.guide).toBeUndefined();
    expect(h.db.sets).toHaveLength(0);
  });

  it("Firestore unreachable: falls back to the app's list", async () => {
    h.db = null;
    replies = [say(ANSWER), say(ANSWER)];
    expect((await ask('how do I ski Powder Monkey?', { regionIds: ['park-city'] })).guide).toEqual({ city: 'park-city', items: ITEMS });
    expect((await ask('how do I ski Powder Monkey?', { regionIds: ['park-city'], guidesShown: ['park-city'] })).guide).toBeUndefined();
  });

  it('a canned non-answer gets no line and leaves the flag unset; the next real answer gets it', async () => {
    const claim = 'I searched and found nothing.';
    replies = [say(claim), say(claim), say(claim)];
    const canned = await ask('how do I ski Powder Monkey?', { regionIds: ['park-city'] });
    expect(canned.reply).toBe("I couldn't run a search just now, so I won't guess a place. Ask me again in a moment.");
    expect(canned.guide).toBeUndefined();
    expect(h.db.sets).toHaveLength(0);
    expect(h.db.docs.has('users/u1/private/main')).toBe(false);
    replies = [say(ANSWER)];
    const real = await ask('how do I ski Powder Monkey?', { regionIds: ['park-city'] });
    expect(real.reply).toBe(`${ANSWER}\n\n${LINE}`);
    expect(real.guide).toEqual({ city: 'park-city', items: ITEMS });
  });

  it('tells the model not to bring the PDFs up itself, but to give the link when asked', async () => {
    const RULE = "- Never bring up the guide PDFs on your own; the app offers them once. If the traveler asks for a guide, a PDF, or a download, say the app's Park City guides are complimentary and give the PDF link.";
    expect(parkCityRules()).toContain(RULE);
    replies = [say(ANSWER)];
    await ask('how do I ski Powder Monkey?', { regionIds: ['park-city'] });
    const system = requests[0].system.map((b) => b.text).join('\n');
    expect(system).toContain(RULE);
    expect(system).not.toContain(LINE);
  });

  it("keeps Mapr's own words about the guides when asked for one: only the exact line is taken out", async () => {
    const own = `Our Park City guides are complimentary. The ski guide is at ${PARK_CITY_GUIDE_PDF}`;
    replies = [say(own), say(`${own}\n\n${LINE}`)];
    const first = await ask('do you have a Park City ski guide PDF?', { regionIds: ['park-city'] });
    expect(first.reply).toBe(`${own}\n\n${LINE}`);
    const again = await ask('do you have a Park City ski guide PDF?', { regionIds: ['park-city'] });
    expect(again.reply).toBe(own);
  });
});

describe('claimGuideLine (the per-city flag)', () => {
  it('reads and sets guideRecommended.<city> inside one transaction, merged into the private doc', async () => {
    const db = fakeDb();
    expect(await claimGuideLine({ db, uid: 'u1', city: 'park-city' })).toBe(true);
    expect(db.sets).toEqual([{ path: 'users/u1/private/main', data: { guideRecommended: { 'park-city': expect.any(Number) } }, opts: { merge: true } }]);
    expect(await claimGuideLine({ db, uid: 'u1', city: 'park-city' })).toBe(false);
    expect(db.sets).toHaveLength(1);
  });

  it('keeps the private doc\'s other fields', async () => {
    const db = fakeDb();
    db.docs.set('users/u1/private/main', { email: 'a@x.com', pushTokens: { t: {} } });
    await claimGuideLine({ db, uid: 'u1', city: 'park-city' });
    expect(db.docs.get('users/u1/private/main')).toMatchObject({ email: 'a@x.com', pushTokens: { t: {} }, guideRecommended: { 'park-city': expect.any(Number) } });
  });

  it('two chats at once: only one gets the line', async () => {
    const db = fakeDb();
    const got = await Promise.all([1, 2, 3].map(() => claimGuideLine({ db, uid: 'u1', city: 'park-city' })));
    expect(got.filter(Boolean)).toHaveLength(1);
  });

  it('a city with no guides never claims', async () => {
    const db = fakeDb();
    expect(await claimGuideLine({ db, uid: 'u1', city: 'miami' })).toBe(false);
    expect(db.sets).toHaveLength(0);
  });

  it('the registry reuses the guide constants, and the line is the agreed wording', () => {
    expect(CITY_GUIDES['park-city'].items).toEqual(ITEMS);
    expect(CITY_GUIDES['park-city'].line).toBe(LINE);
    expect(withoutGuideLines(`Answer.\n\n${LINE}`)).toBe('Answer.');
    expect(withoutGuideLines('Answer.\n\n\nMore.')).toBe('Answer.\n\n\nMore.');
    // Near misses of the sentence stay: only the exact line goes.
    const nearMiss = 'We also offer complimentary Park City guides, the City Guide and the Ski Guide.';
    expect(withoutGuideLines(`Answer. ${nearMiss}`)).toBe(`Answer. ${nearMiss}`);
    expect(withoutGuideLines(`Answer.\n\n${LINE.toLowerCase()}`)).toBe(`Answer.\n\n${LINE.toLowerCase()}`);
  });
});
