// Mapr answers Park City runs, lifts and lodges from the ski guide
// (api/_lib/parkCityGuide.js) and the town from the city guide
// (api/_lib/parkCityTownGuide.js), searches live for today's snow, open lifts,
// prices and parking, and never passes a lift status or the city guide's
// Winter 2026-27 values off as today's. Neither guide carries a one-day
// report any more (owner, 2026-12-31): no snow, weather or lift counts.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { APP_HELP } from './_lib/appHelp.js';
import { PARK_CITY_GUIDE, PARK_CITY_GUIDE_PDF } from './_lib/parkCityGuide.js';
import { PARK_CITY_TOWN_GUIDE, PARK_CITY_TOWN_GUIDE_EDITION, PARK_CITY_TOWN_GUIDE_PDF } from './_lib/parkCityTownGuide.js';
import {
  asksAboutParkCity,
  asksLiveConditions,
  asksLiveTownValue,
  datedAsCurrent,
  denverDate,
  fixDatedConditions,
  mentionsSkiTerrain,
  parkCityRules,
  STATUS_NOTE,
  PARK_CITY_NAMES,
  PARK_CITY_GENERIC_NAMES,
  PARK_CITY_GUIDES,
  PARK_CITY_TOWN_NAMES,
  PARK_CITY_TOWN_GENERIC_NAMES,
  PARK_CITY_TOWN_WORD_NAMES,
  TOWN_NOTE,
  TOWN_PAST_NOTE,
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
    const guide = requests[0].system.find((b) => b.text === PARK_CITY_GUIDES);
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

  it('searches live for today\'s snow and open lifts, with today\'s date and the no-status rule', async () => {
    replies = [searchedSay('Park City picked up 3 inches overnight, and I see 22 lifts running right now.', { url: 'https://www.parkcitymountain.com/the-mountain/mountain-conditions/snow-and-weather-report.aspx', title: 'Snow report 3 inches 22 lifts' })];
    const json = await ask('how much new snow is there today in Park City and which lifts are open?');
    expect(requests[0].tool_choice).toEqual({ type: 'tool', name: 'web_search' });
    const system = systemOf(requests[0]);
    expect(system).toContain('The ski guide has no snow totals, weather, or which lifts and runs are open');
    expect(system).not.toMatch(/December 12/);
    expect(system).toContain(`Today is ${denverDate()}`);
    expect(json.reply).toMatch(/3 inches/);
    expect(json.timing.searches).toBe(1);
  });

  it('never passes an unchecked lift count off as today\'s, and never cites a dated report', async () => {
    replies = [say("There's 8 inches of new snow today and 19 of 41 lifts are open.")];
    const json = await ask('is Powder Monkey good for intermediates?', { regionIds: ['park-city'] });
    expect(json.reply).not.toMatch(/December 12|report/);
    expect(json.reply).not.toMatch(/\btoday and\b/);
    expect(json.reply).toContain(STATUS_NOTE);
  });

  it('keeps at most 4 cache markers with both the app guide and the ski guide in', async () => {
    replies = [say('Tap Check in on its card when you are there.')];
    await ask('how do I check in at Mid-Mountain Lodge in the app?', { regionIds: ['park-city'] });
    const sys = requests[0].system;
    expect(sys.some((b) => b.text === APP_HELP)).toBe(true);
    expect(sys.some((b) => b.text === PARK_CITY_GUIDES)).toBe(true);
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
    // Black Forest, Belmont and Pioneer left the catalog on 2026-12-16 (no
    // correct, credited photo); Tycoon, Waterfall and Mainline remain.
    expect(curated.some((l) => l.regionId === 'park-city' && l.parkCityGroup === 'Run' && l.name === 'Tycoon')).toBe(true);
    for (const t of ['where can I get Black Forest cake in Germany?', 'Belmont Stakes tickets', 'Pioneer stereo repair', 'is the Waterfall pretty?', 'The Mainline train schedule', 'is Tycoon a fun board game?']) expect(focusRegionIds(t, curated, null), t).not.toContain('park-city');
    for (const t of ['how do I ski Tycoon at Park City', 'how do I ski Tycoon?', 'how do I get to Blueslip Bowl?', 'is Quicksilver Gondola worth it?', 'ride Saddleback Express']) expect(focusRegionIds(t, curated, null), t).toContain('park-city');
  });

  it("doesn't make a board game question a question about a ski run", () => {
    expect(placeQuestionTarget('Is Tycoon a fun board game?', ALL_LANDMARKS)).toBeNull();
    expect(placeQuestionTarget('Is Tycoon a hard ski run?', ALL_LANDMARKS)).toBe('Tycoon');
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
    expect(asksAboutParkCity('what are some good ski runs?')).toBe(true);
    expect(asksAboutParkCity('good ski runs in Park City')).toBe(true);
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
    expect(rules).toContain('PARK CITY & CANYONS VILLAGE SKI GUIDE (the 2026 Winter Ski Edition)');
    expect(rules).toContain('Never say a lift, run or lodge is open, closed or running now from the guides.');
    expect(rules).not.toMatch(/December 12|conditions are not current/);
    expect(rules).toMatch(/don't web_search for anything the guides cover/i);
    expect(rules).toMatch(/guide wins, except for live conditions and the seasonal values/);
    expect(rules).not.toMatch(/—|--/);
  });

  it("no longer labels snow numbers as the guide's report, and still catches a lift count said as today's", () => {
    // The ski guide has no snow or lift numbers to pass off (owner, 2026-12-31).
    expect(datedAsCurrent("There's 8 inches of new snow today.")).toBe(false);
    const bad = '19 of 41 lifts are open right now.';
    expect(datedAsCurrent(bad)).toBe(true);
    const fixed = fixDatedConditions(bad);
    expect(fixed).toBe(`19 of 41 lifts are open. ${STATUS_NOTE}`);
    expect(datedAsCurrent(fixed)).toBe(false);
    expect(fixed).not.toMatch(/—|--|December 12|report/);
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
      ["Kokopelli is today's groomers' pick.", "Kokopelli is the groomers' pick."],
      ['Mid-Mountain Lodge opens Dec 16.', 'Mid-Mountain Lodge opens Dec 16.'],
      ['Currently the Bonanza Express is closed.', 'The Bonanza Express is closed.'],
    ];
    for (const [bad, good] of cases) {
      expect(datedAsCurrent(bad), bad).toBe(true);
      expect(fixDatedConditions(bad)).toBe(`${good} ${STATUS_NOTE}`);
      expect(datedAsCurrent(fixDatedConditions(bad))).toBe(false);
    }
    expect(fixDatedConditions("There's 8 inches of new snow today and Thaynes is open.")).toBe(`There's 8 inches of new snow and Thaynes is open. ${STATUS_NOTE}`);
    expect(STATUS_NOTE).toBe("I haven't checked that lift status today. Check the resort's live lift status before you go.");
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
      `There's 8 in. of new snow today on Powder Monkey.\n\nAnd 19 of 41 lifts are open. Have fun. ${STATUS_NOTE}`
    );
  });

  it('links the PDF absolutely, and the .txt matches the guide text', () => {
    expect(PARK_CITY_GUIDE_PDF).toBe('https://landmarkhunters.com/guides/Park-City-Canyons-2026-Ski-Guide.pdf');
    expect(PARK_CITY_GUIDE).toContain(`PDF: ${PARK_CITY_GUIDE_PDF}`);
    expect(readFileSync(new URL('../public/guides/Park-City-Canyons-2026-Ski-Guide.txt', import.meta.url), 'utf8')).toBe(PARK_CITY_GUIDE);
  });
});

describe('Mapr and the Park City city guide (Winter 2026-27)', () => {
  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'test';
    requests.length = 0;
    replies = [];
  });

  it('answers town questions from the city guide, with no search forced', async () => {
    for (const [q, line] of [
      ['Where should I eat near Town Lift?', 'The Bridge Cafe & Grill | Breakfast all day'],
      ["What's the Banksy on Main Street?", 'The Banksy on Main - "Camera Man and Flower"'],
    ]) {
      requests.length = 0;
      replies = [say('Try The Bridge Cafe & Grill.')];
      const json = await ask(q);
      expect(requests, q).toHaveLength(1);
      const block = requests[0].system.find((b) => b.text === PARK_CITY_GUIDES);
      expect(block, q).toBeTruthy();
      expect(block.cache_control).toEqual({ type: 'ephemeral' });
      expect(block.text).toContain(line);
      expect(requests[0].tool_choice?.name, q).not.toBe('web_search');
      expect(json.timing.searches).toBe(0);
    }
  });

  it('puts both guides in one cached block, each under its title and edition', () => {
    expect(PARK_CITY_GUIDES).toContain(PARK_CITY_GUIDE.trim());
    expect(PARK_CITY_GUIDES).toContain(PARK_CITY_TOWN_GUIDE.trim());
    expect(PARK_CITY_GUIDES).toMatch(/PARK CITY GUIDE 1 OF 2: PARK CITY & CANYONS VILLAGE SKI GUIDE \(2026 Winter Ski Edition\)/);
    expect(PARK_CITY_GUIDES).toMatch(/PARK CITY GUIDE 2 OF 2: PARK CITY, UTAH CITY GUIDE \(Winter 2026-27 edition\)/);
  });

  it('keeps at most 4 cache markers with the app guide and both Park City guides in', async () => {
    replies = [say('Tap Check in on its card when you are there.')];
    await ask('how do I check in at the Banksy on Main in the app?');
    const sys = requests[0].system;
    expect(sys.some((b) => b.text === APP_HELP)).toBe(true);
    expect(sys.some((b) => b.text === PARK_CITY_GUIDES)).toBe(true);
    expect(sys.filter((b) => b.cache_control).length).toBeLessThanOrEqual(4);
  });

  it("looks up today's museum hours with place_hours", async () => {
    replies = [say('Let me check.')];
    await ask("What are the museum's hours today?", { regionIds: ['park-city'] });
    expect(requests[0].tool_choice).toEqual({ type: 'tool', name: 'place_hours' });
  });

  it("searches live for today's parking price and never passes the guide's $29 off as today's", async () => {
    replies = [say('Parking at Park City Mountain is $29 today, and free after noon.')];
    const json = await ask('How much is parking at Park City Mountain today?');
    expect(requests[0].tool_choice).toEqual({ type: 'tool', name: 'web_search' });
    expect(json.reply).not.toMatch(/\$29[^.]*\btoday\b/);
  });

  it("strips a price or hours said as today's, and says a city guide date that's gone by as past", async () => {
    // Unbacked prices and hours never get through (the reply guards).
    replies = [say('The Park City Museum is $15 for adults today, and the basement jail is the highlight.')];
    let json = await ask("what's the Park City Museum like?");
    expect(json.reply).not.toMatch(/\$15[^.]*today/);
    // A holiday-calendar date after it's happened gets the past-date note.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-10T18:00:00Z'));
    try {
      requests.length = 0;
      replies = [say('The Snowglobe Stroll lights up Main Street until about Jan 3-4, so go after dark.')];
      json = await ask('what should I see on Main Street in Park City?');
      expect(json.reply).toContain(TOWN_PAST_NOTE);
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves the guides out of Miami and of everyday words with no Park City around them', async () => {
    for (const q of ['what should I do in Miami tonight?', 'farm to table in Miami', 'how do I handle a late checkout?']) {
      requests.length = 0;
      replies = [say('Sure.')];
      await ask(q, q.includes('Miami') ? { regionIds: ['miami'] } : {});
      expect(systemOf(requests[0]), q).not.toContain(PARK_CITY_TOWN_GUIDE.trim().slice(0, 200));
      expect(systemOf(requests[0]), q).not.toContain('PARK CITY GUIDE RULES');
    }
  });

  it('names the city guide and its seasonal rule in the rules', () => {
    const rules = parkCityRules(new Date('2026-12-15T05:00:00Z'));
    expect(rules).toContain('PARK CITY, UTAH CITY GUIDE (the Winter 2026-27 edition)');
    expect(rules).toContain('are Winter 2026-27 values. Never present them as today\'s without a live check: place_hours for today\'s hours, web_search for current prices, parking or events');
    expect(rules).toMatch(/say it as past/);
    expect(rules).toMatch(/use web_search only|When neither guide covers something, use web_search/);
  });
});

describe('parkCityTownGuide', () => {
  it('links the PDF absolutely, names the edition, and the .txt matches the guide text', () => {
    expect(PARK_CITY_TOWN_GUIDE_EDITION).toBe('Winter 2026-27');
    expect(PARK_CITY_TOWN_GUIDE_PDF).toBe('https://landmarkhunters.com/guides/Park-City-Winter-2026-27-City-Guide.pdf');
    expect(PARK_CITY_TOWN_GUIDE).toContain(`PDF: ${PARK_CITY_TOWN_GUIDE_PDF}`);
    expect(PARK_CITY_TOWN_GUIDE).toMatch(/^PARK CITY, UTAH CITY GUIDE, Winter Edition, Winter 2026-27\./);
    expect(PARK_CITY_TOWN_GUIDE).toContain("are that season's values");
    expect(readFileSync(new URL('../public/guides/Park-City-Winter-2026-27-City-Guide.txt', import.meta.url), 'utf8')).toBe(PARK_CITY_TOWN_GUIDE);
  });

  it('covers every section of the PDF, with all 25 restaurants', () => {
    for (const h of [
      'What Park City Is', 'History & Why Visit', 'How Park City Is Divided', 'About Deer Valley', 'Getting around',
      'Mountain Village Base - The Must-See List', 'Practical box · Mountain Village', 'Canyons Village Base - The Must-See List',
      'Practical box · Canyons Village', 'Restaurants & Après-Ski', 'After skiing: three easy plans', 'Cute Little Places', 'Hidden Gems',
      'Winter Field Checklist & Check-In', 'FIELD DISCOVERY · STOP 5 OF 5', 'Holiday-Week Calendar', 'Pick Your Day',
    ]) expect(PARK_CITY_TOWN_GUIDE, h).toContain(h);
    // The calendar keeps its annual rows, undated (owner, 2026-12-31).
    expect(PARK_CITY_TOWN_GUIDE).not.toMatch(/60th|Dec 24|Dec 30|Jan 3-4/);
    for (let n = 1; n <= 17; n++) expect(PARK_CITY_TOWN_GUIDE).toContain(`--- Page ${n}`);
    const rows = (from, to) => PARK_CITY_TOWN_GUIDE.slice(PARK_CITY_TOWN_GUIDE.indexOf(from), PARK_CITY_TOWN_GUIDE.indexOf(to)).split('\n').filter((l) => / \| .* \| /.test(l) && !l.startsWith('Table ('));
    expect(rows('\nMountain Village\nTable', '\nCanyons Village\nTable')).toHaveLength(7);
    expect(rows('\nCanyons Village\nTable', '\nHistoric Main Street')).toHaveLength(9);
    expect(rows('\nHistoric Main Street', 'After skiing:')).toHaveLength(9);
    // 7 + 7 + 7: the eighth hidden gem was the Snowglobe Stroll, a one-season
    // event, out since 2026-12-31.
    expect(PARK_CITY_TOWN_GUIDE.match(/^[1-8]\. /gm).length).toBe(7 + 7 + 7);
    expect(PARK_CITY_TOWN_GUIDE).not.toMatch(/—/);
  });

  it('spots the town by its own names, and needs Park City around the everyday ones', () => {
    for (const n of PARK_CITY_TOWN_NAMES) expect(asksAboutParkCity(`tell me about ${n}`), n).toBe(true);
    for (const t of ['Egyptian Theatre on Main Street', 'dinner at Handle on Main Street', 'The Farm at Canyons', 'Pendry by the Sunrise Gondola', 'is No Name Saloon good?', 'umbrella bar après']) expect(asksAboutParkCity(t), t).toBe(true);
    for (const n of [...PARK_CITY_TOWN_GENERIC_NAMES, ...PARK_CITY_TOWN_WORD_NAMES]) {
      expect(asksAboutParkCity(`what is ${n}?`), n).toBe(false);
      expect(asksAboutParkCity(`what is ${n}?`, { focus: ['park-city'] }), n).toBe(true);
    }
    for (const t of ['farm to table in Miami', 'handle', 'how do I handle the edge case?', 'harvest festival at the forum', 'the Egyptian Theatre in Hollywood', 'a Banksy in London', 'Pendry San Diego rooftop', 'grappa or limoncello?']) expect(asksAboutParkCity(t), t).toBe(false);
  });

  it('spots a price, parking, bus or event asked for now', () => {
    for (const t of ['How much is parking at Park City Mountain today?', 'is the trolley running tonight?', "what's happening this weekend?", 'museum ticket prices right now']) expect(asksLiveTownValue(t), t).toBe(true);
    for (const t of ['how much is parking at Canyons?', 'where should I eat tonight?', 'which runs should I ski today?']) expect(asksLiveTownValue(t), t).toBe(false);
  });

  it("dates the city guide's Winter 2026-27 values said as today's", () => {
    const now = new Date('2026-12-14T18:00:00Z');
    for (const t of [
      'Parking is $29 today.',
      'Right now the museum is $15 for adults and $11 for seniors.',
      'The Skyway runs 7 am-6 pm today.',
      'You need a parking reservation 8:30 am-noon today.',
      'The trolley runs about 10:50 am-7:50 pm today.',
      'Orange Bubble Bites are at 3 pm today at the Forum.',
      'Burns Cowboy Shop boots start at $995 right now.',
      'Umbrella Bar is open right now.',
    ]) {
      expect(datedAsCurrent(t, now), t).toBe(true);
      const fixed = fixDatedConditions(t, now);
      expect(fixed, t).toContain(TOWN_NOTE);
      expect(fixed, t).not.toMatch(/\b(?:today|right now)\b(?! ?,? so)/);
      expect(datedAsCurrent(fixed, now), t).toBe(false);
    }
    expect(fixDatedConditions('Parking is $29 today, free after noon.', now)).toBe(`Parking is $29, free after noon. ${TOWN_NOTE}`);
    expect(TOWN_NOTE).toBe("That's from my Winter 2026-27 Park City city guide, not checked for today, so I'd check the live hours, prices and parking before you go.");
    for (const n of [TOWN_NOTE, TOWN_PAST_NOTE]) expect(n).not.toMatch(/—|--/);
  });

  it('leaves evergreen, edition-named, hedged or unrelated town lines alone', () => {
    const now = new Date('2026-12-14T18:00:00Z');
    for (const t of [
      'Parking at Mountain Village is $29 a day before noon.',
      'The Winter 2026-27 city guide says parking is $29 today.',
      "I can't confirm today's parking price, so check the resort's page.",
      'Main Street shops are open today.',
      'Lunch today was $290 at a place in Miami.',
      'The 9:00 am-4:00 pm lift hours are the usual.',
      'The Quicksilver Gondola opened on December 18, 2015.',
      'The Christmas Eve Torchlight Parade is on Dec 24 at Canyons Village.',
    ]) expect(datedAsCurrent(t, now), t).toBe(false);
  });

  it("says the city guide's dates that have passed as past", () => {
    const now = new Date('2026-12-27T18:00:00Z');
    for (const t of ['The Christmas Eve Torchlight Parade is on Dec 24 at Canyons Village.', 'The Egyptian Theatre turns 100 on December 25.', 'The Skyway opens Nov 19.']) {
      expect(datedAsCurrent(t, now), t).toBe(true);
      expect(fixDatedConditions(t, now), t).toBe(`${t} ${TOWN_PAST_NOTE}`);
    }
    for (const t of ['The Christmas Eve Torchlight Parade was on Dec 24.', 'Deer Valley holds its torchlight parade on Dec 30.', 'The Snowglobe Stroll runs until about Jan 3-4.', 'The Viking Yurt runs until April 4.']) expect(datedAsCurrent(t, now), t).toBe(false);
    expect(datedAsCurrent('The Snowglobe Stroll runs until about Jan 3-4.', new Date('2027-01-10T18:00:00Z'))).toBe(true);
  });
});
