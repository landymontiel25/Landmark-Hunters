import { describe, expect, it } from 'vitest';
import { getRegion } from './regions';
import { checkPlace, problems, standAlone } from './factRules.js';

// Switzerland facts pass (owner, 2026-12-09), the shared rules
// (src/data/factRules.js) and El Escorial's extras: every Switzerland
// landmark page shows plain facts, each citing the https page that states it
// and naming the place. No opinion words, prices, opening hours, weekly
// schedules (English, German, French or Italian day names), ratings or
// awards, rankings, street addresses, chain lines, future plans or em/en
// dashes; and on top of those no staffing, recurring activities (tours,
// workshops, events, festivals), visiting info (entrances, routes, rentals,
// closures), side businesses, shops, hotels or restaurants on site, stale
// counts (Nobel laureates, species, breeding programs, collection sizes),
// meal times or UK spelling. Review (2026-12-09): step counts, lift access,
// signature dishes and walking paths stay; they say what the place is and
// what you can do. Summaries plain; every tip was visiting info and is gone.
const REGION = getRegion('switzerland');
const ALL = REGION.landmarks;

// German day names; Italian and French are in the shared SCHEDULE rule, and
// this file checks all three.
const DAYS =
  /(?<![\p{L}])(?:montags?|dienstags?|mittwochs?|donnerstags?|freitags?|samstags?|sonntags?|luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabat[oi]|domenic(?:a|he)|lundis?|mardis?(?! Gras)|mercredis?|jeudis?|vendredis?|samedis?|dimanches?)(?![\p{L}])/iu;
// Staffing goes stale: owners, chefs, management, "led by".
const STAFF = /\bled by\b|\bexecutive chef\b|\bchef(?:-owner)?s?\b|\bowners?\b|\bmanagement\b|\bdirector\b/i;
// Recurring activities go stale: tours, workshops, events, festivals.
const ACTIVITY =
  /\bguided (?:tours?|visits?)\b|\b(?:themed )?tours\b|\b(?:runs|holds|organi[sz]es|offers|hosts|includes?)\b[^.]*\bworkshops?\b|\btraining sessions?\b|\bannual(?:ly)?\b|\b(?:each|every) year\b|\byearly\b|\bice walks?\b|\bused for (?:[\w,]+ )*events\b/i;
// Festivals are recurring events, named ones too ("Lucerne Festival",
// "Gurtenfestival").
const FESTIVAL = /festivals?\b/i;
// Shops, hotels and restaurants on site change hands and close: "32 shops",
// "a Lindt shop", "two hotels", "Bergrestaurant Harder Kulm", "the Restaurant
// Rosengarten". A former hotel is history ("the former Hotel de la
// Couronne"). The restaurants on the list are the landmark itself, and so is
// Piz Gloria, the Schilthorn's revolving restaurant from the Bond film.
const ON_SITE = /\bshops?\b|\bstores?\b|(?<!\bformer )\bhotels?\b|restaurants?\b|\bcaf[eé]s?\b/iu;
const RESTAURANTS = new Set(['kronenhalle', 'zeughauskeller', 'haus-hiltl']);
const onSite = (id, s) => !RESTAURANTS.has(id) && !/\bPiz Gloria\b/.test(s) && ON_SITE.test(s);
// Counts that go stale: Nobel laureates, species kept, breeding programs,
// and undated collection sizes ("more than 10,000 artifacts", "over one
// thousand objects", "around 2,500 watches").
const COUNT =
  /\b(?:more than|over|around|about|some) (?:\d[\d,]*|one|two|three|four|five|ten) (?:thousand |hundred )?(?:[\w-]+ ){0,2}?(?:objects|artifacts|artefacts|works|items|watches|pieces|paintings|aircraft|exhibits)\b|\bNobel\b|\b\d[\d,]* (?:animal )?species\b|\b(?:about|around|over|more than|some) \d+ (?:[\w-]+ ){0,3}programs?\b/i;
// Visiting info: entrances, routes, rentals, closures, bus lines.
const VISIT =
  /\bentry route\b|\bentrances?\b|\b(?:visitors|guests) (?:enter|reach|access)\b|\benters? through\b|\bopen to (?:visitors|the public)\b|\bcan be (?:visited|rented)\b|\bgives? access\b|\breserve in advance\b|\bbook ahead\b|\brent(?:ed|als?)\b|\bclosed (?:since|until|for)\b|\bswitched off\b|\bbus (?:route|line)\b|\bS\d+ train\b/i;
// Side businesses: "also runs a pizzeria", "runs a fondue hut".
const SIDE = /\balso runs\b|\bruns an? [^.]*\b(?:cart|pizzeria|shop|stand|kiosk|truck|bar|café|hut)\b/i;
// Meal times change.
const MEALTIME = /\bbreakfasts?\b|\blunch(?:es)?\b|\bdinners?\b|\bsnacks?\b|\bbrunch\b/i;
// US spelling, like the rest of the file ("Filmtheatre" and "Centre" in
// names are fine).
const UK = /\b(?:centre\w*|theatre\w*|fibre\w*|colour\w*|flavour\w*|metres?|kilometres?|litres?|labour\w*|honour\w*|favour\w*|neighbour\w*|organis\w*|remodelled|grey)\b/;
// Praise as a lone capitalized word slips past the shared rule's name runs
// ("a Major museum"); proper names keep theirs ("Grand Théâtre").
const CAP_PRAISE = /\b(?:Major|Top|Grand)\b(?! Théâtre| Prix)/;

const extra = (s, id = '') =>
  [
    DAYS.test(s) && 'day name',
    STAFF.test(s) && 'staff',
    (ACTIVITY.test(s) || FESTIVAL.test(s)) && 'activity',
    VISIT.test(s) && 'visiting',
    SIDE.test(s) && 'side business',
    MEALTIME.test(s) && 'meal time',
    onSite(id, s) && 'on-site business',
    COUNT.test(s) && 'stale count',
    UK.test(s) && 'spelling',
    CAP_PRAISE.test(s) && 'praise',
  ].filter(Boolean);

// The name a fact must carry, where it differs from the landmark's name.
const NAMES = {
  oeschinensee: /Oeschinensee/,
  '10-10-bench-lake-oeschinensee': /\bbench\b/,
  'lauterbrunnen-valley': /Lauterbrunnen/,
  'fifa-world-football-museum': /FIFA Museum/,
  'eth-zurich': /ETH Zurich/,
  kapellbrucke: /Kapellbrücke/,
  'pilatus-kulm': /Pilatus/,
};
const nameOf = (l) => NAMES[l.id] || new RegExp(l.name.replace(/ \(.*\)$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

// Kept with fewer than five: only these facts had a source and kept to the
// rules. The Jet d'Eau's height is unsettled (150 or 140 meters), and its
// frost and wind shutdowns are operating info; the Patek Philippe Museum's
// themed tours and the Bains des Pâquis fondue hut are out.
const FEW_FACTS = new Set(['jet-d-eau', 'patek-philippe-museum', 'bains-des-paquis']);

describe('Switzerland facts', () => {
  it('has every landmark', () => {
    expect(ALL.length).toBe(68); // 65 + Zurich, Geneva and EuroAirport Basel-Mulhouse-Freiburg (2026-12-26)
    expect(ALL.every((l) => l.region === 'switzerland')).toBe(true);
  });

  it('cites an https page for every fact, and every source is a shown fact', () => {
    const bad = [];
    for (const l of ALL) {
      for (const f of l.facts) if (!/^https:\/\/[^\s"'<>]+$/.test(l.factSources?.[f] || '')) bad.push(`${l.id}: no https source: ${f}`);
      for (const f of Object.keys(l.factSources || {})) if (!l.facts.includes(f)) bad.push(`${l.id}: source for a missing fact: ${f}`);
    }
    expect(bad).toEqual([]);
  });

  it('has 5 or more facts on every landmark but the few no source covers', () => {
    expect(ALL.filter((l) => l.facts.length < 5 && !FEW_FACTS.has(l.id)).map((l) => l.id)).toEqual([]);
    expect(ALL.filter((l) => l.facts.length >= 5 && FEW_FACTS.has(l.id)).map((l) => l.id)).toEqual([]);
    expect(ALL.filter((l) => l.facts.length === 0).map((l) => l.id)).toEqual([]);
  });

  // The shared rules, the stand-alone checks and isCleanFact, on facts,
  // summaries and tips.
  it('passes the shared rules', () => {
    expect(ALL.flatMap(checkPlace)).toEqual([]);
  });

  it('has no day names, staff, activity, visiting, side-business, meal-time, on-site business or stale-count lines, UK spelling or capitalized praise', () => {
    const bad = [];
    for (const l of ALL)
      for (const [k, s] of [...l.facts.map((f) => ['fact', f]), ['summary', l.summary], ['tip', l.tip]]) {
        if (!s) continue;
        const p = extra(s, l.id);
        if (p.length) bad.push(`${l.id} ${k} [${p.join(',')}]: ${s}`);
      }
    expect(bad).toEqual([]);
  });

  it('has facts that name the place, as full sentences', () => {
    const bad = ALL.flatMap((l) =>
      l.facts.filter((f) => !nameOf(l).test(f) || standAlone(f).length).map((f) => `${l.id}: ${f}`)
    );
    expect(bad).toEqual([]);
  });

  it('has no tips: every one was visiting info', () => {
    expect(ALL.filter((l) => l.tip).map((l) => l.id)).toEqual([]);
  });

  it('keeps the region tagline plain', () => {
    expect(problems(REGION.tagline)).toEqual([]);
    expect(extra(REGION.tagline)).toEqual([]);
  });

  it('catches German, French and Italian day names, and capitalized praise', () => {
    expect(extra('The museum is closed on Montag.')).toContain('day name');
    expect(extra('Le marché a lieu le samedi.')).toContain('day name');
    expect(extra('Il mercato si tiene il venerdì.')).toContain('day name');
    expect(extra('The Mardi Gras parade passes the square.')).toEqual([]);
    expect(extra('A Major museum stands by the lake.')).toContain('praise');
    expect(extra('The Grand Théâtre de Genève opened in 1879.')).toEqual([]);
    expect(extra('The KKL Luzern hosts the concerts of the Lucerne Festival.')).toContain('activity');
    expect(extra('The stadium contains 32 shops on three floors.')).toContain('on-site business');
    expect(extra('Pilatus Kulm has two hotels and the Restaurant Pilatus-Kulm.')).toContain('on-site business');
    expect(extra('Kronenhalle opened in 1924 in the former Hotel de la Couronne.')).toEqual([]);
    expect(extra('ETH Zurich counts 22 Nobel laureates.')).toContain('stale count');
    expect(extra('The zoo keeps over 500 animal species.')).toContain('stale count');
    expect(extra('The museum displays medals among more than 10,000 artifacts.')).toContain('stale count');
    expect(extra('The museum exhibits over one thousand objects.')).toContain('stale count');
    expect(extra('The collection holds around 2,500 watches and automatons.')).toContain('stale count');
    expect(extra('The great organ has about 7,000 pipes.')).toEqual([]);
    expect(extra('The zoo takes part in more than 40 conservation breeding programs.')).toContain('stale count');
  });

  it('keeps nothing the owner ruled out', () => {
    const byId = Object.fromEntries(ALL.map((l) => [l.id, l]));
    const text = (l) => [...l.facts, l.summary, l.tip || ''];
    // The Jet d'Eau's height is unsettled: no height in meters.
    expect(text(byId['jet-d-eau']).filter((s) => /\b1[45]0 meters\b|\bheight\b|\baltitude\b/i.test(s))).toEqual([]);
    // No loop-trail closure at Oeschinensee.
    expect(text(byId.oeschinensee).filter((s) => /\bloop\b|\btrail\b|\bclosed\b|rockfall/i.test(s))).toEqual([]);
    // No opening year for the Kunsthaus extension.
    expect(text(byId['kunsthaus-zurich']).filter((s) => /extension/i.test(s) && /\b(?:19|20)\d\d\b/.test(s))).toEqual([]);
    // No Schilthorn cable car rebuild, no Zytglogge show timing.
    expect(text(byId.schilthorn).filter((s) => /cable car|2024|2025|2026|reconstruct|new\b/i.test(s))).toEqual([]);
    expect(text(byId.zytglogge).filter((s) => /minutes? before|every hour|each hour|on the hour|show/i.test(s))).toEqual([]);
    // Toblerone only as history.
    expect(byId.matterhorn.facts.filter((s) => /Toblerone/.test(s))).toEqual([
      'A silhouette of the Matterhorn appeared on Toblerone packaging until 2022, when a generic mountain logo replaced it.',
    ]);
  });
});
