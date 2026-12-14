// When Mapr chat reads the Park City & Canyons Village ski guide
// (./parkCityGuide.js), and the rules that keep its dated December 12, 2026
// conditions from being passed off as today's (api/plan-ai.js).

import { PARK_CITY_GUIDE_EDITION } from './parkCityGuide.js';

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
export const PARK_CITY_ASK = wordsRe(PARK_CITY_NAMES);
export const PARK_CITY_GENERIC_ASK = wordsRe(PARK_CITY_GENERIC_NAMES);
const GENERIC_ALL = new RegExp(PARK_CITY_GENERIC_ASK.source, 'gi');
const LIFT_RUN_NAME = wordsRe(PARK_CITY_LIFT_RUN_NAMES);
export const SKI_CONTEXT =
  /\b(?:ski|skis|skiing|skied|skier|snowboard\w*|chair ?lifts?|lifts?|gondolas?|magic carpet|slopes?|pistes?|groom\w*|(?:green|blue|black) (?:run|trail|square|circle)s?|black diamond|double black|moguls?|lift line|apr[eè]s)\b/i;

// Is this chat about Park City (so the guide goes in)? `focus` is the region
// ids the chat is about (picked, or worked out from the message).
export function asksAboutParkCity(text, { focus = [] } = {}) {
  if (focus.includes('park-city')) return true;
  const t = String(text || '');
  if (PARK_CITY_ASK.test(t)) return true;
  const generic = new Set((t.match(GENERIC_ALL) || []).map((m) => m.toLowerCase().replace(/[\s-]+/g, '')));
  if (!generic.size) return false;
  return generic.size >= 2 || SKI_CONTEXT.test(t);
}

// The catalog's Park City runs and lifts (src/data/landmarks.parkcity.ski.js)
// are named Black Forest, Belmont, Pioneer, The Pines: they count as named in
// a message only with ski talk or another Park City signal, or when the name
// is one only Park City uses (Powder Monkey, McConkey's Express, Quicksilver
// Gondola). Everything else passes through untouched.
const SKI_PLACE_NAME = /\b(?:Express|Gondola|Skyway|Carpet|Lift)\b/i;
const isRunOrLift = (l) => l?.regionId === 'park-city' && (l.parkCityGroup === 'Run' || l.parkCityGroup === 'Lift');
export function namedSkiPlacesOk(places = [], text = '') {
  if (asksAboutParkCity(text)) return places;
  return places.filter((l) => !isRunOrLift(l) || PARK_CITY_ASK.test(l.name) || SKI_PLACE_NAME.test(l.name));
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

// The small per-request rules block that goes with the cached guide. Not
// cached itself (it carries today's date), so it sits at the end.
export function parkCityRules(now = new Date()) {
  return (
    `PARK CITY GUIDE RULES. Today is ${denverDate(now)} in Park City (America/Denver).\n` +
    '- Answer questions about Park City, Canyons Village and their runs, lifts, lodges and landmarks from the PARK CITY GUIDE above first. Don\'t web_search for anything the guide covers.\n' +
    '- When the guide and a web result disagree, the guide wins, except for live conditions.\n' +
    `- The guide is the ${EDITION_DATE} edition. Its snow totals, which lifts and runs are open or not open, opening dates, that day's hours and its weather are ${EDITION_DATE} values. ${EDITION_DATE} conditions are not current: never present them as today's or as current.\n` +
    `- For current snow, which lifts or runs are open now, the weather or today's hours, use web_search (live). You can mention that my guide is the ${EDITION_DATE} edition.\n` +
    "- When the guide doesn't cover something, use web_search as usual."
  );
}

// The guide's dated numbers: 8 in. of new snow, a 32 in. base, 19 of 41 lifts
// and 64 of 349 trails open. Whole numbers only (not 3.8 or 18 inches).
const DATED_NUMBER =
  /(?<![\w.,])(?:(?:8|eight|32|thirty[\s-]two)[\s-]*(?:inch(?:es)?\b|in\.|in\b(?=\s+(?:of\s+)?(?:new|fresh|snow|powder|base)))|19\s*(?:of|\/|out of)\s*41(?![\w.]?\d)|64\s*(?:of|\/|out of)\s*349(?![\w.]?\d)|19 lifts\b|64 (?:trails|runs)\b)/i;
const CURRENT_WORDS = /\b(?:right now|currently|today|as of (?:now|today)|this morning|at the moment)\b/i;
const CURRENT_WORDS_ALL = /,?\s*\b(?:today['’]s|right now|currently|today|as of (?:now|today)|this morning|at the moment)\b,?/gi;
const MENTIONS_EDITION = new RegExp(`\\b(?:${EDITION_DATE.split(' ')[0]}|${EDITION_DATE.slice(0, 3)}\\.?)\\s+${EDITION_DATE.split(' ')[1].replace(',', '')}\\b`, 'i');

// Sentences, never cut after "in." (8 in. of new snow) or a lone initial.
const sentencesOf = (paragraph) => paragraph.split(/(?<=[.!?])(?<!\bin\.)(?<!\bft\.)\s+/);
const datedNumberNow = (sentence) => DATED_NUMBER.test(sentence) && CURRENT_WORDS.test(sentence);

// The guide's day-of statuses ("Quicksilver Gondola not running", "Thaynes
// open", "Groomers' pick: Kokopelli", "opened Dec 7"): a lift, run or lodge
// with an open/closed word, said for now or for one of the guide's dates.
// Evergreen lines ("Thaynes is a double chairlift", "Miners Camp is open to
// skiers at the Silverlode base") have no such time and pass, and so does a
// sentence that's already sending them to the live status.
const STATUS_SUBJECT = new RegExp(`${LIFT_RUN_NAME.source}|${PARK_CITY_ASK.source}|${PARK_CITY_GENERIC_ASK.source}|${LIFT_RUN_WORD.source}`, 'i');
const STATUS_WORD = /\b(?:open|opens|opened|reopened|running|spinning|operating|closed|closes|groomers['’]?\s+pick|groomed)\b/i;
const GUIDE_DATE = /\b(?:Nov(?:ember)?|Dec(?:ember)?)\.?\s+\d{1,2}\b/i;
const POINTS_TO_LIVE = /\b(?:check|live|whether|can['’]?t (?:say|tell|confirm)|not sure|don['’]?t know)\b/i;
const statusNow = (sentence) =>
  STATUS_SUBJECT.test(sentence) && STATUS_WORD.test(sentence) && (CURRENT_WORDS.test(sentence) || GUIDE_DATE.test(sentence)) && !POINTS_TO_LIVE.test(sentence);
const datedNow = (sentence) => datedNumberNow(sentence) || statusNow(sentence);
const allSentences = (r) => r.split(/\n+/).flatMap(sentencesOf);

// The guide's dated numbers or lift and run statuses said as if they were
// today's, in the same sentence, with the guide's date nowhere in the reply.
// Only for a reply no search backed (plan-ai.js skips it when a search ran).
export function datedAsCurrent(reply) {
  const r = String(reply || '');
  if (MENTIONS_EDITION.test(r)) return false;
  return allSentences(r).some(datedNow);
}

export const DATED_NOTE = `Those numbers are from my Park City guide's ${EDITION_DATE} report, not today's, so check the resort's live snow report and lift status for now.`;
export const STATUS_NOTE = `That status is from my Park City guide's ${EDITION_DATE} report, not today's, so check the resort's live lift status.`;
export const DATED_STATUS_NOTE = `Those numbers and that status are from my Park City guide's ${EDITION_DATE} report, not today's, so check the resort's live snow report and lift status for now.`;

// Takes "today", "right now" and the like out of each sentence that says a
// dated number or status as current, and says where it's from. Paragraph
// breaks stay.
export function fixDatedConditions(reply) {
  const r = String(reply || '').trim();
  const flagged = allSentences(r).filter(datedNow);
  const numbers = flagged.some(datedNumberNow);
  const statuses = flagged.some(statusNow);
  const note = numbers && statuses ? DATED_STATUS_NOTE : statuses ? STATUS_NOTE : DATED_NOTE;
  const fixed = r.split(/(\n+)/).map((p, i) =>
    i % 2
      ? p
      : sentencesOf(p)
          .map((s) =>
            datedNow(s)
              ? s
                  .replace(/\btoday['’]s\b/gi, "the guide's")
                  .replace(CURRENT_WORDS_ALL, '')
                  .replace(/\s{2,}/g, ' ')
                  .replace(/\s+([.!?,])/g, '$1')
                  .replace(/^\s*(\w)/, (m, c) => c.toUpperCase())
              : s
          )
          .join(' ')
  );
  return `${fixed.join('')} ${note}`.trim();
}
