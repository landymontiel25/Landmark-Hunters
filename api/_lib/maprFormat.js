// Server side of Mapr's reply layout (owner, 2026-12-29): lists, headings
// and comparisons (the line shapes are in src/lib/maprReplyFormat.js, the
// prompt rules in ./maprReplyStyle.js).
import { normName } from '../../src/lib/placeMatch.js';
import { splitSentences } from './sentences.js';
import { checkComparison, parseReplyBlocks, serializeBlocks } from '../../src/lib/maprReplyFormat.js';

export { checkComparison };

const MARK = /^(#{1,4}\s+|\d{1,2}[.)]\s+|[-*\u2022]\s+)/;
// Two private-use characters per line break: never in a reply, not a word
// character and not whitespace, so a sentence splitter leaves them alone.
const SENT = '\uE000';
const tag = (i) => SENT + String.fromCharCode(0xe100 + i);

// Runs a sentence-by-sentence pass (the fact guard, dropping an unbacked
// place's sentences) over a reply with lines, keeping the lines. Every
// sentence goes in behind its own marker sentence (a tag and a period, which
// no pass touches: it has no words, numbers or names), and each line's list
// marker is held aside so "1." is never read as a sentence. After the pass,
// the text between two markers is that sentence; one the pass dropped is
// empty. A line whose first sentence was dropped goes whole (owner review,
// PR #1139: "1. Joe's Pizza, open late. Try the omakase." never leaves "Try
// the omakase." under the item above), so nothing moves between lines.
// Text the pass adds at the end (the guard's checked route line) gets its
// own line. A reply with no line breaks goes straight through.
// The same splitter the passes use, so a name is never cut at "St.".
const sentencesIn = (t) => splitSentences(t).filter((x) => x.trim());
export function throughLines(text, fn) {
  const str = String(text || '');
  if (!str.includes('\n')) return fn(str);
  const lines = str.split('\n').map((l) => l.trim()).filter(Boolean);
  const marks = [];
  const dotted = [];
  const meta = []; // per sentence: { line, first }
  const parts = [];
  lines.forEach((line, i) => {
    const m = MARK.exec(line);
    marks.push(m ? m[1].trim() : '');
    let rest = m ? line.slice(m[0].length) : line;
    dotted.push(!/[.!?]$/.test(rest));
    if (dotted[i]) rest += '.';
    sentencesIn(rest).forEach((sentence, j) => {
      parts.push(`${tag(meta.length)}. ${sentence}`);
      meta.push({ line: i, first: j === 0 });
    });
  });
  if (meta.length >= 0xe00) return fn(str);
  const END = meta.length;
  const out = String(fn(`${parts.join(' ')} ${tag(END)}.`) || '');
  // Back to sentences: each piece after a marker is that sentence.
  const said = new Map();
  let lead = '';
  let at = null;
  let last = 0;
  const TAGGED = /\uE000([\uE100-\uEFFF])\.?/g;
  for (const m of out.matchAll(TAGGED)) {
    const piece = out.slice(last, m.index).trim();
    if (at == null) lead = piece;
    else said.set(at, piece);
    at = m[1].charCodeAt(0) - 0xe100;
    last = m.index + m[0].length;
  }
  if (at != null) said.set(at, out.slice(last).trim());
  else lead = out.trim();
  const dropped = new Set(meta.filter((x, k) => x.first && !said.get(k)).map((x) => x.line));
  const byLine = lines.map(() => []);
  meta.forEach((x, k) => {
    const t = said.get(k);
    if (t && !dropped.has(x.line)) byLine[x.line].push(t);
  });
  const result = lead ? [lead] : [];
  byLine.forEach((ss, i) => {
    let s = ss.join(' ').trim();
    if (!s) return;
    if (dotted[i]) s = s.replace(/\.$/, '');
    result.push(marks[i] ? `${marks[i]} ${s}` : s);
  });
  const added = said.get(END);
  if (added) result.push(added);
  // A dropped item leaves no gap in the numbering.
  return dropped.size ? serializeBlocks(parseReplyBlocks(result.join('\n'))) : result.join('\n');
}

// A comparison whose sections don't line up (different bullet counts, or
// labels in a different order) is logged, never blocked.
export function logComparisonShape(reply, log = console.warn) {
  const c = checkComparison(reply);
  if (c.isComparison && !c.ok) log('[mapr] comparison sections differ', { counts: c.counts, sameLabels: c.sameLabels });
  return c;
}

// The stop a list item is about: the longest stop name it mentions.
function stopIn(item, stops) {
  const hay = ` ${normName(item)} `;
  let best = -1;
  let bestLen = 0;
  stops.forEach((st, i) => {
    const n = normName(st?.name || '');
    if (n.length >= 3 && n.length > bestLen && hay.includes(` ${n} `)) {
      best = i;
      bestLen = n.length;
    }
  });
  return best;
}

// A suggested time at the start of an item ("10:00 AM ", "9 a.m., ", "Noon: ").
const LEAD_TIME = /^(\d{1,2}:\d{2}(?:\s*[ap]\.?m\.?)?|\d{1,2}\s*[ap]\.?m\.?|noon|midday|midnight)(?![\w])[\s,:-]*/i;
// "Your location to <place>: ..." (REPLY STYLE's distance line).
const DISTANCE_LINE = /^your location to (.+?):\s/i;
const sameStop = (a, b) => {
  const x = normName(a);
  const y = normName(b);
  return !!x && !!y && (x === y || ` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `));
};
const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);

// Plan my day (owner, 2026-12-29): the stops and the reply's numbered list
// follow best_order's order from the traveler's location. `order` is
// best_order's list of names. The cards are put in that order (with the
// reply's {{address:N}} tokens moved along), and so is the numbered list
// when each of its items names one stop. Anything unmatched keeps its
// place after the ordered ones. A suggested time stays with its position
// (the first item keeps the first time), not with the stop it was next to.
// The "Your location to X" line must name the new first stop: it is
// rewritten from best_order's own first leg (`firstLeg`, from the
// traveler's location) or dropped, never left naming another stop.
export function orderPlan(reply, stops = [], order = [], { firstLeg = null, distance = null } = {}) {
  const rank = (st) => {
    const i = order.findIndex((o) => sameStop(o, st?.name || ''));
    return i < 0 ? Infinity : i;
  };
  const moved = stops.map((st, i) => ({ st, i, r: rank(st) })).sort((a, b) => a.r - b.r || a.i - b.i);
  const newIndex = new Map(moved.map((m, j) => [m.i, j]));
  const newStops = moved.map((m) => m.st);
  let text = String(reply || '').replace(/\{\{address:(\d+)\}\}/g, (all, n) => {
    const j = newIndex.get(Number(n) - 1);
    return j == null ? all : `{{address:${j + 1}}}`;
  });
  const blocks = parseReplyBlocks(text);
  const list = blocks.find((b) => b.type === 'ol' && b.items.length >= 2);
  let changed = false;
  let first = null;
  if (list) {
    const at = list.items.map((item) => stopIn(item.replace(LEAD_TIME, ''), newStops));
    if (at.every((x) => x >= 0) && new Set(at).size === at.length) {
      const times = list.items.map((item) => (LEAD_TIME.exec(item) || [''])[0]);
      const bodies = list.items.map((item) => item.replace(LEAD_TIME, ''));
      const sorted = bodies.map((body, k) => ({ body, s: at[k] })).sort((a, b) => a.s - b.s);
      const items = sorted.map((x, k) => `${times[k]}${x.body}`);
      changed = items.some((t, k) => t !== list.items[k]);
      list.items = items;
      first = newStops[sorted[0].s]?.name || null;
    }
  }
  first = first || (order.length ? newStops[0]?.name : null);
  // The distance line names the first stop, or goes.
  const lineAt = first ? blocks.findIndex((b) => b.type === 'p' && DISTANCE_LINE.test(b.text)) : -1;
  if (lineAt >= 0 && !sameStop(DISTANCE_LINE.exec(blocks[lineAt].text)[1], first)) {
    const leg = firstLeg && sameStop(firstLeg.to?.name || '', first) && Number.isFinite(firstLeg.minutes) ? firstLeg : null;
    const far = leg ? (distance ? distance(leg) : `${leg.miles} mi`) : null;
    if (leg && far) blocks[lineAt] = { type: 'p', text: `Your location to ${first}: ${far}, about ${fmtMin(leg.minutes)} ${leg.mode === 'driving' || !leg.mode ? 'driving' : leg.mode}.` };
    else blocks.splice(lineAt, 1);
    changed = true;
  }
  if (changed) text = serializeBlocks(blocks);
  return { reply: text, stops: newStops };
}

// best_order's first leg when it starts from the traveler's location (its
// first leg ends at the first stop), else null.
export function firstLegOf(toolResults = []) {
  const hit = toolResults.filter((t) => t?.tool === 'best_order' && Array.isArray(t.out?.order) && t.out.order.length >= 2).at(-1);
  const leg = hit?.out?.legs?.[0];
  return leg && sameStop(leg.to?.name || '', hit.out.order[0]) ? leg : null;
}

// best_order's latest order this reply, or null.
export function bestOrderOf(toolResults = []) {
  const hit = toolResults.filter((t) => t?.tool === 'best_order' && Array.isArray(t.out?.order) && t.out.order.length >= 2).at(-1);
  return hit ? hit.out.order : null;
}

// Places Mapr names that have no card (owner, 2026-12-29: "every location
// name is a hyperlink"): the model writes {{placeq:<name>|<area>}}. The
// reply goes through every server pass as plain text (the fact guard, the
// open-now filter, dropping unbacked places all read the bare name), and
// the token goes back on at the very end, only for an app that can show it
// (caps placeLinks). An older app just gets the name.
const PLACEQ = /\{\{placeq:([^}|]*)(?:\|([^}|]*))?(?:\|[^}]*)?\}\}/g;
const clean = (s) => String(s || '').replace(/[{}|]/g, '').replace(/\s+/g, ' ').trim();

// The reply with each {{placeq:...}} as its bare name, and the names.
export function unwrapPlaceq(text) {
  const named = [];
  const out = String(text || '').replace(PLACEQ, (all, name, area) => {
    const n = clean(name);
    if (n && !named.some((x) => normName(x.name) === normName(n))) named.push({ name: n, area: clean(area) });
    return n;
  });
  return { text: out, named };
}

// Wraps the first mention, in each line, of each named place that isn't a
// card back into {{placeq:<name>|<area>|<region/id>}}. The region/id is
// there only when exactly one catalog place in the chat's cities has that
// exact name, so the app can also show it on the Landmark Hunters map.
// Never inside another token, a word, or a card's own name.
export function wrapPlaceq(text, named = [], { stops = [], catalog = [] } = {}) {
  const stopNames = new Set(stops.map((s) => normName(s?.name || '')).filter(Boolean));
  const list = named
    .filter((x) => x.name.length >= 3 && !stopNames.has(normName(x.name)))
    .map((x) => {
      const hits = catalog.filter((l) => normName(l.name) === normName(x.name));
      return { ...x, ref: hits.length === 1 ? `${hits[0].regionId}/${hits[0].id}` : '' };
    })
    .sort((a, b) => b.name.length - a.name.length);
  if (!list.length) return String(text || '');
  const blank = (t) => '\u0000'.repeat(t.length);
  return String(text || '')
    .split('\n')
    .map((line) => {
      let masked = line.replace(/\{\{[^}]*\}\}/g, blank);
      const edits = [];
      for (const x of list) {
        const esc = x.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const m = new RegExp(`(^|[^\\w\\u0000])(${esc})(?![\\w\\u0000])`, 'i').exec(masked);
        if (!m) continue;
        const at = m.index + m[1].length;
        edits.push({ at, len: m[2].length, token: `{{placeq:${x.name}|${x.area}${x.ref ? `|${x.ref}` : ''}}}` });
        masked = masked.slice(0, at) + blank(m[2]) + masked.slice(at + m[2].length);
      }
      let out = line;
      for (const e of edits.sort((a, b) => b.at - a.at)) out = out.slice(0, e.at) + e.token + out.slice(e.at + e.len);
      return out;
    })
    .join('\n');
}

// A reply cut to `max` characters, never mid-line: with lines, it ends at
// the last whole line that fits (a list never ships half an item); one long
// line is cut as before, and the sentence cap trims it.
export function cutToLines(text, max = 1500) {
  const str = String(text || '');
  if (str.length <= max) return str;
  const cut = str.slice(0, max);
  const nl = cut.lastIndexOf('\n');
  return nl > 0 ? cut.slice(0, nl).trimEnd() : cut;
}

// A plan that lost a stop after best_order ran (the open-now filter dropped
// a closed one): its "total travel time" is for the old route, so that
// sentence goes (a line that is only that sentence goes whole).
const TOTAL_TRAVEL = /\b(?:total|in all|all told|altogether)\b[^.!?\n]*\b(?:travel|drive|driving|walk|walking|boat|ride|min(?:ute)?s?|hours?|hrs?)\b|\b(?:travel|drive|driving|walking) time\b[^.!?\n]*\b(?:total|in all|altogether)\b|\bin total\b/i;
export function withoutTotalTravel(text) {
  return String(text || '')
    .split('\n')
    .map((line) => {
      const m = MARK.exec(line);
      const body = m ? line.slice(m[0].length) : line;
      const kept = splitSentences(body).filter((x) => !TOTAL_TRAVEL.test(x)).join(' ');
      return kept ? `${m ? m[0] : ''}${kept}` : '';
    })
    .filter(Boolean)
    .join('\n');
}

