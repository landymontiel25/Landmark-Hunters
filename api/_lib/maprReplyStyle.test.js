// Mapr's reply layout rules (owner, 2026-12-29) and that they reach the chat
// prompt, in Mapr's voice.
import { describe, it, expect } from 'vitest';
import { MAPR_REPLY_STYLE, OPENING_PLANNER } from './maprReplyStyle.js';
import { parkCityRules } from './parkCityGuideAsk.js';

describe('MAPR_REPLY_STYLE', () => {
  it('never has an em dash, an en dash or a double hyphen', () => {
    expect(MAPR_REPLY_STYLE).not.toMatch(/[—–]|--/);
    expect(OPENING_PLANNER).not.toMatch(/[—–!]|--/);
  });

  it('asks for numbered lists or bullets when there are several options', () => {
    expect(MAPR_REPLY_STYLE).toMatch(/SEVERAL OPTIONS/);
    expect(MAPR_REPLY_STYLE).toContain('"1. " a numbered item, "- " a bullet, "## " a heading');
    expect(MAPR_REPLY_STYLE).toMatch(/at most 4 places/);
  });

  it('makes every place name the link, never a line below it', () => {
    expect(MAPR_REPLY_STYLE).toMatch(/PLACE NAMES ARE THE LINKS/);
    expect(MAPR_REPLY_STYLE).toMatch(/every time it appears, in every list item and heading/);
    expect(MAPR_REPLY_STYLE).toMatch(/Never add a link, a URL/);
  });

  it('adapts emoji to the question, and ski runs use their level marks', () => {
    expect(MAPR_REPLY_STYLE).toMatch(/EMOJI THAT FIT THE QUESTION/);
    for (const mark of ['\u{1F7E2} green (easy)', '\u{1F7E6} blue (intermediate)', '◆ black diamond', '◆◆ double black diamond']) expect(MAPR_REPLY_STYLE).toContain(mark);
    expect(parkCityRules()).toContain('\u{1F7E2} green (easy), \u{1F7E6} blue (intermediate), ◆ black diamond, ◆◆ double black diamond');
  });

  it('plans a day as a numbered itinerary in best_order order from my location', () => {
    expect(MAPR_REPLY_STYLE).toMatch(/PLAN MY DAY[^\n]*call best_order[^\n]*"my location"[^\n]*numbered itinerary in exactly the order it returns/);
  });

  it('keeps distances to the lookups', () => {
    expect(MAPR_REPLY_STYLE).toMatch(/Only those tool numbers; with no lookup, no distance at all/);
  });

  it('lays out comparisons with a heading each, matching bullets, extras last, nothing invented', () => {
    expect(MAPR_REPLY_STYLE).toMatch(/COMPARISONS/);
    expect(MAPR_REPLY_STYLE).toMatch(/same bullets in the same order/);
    expect(MAPR_REPLY_STYLE).toMatch(/"## Good to know"/);
    expect(MAPR_REPLY_STYLE).toMatch(/never invent a bullet, a count or a number/);
  });

  it('opens Plan Your Trip for "plan my trip for me", never for plan my day or the planner itself', () => {
    expect(MAPR_REPLY_STYLE).toContain('{"type": "open_planner"}');
    expect(MAPR_REPLY_STYLE).toContain(OPENING_PLANNER);
    expect(MAPR_REPLY_STYLE).toMatch(/Never for "plan my day"/);
    expect(MAPR_REPLY_STYLE).toMatch(/starts with "Plan a trip for me\." followed by their answers/);
  });

  it('keeps guides first, then the web, and says it found nothing only after a search', () => {
    expect(MAPR_REPLY_STYLE).toMatch(/GUIDES FIRST, THEN THE WEB/);
    expect(MAPR_REPLY_STYLE).toMatch(/Only say you couldn't find something after a search in this reply came back with nothing/);
  });
});
