// Mapr answers Park City runs, lifts and lodges from the ski guide
// (api/_lib/parkCityGuide.js), searches live for today's snow and open lifts,
// and never passes the guide's December 12, 2026 numbers off as today's.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { APP_HELP } from './_lib/appHelp.js';
import { PARK_CITY_GUIDE, PARK_CITY_GUIDE_PDF } from './_lib/parkCityGuide.js';
import {
  asksAboutParkCity,
  asksLiveConditions,
  datedAsCurrent,
  denverDate,
  EDITION_DATE,
  fixDatedConditions,
  mentionsSkiTerrain,
  parkCityRules,
  STATUS_NOTE,
  DATED_STATUS_NOTE,
  PARK_CITY_NAMES,
  PARK_CITY_GENERIC_NAMES,
} from './_lib/parkCityGuideAsk.js';

const requests = [];
let replies = [];
vi.mock('./_lib/aiGuard.js', () => ({ guardAiRequest: async () => true }));
vi.mock('./_lib/aiCallLog.js', () => ({ logAiCall: async () => {} }));
vi.mock('./_lib/cors.js', () => ({ withCors: (h) => h }));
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

const { default: handler, focusRegionIds, placeQuestionTarget } = await import('./plan-ai.js');
const { ALL_LANDMARKS } = await import('../src/data/regions.js');
const curated = ALL_LANDMARKS.filter((l) => l.source !== 'osm');

async function ask(content, extra = {}) {
  let json;
  const res = { status() { return this; }, json(j) { json = j; } };
  await handler({ method: 'POST', body: { messages: [{ role: 'user', content }], ...extra } }, res);
  return json;
}
const say = (reply, searches = 0) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ reply, stops: [] }) }], usage: searches ? { server_tool_use: { web_search_requests: searches } } : {} });
// A searched reply carries its results, the way the API returns them.
const searchedSay = (reply, { url, title }) => ({
  stop_reason: 'end_turn',
  content: [
    { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'park city snow report' } },
    { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url, title }] },
    { type: 'text', text: JSON.stringify({ reply, stops: [] }) },
  ],
  usage: { server_tool_use: { web_search_requests: 1 } },
});
const systemOf = (r) => r.system.map((b) => b.text).join('\n');

describe('Mapr and the Park City ski guide', () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'test';
    requests.length = 0;
    replies = [];
  });

  it('answers a run question from the guide, with no search', async () => {
    replies = [say('Take Bonanza Express up and ski Powder Monkey, a blue, all the way down to McConkey\'s Express.')];
    const json = await ask('how do I ski Powder Monkey?', { regionIds: ['park-city'] });
    expect(requests).toHaveLength(1);
    expect(systemOf(requests[0])).toContain('Ski Powder Monkey (blue) all the way down');
    const guide = requests[0].system.find((b) => b.text === PARK_CITY_GUIDE);
    expect(guide.cache_control).toEqual({ type: 'ephemeral' });
    expect(requests[0].tool_choice?.name).not.toBe('web_search');
    expect(json.reply).toMatch(/Powder Monkey/);
    expect(json.timing.searches).toBe(0);
  });

  it('puts the guide in for a lodge named with no city picked', async () => {
    replies = [say("Mid-Mountain Lodge is a historic lodge on Park City Mountain.")];
    await ask('what is Mid-Mountain Lodge?');
    expect(systemOf(requests[0])).toContain(PARK_CITY_GUIDE);
  });

  it('keeps the cached blocks first and the dated rules uncached at the end', async () => {
    replies = [say('Sure.')];
    await ask('how do I ski Powder Monkey?', { regionIds: ['park-city'] });
    const sys = requests[0].system;
    expect(sys.at(-1).text).toMatch(/^PARK CITY GUIDE RULES/);
    expect(sys.at(-1).cache_control).toBeUndefined();
    expect(sys.filter((b) => b.cache_control).length).toBeLessThanOrEqual(4);
  });

  it('searches live for today\'s snow and open lifts, with today\'s date and the dated-edition rule', async () => {
    replies = [searchedSay('Park City picked up 3 inches overnight, and I see 22 lifts running right now.', { url: 'https://www.parkcitymountain.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx', title: 'Snow report 3 inches 22 lifts' })];
    const json = await ask('how much new snow is there today in Park City and which lifts are open?');
    expect(requests[0].tool_choice).toEqual({ type: 'tool', name: 'web_search' });
    const system = systemOf(requests[0]);
    expect(system).toContain('December 12, 2026 conditions are not current');
    expect(system).toContain(`Today is ${denverDate()}`);
    expect(json.reply).toMatch(/3 inches/);
    expect(json.timing.searches).toBe(1);
  });

  it('never passes the guide\'s December 12 numbers off as today\'s', async () => {
    replies = [say("There's 8 inches of new snow today and 19 of 41 lifts are open.")];
    const json = await ask('is Powder Monkey good for intermediates?', { regionIds: ['park-city'] });
    expect(json.reply).toMatch(/December 12, 2026/);
    expect(json.reply).not.toMatch(/\btoday and\b/);
    expect(json.reply).toMatch(/not today's/);
  });

  it('keeps at most 4 cache markers with both the app guide and the ski guide in', async () => {
    replies = [say('Tap Check in on its card when you are there.')];
    await ask('how do I check in at Mid-Mountain Lodge in the app?', { regionIds: ['park-city'] });
    const sys = requests[0].system;
    expect(sys.some((b) => b.text === APP_HELP)).toBe(true);
    expect(sys.some((b) => b.text === PARK_CITY_GUIDE)).toBe(true);
    expect(sys.filter((b) => b.cache_control).length).toBeLessThanOrEqual(4);
  });

  it('still looks up hours with place_hours for a restaurant or museum in Park City', async () => {
    for (const q of ['is High West Saloon open?', 'is the Park City Museum open on Sunday?', 'are any restaurants open late on Main Street?']) {
      requests.length = 0;
      replies = [say('Let me check.')];
      await ask(q, { regionIds: ['park-city'] });
      expect(requests[0].tool_choice, q).toEqual({ type: 'tool', name: 'place_hours' });
    }
  });

  it("doesn't force a search for a plain question that says today or right now", async () => {
    for (const q of ['what should I eat right now?', 'which runs should I ski today?']) {
      requests.length = 0;
      replies = [say('Try Powder Monkey.')];
      await ask(q, { regionIds: ['park-city'] });
      expect(requests[0].tool_choice?.name, q).not.toBe('web_search');
    }
  });

  it('searches live for a lift asked about by name', async () => {
    replies = [say('Bonanza Express is running.', 1)];
    await ask('is Bonanza open?', { regionIds: ['park-city'] });
    expect(requests[0].tool_choice).toEqual({ type: 'tool', name: 'web_search' });
  });

  it('leaves a searched reply alone, even with the same numbers', async () => {
    replies = [searchedSay("There's 8 inches of new snow today.", { url: 'https://www.parkcitymountain.com/snow-report', title: 'Snow report' })];
    const json = await ask('how much new snow today?', { regionIds: ['park-city'] });
    expect(json.reply).not.toMatch(/December 12/);
    expect(json.reply).toMatch(/8 inches of new snow today/);
  });

  it("never passes the guide's lift statuses off as today's", async () => {
    replies = [say('The Quicksilver Gondola is not running today, so pick one base.')];
    const json = await ask('can I get from Canyons to Mountain Village on skis?', { regionIds: ['park-city'] });
    expect(json.reply).not.toMatch(/\btoday,/);
    expect(json.reply).toContain(STATUS_NOTE);
  });

  it('leaves the guide out of a Miami question', async () => {
    replies = [say('Try Wynwood Walls.')];
    await ask('what should I do in Miami tonight?', { regionIds: ['miami'] });
    expect(systemOf(requests[0])).not.toContain(PARK_CITY_GUIDE);
    expect(systemOf(requests[0])).not.toContain('PARK CITY GUIDE RULES');
  });

  it('leaves the guide out of a Black Forest cake question in Germany', async () => {
    replies = [say('Cafe Schaefer in Triberg is the classic spot.')];
    await ask('where can I get Black Forest cake in Germany?');
    expect(systemOf(requests[0])).not.toContain(PARK_CITY_GUIDE);
  });
});

describe("Park City's catalog runs and lifts named like everyday things", () => {
  it('focus Park City only with ski talk or a Park City signal', () => {
    expect(curated.some((l) => l.regionId === 'park-city' && l.parkCityGroup === 'Run' && l.name === 'Black Forest')).toBe(true);
    for (const t of ['where can I get Black Forest cake in Germany?', 'Belmont Stakes tickets', 'Pioneer stereo repair', 'is the Waterfall pretty?', 'The Mainline train schedule']) expect(focusRegionIds(t, curated, null), t).not.toContain('park-city');
    for (const t of ['how do I ski Black Forest at Park City', 'how do I ski Black Forest?', 'how do I get to Powder Monkey?', 'is Quicksilver Gondola worth it?', "ride McConkey's Express"]) expect(focusRegionIds(t, curated, null), t).toContain('park-city');
  });

  it("doesn't make a cake question a question about a ski run", () => {
    expect(placeQuestionTarget('Is Black Forest cake good?', ALL_LANDMARKS)).toBeNull();
    expect(placeQuestionTarget('Is Black Forest a hard ski run?', ALL_LANDMARKS)).toBe('Black Forest');
  });
});

describe('parkCityGuideAsk', () => {
  it('spots Park City and every distinctive guide name on its own', () => {
    for (const n of PARK_CITY_NAMES) expect(asksAboutParkCity(`tell me about ${n}`), n).toBe(true);
    for (const t of ['jonesys or muckers?', 'mid mountain lodge', 'the town lift', 'utah olympic park tickets', 'canyons village parking']) expect(asksAboutParkCity(t), t).toBe(true);
  });

  it('needs ski talk, or a Park City chat, for the everyday names', () => {
    for (const n of PARK_CITY_GENERIC_NAMES) {
      expect(asksAboutParkCity(`what is ${n}?`), n).toBe(false);
      expect(asksAboutParkCity(`is ${n} a good ski run?`), n).toBe(true);
      expect(asksAboutParkCity(`what is ${n}?`, { focus: ['park-city'] }), n).toBe(true);
    }
    for (const t of ['Black Forest cake in Germany', 'a home run at the ballpark', 'Belmont Stakes this year', 'Pioneer stereo repair', 'The Pines hotel in Miami', 'powder room at The Pines hotel', 'Summit House restaurant in Boston', 'High West whiskey at a bar in NYC', 'Mountain Village in Telluride']) expect(asksAboutParkCity(t), t).toBe(false);
    expect(asksAboutParkCity('lunch at Summit House on Bonanza')).toBe(true);
    expect(asksAboutParkCity('High West in Canyons')).toBe(true);
    expect(asksAboutParkCity('Mountain Village in Telluride', { focus: ['park-city'] })).toBe(true);
    expect(asksAboutParkCity('homerun to the base after the lifts close')).toBe(true);
    expect(asksAboutParkCity('Black Forest is a black diamond?')).toBe(true);
  });

  it('spots asks about live conditions and nothing else', () => {
    for (const t of ['how much new snow is there today?', 'which lifts are open?', 'is Bonanza open?', "what's the weather at the summit", 'snow report', 'base depth?', 'ski conditions on the mountain', 'lift status', 'are the lifts running right now', 'any snow today?', 'is the gondola running?', 'how much terrain is open?']) expect(asksLiveConditions(t), t).toBe(true);
    for (const t of ['how do I ski Powder Monkey?', 'what is Mid-Mountain Lodge?', 'best lunch at Canyons Village', 'is Powder Monkey good for intermediates?', 'is High West Saloon open?', 'is the Park City Museum open on Sunday?', 'are any restaurants open late on Main Street?', 'what should I eat right now?', 'which runs should I ski today?']) expect(asksLiveConditions(t), t).toBe(false);
    for (const t of ['can I ski between the two villages today?', 'is the Quicksilver running?', 'is Quicksilver open today?']) expect(asksLiveConditions(t), t).toBe(true);
    expect(asksLiveConditions('Quicksilver jacket sale')).toBe(false);
    expect(mentionsSkiTerrain('is High West Saloon open?')).toBe(false);
    expect(mentionsSkiTerrain('is Bonanza open?')).toBe(true);
  });

  it("writes today's Park City date into the rules", () => {
    const now = new Date('2026-12-15T05:00:00Z'); // still December 14 in Denver
    expect(denverDate(now)).toBe('Monday, December 14, 2026');
    const rules = parkCityRules(now);
    expect(rules).toContain('Today is Monday, December 14, 2026');
    expect(EDITION_DATE).toBe('December 12, 2026');
    expect(rules).toContain('December 12, 2026 conditions are not current');
    expect(rules).toMatch(/don't web_search for anything the guide covers/i);
    expect(rules).toMatch(/guide wins, except for live conditions/);
    expect(rules).not.toMatch(/—|--/);
  });

  it("dates the guide's numbers when a reply says them as today's", () => {
    const bad = "There's 8 inches of new snow today and 19 of 41 lifts are open.";
    expect(datedAsCurrent(bad)).toBe(true);
    const fixed = fixDatedConditions(bad);
    expect(fixed).toMatch(/^There's 8 inches of new snow and 19 of 41 lifts are open\. /);
    expect(fixed).toMatch(/December 12, 2026 report, not today's/);
    expect(datedAsCurrent(fixed)).toBe(false);
    expect(fixed).not.toMatch(/—|--/);
    for (const t of ['Right now the base is 32 in. at mid-mountain.', 'Currently 19/41 lifts and 64 trails are open.', "Today's 8 in. of new snow is on Powder Monkey."]) expect(datedAsCurrent(t), t).toBe(true);
  });

  it('leaves dated or unrelated numbers alone', () => {
    expect(datedAsCurrent('On December 12, 2026 there were 8 inches of new snow, but today it is sunny.')).toBe(false);
    expect(datedAsCurrent('Powder Monkey had 8 inches of new snow in my guide.')).toBe(false);
    expect(datedAsCurrent('Today 18 inches fell on the upper mountain.')).toBe(false);
    expect(datedAsCurrent('Today 3.8 inches fell.')).toBe(false);
    expect(datedAsCurrent('Today 0.8 in. of new snow fell, 119 of 410 runs.')).toBe(false);
    // "today" in another sentence isn't the number said as today's.
    expect(datedAsCurrent("It's sunny today. Powder Monkey got 8 inches of new snow on the 12th.")).toBe(false);
  });

  it("dates the guide's lift, run and lodge statuses said as today's", () => {
    const cases = [
      ['The Quicksilver Gondola is not running today.', 'The Quicksilver Gondola is not running.'],
      ['Thaynes is open right now.', 'Thaynes is open.'],
      ["Kokopelli is today's groomers' pick.", "Kokopelli is the guide's groomers' pick."],
      ['Mid-Mountain Lodge opens Dec 16.', 'Mid-Mountain Lodge opens Dec 16.'],
      ['Currently the Bonanza Express is closed.', 'The Bonanza Express is closed.'],
    ];
    for (const [bad, good] of cases) {
      expect(datedAsCurrent(bad), bad).toBe(true);
      expect(fixDatedConditions(bad)).toBe(`${good} ${STATUS_NOTE}`);
      expect(datedAsCurrent(fixDatedConditions(bad))).toBe(false);
    }
    expect(fixDatedConditions("There's 8 inches of new snow today and Thaynes is open.")).toBe(`There's 8 inches of new snow and Thaynes is open. ${DATED_STATUS_NOTE}`);
    expect(STATUS_NOTE).not.toMatch(/—|--/);
  });

  it('leaves evergreen, dated or hedged statuses alone', () => {
    for (const t of [
      'Thaynes is a double chairlift.',
      'Miners Camp is open to skiers at the Silverlode base.',
      'Thaynes opened in 1990.',
      'Main Street shops are open today.',
      "I can't tell whether Bonanza is open today, so check the live lift status.",
      'On December 12 the Quicksilver Gondola was not running, but today I would check.',
      'Powder Monkey is a blue run you can ski today from Bonanza.',
    ]) expect(datedAsCurrent(t), t).toBe(false);
  });

  it('keeps "in." mid-sentence and paragraph breaks when it fixes a reply', () => {
    const fixed = fixDatedConditions("There's 8 in. of new snow today on Powder Monkey.\n\nAnd 19 of 41 lifts are open right now. Have fun.");
    expect(fixed).toBe(
      "There's 8 in. of new snow on Powder Monkey.\n\nAnd 19 of 41 lifts are open. Have fun. Those numbers and that status are from my Park City guide's December 12, 2026 report, not today's, so check the resort's live snow report and lift status for now."
    );
  });

  it('links the PDF absolutely, and the .txt matches the guide text', () => {
    expect(PARK_CITY_GUIDE_PDF).toBe('https://landmarkhunters.com/guides/Park-City-Canyons-2026-Ski-Guide.pdf');
    expect(PARK_CITY_GUIDE).toContain(`PDF: ${PARK_CITY_GUIDE_PDF}`);
    expect(readFileSync(new URL('../public/guides/Park-City-Canyons-2026-Ski-Guide.txt', import.meta.url), 'utf8')).toBe(PARK_CITY_GUIDE);
  });
});
