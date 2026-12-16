// Bullet name guard (owner, 2026-12-14): a place's name is the title of its
// card, so no fact bullet opens with the name as its subject ("Bill Baggs
// Cape Florida State Park is home to ..." shows as "Home to ..."). Checks
// every place the app ships, the catalog (src/data/landmarks.*.js) and every
// place pack (public/places/, listed in placePacks.manifest.js), through the
// same display path the cards use: factBullets for the trip builder's quick
// look and an itinerary stop, bulletText for every fact on the place's page.
// The stored facts keep their names (factRules, factSources, Mapr, search).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ALL_LANDMARKS } from './regions.js';
import { PLACE_PACKS } from './placePacks.manifest.js';
import { factBullets, bulletText, startsWithName, VARIANT_HOLD } from '../lib/factBullets.js';

const places = [
  ...ALL_LANDMARKS.map((l) => ({ key: `catalog:${l.regionId}:${l.id}`, place: l })),
  ...PLACE_PACKS.flatMap((p) =>
    JSON.parse(fs.readFileSync(path.join('public', p.file), 'utf8')).map((l) => ({ key: `pack:${l.region}:${l.id}`, place: l }))
  ),
];

// Lines that still open with the name's words, reviewed one by one
// (coordinator, 2026-12-14). startsWithName is a literal check (the name in
// any of its forms, then a word break), so each one here is a line whose
// subject isn't the place alone. This list may only shrink: the test fails
// on an entry that no longer shows.
const ALLOWED = new Set([
  // Something else whose own name opens with the place's name: "The Golden
  // Gate Bridge Welcome Center", "Tropical Park Stadium", "Monty's Raw Bar",
  // or the place's own longer name ("The Bank of Spain Building",
  // "Campus Corner Pizza"). Rewording would change what the line is about.
    "Arden Theatre Company was formed in 1988.",
    "Bagatelle Miami River Marina operates alongside the restaurant.",
    "Ben & Jerry's Scoop Shops serve scoops and sundaes like the 20-scoop Vermonster.",
    "COSACOSA art at large is a non-profit creating public art with Philadelphia neighborhood residents.",
    "Campus Corner Pizza on Lancaster Avenue in Villanova serves pizza, cheesesteaks, wings and hoagies.",
    "Campus Corner Pizza serves calzones and strombolis made with mozzarella cheese.",
    "Coco Bay Beach lies a short distance behind the pool rooms at the Green Turtle Club.",
    "Green Point Urban Park and Biodiversity Garden features a garden of indigenous plant species.",
    "Green Point Urban Park and Biodiversity Garden lies just behind Mouille Point, with an entrance on Bay Road.",
    "Macy's Children and Home store on the lower level of Dadeland Mall, facing the Palmetto Expressway.",
    "Monty's Raw Bar has offered waterfront dining in Coconut Grove since 1969.",
    "Penn Park Orchard was started in fall 2014 with the Philadelphia Orchard Project.",
    "Presidio Tunnel Tops, a park in the Presidio, opened for public use on July 17, 2022.",
    "Rigi Kulm, the main summit of the Rigi, stands at 1,797 meters above sea level.",
    "The Argegno-Pigra cable car still carries passengers from Argegno up to the hillside village of Pigra.",
    "The Bank of Spain Building houses 280 tonnes of Spain's gold reserve, kept 37 meters underground.",
    "The Bank of Spain Building in Madrid is the main headquarters of the Bank of Spain.",
    "The Bank of Spain Building lies at the crossing of the Calle de Alcalá and the Paseo del Prado.",
    "The CERN Science Gateway, built by the Renzo Piano Building Workshop, opened in October 2023.",
    "The Clarion Alley Mural Project has covered Clarion Alley with murals since 1992.",
    "The Coney Island Cyclone wooden roller coaster opened in 1927 and is still in operation.",
    "The Crissy Field Center is an environmental education center offering school-year and summer programs for youth.",
    "The Elfreth's Alley Association, founded in 1934, helped save the street from demolition for Interstate 95.",
    "The Elfreth's Alley Museum preserves the 18th-century home of a pair of dressmakers on the street.",
    "The Empanada's Key Biscayne shop opened in 2019.",
    "The Golden Gate Bridge Welcome Center stands on the San Francisco side of the bridge, beside the southeast parking lot.",
    "The Gornergrat Railway is an open-air rack railway that climbs about 1,469 meters from Zermatt to the ridge.",
    "The Green Turtle Club Marina in White Sound takes vessels up to 130 feet long.",
    "The Gurten Funicular, opened in 1899, climbs from Wabern to the summit of the Gurten.",
    "The Haverford College Arboretum includes a 2.2-mile nature trail and a duck pond.",
    "The Hout Bay Harbour market offers handmade arts and crafts and a variety of foods.",
    "The KKL Luzern culture and convention center opened in 1998.",
    "The Kronenhalle Bar, opened in 1965 beside the restaurant, holds works by Picasso, Miró, Matisse and Rauschenberg.",
    "The Lincoln Center Fountain, named for Charles Revson, opened on April 6, 1964.",
    "The McPolin Farm Nature Trail starts at the farm beside State Route 224 in Park City.",
    "The Mission Dolores Basilica beside the old adobe chapel was completed in 1918.",
    "The Museo e Tesoro del Duomo di Monza is the museum of Monza Cathedral, entered from Via Lambro.",
    "The Nusr-Et Sushi pairs New York strip with avocado cream and crispy potato.",
    "The Park City Ice Arena and Sports Complex sits on Gillmor Way at Quinn's Junction.",
    "The Rockefeller Center Christmas Tree was first erected in the center of the plaza in December 1933.",
    "The Schilthorn summit restaurant Piz Gloria appeared in the 1969 James Bond film On Her Majesty's Secret Service.",
    "The Skinny Louie Cheeseburger comes with grilled onions, double American cheese, pickles and Louie sauce.",
    "The South Street Seaport Museum preserves its maritime heritage.",
    "Town Lift Plaza sits in the Park City Main Street Historic District, among bars and boutiques.",
    "Tropical Park Stadium seats about 7,000 and was built in 1979.",
  // Two places as the subject: "Sullivan Hall and its companion Sheehan Hall
  // form ...". Dropping the name would leave only the other place.
    "Haverford College and nearby Bryn Mawr College share a partnership called the Bi-College Consortium.",
    "McGuire Hall and Caughlin Hall are twin three-story buildings that opened in 1988.",
    "Sheehan Hall and its companion Sullivan Hall form the part of campus commonly called the Quad.",
    "Sobrino de Botín and its roast suckling pig are mentioned in the closing pages of Hemingway's The Sun Also Rises.",
    "St. Monica Hall and St. Katharine Hall are twin four-story residences that opened in 1985.",
    "Sullivan Hall and its companion Sheehan Hall form the part of campus commonly called the Quad.",
    "The Casita del Infante and the Casita del Príncipe form a pair, both designed by Juan de Villanueva.",
    "The Place des Vosges and the Place Vendôme are among the five royal squares of Paris.",
    "The Ponte dei Leoni and its road were dedicated to Ferdinand I of Austria, crowned king of Lombardy-Venetia in 1838.",
    "The Raso de la Estrella and the Plaza de Parejas were ordered spaces of the Royal Site before the 18th-century town.",
    "Villa Erba and neighboring Villa d'Este together host the Concorso d'Eleganza Villa d'Este, a show of vintage and concept cars.",
  // A person is the subject: "Castro Theatre designer Timothy L. Pflueger ...".
    "Castro Theatre designer Timothy L. Pflueger designed Oakland's Paramount Theater and other California movie theaters.",
    "Smitten founder Robyn Sue Fisher invented the Brrr machine, which makes ice cream to order with liquid nitrogen.",
  // No rewording keeps every word: "of Harlem" and an "at ..., part of ..."
  // phrase have no natural place once the name goes.
    "Sylvia's Restaurant of Harlem is often called Sylvia's Soul Food.",
    "The clock tower at the V&A Waterfront, part of the Port Captain's Office, was built in 1882.",
  // Pre-existing, owner to review (2026-12-16): lines that open with a
  // shorter form of a joined name ("No Name Saloon" for "No Name Saloon &
  // Grill", nameVariants). The owner asked for High West only, so these show
  // as before (VARIANT_HOLD in factBullets.js).
    "Abaco Beach Resort and Boat Harbour Marina sits on 40 beachfront acres in Marsh Harbour.",
    "The Tranquil Turtle Beach Bar sits next to Bluff House's beach and dock on the Sea of Abaco side of the resort.",
    "The Tranquil Turtle Beach Bar's menu includes cracked conch, fresh fish, conch fritters and hamburgers.",
    "New World Center is the home of the New World Symphony.",
    "New World Center opened in 2011; its 756-seat concert hall places no seat more than 13 rows from the stage.",
    "New World Center was designed by Frank Gehry.",
    "No Name Saloon dates from January 2000 and took its name after a lawsuit over the Alamo name.",
    "No Name Saloon's Spanish Colonial Revival building was put up in 1905 by the M.S. Aschiem Mercantile Company.",
    "The No Name Saloon building has housed Utah Power & Light, a liquor store, a bowling alley, a pool hall and the Alamo Bar.",
    "Mary Mary Bar is a cocktail bar at Brightline's Fort Lauderdale, West Palm Beach and Orlando stations.",
]);

describe('fact bullets do not repeat the place name', () => {
  it('reads every catalog place and pack', () => {
    expect(ALL_LANDMARKS.length).toBeGreaterThan(100);
    expect(places.length).toBeGreaterThan(ALL_LANDMARKS.length);
  });

  it('no bullet on a card opens with the name (factBullets)', () => {
    const bad = [];
    for (const { key, place } of places) {
      for (const b of factBullets(place, { max: Infinity })) if (startsWithName(b, place.name) && !ALLOWED.has(b)) bad.push(`${key}: ${b}`);
    }
    expect(bad).toEqual([]);
  });

  // Owner: keep every fact, reword only. The rewrite never changes which
  // facts a card shows, so the count matches the stored text's.
  it('the rewrite never hides a fact (same number of bullets with and without it)', () => {
    const bad = [];
    for (const { key, place } of places) {
      const shown = factBullets(place, { max: Infinity }).length;
      const raw = factBullets({ facts: place.facts, factSources: place.factSources }, { max: Infinity }).length;
      if (shown !== raw) bad.push(`${key}: ${shown} vs ${raw}`);
    }
    expect(bad).toEqual([]);
  });

  // High West Distillery & Saloon (owner, 2026-12-16): its facts say "High
  // West Saloon" and "High West", which the name forms used to miss.
  it('High West shows no bullet led by any form of its name, and keeps all 9', () => {
    const place = ALL_LANDMARKS.find((l) => l.id === 'high-west-saloon');
    const forms = ['High West Distillery & Saloon', 'High West Distillery and Saloon', 'High West Distillery', 'High West Saloon', 'High West'];
    const lead = new RegExp(`^(?:the\\s+)?(?:${forms.join('|')})(?![\\p{L}\\p{N}])`, 'iu');
    const shown = factBullets(place, { max: Infinity });
    expect(shown).toHaveLength(9);
    expect(shown).toHaveLength(factBullets({ facts: place.facts, factSources: place.factSources }, { max: Infinity }).length);
    expect(shown.filter((b) => lead.test(b))).toEqual([]);
    expect(place.facts.map((f) => bulletText(f, place)).filter((b) => lead.test(b))).toEqual([]);
  });

  // Every held place is still in the app: drop an entry when its place goes.
  it('every VARIANT_HOLD entry is a place the app ships', () => {
    const keys = new Set(places.map(({ place }) => `${place.regionId || place.region}:${place.id}`));
    expect([...VARIANT_HOLD].filter((k) => !keys.has(k))).toEqual([]);
  });

  it("no fact on a place's page opens with the name (bulletText)", () => {
    const bad = [];
    const seen = new Set();
    for (const { key, place } of places) {
      for (const f of place.facts || []) {
        const shown = bulletText(f, place);
        if (startsWithName(shown, place.name)) {
          if (ALLOWED.has(shown)) seen.add(shown);
          else bad.push(`${key}: ${shown}`);
        }
        // Never empty, never a fragment.
        if (!shown || shown.split(/\s+/).length < 3) {
          if (shown !== f.trim()) bad.push(`${key}: short "${shown}"`);
        }
      }
    }
    expect(bad).toEqual([]);
    expect([...ALLOWED].filter((b) => !seen.has(b))).toEqual([]);
  });
});
