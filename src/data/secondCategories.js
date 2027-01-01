// Landmarks that are genuinely two kinds of place (owner-approved rule,
// 2026-12-31): a restaurant that is also a bar may show under Food and
// Drinks, but only when that place's own recorded source or its
// OpenStreetMap tag (amenity=bar, pub or nightclub) says it is a bar. Every
// other landmark keeps exactly one category (landmarks.test.js).
//
// Keyed by "<region>/<id>": the second category and the evidence, an
// OpenStreetMap element (its amenity tag) or the landmark's own fact source.
// The Landmarks list, the Map's category bar and its clusters all match on
// any category, so a place listed here shows under both chips (once).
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
};

// The landmark with its second category added, when it has one.
export function withSecondCategory(regionId, l) {
  const second = SECOND_CATEGORIES[`${regionId}/${l.id}`];
  if (!second || l.categories.includes(second.category)) return l;
  return { ...l, categories: [...l.categories, second.category] };
}
