// How a Mapr reply is laid out (owner, 2026-12-29): several options come as
// a numbered or bulleted list, a comparison as one "## Heading" per thing
// with its bullets under it, and everything else as plain sentences. The
// server (api/plan-ai.js conciseReply) and the app (MaprReplyText) read the
// same few line shapes, so a reply means the same thing on both sides:
//   ## Heading          a heading
//   1. text  / 1) text  a numbered item
//   - text  (or * or a bullet dot)  a bullet
//   anything else       a paragraph
// A blank line ends a list. Nothing else is markdown: no bold, no links.

const HEADING = /^#{1,4}\s+(.+?)\s*#*$/;
const NUMBERED = /^(\d{1,2})[.)]\s+(.+)$/;
const BULLET = /^[-*\u2022]\s+(.+)$/;

// [{ type: 'h' | 'p', text } | { type: 'ol' | 'ul', items: [text], start }]
export function parseReplyBlocks(text) {
  const blocks = [];
  let list = null;
  for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) {
      list = null;
      continue;
    }
    const m = HEADING.exec(line);
    if (m) {
      list = null;
      blocks.push({ type: 'h', text: m[1] });
      continue;
    }
    const num = NUMBERED.exec(line);
    const bullet = num ? null : BULLET.exec(line);
    const kind = num ? 'ol' : bullet ? 'ul' : null;
    if (kind) {
      const item = num ? num[2] : bullet[1];
      if (list?.type !== kind) {
        list = { type: kind, items: [], start: num ? Number(num[1]) : 1 };
        blocks.push(list);
      }
      list.items.push(item.trim());
      continue;
    }
    list = null;
    blocks.push({ type: 'p', text: line });
  }
  return blocks;
}

// A reply that has a heading, or a list of two or more items. One lone
// "- thing" is just a sentence.
export function isStructured(blocks) {
  return blocks.some((b) => b.type === 'h' || ((b.type === 'ol' || b.type === 'ul') && b.items.length >= 2));
}

// The blocks back as text, one line each, numbered lists counted from 1.
// Single newlines only: a blank line is where the app's guide line starts
// (src/lib/guideDownload.js splitGuideLine).
export function serializeBlocks(blocks) {
  const lines = [];
  for (const b of blocks) {
    if (b.type === 'h') lines.push(`## ${b.text}`);
    else if (b.type === 'ol') b.items.forEach((t, i) => lines.push(`${i + 1}. ${t}`));
    else if (b.type === 'ul') b.items.forEach((t) => lines.push(`- ${t}`));
    else lines.push(b.text);
  }
  return lines.join('\n');
}

// Headings that hold the extras after a comparison, not a compared thing.
export const EXTRAS_HEADING = /^(?:good to know|also|extras?|more|other (?:facts|notes)|notes?|tips?)\b/i;

// A comparison read back as sections: each heading with the bullets under
// it, and the extras (an "## Good to know" section, or a list after the
// last section's own) at the bottom.
export function comparisonSections(text) {
  const blocks = parseReplyBlocks(text);
  const sections = [];
  const extras = [];
  let current = null;
  let inExtras = false;
  for (const b of blocks) {
    if (b.type === 'h') {
      inExtras = EXTRAS_HEADING.test(b.text);
      current = inExtras ? null : { heading: b.text, items: [] };
      if (current) sections.push(current);
      continue;
    }
    if (b.type !== 'ol' && b.type !== 'ul') continue;
    if (inExtras) extras.push(...b.items);
    else if (current && !current.items.length) current.items.push(...b.items);
    else if (current) extras.push(...b.items);
  }
  return { sections, extras };
}

// "Terrain: mostly blue" -> "terrain"; null when the bullet has no label.
const labelOf = (item) => {
  const m = /^([^:]{2,30}):\s/.exec(String(item).replace(/\{\{[^}]*\}\}/g, 'x'));
  return m ? m[1].trim().toLowerCase() : null;
};

// Does a comparison keep its shape: two or more sections, each with the
// same number of bullets, and (when the bullets carry labels) the same
// labels in the same order?
export function checkComparison(text) {
  const { sections, extras } = comparisonSections(text);
  const counts = sections.map((s) => s.items.length);
  const isComparison = sections.length >= 2;
  const sameCount = counts.every((n) => n === counts[0]);
  const labels = sections.map((s) => s.items.map(labelOf));
  const labelled = labels.length && labels.every((ls) => ls.length && ls.every(Boolean));
  const sameLabels = !labelled || labels.every((ls) => ls.join('|') === labels[0].join('|'));
  return { isComparison, ok: !isComparison || (sameCount && sameLabels), counts, sameCount, sameLabels, sections, extras };
}
