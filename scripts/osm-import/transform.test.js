import { describe, it, expect } from 'vitest';
import {
  MIAMI_SHAPE,
  insideShape,
  overpassQuery,
  classify,
  isClosed,
  osmHoursToApp,
  factsFromTags,
  factsFromWikidata,
  summaryFor,
  toPlace,
  findCatalogDuplicate,
  dedupeImport,
  importPlaces,
  okWebFact,
  withWebFacts,
  rebuildFromPack,
  sentence,
} from './transform.js';
import { isClosedNow } from '../../src/lib/nearbyPicks.js';
import { tierQuestion } from '../../src/lib/ratingFlow.js';
import { CATEGORY_ALIASES, INTERESTS } from '../../src/data/regions.js';

const node = (id, tags, lat = 25.7655, lng = -80.2196) => ({ type: 'node', id, lat, lon: lng, tags });

describe('shape', () => {
  it('holds the reference points inside and the Everglades outside', () => {
    expect(insideShape(25.7959, -80.2871)).toBe(true); // MIA
    expect(insideShape(25.7496, -80.2601)).toBe(true); // Coral Gables City Hall
    expect(insideShape(25.6904, -80.1629)).toBe(true); // Key Biscayne village
    expect(insideShape(25.761, -80.4)).toBe(false); // west of Sweetwater
    expect(insideShape(25.9, -80.2)).toBe(false); // north of the shape
  });
  it('puts the polygon into the Overpass query', () => {
    const q = overpassQuery();
    expect(q).toContain(`poly:"${MIAMI_SHAPE.map(([a, b]) => `${a} ${b}`).join(' ')}"`);
    expect(q).toContain('out center tags');
  });
  it('adds hand-picked elements by id', () => {
    const q = overpassQuery(MIAMI_SHAPE, ['node/12', 'way/34', 'node/56', 'bogus/1']);
    expect(q).toContain('node(id:12,56);');
    expect(q).toContain('way(id:34);');
    expect(q).not.toContain('bogus');
    expect(overpassQuery()).not.toContain('(id:');
  });
});

describe('classify (category = Mapr tag)', () => {
  // art-museums is retired; the app reads it as history-culture on load.
  const ids = new Set([...INTERESTS.map((i) => i.id), ...Object.keys(CATEGORY_ALIASES)]);
  const cases = [
    [{ amenity: 'restaurant', cuisine: 'cuban' }, 'food', 'Cuban restaurant'],
    [{ amenity: 'restaurant', cuisine: 'seafood;spanish' }, 'food', 'seafood restaurant'],
    [{ amenity: 'cafe' }, 'food', 'café'],
    [{ shop: 'bakery' }, 'food', 'bakery'],
    [{ amenity: 'bar' }, 'local-life', 'bar'],
    [{ amenity: 'nightclub' }, 'local-life', 'nightclub'],
    [{ shop: 'mall' }, 'local-life', 'mall'],
    [{ shop: 'books' }, 'local-life', 'bookstore'],
    [{ amenity: 'cinema' }, 'entertainment', 'movie theater'],
    [{ tourism: 'zoo' }, 'entertainment', 'zoo'],
    [{ leisure: 'stadium' }, 'stadiums', 'stadium'],
    [{ leisure: 'pitch', sport: 'tennis' }, 'sports', 'tennis court'],
    [{ leisure: 'pitch', sport: 'pickleball;tennis' }, 'sports', 'pickleball court'],
    [{ leisure: 'pitch', sport: 'soccer' }, 'sports', 'soccer field'],
    [{ leisure: 'sports_centre', sport: 'tennis' }, 'sports', 'tennis center'],
    [{ leisure: 'park' }, 'parks-nature', 'park'],
    [{ natural: 'beach' }, 'parks-nature', 'beach'],
    [{ tourism: 'museum' }, 'art-museums', 'museum'],
    [{ tourism: 'gallery' }, 'art-museums', 'art gallery'],
    [{ historic: 'monument' }, 'history-culture', 'monument'],
    [{ man_made: 'lighthouse' }, 'history-culture', 'lighthouse'],
    [{ aeroway: 'aerodrome', iata: 'MIA' }, 'airports', 'airport'],
  ];
  it.each(cases)('%j -> %s / %s', (tags, category, topic) => {
    const k = classify(tags);
    expect(k.category).toBe(category);
    expect(k.topic).toBe(topic);
    expect(ids.has(k.category)).toBe(true);
  });
  it('skips what the app does not list', () => {
    expect(classify({ amenity: 'fast_food' })).toBeNull();
    expect(classify({ leisure: 'pitch', sport: 'golf' })).toBeNull();
    expect(classify({ historic: 'memorial', memorial: 'plaque' })).toBeNull();
    expect(classify({ shop: 'convenience' })).toBeNull();
  });
  it('phrases the rating question from the topic', () => {
    expect(tierQuestion({ categories: ['food'], topic: classify({ amenity: 'restaurant', cuisine: 'peruvian' }).topic })).toBe('Do you like Peruvian food?');
  });
});

describe('isClosed', () => {
  const now = new Date('2026-10-02T12:00:00Z');
  it('drops places their tags mark as gone', () => {
    expect(isClosed({ 'disused:amenity': 'restaurant' }, now)).toBe(true);
    expect(isClosed({ name: 'Joe’s (closed)' }, now)).toBe(true);
    expect(isClosed({ opening_hours: 'closed' }, now)).toBe(true);
    expect(isClosed({ end_date: '2024-05' }, now)).toBe(true);
    expect(isClosed({ shop: 'vacant' }, now)).toBe(true);
  });
  it('keeps open ones', () => {
    expect(isClosed({ amenity: 'cafe', opening_hours: 'Mo-Fr 07:00-15:00' }, now)).toBe(false);
    expect(isClosed({ end_date: '2030' }, now)).toBe(false);
  });
});

describe('osmHoursToApp', () => {
  it('rewrites simple schedules', () => {
    expect(osmHoursToApp('Mo-Fr 11:00-22:00; Sa 10:00-23:30; Su off')).toBe('Mon–Fri 11am–10pm; Sat 10am–11:30pm; Sun closed');
    expect(osmHoursToApp('24/7')).toBe('Open 24 hours');
    expect(osmHoursToApp('Mo-Su 17:00-02:00')).toBe('Mon–Sun 5pm–2am');
  });
  it('leaves out schedules it cannot read exactly', () => {
    expect(osmHoursToApp('Mo-Fr 08:00-17:00; PH off')).toBeNull();
    expect(osmHoursToApp('sunrise-sunset')).toBeNull();
    expect(osmHoursToApp('Jan-Mar Mo-Fr 08:00-17:00')).toBeNull();
    expect(osmHoursToApp('')).toBeNull();
  });
  it('works with the app closed-now check', () => {
    const l = { hours: osmHoursToApp('Mo-Fr 11:00-15:00,17:00-22:00; Sa-Su off') };
    expect(isClosedNow(l, new Date(2026, 9, 1, 12, 0))).toBe(false); // Thu noon
    expect(isClosedNow(l, new Date(2026, 9, 1, 16, 0))).toBe(true); // Thu 4pm gap
    expect(isClosedNow(l, new Date(2026, 9, 1, 18, 0))).toBe(false); // Thu 6pm
    expect(isClosedNow(l, new Date(2026, 9, 3, 12, 0))).toBe(true); // Sat
    const late = { hours: osmHoursToApp('Mo-Su 17:00-02:00') };
    expect(isClosedNow(late, new Date(2026, 9, 2, 1, 0))).toBe(false);
  });
});

describe('facts', () => {
  // Full sentences naming the place (owner, 2026-12-09, src/data/factRules.js).
  it('states only what the tags say, as full sentences naming the place', () => {
    const tags = (t) => ({ name: 'Casa', ...t });
    expect(factsFromTags(tags({ cuisine: 'cuban', start_date: '1971', outdoor_seating: 'yes', 'diet:vegan': 'yes' }), 'food')).toEqual([
      'Casa serves Cuban food.',
      'Casa opened in 1971.',
      'Casa has outdoor seating.',
      'Casa has vegan options.',
    ]);
    expect(factsFromTags(tags({ cuisine: 'coffee_shop' }), 'food')).toEqual(['Casa serves coffee.']);
    expect(factsFromTags(tags({ cuisine: 'seafood;fish' }), 'food')).toEqual(['Casa serves seafood and fish.']);
    expect(factsFromTags(tags({ cuisine: 'mexican;venezuelan;international' }), 'food')).toEqual(['Casa serves Mexican and Venezuelan food.']);
    expect(factsFromTags(tags({ cuisine: 'italian;pizza' }), 'food')).toEqual(['Casa serves Italian food, plus pizza.']);
    expect(factsFromTags(tags({ cuisine: 'burger;sandwich' }), 'food')).toEqual(['Casa serves burgers and sandwiches.']);
    expect(factsFromTags(tags({ cuisine: 'portuguese' }), 'food')).toEqual(['Casa serves Portuguese food.']);
    expect(factsFromTags(tags({ takeaway: 'yes', internet_access: 'wlan', wheelchair: 'yes', operator: 'City of Miami' }), 'food')).toEqual([
      'Casa is run by City of Miami.',
      'Casa has Wi-Fi.',
      'Casa is wheelchair accessible.',
      'Casa offers takeout.',
    ]);
    // An official name is a name, not a fact; "Open 24 hours" is opening hours.
    expect(factsFromTags(tags({ official_name: 'Casa Cubana Inc', opening_hours: '24/7' }), 'food')).toEqual([]);
    expect(factsFromTags(tags({ alt_name: 'Casa Habana' }), 'food')).toEqual(['Casa is also known as Casa Habana.']);
    // No chain-level lines: a brand adds nothing, and a branch's operator is the chain.
    expect(factsFromTags({ name: 'The Cheesecake Factory', brand: 'The Cheesecake Factory' }, 'food')).toEqual([]);
    expect(factsFromTags({ name: 'Starbucks', brand: 'Starbucks', operator: 'Starbucks Coffee Company' }, 'food')).toEqual([]);
    expect(factsFromTags({ name: 'Flagler Courts', leisure: 'pitch', sport: 'tennis;pickleball', surface: 'hard', lit: 'yes' }, 'sports')).toEqual([
      'Flagler Courts is set up for tennis and pickleball.',
      'Flagler Courts has a hard surface.',
      'Flagler Courts is lit for night play.',
    ]);
    expect(factsFromTags({ name: 'Field', surface: 'artificial_turf' }, 'sports')).toEqual(['Field has an artificial turf surface.']);
    expect(factsFromTags({ name: 'Hard Rock Stadium', capacity: '64767' }, 'stadiums')).toEqual(['Hard Rock Stadium seats 64,767.']);
    expect(factsFromTags(tags({}), 'food')).toEqual([]);
    // With no name there is nothing to name.
    expect(factsFromTags({ cuisine: 'cuban' }, 'food')).toEqual([]);
    // No "Address: ..." line (review, 2026-12-09).
    expect(factsFromTags(tags({ 'addr:housenumber': '1600', 'addr:street': 'Washington Avenue', 'addr:city': 'Miami Beach' }), 'food')).toEqual([]);
  });
  it('ignores malformed dates', () => {
    expect(factsFromTags({ name: 'Casa', start_date: 'ca. 1950s' }, 'food')).toEqual([]);
    expect(factsFromTags({ name: 'Casa', start_date: '3021' }, 'food')).toEqual([]);
  });
  it('turns a short line into a sentence, and leaves a sentence as it is', () => {
    expect(sentence('Casa', 'Serves Cuban food')).toBe('Casa serves Cuban food.');
    expect(sentence('Casa', 'Founded in 1971')).toBe('Casa was founded in 1971.');
    expect(sentence('Casa', 'Home of Miami Hurricanes')).toBe('Casa is home to Miami Hurricanes.');
    expect(sentence('Casa', '21 and over')).toBe('Casa is for ages 21 and over.');
    expect(sentence('Casa', 'Inscription: \u201CIn memory\u201D')).toBe('The inscription on Casa reads \u201CIn memory\u201D.');
    expect(sentence('Casa', 'Official name: Casa Cubana Inc')).toBeNull();
    expect(sentence('Yards', 'Run by Yards')).toBeNull();
    expect(sentence('Yards', 'Yards is run by Yards.')).toBeNull();
    expect(sentence('Casa', 'Run by National Park Service')).toBe('Casa is run by National Park Service.');
    expect(sentence('Casa', 'Casa serves Cuban food.')).toBe('Casa serves Cuban food.');
    expect(sentence('Casa', 'Has a playground built in 1950.')).toBe('Has a playground built in 1950.');
  });
  it('reads Wikidata claims with labels', () => {
    const entity = {
      claims: {
        P1619: [{ mainsnak: { datavalue: { value: { time: '+1925-00-00T00:00:00Z', precision: 9 } } } }],
        P84: [{ mainsnak: { datavalue: { value: { id: 'Q1' } } } }],
        P466: [{ mainsnak: { datavalue: { value: { id: 'Q2' } } } }],
        P571: [{ rank: 'deprecated', mainsnak: { datavalue: { value: { time: '+1900-00-00T00:00:00Z', precision: 9 } } } }],
      },
    };
    expect(factsFromWikidata(entity, { Q1: 'Walter De Garmo', Q2: 'Miami Hurricanes' }, 'stadiums')).toEqual([
      'Opened in 1925',
      'Designed by Walter De Garmo',
      'Home of Miami Hurricanes',
    ]);
    const style = { claims: { P149: [{ mainsnak: { datavalue: { value: { id: 'Q3' } } } }] } };
    expect(factsFromWikidata(style, { Q3: 'Mediterranean Revival architecture' })).toEqual(['Built in the Mediterranean Revival style']);
    expect(factsFromWikidata(null)).toEqual([]);
  });
  it('builds the summary from the tags', () => {
    expect(summaryFor({ 'addr:street': 'Southwest 8th Street', 'addr:city': 'Miami' }, 'Cuban restaurant')).toBe('Cuban restaurant on Southwest 8th Street, Miami.');
    expect(summaryFor({}, 'park')).toBe('Park.');
  });
});

describe('toPlace', () => {
  it('matches the catalog landmark format', () => {
    const p = toPlace(node(123, { amenity: 'restaurant', name: ' Versailles  ', cuisine: 'cuban', opening_hours: 'Mo-Su 08:00-23:00', wikidata: 'Q7921874', fee: 'no' }));
    expect(p).toMatchObject({
      id: 'osm-n123',
      name: 'Versailles',
      region: 'miami',
      categories: ['food'],
      topic: 'Cuban restaurant',
      images: [],
      bookingUrl: null,
      source: 'osm',
      osmUrl: 'https://www.openstreetmap.org/node/123',
      hours: 'Mon–Sun 8am–11pm',
      wikidata: 'Q7921874',
      free: true,
    });
    for (const k of ['id', 'popularity', 'name', 'region', 'lat', 'lng', 'categories', 'summary', 'facts', 'free', 'bookingUrl', 'typicalMinutes']) expect(p).toHaveProperty(k);
  });
  it('skips a Wikidata namesake the name already says', () => {
    const p = toPlace(node(8, { aeroway: 'aerodrome', iata: 'MIA', name: 'Miami International Airport' }), { wikidataFacts: ['Opened in 1928', 'Named after Miami'] });
    expect(p.facts).toEqual(['Miami International Airport opened in 1928.']);
    const q = toPlace(node(9, { leisure: 'park', name: 'Bayfront Park' }), { wikidataFacts: ['Named after Julia Tuttle'] });
    expect(q.facts).toEqual(['Bayfront Park is named after Julia Tuttle.']);
  });
  it('leaves facts empty and the fee unknown when OSM has neither', () => {
    const p = toPlace(node(5, { leisure: 'park', name: 'Tiny Park' }));
    expect(p.facts).toEqual([]);
    expect(p.free).toBeNull();
  });
  it("cites the element's OpenStreetMap page for facts read off its tags, not for Wikidata facts", () => {
    const p = toPlace(node(7, { amenity: 'restaurant', name: 'Casa', cuisine: 'cuban', outdoor_seating: 'yes' }), { wikidataFacts: ['Founded in 1971'] });
    const osm = 'https://www.openstreetmap.org/node/7';
    expect(p.facts).toEqual(['Casa was founded in 1971.', 'Casa serves Cuban food.', 'Casa has outdoor seating.']);
    expect(p.factSources).toEqual({ 'Casa serves Cuban food.': osm, 'Casa has outdoor seating.': osm });
    // With a wikidata tag, the Wikidata fact cites the item.
    const w = toPlace(node(7, { amenity: 'restaurant', name: 'Casa', cuisine: 'cuban', wikidata: 'Q42' }), { wikidataFacts: ['Founded in 1971'] });
    expect(w.factSources).toEqual({ 'Casa was founded in 1971.': 'https://www.wikidata.org/wiki/Q42', 'Casa serves Cuban food.': osm });
    // A branch tagged with its chain's item gets none of the chain's facts.
    const b = toPlace(node(7, { amenity: 'cafe', name: 'Starbucks', brand: 'Starbucks', 'brand:wikidata': 'Q37158', wikidata: 'Q37158' }), { wikidataFacts: ['Founded in 1971'] });
    expect(b.facts).toEqual([]);
    // Any branded place keeps its own item's facts but not "Run by"/"Owned by"
    // (the chain or its parent company).
    const c = toPlace(node(7, { amenity: 'cinema', name: 'Cinépolis', brand: 'Cinépolis', wikidata: 'Q99' }), {
      wikidataFacts: ['Opened in 2008', 'Owned by Cinépolis of the United States', 'Run by Cinépolis'],
    });
    expect(c.facts).toEqual(['Cinépolis opened in 2008.']);
    const d = toPlace(node(7, { leisure: 'park', name: 'A Park', wikidata: 'Q98' }), { wikidataFacts: ['Run by City of Miami'] });
    expect(d.facts).toEqual(['A Park is run by City of Miami.']);
    // An address-located place's osmUrl is the address's object, not this place.
    const q = toPlace({ ...node(7, { amenity: 'restaurant', name: 'Casa', cuisine: 'cuban' }), placeId: 'osm-kb-casa', osmUrl: osm });
    expect(q.factSources).toBeUndefined();
  });
  it('uses the way center', () => {
    const p = toPlace({ type: 'way', id: 9, center: { lat: 25.7, lon: -80.2 }, tags: { leisure: 'park', name: 'A Park' } });
    expect(p).toMatchObject({ id: 'osm-w9', lat: 25.7, lng: -80.2 });
  });
});

describe('duplicates', () => {
  it('finds a catalog landmark of the same name nearby', () => {
    const catalog = [{ id: 'versailles-restaurant', regionId: 'miami', name: 'Versailles Restaurant', lat: 25.7652, lng: -80.2532 }];
    expect(findCatalogDuplicate({ name: 'Versailles', lat: 25.7654, lng: -80.2531 }, catalog)?.id).toBe('versailles-restaurant');
    expect(findCatalogDuplicate({ name: 'Versailles', lat: 25.79, lng: -80.2531 }, catalog)).toBeNull();
    expect(findCatalogDuplicate({ name: 'Joe’s Pizza', lat: 25.7654, lng: -80.2531 }, catalog)).toBeNull();
  });
  it('tells a venue inside a catalog place apart from the place itself', () => {
    const catalog = [
      { id: 'wynwood', regionId: 'miami', name: 'Wynwood', lat: 25.8, lng: -80.2, categories: ['local-life'] },
      { id: 'bayfront-park', regionId: 'miami', name: 'Bayfront Park', lat: 25.775, lng: -80.186 },
      { id: 'panther-coffee-wynwood', regionId: 'miami', name: 'Panther Coffee', lat: 25.801, lng: -80.199, categories: ['food'] },
      { id: 'nu-stadium', regionId: 'miami', name: 'Nu Stadium at Miami Freedom Park', lat: 25.79, lng: -80.25 },
    ];
    expect(findCatalogDuplicate({ name: 'Sha Wynwood', lat: 25.8001, lng: -80.2001, categories: ['food'] }, catalog)).toBeNull();
    expect(findCatalogDuplicate({ name: 'Wynwood Kitchen & Bar', lat: 25.8001, lng: -80.2001, categories: ['food'] }, catalog)).toBeNull();
    expect(findCatalogDuplicate({ name: 'FPL Solar Amphitheater at Bayfront Park', lat: 25.775, lng: -80.186 }, catalog)).toBeNull();
    expect(findCatalogDuplicate({ name: 'Panther Coffee Wynwood', lat: 25.801, lng: -80.199, categories: ['food'] }, catalog)?.id).toBe('panther-coffee-wynwood');
    expect(findCatalogDuplicate({ name: 'Nu Stadium', lat: 25.7901, lng: -80.2501 }, catalog)?.id).toBe('nu-stadium');
  });
  it('catches catalog places named differently or pinned far apart', () => {
    const catalog = [
      { id: 'fairchild', regionId: 'miami', name: 'Fairchild Tropical Botanic Garden', lat: 25.6785, lng: -80.2743, categories: ['parks-nature'] },
      { id: 'crandon-park', regionId: 'key-biscayne', name: 'Crandon Park', lat: 25.7102, lng: -80.1564, categories: ['parks-nature'] },
      { id: 'crandon-tennis', regionId: 'key-biscayne', name: 'Tennis Center at Crandon Park', lat: 25.7088, lng: -80.16, categories: ['sports'] },
      { id: 'miami-circle', regionId: 'miami', name: 'Miami Circle National Historic Landmark', lat: 25.7699, lng: -80.1913, categories: ['history-culture'] },
    ];
    const at = (name, lat, lng, cat) => findCatalogDuplicate({ name, lat, lng, categories: [cat] }, catalog)?.id;
    expect(at('Fairchild Botanical Garden', 25.6771, -80.2729, 'parks-nature')).toBe('fairchild');
    expect(at('Crandon Park', 25.7146, -80.1619, 'parks-nature')).toBe('crandon-park');
    expect(at('Crandon Tennis Center', 25.7085, -80.1597, 'sports')).toBe('crandon-tennis');
    // Different places that share one word stay.
    expect(at('Crandon Beach', 25.7081, -80.1528, 'parks-nature')).toBeUndefined();
    const more = [
      { id: 'lincoln-road', regionId: 'miami', name: 'Lincoln Road', lat: 25.7906, lng: -80.1393, categories: ['history-culture'] },
      { id: 'versailles', regionId: 'miami', name: 'Versailles Restaurant', lat: 25.7652, lng: -80.2532, categories: ['food'] },
      { id: 'arsht', regionId: 'miami', name: 'Adrienne Arsht Center', lat: 25.7872, lng: -80.1897, categories: ['entertainment'] },
    ];
    const at2 = (name, lat, lng, cat) => findCatalogDuplicate({ name, lat, lng, categories: [cat] }, more)?.id;
    expect(at2('Lincoln Theatre', 25.7905, -80.1395, 'history-culture')).toBeUndefined();
    expect(at2('Versailles Bakery', 25.7653, -80.2531, 'food')).toBeUndefined();
    expect(at2('Adrienne Arsht Center for the Performing Arts', 25.7875, -80.1895, 'entertainment')).toBe('arsht');
  });
  it('keeps one of a place mapped twice', () => {
    const a = toPlace(node(1, { amenity: 'cafe', name: 'Café Demetrio', cuisine: 'coffee_shop' }));
    const b = toPlace({ type: 'way', id: 2, center: { lat: 25.76552, lon: -80.21962 }, tags: { amenity: 'cafe', name: 'Cafe Demetrio' } });
    const { kept, dropped } = dedupeImport([a, b]);
    expect(kept).toHaveLength(1);
    expect(dropped).toHaveLength(1);
  });
});

describe('review rules', () => {
  const now = new Date('2026-10-02T12:00:00Z');
  it('drops generic names and big-box chains, applies overrides', () => {
    const els = [
      node(1, { tourism: 'attraction', name: 'Street Art' }),
      node(2, { shop: 'department_store', name: 'Ross', brand: 'Ross Dress for Less' }),
      node(3, { shop: 'department_store', name: "Macy's" }),
      node(4, { tourism: 'museum', name: 'Lock & Load Miami Range' }),
      node(5, { tourism: 'attraction', name: 'Cruise Port' }),
      node(6, { historic: 'memorial', name: 'Our Heroes -' }),
    ];
    const overrides = { 'osm-n4': { category: 'sports', topic: 'shooting range' }, 'osm-n5': { drop: 'terminal' } };
    const { places, dropped } = importPlaces(els, { overrides, now });
    expect(places.map((p) => p.name).sort()).toEqual(['Lock & Load Miami Range', "Macy's", 'Our Heroes']);
    expect(places.find((p) => p.id === 'osm-n4')).toMatchObject({ categories: ['sports'], topic: 'shooting range' });
    expect(dropped.genericName).toHaveLength(1);
    expect(dropped.chainStore).toHaveLength(1);
    expect(dropped.reviewed[0].why).toBe('terminal');
  });
  it('leaves out a generated fact listed in dropFacts', () => {
    const els = [node(8, { amenity: 'marketplace', name: 'Fitler Market', operator: 'The Food Trust' })];
    const keep = importPlaces(els, { now }).places[0];
    expect(keep.facts).toContain('Fitler Market is run by The Food Trust.');
    const overrides = { 'osm-n8': { dropFacts: ['Fitler Market is run by The Food Trust.'] } };
    const p = importPlaces(els, { overrides, now }).places[0];
    expect(p.facts).not.toContain('Fitler Market is run by The Food Trust.');
    expect(Object.keys(p.factSources || {})).not.toContain('Fitler Market is run by The Food Trust.');
  });
  it('replaces the summary with an override summary', () => {
    const els = [node(9, { amenity: 'bar', name: 'El Chato', 'addr:street': 'Bryant Street', description: 'Spanish-style taberna with a highly-curated beverage program.' })];
    expect(importPlaces(els, { now }).places[0].summary).toBe('Spanish-style taberna with a highly-curated beverage program.');
    const overrides = { 'osm-n9': { summary: 'Bar on Bryant Street, San Francisco.' } };
    expect(importPlaces(els, { overrides, now }).places[0].summary).toBe('Bar on Bryant Street, San Francisco.');
  });
  it('catches a catalog museum named with extra words', () => {
    const catalog = [{ id: 'frost', regionId: 'miami', name: 'Frost Museum of Science', lat: 25.785, lng: -80.195, categories: ['art-museums'] }];
    expect(findCatalogDuplicate({ name: 'Patricia and Phillip Frost Museum of Science', lat: 25.7851, lng: -80.1951, categories: ['art-museums'] }, catalog)?.id).toBe('frost');
  });
});

describe('importPlaces', () => {
  it('reports every drop with its reason', () => {
    const now = new Date('2026-10-02T12:00:00Z');
    const els = [
      node(1, { amenity: 'restaurant', name: 'Open Spot' }),
      node(2, { amenity: 'restaurant' }),
      node(3, { amenity: 'restaurant', name: 'Old Spot', end_date: '2020' }),
      node(4, { amenity: 'restaurant', name: 'Far Spot' }, 26.1, -80.2),
      node(5, { amenity: 'fast_food', name: 'Chain' }),
      node(6, { amenity: 'restaurant', name: 'Versailles' }, 25.7654, -80.2531),
    ];
    const catalog = [{ id: 'versailles-restaurant', regionId: 'miami', name: 'Versailles Restaurant', lat: 25.7652, lng: -80.2532 }];
    const { places, dropped } = importPlaces(els, { catalog, now });
    expect(places.map((p) => p.name)).toEqual(['Open Spot']);
    expect(dropped.noName).toHaveLength(1);
    expect(dropped.closed).toHaveLength(1);
    expect(dropped.outside).toHaveLength(1);
    expect(dropped.notListed).toHaveLength(1);
    expect(dropped.duplicateOfCatalog[0].existing).toBe('miami/versailles-restaurant');
  });

  it('lists a place the rules skip when overrides.json includes it', () => {
    const els = [node(7, { amenity: 'fast_food', name: 'Up-Ryes Bagel' })];
    const overrides = { 'osm-n7': { include: { region: 'miami', category: 'food', topic: 'bagel shop', typicalMinutes: 20 } } };
    expect(importPlaces(els).places).toHaveLength(0);
    const [p] = importPlaces(els, { overrides }).places;
    expect(p).toMatchObject({ id: 'osm-n7', categories: ['food'], topic: 'bagel shop', typicalMinutes: 20 });
  });
});

describe('web facts', () => {
  const url = 'https://example.org/page';
  it('keeps plain sourced facts and drops opinions, prices and plans', () => {
    expect(okWebFact({ text: 'Opened in 1924 as a water tower.', url })).toBe(true);
    expect(okWebFact({ text: 'The best Cuban sandwich in town.', url })).toBe(false);
    expect(okWebFact({ text: 'Lunch specials start at $12 daily.', url })).toBe(false);
    expect(okWebFact({ text: 'A new wing is under construction.', url })).toBe(false);
    expect(okWebFact({ text: 'Opened in 1924 as a water tower.', url: 'http://example.org' })).toBe(false);
  });

  it("doesn't read the place's own name as a rating word", () => {
    const text = 'Lone Star Saloon moved to Harrison St after the Loma Prieta earthquake.';
    expect(okWebFact({ text, url }, 'Lone Star Saloon')).toBe(true);
    expect(okWebFact({ text, url })).toBe(false);
    expect(okWebFact({ text: 'Lone Star Saloon has four stars on Yelp.', url }, 'Lone Star Saloon')).toBe(false);
  });

  it('skips only the whole name, as written: "Star" is not "Stars"', () => {
    expect(okWebFact({ text: 'Star opened on Mission Street in 1999.', url }, 'Star')).toBe(true);
    expect(okWebFact({ text: 'Star has four stars from the Chronicle.', url }, 'Star')).toBe(false);
    expect(okWebFact({ text: 'The Stars hosted the 1999 finals.', url }, 'Star')).toBe(false);
    // Case-sensitive: a lowercase "star" isn't the name.
    expect(okWebFact({ text: 'Star earned a star in 2020.', url }, 'Star')).toBe(false);
    // Regex characters in a name are matched literally.
    expect(okWebFact({ text: 'Star (Café) opened in 1999 under the Star (Café) sign.', url }, 'Star (Café)')).toBe(true);
  });

  it('skips nothing when used straight as a filter callback (the index as the name)', () => {
    const facts = [{ text: 'Lone Star Saloon opened in 1989.', url }];
    expect(facts.filter(okWebFact)).toEqual([]);
    expect(okWebFact(facts[0], 0)).toBe(false);
    expect(okWebFact(facts[0], 3)).toBe(false);
  });

  it('puts web facts first, with their sources, and leaves out an old address line', () => {
    const p = { id: 'x', facts: ['Address: 1 Main St, Miami', 'Has a playground'] };
    const out = withWebFacts(p, { x: { facts: [{ text: 'Built in 1950 by the city.', url }] } });
    expect(out.facts).toEqual(['Built in 1950 by the city.', 'Has a playground']);
    expect(out.factSources).toEqual({ 'Built in 1950 by the city.': url });
    expect(withWebFacts(p, {})).toBe(p);
  });

  it('rebuilds a pack place as it is, applying only web-facts.json changes', () => {
    const osm = 'https://www.openstreetmap.org/way/1';
    const p = {
      id: 'x',
      name: 'X',
      facts: ['X has a playground.', 'Old web fact.', 'Kept web fact.'],
      osmUrl: osm,
      factSources: { 'Kept web fact.': url, 'X has a playground.': osm, 'Old web fact.': url },
      mission: { type: 'photo', text: 'Take a photo.' },
    };
    const web = { x: { facts: [{ text: 'Kept web fact.', url }, { text: 'Old web fact.', url }] } };
    expect(JSON.stringify(rebuildFromPack(p, web))).toBe(JSON.stringify(p));
    const next = { x: { facts: [{ text: 'Kept web fact.', url }, { text: 'New web fact.', url }] } };
    const out = rebuildFromPack(p, next);
    expect(out.facts).toEqual(['X has a playground.', 'Kept web fact.', 'New web fact.']);
    expect(out.factSources).toEqual({ 'Kept web fact.': url, 'X has a playground.': osm, 'New web fact.': url });
    expect(Object.keys(out)).toEqual(Object.keys(p));
  });

  it("writes an older pack's short OSM and Wikidata lines as sentences, sources and all", () => {
    const osm = 'https://www.openstreetmap.org/node/1';
    const wd = 'https://www.wikidata.org/wiki/Q1';
    const p = {
      id: 'x',
      name: 'Casa',
      facts: ['Opened in 1971', 'Built in 1950 by the city.', 'Serves Cuban food', 'Official name: Casa Inc', 'Offers takeout'],
      osmUrl: osm,
      wikidata: 'Q1',
      factSources: { 'Opened in 1971': wd, 'Built in 1950 by the city.': url, 'Serves Cuban food': osm, 'Official name: Casa Inc': osm, 'Offers takeout': osm },
    };
    const web = { x: { facts: [{ text: 'Built in 1950 by the city.', url }] } };
    const out = rebuildFromPack(p, web);
    expect(out.facts).toEqual(['Casa opened in 1971.', 'Built in 1950 by the city.', 'Casa serves Cuban food.', 'Casa offers takeout.']);
    expect(out.factSources).toEqual({ 'Casa opened in 1971.': wd, 'Built in 1950 by the city.': url, 'Casa serves Cuban food.': osm, 'Casa offers takeout.': osm });
    // A second rebuild changes nothing.
    expect(JSON.stringify(rebuildFromPack(out, web))).toBe(JSON.stringify(out));
  });

  it('keeps the OpenStreetMap source of the facts it keeps', () => {
    const osm = 'https://www.openstreetmap.org/way/1';
    const p = { id: 'x', facts: ['Has a playground'], factSources: { 'Has a playground': osm } };
    const out = withWebFacts(p, { x: { facts: [{ text: 'Built in 1950 by the city.', url }] } });
    expect(out.factSources).toEqual({ 'Has a playground': osm, 'Built in 1950 by the city.': url });
  });
});
