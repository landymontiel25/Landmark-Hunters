import { placeHours } from './routeLookup.js';

// "Restaurants with no wait right now", "where can I eat right now", "what's
// still open": Mapr chat's answer may only name places Google Maps says are
// open right now (owner, 2026-12-29: never a closed place in that list, and
// when nothing is open, none, said plainly). This runs after the model
// answers, in code: every stop is checked with place_hours (the model's own
// lookup reused only when it's surely the same place, the rest looked up in
// parallel through the same Google spend cap), and only a stop whose lookup
// says openNow survives. A failed, missing or capped lookup counts as
// unknown, and unknown is dropped. The words keep only sentences about
// those cards (or about no place at all): with no open card, none.
//
// Nothing in Google Places (or anywhere the app reads) says how long the
// wait is, so "no wait" is never promised: a no-wait ask gets the open
// places and a plain line that I can't see wait times.

export const CANT_SEE_WAITS = "I can't see live wait times, so call ahead if you're in a rush.";
export const CANT_CONFIRM_OPEN = "I couldn't confirm what's open right now, so I won't guess.";
export const noneOpenLine = (kind = 'restaurants', near = false) => `I couldn't find any ${kind} open right now${near ? ' near you' : ''}.`;

const WAIT_ASK = /\b(?:no[- ]wait|short (?:wait|line)|without (?:a |the |any )?(?:wait|line)|no line|without waiting|(?:don'?t|do not|won'?t) (?:have to )?wait)\b/i;
export const asksNoWait = (text) => WAIT_ASK.test(String(text || ''));

// What they asked for, for the "none open" line.
export function openNowKind(text) {
  const t = String(text || '');
  if (/\b(?:restaurants?|food|eat|eats|eating|lunch|dinner|breakfast|brunch)\b/i.test(t)) return 'restaurants';
  if (/\b(?:caf[eé]s?|coffee)\b/i.test(t)) return 'cafes';
  if (/\bbars?\b/i.test(t)) return 'bars';
  return 'places';
}

// Open right now by Google's own word, and nothing else.
export const isOpenNow = (h) => !!h && !h.error && !h.permanentlyClosed && !h.temporarilyClosed && h.openNow === true;

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const GENERIC = new Set(['the', 'a', 'an', 'el', 'la', 'le', 'los', 'las', 'restaurant', 'cafe', 'bar', 'grill', 'kitchen', 'house', 'pizza', 'coffee', 'and', 'of']);
// The ways a reply can name a place: its full name, without a leading
// "The", and its first two words for a longer name ("Joe's Stone Crab" as
// "Joe's Stone"), and a distinctive first word alone ("Versailles").
function nameKeysOf(name) {
  const n = norm(name);
  if (n.length < 3) return [];
  const words = n.split(' ');
  const keys = new Set([n]);
  if (words[0] === 'the' && words.length > 1) keys.add(words.slice(1).join(' '));
  const core = words.filter((w) => w !== 'the');
  if (core.length >= 3 && !GENERIC.has(core[0])) keys.add(core.slice(0, 2).join(' '));
  if (core.length >= 2 && core[0].length >= 5 && !GENERIC.has(core[0])) keys.add(core[0]);
  return [...keys].filter((k) => k.length >= 3);
}
const mentions = (text, keys) => {
  const t = ` ${norm(text)} `;
  return keys.some((k) => t.includes(` ${k} `));
};

// Sentences with their end punctuation; "St." and "a.m." don't end one.
function sentences(line) {
  const parts = String(line || '').split(/(?<=[.!?])\s+/).filter((p) => p.trim());
  const out = [];
  for (const p of parts) {
    const prev = out[out.length - 1];
    if (prev && (/(?:^|\s)(?:St|Mt|Dr|Ft|Mr|Mrs|Ms|vs|approx|No|[ap]\.m)\.$/i.test(prev) || (/(?:^|\s)[A-Z]\.$/.test(prev) && /^[A-Z]/.test(p)))) out[out.length - 1] = `${prev} ${p}`;
    else out.push(p);
  }
  return out;
}

// A promise about the wait, which nothing can back.
const WAIT_CLAIM = /\b(?:no|short|little|zero|minimal|hardly any|barely any)\s+(?:wait|line)s?\b|\bwithout (?:a |the |any )?(?:wait|line)\b|\bwalk (?:right )?in\b|\bseated (?:right )?away\b|\bnot (?:busy|crowded)\b/i;
// A count of the picks ("all three are open", "both"), wrong once one goes.
const COUNT_CLAIM = /\b(?:all|these|those)\s+(?:two|three|four|2|3|4)\b|\bboth\b|\b(?:two|three|four)\s+(?:spots|places|restaurants|options|picks|cafes|bars)\b/i;
const LIST_ITEM = /^(\s*)(\d+)([.)])\s+/;
const BULLET = /^\s*[-*\u2022]\s+/;

const LOOKUP_TIMEOUT_MS = 8000;
function withTimeout(p, ms) {
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ error: 'The hours lookup timed out.' }), ms);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

// The query for a stop's hours: its name, with its address or area when it
// has one, so a chain finds the right branch.
const queryOf = (st) => [st?.name, st?.address || st?.place].map((x) => String(x || '').trim()).filter(Boolean).join(', ');

// The same place by name: the same words once filler like "Restaurant" is
// set aside ("Versailles" is "Versailles Restaurant", never "Versailles
// Bakery").
const coreName = (name) => norm(name).split(' ').filter((w) => w && !GENERIC.has(w)).join(' ');
export const sameName = (a, b) => {
  const x = coreName(a);
  return x.length >= 3 && x === coreName(b);
};
// The street part of an address ("3555 SW 8th St").
const street = (address) => norm(String(address || '').split(',')[0]);
// A lookup the model already made counts for a card only when it's surely
// the same place: the exact name and the same street address (a Starbucks
// lookup says nothing about another Starbucks). Otherwise: look it up again.
function reusable(st, known) {
  const name = norm(st?.name);
  const addr = street(st?.address);
  if (!name || !addr) return null;
  return known.find((h) => norm(h.name) === name && street(h.address) === addr) || null;
}

// Words that start a sentence or a list line, not a place's name.
const LEAD_WORDS = new Set(['the', 'a', 'an', 'try', 'both', 'head', 'go', 'it', 'its', 'this', 'that', 'these', 'those', 'i', 'i m', 'i ll', 'i d', 'you', 'your', 'if', 'for', 'and', 'or', 'but', 'also', 'open', 'here', 'there', 'grab', 'check', 'stop', 'swing', 'hit', 'get', 'order', 'all', 'right', 'now', 'today', 'tonight']);
const CAP = String.raw`[A-Z][A-Za-z0-9'’.-]*`;
const JOIN = String.raw`(?:\s+(?:&|on|of|the|de|del|da|di|la|le|el|y|at)\s+|\s+)`;
const PHRASE = new RegExp(String.raw`${CAP}(?:${JOIN}${CAP})+`, 'g');
const ALWAYS_OK = ['google maps', 'apple maps', 'google'];
// Capitalized words that are no place's name, said alone: days, months,
// cuisines, and the app's own words.
const COMMON = new Set([
  'i', 'i m', 'i ll', 'i d', 'i ve', 'am', 'pm', 'ok', 's', 'style',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'google', 'apple', 'maps', 'mapr', 'directions', 'address', 'uber', 'lyft',
  'cuban', 'italian', 'mexican', 'thai', 'french', 'spanish', 'japanese', 'chinese', 'peruvian', 'greek', 'american',
]);
const commonWord = (p) => p.split(' ').every((w) => COMMON.has(w) || LEAD_WORDS.has(w));
// A place's name in the words:
// - capitalized runs of two or more words ("La Trova", "Stone Crab", "Kiki
//   on the River"), lead words set aside, "X and Y" as two;
// - a word in **bold**, *italics* or _underscores_ ("**Mandolin**");
// - a capitalized possessive ("Joe's");
// - a capitalized word that isn't the sentence's first.
// Days, months, cuisines and the app's own words aren't places.
export function placePhrases(text) {
  const out = [];
  const add = (raw) => {
    const words = norm(raw).split(' ').filter(Boolean);
    while (words.length && LEAD_WORDS.has(words[0])) words.shift();
    const p = words.join(' ');
    if (p && !commonWord(p)) out.push(p);
  };
  const t = String(text || '').replace(/\{\{[^}]*\}\}/g, ' ');
  for (const m of t.matchAll(PHRASE)) for (const part of m[0].split(/\s+and\s+/)) add(part);
  for (const m of t.matchAll(/\*\*([^*]+)\*\*|(?<![*\w])\*([^*\s][^*]*)\*(?![*\w])|(?<!\w)_([^_]+)_(?!\w)/g)) add(m[1] || m[2] || m[3]);
  for (const m of t.matchAll(/\b[A-Z][\w'’-]*['’]s\b/g)) add(m[0]);
  // Past the sentence's first word (after any list mark or quote).
  const body = t.replace(/^\s*(?:\d+[.)]|[-*•])\s+/, '');
  const first = /[A-Za-z]/.exec(body);
  for (const m of body.matchAll(/\b[A-Z][\w'’-]*/g)) if (first && m.index > first.index) add(m[0]);
  return out;
}

/**
 * Keeps only the stops Google says are open right now, and takes every
 * other place out of the reply.
 *
 * reply   Mapr's answer (its {{address:N}} tokens point at `stops`).
 * stops   the cards about to be shown ({ name, address?, place? }).
 * lookups place_hours results the model already got this reply.
 * lookup  runs one place_hours lookup ({ place }) -> result; plan-ai passes
 *         its spend-capped runner. Defaults to placeHours.
 * ask     the traveler's message (for the kind of place, and a wait ask).
 * near    their location, if known.
 * areas   city and neighborhood names a sentence may say ("Coconut Grove").
 * now     the clock, for the default lookup (tests pass a fixed one).
 *
 * A sentence or list item stays only when every place it names is a card
 * Google says is open now, or it names no place at all. A place named only
 * in the words (no card, so never checked) takes its sentence with it.
 *
 * Returns { reply, stops, keptFrom, dropped, none }: keptFrom[i] is the
 * 1-based position in `stops` of the i-th kept stop.
 */
export async function openNowFilter({ reply = '', stops = [], lookups = [], lookup = null, ask = '', near = null, areas = [], now = Date.now(), timeoutMs = LOOKUP_TIMEOUT_MS } = {}) {
  const run = lookup || ((input) => placeHours(input, { near, now }));
  const known = (Array.isArray(lookups) ? lookups : []).filter((h) => h && h.name);
  const list = Array.isArray(stops) ? stops : [];
  const results = await Promise.all(
    list.map(async (st) => {
      const name = String(st?.name || '').trim();
      if (!name) return { error: 'No place given.' };
      const had = reusable(st, known);
      if (had) return had;
      let out;
      try {
        out = await withTimeout(Promise.resolve(run({ place: queryOf(st) })), timeoutMs);
      } catch {
        out = { error: 'The hours lookup failed.' };
      }
      // A search that came back with a different place says nothing about this one.
      if (out && out.name && !sameName(name, out.name)) return { error: `Couldn't find "${name}".` };
      return out || { error: 'The hours lookup failed.' };
    })
  );
  const keptFrom = [];
  const kept = [];
  const dropped = [];
  let closedSeen = false;
  list.forEach((st, i) => {
    const h = results[i];
    if (isOpenNow(h)) {
      kept.push(st);
      keptFrom.push(i + 1);
    } else {
      if (h && !h.error) closedSeen = true;
      dropped.push(String(st?.name || '').trim());
    }
  });
  // Places the model looked up and found closed are gone from the text too.
  for (const h of known) if (!isOpenNow(h) && !dropped.some((d) => norm(d) === norm(h.name))) dropped.push(h.name);
  for (const h of known) if (!isOpenNow(h) && !h.error) closedSeen = true;

  // No card Google says is open: nothing in the words was checked either.
  if (!kept.length) {
    const line = closedSeen ? noneOpenLine(openNowKind(ask), !!near) : CANT_CONFIRM_OPEN;
    return { reply: line, stops: [], keptFrom: [], dropped, none: true };
  }

  const keptNorms = kept.map((st) => norm(st.name));
  const keptKeys = kept.flatMap((st) => nameKeysOf(st.name));
  // A short form shared with a kept place ("Joe's" for two Joe's) stays.
  const dropKeys = dropped.flatMap(nameKeysOf).filter((k) => !keptKeys.includes(k) || dropped.some((d) => norm(d) === k));
  const okAreas = [...ALWAYS_OK, ...(Array.isArray(areas) ? areas : []).map(norm).filter((a) => a.length >= 3)];
  const asked = ` ${norm(ask)} `;
  // A name in the words that's part of a kept card's name, an area, or
  // something the traveler said themselves; anything else is another place.
  const coveredName = (p) => keptNorms.some((k) => ` ${k} `.includes(` ${p} `)) || keptKeys.includes(p) || okAreas.some((a) => ` ${a} `.includes(` ${p} `)) || asked.includes(` ${p} `);
  // "Miami's Cuban": every word fine on its own is fine together.
  const covered = (p) => coveredName(p) || p.split(' ').every((w) => w === 's' || COMMON.has(w) || coveredName(w));
  const droppedNs = list.map((_, i) => i + 1).filter((n) => !keptFrom.includes(n));
  const badToken = (s) => [...s.matchAll(/\{\{(?:address|place):(\d+)\}\}/g)].some((m) => droppedNs.includes(Number(m[1])));
  const keepSentence = (s) =>
    !(dropKeys.length && mentions(s, dropKeys)) && !badToken(s) && !WAIT_CLAIM.test(s) && !(dropped.length && COUNT_CLAIM.test(s)) && placePhrases(s).every(covered);

  // Lines, with a numbered or bulleted item and the detail lines under it
  // (up to the next item or a blank line) kept or dropped as one block.
  const blocks = [];
  for (const line of String(reply || '').split('\n')) {
    const last = blocks[blocks.length - 1];
    if (LIST_ITEM.test(line) || BULLET.test(line)) blocks.push({ item: true, lines: [line] });
    else if (last?.item && line.trim()) last.lines.push(line);
    else blocks.push({ item: false, lines: [line] });
  }
  let n = 0;
  const lines = [];
  for (const b of blocks) {
    if (b.item) {
      // Each line is read on its own, so one line's words don't run into the next.
      if (!b.lines.every((l) => sentences(l).every(keepSentence))) continue;
      if (LIST_ITEM.test(b.lines[0])) n += 1;
      lines.push(b.lines[0].replace(LIST_ITEM, `$1${n}$3 `), ...b.lines.slice(1));
      continue;
    }
    const line = b.lines[0];
    if (!line.trim()) {
      lines.push(line);
      continue;
    }
    const left = sentences(line).filter(keepSentence).join(' ');
    if (left) lines.push(left);
  }
  let text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  // Address tokens follow their stop to its new place in the list.
  text = text.replace(/\{\{(address|place):(\d+)\}\}/g, (_, kind, num) => {
    const at = keptFrom.indexOf(Number(num));
    return at === -1 ? (kind === 'address' ? 'address' : '') : `{{${kind}:${at + 1}}}`;
  });

  const names = kept.map((st) => st.name);
  if (names.some((nm) => !mentions(text, nameKeysOf(nm)))) {
    const said = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    const lead = names.length === 1 ? `${said} is open right now.` : `These are open right now: ${said}.`;
    text = text ? `${lead} ${text}` : lead;
  }
  if (asksNoWait(ask) && !/\bwait times?\b/i.test(text)) text = `${text} ${CANT_SEE_WAITS}`;
  return { reply: text, stops: kept, keptFrom, dropped, none: false };
}
