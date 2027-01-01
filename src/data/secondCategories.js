// Landmarks that are genuinely two kinds of place (owner-approved rule,
// 2026-12-31): a restaurant that is also a bar may show under Food and
// Nightlife, but only when that place's own recorded source or its
// OpenStreetMap tag (amenity=bar, pub or nightclub) says it is a bar. Every
// other landmark keeps exactly one category (landmarks.test.js).
//
// Keyed by "<region>/<id>": the second category and the evidence, an
// OpenStreetMap element (its amenity tag) or the landmark's own fact source.
// The Landmarks list, the Map's category bar and its clusters all match on
// any category, so a place listed here shows under both chips (once).
// Hand-written landmarks get it in their region file (landmarks.parkcity.js);
// imported places (public/places packs) get it as they load (registerPlaces
// in regions.js), so the pack files don't change.
export const SECOND_CATEGORIES = {
  // OpenStreetMap way 227961383: amenity=pub.
  'park-city/no-name-saloon': { category: 'local-life', evidence: 'https://www.openstreetmap.org/way/227961383' },
  // OpenStreetMap way 242541174: amenity=pub.
  'park-city/high-west-saloon': { category: 'local-life', evidence: 'https://www.openstreetmap.org/way/242541174' },
  // Its recorded source: "a winery and wine bar for guests 21 and over".
  'park-city/old-town-cellars': { category: 'local-life', evidence: 'https://historicparkcityutah.com/directory/old-town-cellars' },
  // OpenStreetMap node 4299141279: amenity=bar.
  'park-city/pig-pen-saloon': { category: 'local-life', evidence: 'https://www.openstreetmap.org/node/4299141279' },
  // OpenStreetMap way 227984953: amenity=bar.
  'park-city/alpine-distilling-social-club': { category: 'local-life', evidence: 'https://www.openstreetmap.org/way/227984953' },
  // OpenStreetMap way 354400130: amenity=bar.
  'park-city/umbrella-bar-canyons': { category: 'local-life', evidence: 'https://www.openstreetmap.org/way/354400130' },
  // Its recorded source: "coffee and cocktails, beer, wine and comfort food"
  // in Pendry Park City's lobby lounge.
  'park-city/apres-pendry': { category: 'local-life', evidence: 'https://cvma.com/village-directory/' },
  // Miami imports filed as restaurants whose own recorded source calls them
  // a bar (2027-01-01).
  // "Mary Mary Bar is a cocktail bar at Brightline's ... stations."
  'miami/osm-n14190528506': { category: 'local-life', evidence: 'https://brightlinesupport.zendesk.com/hc/en-us/articles/16750521439387-I-m-feeling-thirsty-What-s-Mary-Mary-Bar' },
  // Sipsip Rum Bar: "A rooftop bar at the Mayfair House Hotel & Garden."
  'miami/osm-n6019697637': { category: 'local-life', evidence: 'https://www.therooftopguide.com/rooftop-bars-in-miami/sip-sip-at-mayfair-house.html' },
  // Wynwood Smoke and Lounge "operates as a hookah bar".
  'miami/osm-n5676900199': { category: 'local-life', evidence: 'https://shisha.com/listing/wynwood-smoke-and-lounge-miami/' },
  // Semilla Eatery & Bar "is described as a French bistro and wine bar".
  'miami/osm-n5898892283': { category: 'local-life', evidence: 'https://restaurantguru.com/Semilla-Eatery-and-Bar-Miami' },
  // Española Cigar Bar & Lounge: "cigars, cocktails, hookah and live music
  // in an open-air lounge" (its own site).
  'miami/osm-n13719776032': { category: 'local-life', evidence: 'https://espanolacigarbar.com/' },
};

// The landmark with its second category added, when it has one.
export function withSecondCategory(regionId, l) {
  const second = SECOND_CATEGORIES[`${regionId}/${l.id}`];
  if (!second || l.categories.includes(second.category)) return l;
  return { ...l, categories: [...l.categories, second.category] };
}
