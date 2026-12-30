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
