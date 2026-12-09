import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { checkPlace, checkText } from './factRules.js';

// Abacos facts pass (owner, 2026-12-09): every Abacos place's landmark page
// shows plain facts that pass the shared fact rules (src/data/factRules.js),
// each citing the https page that states it. A fact no page states is
// dropped. The Abacos has no place packs, only its built-in landmarks.
const REGION = getRegion('abacos');
const ALL = REGION.landmarks;
const byId = Object.fromEntries(ALL.map((l) => [l.id, l]));
const HTTPS = /^https:\/\/[^\s"'<>]+$/;
const lines = (l) => [...l.facts, l.summary, l.tip].filter(Boolean);

// Landmarks left under 5 facts, with why. Everything else has 5 or more.
const SHORT = {
  // Its sandbar lines said the same thing three ways; two stay.
  'tahiti-beach': 4,
  // Its "wide selection of rums" line was marketing and is out; its 50-slip
  // line is on no page found.
  'hope-town-inn-marina': 4,
  // Its "residents arrive by boat to eat" line went stale; nothing else
  // found states a fact about it.
  'abaco-inn': 4,
  // Its Cacique Award and mahogany half-model lines are on no page found;
  // its bahamas.com pages state only the shed, the gift shop and the work
  // it shows.
  'joes-studio': 3,
  // Its "long stretch of sand" line came from a teaser on the Grabbers page
  // and repeated its beach line.
  nippers: 4,
  // Its Fisher's Bay dock line is on no page found, its own site was hacked
  // (abacos.test.js keeps it out), and its beachfront line repeated the
  // Sunset Beach one. Not mapped in OpenStreetMap (checked 2026-12-09).
  grabbers: 2,
  // Its erosion line was 2014 and stale.
  'gillam-bay': 4,
  // Its "shallow, sheltered and warm" line repeated the sheltered-beach one.
  'coco-bay': 4,
  // Its "island food on a patio deck" line repeated the menu line.
  'tranquil-turtle-beach-bar': 4,
};

describe('Abacos facts', () => {
  it('passes the shared fact rules on every place (checkPlace)', () => {
    expect(ALL.flatMap(checkPlace)).toEqual([]);
  });

  it('keeps the region tagline plain', () => {
    expect(checkText(REGION.tagline, 'tagline')).toEqual([]);
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!HTTPS.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('has 5 or more facts on every landmark, except the listed ones', () => {
    const short = Object.fromEntries(ALL.filter((l) => l.facts.length < 5).map((l) => [l.id, l.facts.length]));
    expect(short).toEqual(SHORT);
  });

  // Sail Abacos's Powell Cay page puts it about three miles northeast of
  // Coopers Town on Great Abaco; the old "about 2 nautical miles" line
  // (Waterway Guide) contradicted it.
  it('places Powell Cay about three miles northeast of Coopers Town, everywhere', () => {
    const l = byId['powell-cay'];
    const fact = l.facts.find((f) => /Coopers Town/.test(f));
    expect(fact).toMatch(/about three miles northeast of Coopers Town on Great Abaco/);
    expect(l.factSources[fact]).toBe('https://sailabacos.com/bahamas/cays/powell-cay');
    expect(l.summary).toMatch(/about three miles northeast of Coopers Town/);
    const bad = ALL.flatMap((p) => lines(p).filter((s) => /Powell Cay|Coopers Town/.test(s) && /\b2 nautical miles\b|\btwo nautical miles\b/i.test(s)).map((s) => `${p.id}: ${s}`));
    expect(bad).toEqual([]);
  });

  it('keeps no closure or hours line on the Wyannie Malone Historical Museum', () => {
    const l = byId['wyannie-malone-historical-museum'];
    expect(lines(l).filter((s) => /\b(?:closed|closure|reopen\w*|hours|open daily|by appointment)\b/i.test(s))).toEqual([]);
  });
});
