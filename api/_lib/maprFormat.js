// Server side of Mapr's reply layout (owner, 2026-12-29): lists, headings
// and comparisons (the line shapes are in src/lib/maprReplyFormat.js, the
// prompt rules in ./maprReplyStyle.js).
import { normName } from '../../src/lib/placeMatch.js';
import { checkComparison, parseReplyBlocks, serializeBlocks } from '../../src/lib/maprReplyFormat.js';

export { checkComparison };

const MARK = /^(#{1,4}\s+|\d{1,2}[.)]\s+|[-*\u2022]\s+)/;
// Two private-use characters per line break: never in a reply, not a word
// character and not whitespace, so a sentence splitter leaves them alone.
const SENT = '\uE000';
const tag = (i) => SENT + String.fromCharCode(0xe100 + i);
const TAG = /\uE000([\uE100-\uEFFF])/g;

// Runs a sentence-by-sentence pass (the fact guard, dropping an unbacked
// place's sentences) over a reply with lines, keeping the lines. Each line
// goes in as its own sentence (a period added when it had none, taken off
// after) with its list marker held aside, so a dropped sentence drops just
// its line and the markers can't be misread as sentences ("1."). Text the
// pass adds at the end (the guard's checked route line) gets its own line.
// A reply with no line breaks goes straight through.
export function throughLines(text, fn) {
  const str = String(text || '');
  if (!str.includes('\n')) return fn(str);
  const lines = str.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length > 0xe00) return fn(str);
  const marks = [];
  const dotted = [];
  const body = lines.map((line, i) => {
    const m = MARK.exec(line);
    marks.push(m ? m[1].trim() : '');
    let rest = m ? line.slice(m[0].length) : line;
    dotted.push(!/[.!?]$/.test(rest));
    if (dotted[i]) rest += '.';
    return `${i ? `${tag(i)} ` : ''}${rest}`;
  });
  const out = String(fn(`${body.join(' ')} ${tag(lines.length)}`) || '');
  // Back to lines: each piece after a marker is that line's text.
  const pieces = [];
  let last = 0;
  let idx = 0;
  for (const m of out.matchAll(TAG)) {
    pieces.push({ i: idx, text: out.slice(last, m.index) });
    idx = m[1].charCodeAt(0) - 0xe100;
    last = m.index + m[0].length;
  }
  pieces.push({ i: idx, text: out.slice(last) });
  const result = [];
  for (const { i, text: t } of pieces) {
    let s = t.trim();
    if (!s) continue;
    if (i >= lines.length) {
      result.push(s);
      continue;
    }
    if (dotted[i]) s = s.replace(/\.$/, '');
    result.push(marks[i] ? `${marks[i]} ${s}` : s);
  }
  return result.join('\n');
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

// Plan my day (owner, 2026-12-29): the stops and the reply's numbered list
// follow best_order's order from the traveler's location. `order` is
// best_order's list of names. The cards are put in that order (with the
// reply's {{address:N}} tokens moved along), and so is the numbered list
// when each of its items names one stop. Anything unmatched keeps its
// place after the ordered ones.
export function orderPlan(reply, stops = [], order = []) {
  const rank = (st) => {
    const n = normName(st?.name || '');
    const i = order.findIndex((o) => {
      const on = normName(o);
      return on && n && (on === n || ` ${on} `.includes(` ${n} `) || ` ${n} `.includes(` ${on} `));
    });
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
  if (list) {
    const at = list.items.map((item) => stopIn(item, newStops));
    if (at.every((x) => x >= 0) && new Set(at).size === at.length) {
      list.items = list.items.map((item, k) => ({ item, s: at[k] })).sort((a, b) => a.s - b.s).map((x) => x.item);
      text = serializeBlocks(blocks);
    }
  }
  return { reply: text, stops: newStops };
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
