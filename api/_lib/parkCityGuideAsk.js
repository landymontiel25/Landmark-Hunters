// When Mapr chat reads its two Park City guides, the Park City & Canyons
// Village ski guide (./parkCityGuide.js) and the Park City city guide
// (./parkCityTownGuide.js), and the rules that keep the ski guide's dated
// December 12, 2026 conditions and the city guide's Winter 2026-27 hours,
// prices and dates from being passed off as today's (api/plan-ai.js).

import { PARK_CITY_GUIDE, PARK_CITY_GUIDE_EDITION } from './parkCityGuide.js';
import { PARK_CITY_TOWN_GUIDE, PARK_CITY_TOWN_GUIDE_EDITION } from './parkCityTownGuide.js';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Apostrophes and hyphens as people type them: Jonesy's / Jonesys,
// Mid-Mountain / Mid Mountain, Home Run / Homerun.
const loose = (name) => esc(name).replace(/'/g, "['’]?").replace(/-|\s+/g, '[\\s-]?');
const wordsRe = (names) => new RegExp(`\\b(?:${names.map(loose).join('|')})\\b`, 'i');

// Names only this guide (or Park City) uses: enough on their own.
export const PARK_CITY_NAMES = [
  'Park City', 'Canyons Village', 'Turtle Trail', 'Mellow Moose', "Jonesy's", 'Powder Monkey',
  'Mid-Mountain Meadows', 'Snow Dancer', "McConkey's", 'Blueslip', 'Tommyknocker', 'Thaynes', 'Town Lift',
  'Red Pine Lodge', 'Red Pine Gondola', 'Silverlode', 'Sunrise Gondola', '9990 Express', 'Miners Camp', "Miner's Camp",
  'Mid-Mountain Lodge', 'McPolin', 'Utah Olympic Park',
];
// Names that are everyday words or places elsewhere (Black Forest cake, a
// Pioneer stereo, High West whiskey, Telluride's Mountain Village): only with
// ski talk around them, another guide name, Canyons, or a chat already about
// Park City.
export const PARK_CITY_GENERIC_NAMES = [
  'Canyons', 'Mountain Village', 'Summit House', 'Grand Summit', 'High West', 'First Time', 'Home Run', 'Homerun',
  'Bonanza', 'Shortline', 'Flat Iron', 'Kokopelli', 'Mainline', 'Waterfall', 'Black Forest', 'Tycoon', 'Belmont',
  'The Pines', 'Ecstasy', 'PayDay', 'Pioneer', 'Quicksilver', 'Skyway', 'Red Pine', 'Saddleback', 'High Meadow', '9990',
  'Hot Shot', 'Muckers',
];
// The guide's lifts and runs (not its lodges): "is Bonanza open?" is about a lift.
export const PARK_CITY_LIFT_RUN_NAMES = [
  'Turtle Trail', 'First Time', 'Home Run', 'Homerun', 'Bonanza', 'Shortline', 'Flat Iron', 'Mellow Moose', "Jonesy's",
  'Muckers', 'Powder Monkey', 'Mid-Mountain Meadows', 'Kokopelli', 'Mainline', 'Snow Dancer', 'Waterfall', "McConkey's",
  'Blueslip', 'Black Forest', 'Tycoon', 'Belmont', 'The Pines', 'Ecstasy', 'PayDay', 'Tommyknocker', 'Thaynes',
  'Town Lift', 'Silverlode', 'Pioneer', 'Quicksilver', 'Skyway', 'Red Pine Gondola', 'Sunrise Gondola', 'Saddleback',
  'High Meadow', '9990', 'Hot Shot',
];
// The city guide's town names only Park City uses: enough on their own.
export const PARK_CITY_TOWN_NAMES = [
  'Banksy on Main', 'No Name Saloon', 'Pendry Park City', 'Umbrella Bar', 'Viking Yurt', "Dolly's Bookstore", 'Riverhorse',
  'Kimball Junction', 'Main Street Trolley', 'Old Town Transit Center', 'Snowglobe Stroll', 'Ecker Hill',
  'Java Cow', 'Yuki Yama', 'Harvest at the Base', 'Pig Pen Saloon', 'Corner Store Pub', 'Bluebird Après', 'Jupiter Java',
  'Drafts Burger Bar', 'Dos Olas', "Murdock's", 'Edge Steakhouse', 'Eating Establishment', 'Atticus Coffee',
  'Mountain Town Olive Oil', 'Old Town Cellars', 'Alpine Distilling', 'Burns Cowboy Shop', 'Montgomery-Lee', 'Snowed Inn Sleigh',
  'Silver to Slopes', 'Flying Eagle Zipline', 'Orange Bubble', 'Ski Beach', 'Quit\'N Time', "Miner's Park",
];
// Town names that are places elsewhere too (Hollywood's Egyptian Theatre,
// other Pendry hotels, a Banksy in London, every town's Main Street): like
// the ski guide's everyday names, only two together, with ski talk, or in a
// chat already about Park City.
export const PARK_CITY_TOWN_GENERIC_NAMES = [
  'Egyptian Theatre', 'Banksy', 'Pendry', "Dolly's", 'Main Street', 'Deer Valley', 'Le Depot', 'Red Tail Grill', 'Baja Cantina',
  'Eagle Statue', 'Lowell Ave', 'Lowell Avenue', 'Silver King', 'Legacy Lodge',
];
// Everyday words the city guide names places after (The Farm, Handle, Edge):
// never Park City on their own or with each other ("farm to table", "handle
// the edge"), only next to another Park City name or in a Park City chat.
export const PARK_CITY_TOWN_WORD_NAMES = ['The Farm', 'Handle', 'Firewood', 'Grappa', 'Trove', 'Edge', 'Harvest', 'Forum', 'KITA', 'Legends', 'Lookout Cabin'];

export const PARK_CITY_ASK = wordsRe([...PARK_CITY_NAMES, ...PARK_CITY_TOWN_NAMES]);
export const PARK_CITY_GENERIC_ASK = wordsRe([...PARK_CITY_GENERIC_NAMES, ...PARK_CITY_TOWN_GENERIC_NAMES]);
const GENERIC_ALL = new RegExp(PARK_CITY_GENERIC_ASK.source, 'gi');
const TOWN_WORD_ASK = wordsRe(PARK_CITY_TOWN_WORD_NAMES);
// The ski guide's names alone: a lift, run or lodge status is about these.
const SKI_ASK = wordsRe(PARK_CITY_NAMES);
const SKI_GENERIC_ASK = wordsRe(PARK_CITY_GENERIC_NAMES);
const LIFT_RUN_NAME = wordsRe(PARK_CITY_LIFT_RUN_NAMES);
export const SKI_CONTEXT =
  /\b(?:ski|skis|skiing|skied|skier|snowboard\w*|chair ?lifts?|lifts?|gondolas?|magic carpet|slopes?|pistes?|groom\w*|(?:green|blue|black) (?:run|trail|square|circle)s?|black diamond|double black|moguls?|lift line|apr[eè]s)\b/i;

// Is this chat about Park City (so the guide goes in)? `focus` is the region
// ids the chat is about (picked, or worked out from the message).
export function asksAboutParkCity(text, { focus = [] } = {}) {
  if (focus.includes('park-city')) return true;
  const t = String(text || '');
  // A ski runs question with no place named (owner, 2026-12-26: "good ski
  // runs" got "can't find the hotel"): the ski guide goes in, guide first.
  if (/\b(?:good|best|favorite|favourite|recommend\w*)\b[^?.!]{0,40}\b(?:ski runs|runs|trails|lifts|slopes)\b/i.test(t)) return true;
  if (PARK_CITY_ASK.test(t)) return true;
  const generic = new Set((t.match(GENERIC_ALL) || []).map((m) => m.toLowerCase().replace(/[\s-]+/g, '')));
  if (!generic.size) return false;
  return generic.size >= 2 || SKI_CONTEXT.test(t) || TOWN_WORD_ASK.test(t);
}

// Both guides as one cached system block (one cache marker, so the cap of
// four holds with the instructions, the app guide and the catalog), each
// under its own title and edition.
const BAR = '='.repeat(70);
export const PARK_CITY_GUIDES = [
  `${BAR}\nPARK CITY GUIDE 1 OF 2: PARK CITY & CANYONS VILLAGE SKI GUIDE (dated ${PARK_CITY_GUIDE_EDITION}). For runs, lifts, lodges and anything on the mountain.\n${BAR}\n\n${PARK_CITY_GUIDE.trim()}`,
  `${BAR}\nPARK CITY GUIDE 2 OF 2: PARK CITY, UTAH CITY GUIDE (${PARK_CITY_TOWN_GUIDE_EDITION} edition). For the town: Main Street, restaurants and après-ski, shops, history, hidden gems, getting around, parking and the holiday calendar.\n${BAR}\n\n${PARK_CITY_TOWN_GUIDE.trim()}`,
].join('\n\n');

// The catalog's Park City runs and lifts (src/data/landmarks.parkcity.ski.js)
// are named Tycoon, Waterfall, Mainline, The Pines: they count as named in
// a message only with ski talk or another Park City signal, or when the name
// is one only Park City uses (Blueslip Bowl, McConkey's Bowl, Quicksilver
// Gondola). Everything else passes through untouched.
const SKI_PLACE_NAME = /\b(?:Express|Gondola|Skyway|Carpet|Lift)\b/i;
const isRunOrLift = (l) => l?.regionId === 'park-city' && (l.parkCityGroup === 'Run' || l.parkCityGroup === 'Lift');
export function namedSkiPlacesOk(places = [], text = '') {
  if (asksAboutParkCity(text)) return places;
  return places.filter((l) => !isRunOrLift(l) || PARK_CITY_ASK.test(l.name) || SKI_PLACE_NAME.test(l.name));
}

// The catalog's Park City places named like everyday things or places
// elsewhere (Handle, Grappa, Egyptian Theatre) count toward a chat's cities
// only with a Park City signal: "how do I handle a late checkout?" isn't
// about Park City.
const TOWN_WORD_PLACE = new RegExp(`^(?:${[...PARK_CITY_TOWN_GENERIC_NAMES, ...PARK_CITY_TOWN_WORD_NAMES].map(loose).join('|')})$`, 'i');
export function namedTownPlacesOk(places = [], text = '') {
  if (asksAboutParkCity(text)) return places;
  return places.filter((l) => l?.regionId !== 'park-city' || !TOWN_WORD_PLACE.test(String(l.name || '').trim()));
}

// A question about conditions right now. Snow and weather on their own; open
// or running only for a lift, run or trail (never a restaurant or museum,
// whose hours place_hours looks up).
const ALWAYS_LIVE =
  /\b(?:snow (?:today|tonight|report|totals?|now|right now|depth|conditions)|new snow|fresh snow|how much snow|base depth|snow ?fall|is it snowing|weather|forecast|(?:ski|skiing|snow|slope|trail|run|mountain|on[\s-]mountain) conditions|conditions (?:on|at|for) (?:the )?(?:mountain|slopes?|runs?|trails?|skiing)|lift status|snow (?:at|on|in) [\w' -]{1,30}\btoday)\b|\b(?:ski|get|go|cross|travel)\s+between (?:the )?(?:two )?(?:villages|bases)\b[^?.!]{0,40}\b(?:today|tonight|now|tomorrow|open|running)\b|\bquicksilver\b[^?.!]{0,40}\b(?:today|now|running|spinning|open|closed)\b/i;
const LIFT_RUN_WORD = /\b(?:lifts?|chair ?lifts?|chairs|runs?|trails?|gondolas?|terrain|express)\b/i;
const OPEN_WORD = /\b(?:open|opened|running|spinning|operating|closed)\b/i;
export const asksLiveConditions = (text) => {
  const t = String(text || '');
  return ALWAYS_LIVE.test(t) || (OPEN_WORD.test(t) && (LIFT_RUN_WORD.test(t) || LIFT_RUN_NAME.test(t)));
};
// A price, parking, a bus, trolley or Skyway time, or an event asked for
// now: the city guide's are Winter 2026-27 values, so the live ones win.
const TOWN_VALUE_WORD = /\b(?:how much|price[sd]?|prices|costs?|fees?|parking|park(?:ed)? (?:at|in)|tickets?|admission|buses|bus|trolley|skyway|shuttle|schedule|events?|happening|going on|fireworks|parade|concerts?|live music)\b/i;
const NOW_WORD = /\b(?:today|tonight|right now|now|currently|at the moment|this (?:morning|afternoon|evening|week|weekend))\b/i;
export const asksLiveTownValue = (text) => {
  const t = String(text || '');
  return TOWN_VALUE_WORD.test(t) && NOW_WORD.test(t);
};

// A ski word, a lift or run, or snow: with an hours-style "is X open?", the
// live search wins over place_hours only when one of these is there.
export const mentionsSkiTerrain = (text) => {
  const t = String(text || '');
  return SKI_CONTEXT.test(t) || LIFT_RUN_WORD.test(t) || LIFT_RUN_NAME.test(t) || /\bsnow\w*\b/i.test(t);
};

// The guide's date written out, from PARK_CITY_GUIDE_EDITION ("December 12, 2026").
export const EDITION_DATE = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(`${PARK_CITY_GUIDE_EDITION}T12:00:00Z`));

// Today's date where Park City is, e.g. "Monday, December 14, 2026".
export const denverDate = (now = new Date()) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(now);

// The small per-request rules block that goes with the cached guides. Not
// cached itself (it carries today's date), so it sits at the end.
export function parkCityRules(now = new Date()) {
  return (
    `PARK CITY GUIDE RULES. Today is ${denverDate(now)} in Park City (America/Denver).\n` +
    `- I have two Park City guides above: the PARK CITY & CANYONS VILLAGE SKI GUIDE (the ${EDITION_DATE} edition) for runs, lifts, lodges and anything on the mountain, and the PARK CITY, UTAH CITY GUIDE (the ${PARK_CITY_TOWN_GUIDE_EDITION} edition) for the town: Main Street, food and après-ski, shops, history, hidden gems, getting around, parking and events.\n` +
    "- Answer questions about Park City, Canyons Village, Main Street and their runs, lifts, lodges, restaurants, shops and landmarks from those guides first. Don't web_search for anything the guides cover.\n" +
    '- When a guide and a web result disagree, the guide wins, except for live conditions and the seasonal values below.\n' +
    `- The ski guide is the ${EDITION_DATE} edition. Its snow totals, which lifts and runs are open or not open, opening dates, that day's hours and its weather are ${EDITION_DATE} values. ${EDITION_DATE} conditions are not current: never present them as today's or as current.\n` +
    `- The city guide is the ${PARK_CITY_TOWN_GUIDE_EDITION} edition. Its hours, prices, parking fees and times, bus, trolley and Skyway times, event dates, open or closed status and "new this winter" items are ${PARK_CITY_TOWN_GUIDE_EDITION} values. Never present them as today's without a live check: place_hours for today's hours, web_search for current prices, parking or events. You can name the edition ("the ${PARK_CITY_TOWN_GUIDE_EDITION} city guide says...").\n` +
    '- A date in the city guide that is before today has already happened this season: say it as past ("the parade was on Dec 24"), never as coming up.\n' +
    `- For current snow, which lifts or runs are open now, the weather or today's hours, use web_search (live) or place_hours. You can mention that my ski guide is the ${EDITION_DATE} edition.\n` +
    "- When neither guide covers something, use web_search as usual. Never dead-end with can't find or don't know: search the web and answer from what you find, with the source.\n" +
    "- A ski runs question is answered from the ski guide first, naming real runs by level (green, blue, black) from the guide, as a list with each run's level mark first: \u{1F7E2} green (easy), \u{1F7E6} blue (intermediate), \u25C6 black diamond, \u25C6\u25C6 double black diamond. Do not answer about a hotel unless the traveler asked about a hotel.\n" +
    // The app recommends the PDFs itself, once (api/_lib/cityGuides.js).
    "- Never bring up the guide PDFs on your own; the app offers them once. If the traveler asks for a guide, a PDF, or a download, say the app's Park City guides are complimentary and give the PDF link."
  );
}

// The guide's dated numbers: 8 in. of new snow, a 32 in. base, 19 of 41 lifts
// and 64 of 349 trails open. Whole numbers only (not 3.8 or 18 inches).
const DATED_NUMBER =
  /(?<![\w.,])(?:(?:8|eight|32|thirty[\s-]two)[\s-]*(?:inch(?:es)?\b|in\.|in\b(?=\s+(?:of\s+)?(?:new|fresh|snow|powder|base)))|19\s*(?:of|\/|out of)\s*41(?![\w.]?\d)|64\s*(?:of|\/|out of)\s*349(?![\w.]?\d)|19 lifts\b|64 (?:trails|runs)\b)/i;
const CURRENT_WORDS = /\b(?:right now|currently|today|as of (?:now|today)|this morning|at the moment)\b/i;
const CURRENT_WORDS_ALL = /(,?)\s*\b(?:today['’]s|right now|currently|today|tonight|as of (?:now|today)|this (?:morning|afternoon|evening)|at the moment)\b(,?)/gi;
// "$29 today, free after noon" keeps its comma; "Currently, the" and
// "open, today." don't.
const dropNowWord = (m, before, after, offset) => (offset > 0 && after ? ',' : '');
const MENTIONS_EDITION = new RegExp(`\\b(?:${EDITION_DATE.split(' ')[0]}|${EDITION_DATE.slice(0, 3)}\\.?)\\s+${EDITION_DATE.split(' ')[1].replace(',', '')}\\b`, 'i');

// Sentences, never cut after "in." (8 in. of new snow), "a.m." or a lone initial.
const sentencesOf = (paragraph) => paragraph.split(/(?<=[.!?])(?<!\bin\.)(?<!\bft\.)(?<![ap]\.m\.)\s+/);
const datedNumberNow = (sentence) => DATED_NUMBER.test(sentence) && CURRENT_WORDS.test(sentence);

// The guide's day-of statuses ("Quicksilver Gondola not running", "Thaynes
// open", "Groomers' pick: Kokopelli", "opened Dec 7"): a lift, run or lodge
// with an open/closed word, said for now or for one of the guides' dates
// (November to April). Evergreen lines ("Thaynes is a double chairlift",
// "Miners Camp is open to skiers at the Silverlode base") have no such time
// and pass, and so does a sentence that's already sending them to the live
// status. Ski names only: the town's places are checked below.
const STATUS_SUBJECT = new RegExp(`${LIFT_RUN_NAME.source}|${SKI_ASK.source}|${SKI_GENERIC_ASK.source}|${LIFT_RUN_WORD.source}`, 'i');
const STATUS_WORD = /\b(?:open|opens|opened|reopened|running|spinning|operating|closed|closes|groomers['’]?\s+pick|groomed)\b/i;
// A date in another year ("opened December 18, 2015") isn't the guides'.
const GUIDE_DATE = /\b(?:Nov(?:ember)?|Dec(?:ember)?|Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?)\.?\s+\d{1,2}\b(?!(?:st|nd|rd|th)?,?\s+(?!202[67]\b)\d{4}\b)/i;
const POINTS_TO_LIVE = /\b(?:check|live|whether|can['’]?t (?:say|tell|confirm)|not sure|don['’]?t know)\b/i;
const statusNow = (sentence) =>
  STATUS_SUBJECT.test(sentence) && STATUS_WORD.test(sentence) && (CURRENT_WORDS.test(sentence) || GUIDE_DATE.test(sentence)) && !POINTS_TO_LIVE.test(sentence);
const datedNow = (sentence) => datedNumberNow(sentence) || statusNow(sentence);
const allSentences = (r) => r.split(/\n+/).flatMap(sentencesOf);

// The city guide's Winter 2026-27 values: $29 parking and its 8:30 am-noon
// reservation, the museum's $15 / $11 tickets, $995 boots, the Skyway's 7
// am-6 pm, the trolley's 10:50 am-7:50 pm and the 3 pm Orange Bubble Bites.
const PM = String.raw`\s*(?::00\s*)?p\.?m\.?`;
const AM = String.raw`\s*(?::00\s*)?(?:a\.?m\.?)?`;
const TO = String.raw`\s*(?:-|–|to|until|till)\s*`;
const TOWN_VALUE = new RegExp(
  String.raw`(?<![\w.$])\$(?:29|15|11|995)(?![\d]|[.,]\d)|\b8:30${AM}${TO}noon\b|\b7${AM}${TO}6${PM}|\b10:50\b|\b7:50\b|Orange Bubble Bites[^.!?]{0,60}\b3${PM}|\b3${PM}[^.!?]{0,60}Orange Bubble Bites`,
  'i'
);
const TOWN_NOW_WORDS = /\b(?:right now|currently|today|tonight|as of (?:now|today)|this (?:morning|afternoon|evening)|at the moment)\b/i;
// A town place said open or closed for now ("Umbrella Bar is open right
// now"). Distinctive names and the guide's restaurant words only: "Main
// Street shops are open today" is no one place's status.
const TOWN_SUBJECT = wordsRe([...PARK_CITY_TOWN_NAMES, ...PARK_CITY_TOWN_WORD_NAMES, 'Egyptian Theatre', 'Pendry', 'Park City Museum', 'Red Tail Grill', 'Baja Cantina', 'Le Depot']);
const MENTIONS_TOWN_EDITION = /\b(?:winter\s+)?2026[-–/](?:20)?27\b/i;
const townValueNow = (sentence) =>
  (TOWN_VALUE.test(sentence) || (TOWN_SUBJECT.test(sentence) && STATUS_WORD.test(sentence))) && TOWN_NOW_WORDS.test(sentence) && !POINTS_TO_LIVE.test(sentence);

// The city guide's calendar (Dec 18 Legends hours and the Viking Yurt, Apr 4,
// the Skyway's Nov 19, the Snowglobe Stroll to Jan 3-4, Dec 24, 25, 30 and
// 31): a date that's already gone by this season said as if it's coming up.
// The season runs November 2026 to April 2027, so Nov and Dec are 2026.
const TOWN_DATE = /\b(?:(Dec)(?:ember)?\.?\s+(18|24|25|30|31)|(Apr)(?:il)?\.?\s+(4)|(Nov)(?:ember)?\.?\s+(19)|(Jan)(?:uary)?\.?\s+3(?:\s*(?:-|–|to)\s*(4)|(?!\d)))(?!\d)(?:(?:st|nd|rd|th)?,?\s+(\d{4}))?/gi;
const MONTHS = { nov: 10, dec: 11, jan: 0, apr: 3 };
const PAST_WORDS = /\b(?:was|were|had|happened|took place|passed|already|last|ended|opened|began|started|ran|turned|went)\b/i;
const denverYmd = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
const pastDateAsComing = (sentence, now) => {
  if (PAST_WORDS.test(sentence)) return false;
  const today = denverYmd(now);
  for (const m of sentence.matchAll(TOWN_DATE)) {
    const mon = (m[1] || m[3] || m[5] || m[7]).toLowerCase();
    const day = Number(m[2] || m[4] || m[6] || m[8] || 3);
    const month = MONTHS[mon];
    const year = m[9] ? Number(m[9]) : month >= 10 ? 2026 : 2027;
    if (year !== (month >= 10 ? 2026 : 2027)) continue; // another year: not the guide's date
    const ymd = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (ymd < today) return true;
  }
  return false;
};

// The guides' dated numbers, lift and run statuses, or the city guide's
// Winter 2026-27 hours, prices and statuses said as if they were today's, in
// the same sentence, or one of the city guide's dates that's gone by said as
// coming up. The ski guide's date anywhere in the reply clears its part, and
// the city guide's edition clears the town values (not a past date). Only
// for a reply no search or hours lookup backed (plan-ai.js skips it then).
const flagsOf = (reply, now) => {
  const r = String(reply || '');
  const skiNamed = MENTIONS_EDITION.test(r);
  const townNamed = MENTIONS_TOWN_EDITION.test(r);
  const sentences = allSentences(r);
  return {
    skiNamed,
    townNamed,
    numbers: !skiNamed && sentences.some(datedNumberNow),
    // A lift date that's already gone by gets the past-date note alone.
    statuses: !skiNamed && sentences.some((s) => statusNow(s) && !pastDateAsComing(s, now)),
    town: !townNamed && sentences.some(townValueNow),
    past: sentences.some((s) => pastDateAsComing(s, now)),
  };
};
export function datedAsCurrent(reply, now = new Date()) {
  const f = flagsOf(reply, now);
  return f.numbers || f.statuses || f.town || f.past;
}

export const DATED_NOTE = `Those numbers are from my Park City guide's ${EDITION_DATE} report, not today's, so check the resort's live snow report and lift status for now.`;
export const STATUS_NOTE = `That status is from my Park City guide's ${EDITION_DATE} report, not today's, so check the resort's live lift status.`;
export const DATED_STATUS_NOTE = `Those numbers and that status are from my Park City guide's ${EDITION_DATE} report, not today's, so check the resort's live snow report and lift status for now.`;
export const TOWN_NOTE = `That's from my ${PARK_CITY_TOWN_GUIDE_EDITION} Park City city guide, not checked for today, so I'd check the live hours, prices and parking before you go.`;
export const TOWN_PAST_NOTE = `That date's from my ${PARK_CITY_TOWN_GUIDE_EDITION} city guide, and it's already passed this season.`;

// Takes "today", "right now" and the like out of each sentence that says a
// dated number, status or seasonal value as current, and says where it's
// from. Paragraph breaks stay.
export function fixDatedConditions(reply, now = new Date()) {
  const r = String(reply || '').trim();
  const { skiNamed, townNamed, numbers, statuses, town, past } = flagsOf(r, now);
  const skiNote = numbers && statuses ? DATED_STATUS_NOTE : statuses ? STATUS_NOTE : numbers ? DATED_NOTE : '';
  const notes = [skiNote, town ? TOWN_NOTE : '', past ? TOWN_PAST_NOTE : ''].filter(Boolean);
  // Nothing flagged (called anyway): the ski guide's note, as before.
  if (!notes.length) notes.push(DATED_NOTE);
  const nowSaid = (s) => (!skiNamed && datedNow(s)) || (!townNamed && townValueNow(s));
  const fixed = r.split(/(\n+)/).map((p, i) =>
    i % 2
      ? p
      : sentencesOf(p)
          .map((s) =>
            nowSaid(s)
              ? s
                  .replace(/\btoday['’]s\b/gi, "the guide's")
                  .replace(CURRENT_WORDS_ALL, dropNowWord)
                  .replace(/\s{2,}/g, ' ')
                  .replace(/\s+([.!?,])/g, '$1')
                  .replace(/^\s*(\w)/, (m, c) => c.toUpperCase())
              : s
          )
          .join(' ')
  );
  return `${fixed.join('')} ${notes.join(' ')}`.trim();
}
