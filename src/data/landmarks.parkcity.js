// Park City, Utah (owner, 2026-12-01): the owner's 34 places for the
// Christmas-week visit, in the owner's order. `parkCityGroup` is the owner's
// own grouping (Ski, Main Street, Eating, Viewpoint, Museum, Winter); each
// place is filed under the app's matching category so the Map's filter bar
// works as in every other city: Ski -> Sports, Main Street and Museum ->
// Art & Culture, Eating -> Food, Viewpoint -> Parks & Nature, Winter ->
// Attractions.
//
// `ski: true` marks a ski area (a resort base, lift or ski campus). Utah
// Olympic Park is NOT one. `skiAccess` marks the restaurants you reach on
// skis: 'ski-in-ski-out' (walk or ski in) or 'lift-only' (ski or ride access
// only). `tags` carries 'ski' on every ski area and 'tubing' on Woodward.
//
// `seasonalClosure` { fromMonth, toMonth } (1-12, inclusive, wrapping the new
// year) marks a place closed for part of the year: Mapr never suggests it in
// those months (lib/closedPlace.js isClosedForSeason).
//
// Every fact cites the page that states it (`factSources`). No ratings,
// rankings, run counts, snow or opening promises: it is early season and
// they change daily. Coordinates are the owner's (geocoded 2026-12-01),
// checked against OpenStreetMap (Nominatim) the same day. Three that were
// far off use OpenStreetMap's point instead (Snow Park Lodge, Park City
// Museum, McPolin Farm), and Guardsman Pass is OpenStreetMap's pass summit
// (node 3087386549). See docs/open-work.md.
const SKIUTAH_PCM = 'https://www.skiutah.com/members/park-city-mountain';
const SUNSET_CANYONS = 'https://sunset.com/travel/travel-directory/canyons-village-at-park-city-mountain';
const CASAGO_TOWN_LIFT = 'https://casago.com/park-city/things-to-do/town-lift-plaza/';
const DV_GETTING_HERE = 'https://www.deervalley.com/plan-your-trip/getting-here';
const VISITUTAH_TUBING = 'https://www.visitutah.com/things-to-do/snow-tubing-sledding';
const VISITUTAH_ARTS = 'https://www.visitutah.com/articles/artistic-attractions-of-park-city';
const EGYPTIAN_WIKI = 'https://en.wikipedia.org/wiki/Egyptian_Theatre,_Park_City';
const HPCA_LIGHTS = 'https://historicparkcityutah.com/events/holiday-lights-celebration';
const NRHP_WASHINGTON = 'https://npgallery.nps.gov/AssetDetail/NRIS/78002699';
const NEYWO_PC = 'https://neywo.com/destinations/united-states/utah/park-city';
const VISITPC_MAIN_DINING = 'https://www.visitparkcity.com/blog/stories/post/restaurants-on-historic-main-street-in-park-city-utah/';
const MOVINGUTAH_DINING = 'https://www.movingutah.com/local/wasatch-back/park-city/restaurants/';
const HIGH_WEST_SALOON = 'https://highwest.com/pages/saloon';
const USRG_DEER_VALLEY = 'https://www.ultimateskiresortsguide.com/deer-valley-ski-guide.html';
const MONTAGE_DINING = 'https://uploads.montage.com/uploads/sites/3/2020/01/09133031/MDV_RestaurantRecommendations_2019e.pdf';
const PCM_LOOKOUT = 'https://www.parkcitymountain.com/explore-the-resort/during-your-stay/dining/lookout-cabin.aspx';
const SKYSYNC_PC = 'https://skysync.kuhela.ai/worth-it/park-city';
const BESTOFPC_FREE = 'https://bestofparkcity.com/ask/best-free-thing-to-do-in-park-city';
const JORDANELLE_PARK = 'https://stateparks.utah.gov/parks/jordanelle/';
const QUARTZ_DECEMBER = 'https://quartzmountain.org/article/things-to-do-in-park-city-utah-in-december';
const SWANER_USU = 'https://extension.usu.edu/swaner/index';
const PCSC_MUSEUMS = 'https://www.pcscarts.org/blog/museums-in-park-city-summit-county';
const THETRAVEL_PC = 'https://www.thetravel.com/things-to-do-in-park-city-complete-guide/';
const KIMBALL_ABOUT = 'https://kimballartcenter.org/about-us/';
const PCMAG_WINTER = 'https://www.parkcitymag.com/arts-and-culture/park-city-utah-winter-activities/';
const PC_ICE_ARENA = 'https://www.parkcity.gov/ice-arena';
const SNOWED_INN = 'https://www.snowedinnsleigh.com/';
const MOUNTAIN_PC_DINING = 'https://mountainparkcity.com/park-cityadventure-dining-steakhouse-seafood/';

// facts as [text, source url] pairs -> facts[] + factSources{}
const sourced = (pairs) => ({ facts: pairs.map(([f]) => f), factSources: Object.fromEntries(pairs) });

// The owner's grouping -> the app's category (see the note at the top).
const CATEGORY = {
  Ski: 'sports',
  'Main Street': 'history-culture',
  Eating: 'food',
  Viewpoint: 'parks-nature',
  Museum: 'history-culture',
  Winter: 'attractions',
};

const place = ({ group, ski = false, skiAccess = null, tags = [], ...rest }) => ({
  images: [],
  region: 'park-city',
  categories: [CATEGORY[group]],
  parkCityGroup: group,
  ski,
  ...(skiAccess ? { skiAccess } : {}),
  tags: ski ? ['ski', ...tags.filter((t) => t !== 'ski')] : tags,
  bookingUrl: null,
  ...rest,
  whatItIs: rest.summary,
});

const PLACES = [
  // Ski
  place({
    id: 'park-city-mountain-village',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City%2C_UT%2C_USA_-_panoramio_(10).jpg?width=1200',
    name: 'Park City Mountain Resort, Mountain Village',
    group: 'Ski',
    ski: true,
    address: '1345 Lowell Ave, Park City, UT',
    neighborhood: 'Mountain Village',
    lat: 40.6514,
    lng: -111.50596,
    checkInRadiusMeters: 250,
    summary: "Park City Mountain's base area in town.",
    ...sourced([
      ['Park City Mountain has 7,300 acres of terrain and two distinct base areas.', SKIUTAH_PCM],
      ['Its terrain parks include two halfpipes.', SKIUTAH_PCM],
    ]),
    free: false,
    typicalMinutes: 240,
  }),
  place({
    id: 'canyons-village-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Shepherd_of_the_Mountains_Lutheran_Church_-_Park_City%2C_Utah.jpg?width=1200',
    name: 'Canyons Village at Park City Mountain',
    group: 'Ski',
    ski: true,
    address: '4000 Canyons Resort Dr, Park City, UT',
    neighborhood: 'Canyons Village',
    lat: 40.68506,
    lng: -111.55649,
    checkInRadiusMeters: 250,
    summary: "Park City Mountain's second base area.",
    ...sourced([
      ['Canyons Village is one of two base areas at Park City Mountain.', SUNSET_CANYONS],
    ]),
    free: false,
    typicalMinutes: 240,
  }),
  place({
    id: 'town-lift-plaza',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City_Bridge.jpg?width=1200',
    name: 'Town Lift Plaza',
    group: 'Ski',
    ski: true,
    address: '825 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.647881,
    lng: -111.498592,
    summary: 'The lift up the mountain from Main Street.',
    ...sourced([
      ['Town Lift Plaza, at 825 Main Street, carries you up the mountain to ski.', CASAGO_TOWN_LIFT],
      ['The area is home to the Park City Main Street Historic District.', CASAGO_TOWN_LIFT],
    ]),
    free: false,
    typicalMinutes: 120,
  }),
  place({
    id: 'deer-valley-snow-park-lodge',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Benedictus_Carling_House2_NRHP_84002244_Summit_County%2C_UT.jpg?width=1200',
    name: 'Deer Valley Resort, Snow Park Lodge',
    group: 'Ski',
    ski: true,
    address: '2250 Deer Valley Dr S, Park City, UT',
    neighborhood: 'Deer Valley',
    // OpenStreetMap's Snow Park Lodge (way 224293845); the owner's point
    // was 1.7 km up the mountain.
    lat: 40.637292,
    lng: -111.478334,
    checkInRadiusMeters: 250,
    summary: "Deer Valley Resort's main base lodge.",
    ...sourced([
      ['Guests can park at Snow Park Lodge, at 2250 Deer Valley Drive South, for access to the resort.', DV_GETTING_HERE],
    ]),
    free: false,
    typicalMinutes: 240,
  }),
  place({
    id: 'deer-valley-east-village',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/New_Housing_Development_-_Construction_in_Heber_City_-_Utah_(52859240941).jpg?width=1200',
    name: 'Deer Valley East Village',
    group: 'Ski',
    ski: true,
    address: 'N Mayflower Mine Rd, Park City, UT (Jordanelle Express Gondola: 2312 W Deer Hollow Rd)',
    neighborhood: 'Deer Valley East',
    lat: 40.63612,
    lng: -111.45155,
    checkInRadiusMeters: 250,
    summary: "Deer Valley's new east entry, by the Jordanelle Express Gondola.",
    ...sourced([
      ['Deer Valley East Village, on N Mayflower Mine Road, is one of two places to park for the resort.', DV_GETTING_HERE],
      ['The Jordanelle Express Gondola is at 2312 W. Deer Hollow Road.', DV_GETTING_HERE],
    ]),
    free: false,
    typicalMinutes: 240,
  }),
  place({
    id: 'woodward-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Outlets_-_Shopping_Mall_-_Park_City_-_Utah_(52474584916).jpg?width=1200',
    name: 'Woodward Park City',
    group: 'Ski',
    ski: true,
    tags: ['tubing'],
    address: '3863 Kilby Rd, Park City, UT',
    neighborhood: 'Jeremy Ranch',
    lat: 40.75457,
    lng: -111.58539,
    checkInRadiusMeters: 200,
    summary: 'An action-sports campus with ski runs and a tubing park.',
    ...sourced([
      ["In winter, Woodward Park City's Tubing Park has seven lanes, each 1,200 feet long.", VISITUTAH_TUBING],
    ]),
    free: false,
    typicalMinutes: 180,
  }),

  // Main Street
  place({
    id: 'historic-main-street-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Dr._William_Bardsley_House.jpg?width=1200',
    name: 'Historic Main Street',
    group: 'Main Street',
    address: 'Main St, Park City, UT',
    neighborhood: 'Old Town',
    // A seven-block district: the pin sits mid-Main, the radius covers it.
    lat: 40.64475,
    lng: -111.49627,
    checkInRadiusMeters: 450,
    summary: "Park City's historic main street, from its silver-mining days.",
    ...sourced([
      ['Park City began as a silver mining town before it became a ski resort town.', VISITUTAH_ARTS],
      ['Historic Main Street is lined with places to sip and stroll.', VISITUTAH_ARTS],
    ]),
    free: true,
    typicalMinutes: 90,
  }),
  place({
    id: 'egyptian-theatre-park-city',
    images: ['https://commons.wikimedia.org/wiki/Special:FilePath/Egyptian_Theatre_(2024)-L1004366.jpg?width=1200'],
    name: 'Egyptian Theatre',
    group: 'Main Street',
    address: '328 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.642529,
    lng: -111.495024,
    summary: 'A 1926 Egyptian Revival theatre on Main Street.',
    ...sourced([
      ['The theatre opened on December 25, 1926.', EGYPTIAN_WIKI],
      ['It is a venue of the Sundance Film Festival.', EGYPTIAN_WIKI],
    ]),
    free: false,
    typicalMinutes: 120,
  }),
  place({
    id: 'miners-park-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Blue_Church_Lodge_-_Park_City%2C_Utah.jpg?width=1200',
    name: "Miner's Park",
    group: 'Main Street',
    address: '415 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.643341,
    lng: -111.495803,
    summary: 'A small plaza and stage on Main Street.',
    ...sourced([
      ["Main Street's Holiday Lights Celebration and Christmas tree lighting happen at Miner's Park.", HPCA_LIGHTS],
    ]),
    free: true,
    typicalMinutes: 20,
  }),
  place({
    id: 'washington-school-house',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City_-_James_Cavanaugh_House_-_20211219112702.jpg?width=1200',
    name: 'Washington School House',
    group: 'Main Street',
    address: '543 Park Ave, Park City, UT',
    neighborhood: 'Old Town',
    lat: 40.64458,
    lng: -111.49749,
    summary: 'An 1889 schoolhouse, now a boutique hotel.',
    ...sourced([
      ['The Washington School dates to 1889 and is on the National Register of Historic Places.', NRHP_WASHINGTON],
    ]),
    free: false,
    typicalMinutes: 15,
  }),
  place({
    id: 'bogan-boarding-house',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Main_Street%2C_Park_City_Utah%2C_United_States_-_panoramio_(15).jpg?width=1200',
    name: 'Bogan Boarding House',
    group: 'Main Street',
    address: '221 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.64121,
    lng: -111.4947,
    summary: 'A boarding house from the mining era.',
    ...sourced([
      ["The Bogan Boarding House is one of the few surviving boarding houses from Park City's mining era.", NEYWO_PC],
      ['Four boarding houses from that period still survive in the city.', NEYWO_PC],
    ]),
    free: true,
    typicalMinutes: 10,
  }),

  // Eating
  place({
    id: 'riverhorse-on-main',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/After_the_snow_Main_Street%2C_Park_City%2C_Utah_United_States_-_panoramio_(2).jpg?width=1200',
    name: 'Riverhorse on Main',
    group: 'Eating',
    address: '540 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.64474,
    lng: -111.4962,
    summary: 'A dressed-up dinner spot on Main Street.',
    ...sourced([
      ['The menu has Prime steaks, scallops, lobster tail and a macadamia nut-crusted halibut.', VISITPC_MAIN_DINING],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'handle-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/After_the_snow_Main_Street%2C_Park_City%2C_Utah_United_States_-_panoramio_(5).jpg?width=1200',
    name: 'Handle',
    group: 'Eating',
    address: '136 Heber Ave, Park City, UT',
    neighborhood: 'Old Town',
    lat: 40.64598,
    lng: -111.49652,
    summary: 'Seasonal American cooking, one block off Main Street.',
    ...sourced([
      ['Michelin named Handle Recommended in August 2026.', MOVINGUTAH_DINING],
      ['The kitchen cooks seasonal American food from local and regional ingredients.', MOVINGUTAH_DINING],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'firewood-on-main',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Main_Street%2C_Park_City_Utah%2C_United_States_-_panoramio_(18).jpg?width=1200',
    name: 'Firewood on Main',
    group: 'Eating',
    address: '306 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.64218,
    lng: -111.49465,
    summary: 'Every dish cooked over a wood fire.',
    ...sourced([
      ['Every dish at Firewood is cooked over a wood fire.', MOVINGUTAH_DINING],
      ['The menu changes nightly with seasonal local ingredients.', MOVINGUTAH_DINING],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'the-eating-establishment',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Main_Street%2C_Park_City_Utah%2C_United_States_-_panoramio_(1).jpg?width=1200',
    name: 'The Eating Establishment',
    group: 'Eating',
    address: '317 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.64222,
    lng: -111.49526,
    summary: 'A Main Street breakfast place since 1972.',
    ...sourced([
      ['The Eating Establishment on Main Street has served breakfast since 1972.', MOVINGUTAH_DINING],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'red-banjo-pizza',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Main_Street%2C_Park_City_Utah%2C_United_States_-_panoramio_(8).jpg?width=1200',
    name: 'Red Banjo Pizza',
    group: 'Eating',
    address: '322 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.64238,
    lng: -111.49488,
    summary: 'A Main Street pizza place, open since 1962.',
    ...sourced([
      ['Red Banjo was established in 1962.', VISITPC_MAIN_DINING],
      ['It serves pizza, sandwiches, salads and pasta.', VISITPC_MAIN_DINING],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'high-west-saloon',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Ephraim_D._and_William_D._Sutton_House.jpg?width=1200',
    name: 'High West Distillery & Saloon',
    group: 'Eating',
    skiAccess: 'ski-in-ski-out',
    address: '703 Park Ave, Park City, UT',
    neighborhood: 'Old Town',
    lat: 40.646661,
    lng: -111.498524,
    summary: 'A ski-in distillery saloon in Old Town.',
    ...sourced([
      ['High West Saloon is a 21+ whiskey saloon serving house-distilled whiskeys and mountain food.', HIGH_WEST_SALOON],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'glitretind-stein-eriksen',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/BibopTED.jpg?width=1200',
    name: 'Glitretind Restaurant, Stein Eriksen Lodge',
    group: 'Eating',
    skiAccess: 'ski-in-ski-out',
    address: '7700 Stein Way, Park City, UT',
    neighborhood: 'Deer Valley',
    lat: 40.62239,
    lng: -111.49147,
    summary: "Stein Eriksen Lodge's mid-mountain dining room.",
    ...sourced([
      ["Glitretind is Stein Eriksen Lodge's main dining room, with valley views.", USRG_DEER_VALLEY],
    ]),
    free: false,
    typicalMinutes: 120,
  }),
  place({
    id: 'royal-street-cafe',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Silver_Lake_Village_and_Goldener_Hirsch_-_Park_City_-_Utah_(52706903728).jpg?width=1200',
    name: 'Royal Street Café, Silver Lake Lodge',
    group: 'Eating',
    skiAccess: 'ski-in-ski-out',
    address: '7600 Royal St, Park City, UT',
    neighborhood: 'Deer Valley',
    lat: 40.62306,
    lng: -111.48858,
    summary: 'Mid-mountain deck lunch at Silver Lake Lodge.',
    ...sourced([
      ['Royal Street Café, at Silver Lake Lodge, serves lunch, après ski and dinner with deck dining.', MONTAGE_DINING],
      ["Its menu includes Deer Valley's Turkey Chili.", MONTAGE_DINING],
    ]),
    free: false,
    typicalMinutes: 75,
  }),
  place({
    id: 'lookout-cabin-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City_Community_Church.jpg?width=1200',
    name: 'Lookout Cabin',
    group: 'Eating',
    skiAccess: 'lift-only',
    address: 'Mid-station of the Orange Bubble Express, Park City Mountain',
    neighborhood: 'Park City Mountain',
    lat: 40.683255,
    lng: -111.575235,
    summary: 'A full-service restaurant on the mountain, reached by lift.',
    ...sourced([
      ['Lookout Cabin is at the mid-station of the Orange Bubble Express.', PCM_LOOKOUT],
      ['It is a full-service restaurant, and lift access is required.', PCM_LOOKOUT],
    ]),
    free: false,
    typicalMinutes: 75,
  }),

  // Viewpoint
  place({
    id: 'guardsman-pass-overlook',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Bloods_Lake%2C_Clayton_Peak_hike_(24_July_2024)_23.jpg?width=1200',
    name: 'Guardsman Pass Overlook',
    group: 'Viewpoint',
    address: 'SR-190 / SR-224, Guardsman Pass',
    neighborhood: 'Wasatch Crest',
    // OpenStreetMap's Guardsman Pass summit (mountain_pass, node 3087386549).
    lat: 40.606735,
    lng: -111.554929,
    summary: 'A high mountain pass on the Wasatch Crest, closed in winter.',
    ...sourced([
      ['The pass stands at 9,717 feet on the Wasatch Crest.', SKYSYNC_PC],
      ['The Utah Department of Transportation closes Guardsman Pass for winter, from November until late May.', SKYSYNC_PC],
    ]),
    // Closed November through May: never a Christmas-week suggestion.
    seasonalClosure: { fromMonth: 11, toMonth: 5, source: SKYSYNC_PC },
    free: true,
    typicalMinutes: 30,
  }),
  place({
    id: 'mcpolin-farm',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Quarry_Mountain_in_Park_City%2C_Utah.jpg?width=1200',
    name: 'McPolin Farm',
    group: 'Viewpoint',
    address: '3000 UT-224, Park City, UT',
    neighborhood: 'SR-224 corridor',
    // OpenStreetMap's McPolin Barn (way 707072442); the owner's point was
    // 610 m east of it.
    lat: 40.677228,
    lng: -111.527224,
    checkInRadiusMeters: 250,
    summary: 'A historic white barn and farmstead on the drive into town.',
    ...sourced([
      ['The McPolin Farm Nature Trail is at 3000 UT-224.', BESTOFPC_FREE],
    ]),
    free: true,
    typicalMinutes: 30,
  }),
  place({
    id: 'jordanelle-state-park-hailstone',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Jordanelle_Reservoir%2C_Utah.jpg?width=1200',
    name: 'Jordanelle State Park, Hailstone',
    group: 'Viewpoint',
    address: 'SR 319, 515 UT-319',
    neighborhood: 'Jordanelle Reservoir',
    lat: 40.619964,
    lng: -111.409709,
    checkInRadiusMeters: 400,
    summary: 'A reservoir park with mountain views.',
    ...sourced([
      ['Jordanelle State Park sits on the shores of Jordanelle Reservoir, above the Heber Valley.', JORDANELLE_PARK],
      ['Hailstone is one of its three recreation areas, with Rock Cliff and Ross Creek.', JORDANELLE_PARK],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'round-valley-quinns-junction',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Walker_House_Park_City_Utah.jpeg?width=1200',
    name: "Round Valley, Quinn's Junction Trailhead",
    group: 'Viewpoint',
    address: 'Gillmor Way, Park City, UT',
    neighborhood: "Quinn's Junction",
    lat: 40.67942,
    lng: -111.47004,
    checkInRadiusMeters: 300,
    summary: 'Open trails for snowshoeing and cross-country skiing in winter.',
    ...sourced([
      ['Round Valley is a place for snowshoeing or cross-country skiing in December.', QUARTZ_DECEMBER],
    ]),
    free: true,
    typicalMinutes: 90,
  }),
  place({
    id: 'swaner-preserve-ecocenter',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Basin_Recreation_Fieldhouse.jpg?width=1200',
    name: 'Swaner Preserve & EcoCenter',
    group: 'Viewpoint',
    address: '1258 Center Dr, Park City, UT',
    neighborhood: 'Kimball Junction',
    lat: 40.721755,
    lng: -111.537981,
    checkInRadiusMeters: 250,
    summary: 'A wetland nature preserve and education center.',
    ...sourced([
      ['The Swaner Preserve & EcoCenter is a 1,200-acre nature preserve and educational center.', SWANER_USU],
      ['The EcoCenter closes December 24 to January 1.', SWANER_USU],
    ]),
    free: false,
    typicalMinutes: 60,
  }),

  // Museum
  place({
    id: 'park-city-museum',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/After_the_snow_Main_Street%2C_Park_City%2C_Utah_United_States_-_panoramio.jpg?width=1200',
    name: 'Park City Museum',
    group: 'Museum',
    address: '528 Main St, Park City, UT',
    neighborhood: 'Main Street',
    // OpenStreetMap's Park City Museum (way 227960352); the owner's point
    // was 170 m south, by Miner's Park.
    lat: 40.644602,
    lng: -111.49607,
    summary: 'Silver-mining to ski-town history on Main Street.',
    ...sourced([
      ['In February 2026, the Park City Museum became a Smithsonian Affiliate.', PCSC_MUSEUMS],
      ["Its interactive exhibits explore the region's mining past and the Skier Subway.", PCSC_MUSEUMS],
    ]),
    free: false,
    typicalMinutes: 75,
  }),
  place({
    id: 'utah-olympic-park',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City_Olympic_Center_Pool.jpg?width=1200',
    name: 'Utah Olympic Park',
    group: 'Museum',
    address: '3419 Olympic Pkwy, Park City, UT',
    neighborhood: 'Olympic Park',
    lat: 40.71272,
    lng: -111.5613,
    checkInRadiusMeters: 300,
    summary: 'A 2002 Olympic Winter Games venue with museums and a bobsled track.',
    ...sourced([
      ['Utah Olympic Park was a venue of the 2002 Olympic Winter Games.', THETRAVEL_PC],
      ['Visitors can ride the bobsled track, see freestyle shows, visit the museums and ride the zip line.', THETRAVEL_PC],
    ]),
    free: false,
    typicalMinutes: 120,
  }),
  place({
    id: 'alf-engen-ski-museum',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Utah_Olympic_Park_(39134317800).jpg?width=1200',
    name: 'Alf Engen Ski Museum',
    group: 'Museum',
    address: '3419 Olympic Pkwy, Park City, UT',
    neighborhood: 'Olympic Park',
    // Same point as Utah Olympic Park: the museum is inside the same complex.
    lat: 40.71272,
    lng: -111.5613,
    checkInRadiusMeters: 300,
    summary: 'Ski history of the Intermountain region, at Utah Olympic Park.',
    ...sourced([
      ['The Alf Engen Ski Museum covers the history of skiing in the Intermountain Region.', PCSC_MUSEUMS],
      ['It sits at the Olympic Park in Park City.', PCSC_MUSEUMS],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'kimball-art-center',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Glenwood_Cemetery_Park_City_Utah.jpeg?width=1200',
    name: 'Kimball Art Center',
    group: 'Museum',
    address: '1251 Kearns Blvd, Park City, UT',
    neighborhood: 'Kearns Blvd',
    lat: 40.660523,
    lng: -111.504051,
    summary: 'A community art center with free exhibitions.',
    ...sourced([
      ['Bill Kimball founded the Kimball Art Center in 1976.', KIMBALL_ABOUT],
      ['Its exhibitions and programs are free, funded by donations.', KIMBALL_ABOUT],
    ]),
    free: true,
    typicalMinutes: 45,
  }),

  // Winter
  place({
    id: 'resort-center-ice-rink',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City%2C_UT%2C_USA_-_panoramio_(18).jpg?width=1200',
    name: 'Resort Center Ice Skating Rink',
    group: 'Winter',
    address: '1415 Lowell Ave, Park City, UT',
    neighborhood: 'Mountain Village',
    lat: 40.65236,
    lng: -111.50741,
    summary: 'An outdoor ice rink at the Park City Mountain base.',
    ...sourced([
      ["The Resort Center Ice Rink is an outdoor rink in the middle of Park City Mountain's base area.", PCMAG_WINTER],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'park-city-ice-arena',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/The_Shop%2C_Park_City%2C_Utah_2.jpg?width=1200',
    name: 'Park City Ice Arena',
    group: 'Winter',
    address: '600 Gillmor Way, Park City, UT',
    neighborhood: "Quinn's Junction",
    lat: 40.682299,
    lng: -111.470698,
    summary: 'An indoor Olympic-size ice sheet with public skating.',
    ...sourced([
      ['The Park City Ice Arena is an indoor, year-round facility with an Olympic-size ice sheet.', PC_ICE_ARENA],
      ['It offers open skate sessions, lessons and group skating.', PC_ICE_ARENA],
    ]),
    free: false,
    typicalMinutes: 75,
  }),
  place({
    id: 'snowed-inn-sleigh-company',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City%2C_UT%2C_USA_-_panoramio_(11).jpg?width=1200',
    name: 'Snowed Inn Sleigh Company',
    group: 'Winter',
    address: '1310 Lowell Ave, Park City, UT',
    neighborhood: 'Mountain Village',
    lat: 40.65165,
    lng: -111.50616,
    summary: 'A horse-drawn sleigh ride up to a lodge dinner.',
    ...sourced([
      ['Horse-drawn sleighs carry guests up the slopes of Park City Mountain to the lodge for western-style dining with live music.', SNOWED_INN],
      ['Sleigh rides, with or without dinner, run nightly in the winter months.', SNOWED_INN],
    ]),
    free: false,
    typicalMinutes: 180,
  }),
  place({
    id: 'viking-yurt',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Marriott_Mountainside%2C_Resort%2C_Park_City%2C_Utah%2C_United_States_-_panoramio.jpg?width=1200',
    name: 'The Viking Yurt',
    group: 'Winter',
    address: '1345 Lowell Ave, Park City, UT',
    neighborhood: 'Park City Mountain',
    // The resort-base meeting point; the yurt itself is up the mountain.
    lat: 40.65191,
    lng: -111.50684,
    checkInRadiusMeters: 200,
    summary: 'Nordic fine dining in a yurt on the mountain.',
    ...sourced([
      ['The Viking Yurt is a Nordic winter mountain fine dining experience.', MOUNTAIN_PC_DINING],
      ['Guests ride up the mountain by sleigh for a six-course dinner.', MOVINGUTAH_DINING],
    ]),
    free: false,
    typicalMinutes: 240,
  }),
  place({
    id: 'fireside-dining-empire-canyon',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Montage_Deer_Valley_-_Ski-In_Resort_-_Park_City_-_Utah_(52769823757).jpg?width=1200',
    name: 'Fireside Dining, Empire Canyon Lodge',
    group: 'Winter',
    address: '9200 Marsac Ave, Park City, UT',
    neighborhood: 'Deer Valley',
    lat: 40.6152,
    lng: -111.50994,
    summary: 'A winter Alpine dinner with raclette at Deer Valley.',
    ...sourced([
      ['Fireside Dining serves an alpine-style four-course dinner from the stone fireplaces of Empire Canyon Lodge.', MOVINGUTAH_DINING],
      ['It runs in winter, by reservation, and horse-drawn sleigh rides are booked by phone.', MOVINGUTAH_DINING],
    ]),
    free: false,
    typicalMinutes: 150,
  }),
];

export const PARK_CITY_LANDMARKS = PLACES;
