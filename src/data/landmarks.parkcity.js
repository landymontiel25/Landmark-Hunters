// Park City, Utah (owner, 2026-12-01): the owner's 34 places for the
// Christmas-week visit, in the owner's order, plus 30 restaurants (64 in all). `parkCityGroup` is the owner's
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
//
// 30 restaurants added 2026-12-08 bring Park City to 64 places, all in the
// Eating group, after the owner's 9. Their coordinates come from
// OpenStreetMap (Nominatim, 2026-12-08): the OSM restaurant found by name at
// its address (each place notes the node or way). Five that OSM doesn't map
// (Sterling Steak & Lounge, Kuchu Shabu, Matilda, Freshies Lobster Co.,
// Cortona) use OSM's point for their street address, or for the building
// at it (Kuchu Shabu, Cortona). Matilda shares Five5eeds' point (same
// building, OSM maps no separate one), so the map fans the two pins apart
// on screen (src/lib/fanOutPins.js). From Google only the place ID is
// stored, in ratingSourceIds.json, so the Google rating and photo load live; no Google coordinate, rating or review count is stored here
// (Google's terms allow storing only the place ID). Facts naming a "Best of"
// award were left out.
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
// The 30 added restaurants (2026-12-08).
const NOSHPC_ABOUT = 'https://www.noshpc.com/about';
const NOSHPC_HOME = 'https://www.noshpc.com/';
const PARKRECORD_NOSH = 'https://www.parkrecord.com/2020/03/15/nosh-brings-matzo-ball-soup-shawarma-and-fawaffel-to-park-city-cuisine/';
const BIGDIPPERSANDWICHES_HOME = 'https://bigdippersandwiches.com/';
const BIGDIPPERSANDWICHES_OUR_STORY = 'https://bigdippersandwiches.com/our-story/';
const THEBRIDGECAFEANDGRILL_HOME = 'https://www.thebridgecafeandgrill.com/';
const PARKRECORD_BRIDGE_CAFE = 'https://www.parkrecord.com/2017/12/22/the-bridge-cafe-runs-on-real-word-know-how/';
const FIVE5EEDS_HOME = 'https://www.five5eeds.com/';
const PCCHAMBER_FIVE5EEDS = 'https://www.parkcitychamber.com/blog/stories/post/our-town-five5eeds-matilda-tillys-charcoal-chicken/';
const FEMALEFOODIE_PC = 'https://www.femalefoodie.com/restaurant-reviews/park-city-restaurants/';
const RUTHSCHRIS_PARK_CITY = 'https://www.ruthschris.com/locations/ut/park-city/park-city/9338';
const RUTHSCHRIS_OUR_STORY = 'https://www.ruthschris.com/our-story';
const PCSTYLE_STERLING = 'https://park-citystyle.com/father-son-duo-mix-music-family-and-food-at-sterling-steak-lounge/';
const TWISTEDFERN_HOME = 'https://www.twistedfern.com/';
const TWISTEDFERN_ABOUT = 'https://www.twistedfern.com/about';
const KUCHUSHABU_HOME = 'https://www.kuchushabu.com/';
const PARKCITYMAG_KUCHU_SHABU = 'https://www.parkcitymag.com/restaurants/kuchu-shabu/';
const UTAHSTORIES_KUCHU_SHABU = 'https://utahstories.com/2025/01/kuchu-shabu-sugar-houses-new-hot-spot-for-authentic-japanese-shabu-shabu/';
const BAANTHAIPC_HOME = 'https://baanthaipc.com/';
const MOUNTAIN_PC_BAAN_THAI = 'https://mountainparkcity.com/new-thai-restaurant-on-main-street-baan-thai-cuisine-bar/';
const SAMMYSBISTRO_OUR_STORY = 'https://www.sammysbistro.com/our-story';
const VESSELKITCHEN_ABOUT = 'https://www.vesselkitchen.com/about';
const TOWNLIFT_VESSEL = 'https://townlift.com/2025/09/park-citys-vessel-kitchen-opens-9th-restaurant-in-utah-in-its-9th-year-in-business/';
const HEARTH_HILL_OUR_STORY = 'https://hearth-hill.com/our-story/';
const PARKRECORD_CULINARY_2026 = 'https://www.parkrecord.com/2026/11/23/park-city-culinary-scene-takes-center-stage/';
const HIGHWEST_COTTAGE = 'https://highwest.com/pages/cottage';
const YUKIYAMASUSHI_HOME = 'https://www.yukiyamasushi.com/';
const YUKIYAMASUSHI_ABOUT = 'https://www.yukiyamasushi.com/about';
const KANEO_ABOUT = 'https://kaneoonmain.com/park-city-park-city-kaneo-about';
const VISITPC_KANEO = 'https://www.visitparkcity.com/listing/kaneo/26461/';
const FLETCHERSPC_ABOUT = 'https://fletcherspc.com/about.php';
const PCSC_BOBEREK = 'https://www.pcscarts.org/insider-scott-boberek';
const FLETCHERSPC_HOME = 'https://fletcherspc.com/';
const SALTBOXPC_HOME = 'https://www.saltboxpc.com/';
const MATILDAPARKCITY_HOME = 'https://matildaparkcity.com/';
const COURCHEVELBISTRO_HOME = 'https://www.courchevelbistro.com/';
const BILLYBLANCOS_HOME = 'https://billyblancos.com/';
const DAVANZAS_HOME = 'https://www.davanzas.com/';
const FUEGOPIZZERIA_HOME = 'https://fuegopizzeria.com/';
const BUTCHERSCHOPHOUSE_HOME = 'https://www.butcherschophouse.com/';
const PARKRECORD_BUTCHERS = 'https://www.parkrecord.com/2018/03/23/butchers-chop-house-good-people-good-food-good-times/';
const FRESHIESLOBSTERCO_ABOUT = 'https://freshieslobsterco.com/pages/about';
const FRESHIESLOBSTERCO_HOME = 'https://freshieslobsterco.com/';
const GRAPPARESTAURANT_HOME = 'https://grapparestaurant.com/';
const BARTOLOS_HOME = 'https://bartolos.com/';
const SLMAG_BARTOLOS = 'https://www.saltlakemagazine.com/bartolos-station-park/';
const PURPLESAGEPARKCITY_HOME = 'https://purplesageparkcity.com/';
const HPCA_PURPLE_SAGE = 'https://historicparkcityutah.com/directory/purple-sage';
const CASAGO_CORTONA = 'https://casago.com/park-city/restaurants/cortona/';
const CORTONAPARKCITY_HOME = 'https://cortonaparkcity.com/';
const AUBERGE_HIRSCH_DINE = 'https://auberge.com/goldener-hirsch/dine/';
const AUBERGE_THE_HIRSCH = 'https://auberge.com/goldener-hirsch/dine/the-hirsch/';
const TUPELO_OUR_STORY = 'https://www.tupeloparkcity.com/our-story';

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
  // Eating: 30 restaurants added 2026-12-08 (see the note at the top).
  place({
    id: 'nosh-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City_Ski_Resort_(6856251934).jpg?width=1200',
    name: 'Nosh',
    group: 'Eating',
    address: '1890 Bonanza Dr #112, Park City, UT',
    neighborhood: 'Bonanza Park',
    // OpenStreetMap's Nosh (node 12136165934).
    lat: 40.66126,
    lng: -111.49983,
    summary: 'A Mediterranean and Middle Eastern counter-service restaurant in Bonanza Park.',
    ...sourced([
      ['Nosh was founded by husband and wife Jason and Katie Greenberg, both originally from New York.', NOSHPC_ABOUT],
      ['Nosh serves food inspired by the Mediterranean and Middle East, making its hummus, falafel, sauces, pickles and desserts in-house.', NOSHPC_HOME],
      ['Nosh is a fast-casual spot where guests order at the counter and a server brings the food to the table.', NOSHPC_ABOUT],
      ['Before opening Nosh, chef Jason Greenberg cooked at New York restaurants including Nobu, Eleven Madison Park and Mile End Delicatessen.', PARKRECORD_NOSH],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'big-dipper-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Main_Street%2C_Park_City_Utah%2C_United_States_-_panoramio_(15).jpg?width=1200',
    name: 'Big Dipper',
    group: 'Eating',
    address: '227 Main St, Park City, UT',
    neighborhood: 'Main Street',
    // OpenStreetMap's Big Dipper (node 4065798791).
    lat: 40.64135,
    lng: -111.49467,
    summary: 'A French dip sandwich shop on Main Street.',
    ...sourced([
      ['Big Dipper serves modern, world-inspired French dip sandwiches along with salads and soups.', BIGDIPPERSANDWICHES_HOME],
      ['Big Dipper sits on the Star Hotel property on Main Street, which began as a small cottage in 1889.', BIGDIPPERSANDWICHES_OUR_STORY],
      ["Big Dipper's building gained its Spanish Revival style when the Allende family added the Star Hotel to the front of the original cottage.", BIGDIPPERSANDWICHES_OUR_STORY],
      ["Big Dipper's building, the Star Hotel, was acquired by Aaron Hofmann in 2018 and rebuilt using original elements, including its 1920s facade and rock work.", BIGDIPPERSANDWICHES_OUR_STORY],
      ['Big Dipper also has a location in Salt Lake City.', BIGDIPPERSANDWICHES_OUR_STORY],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'the-bridge-cafe-and-grill',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City_Bridge.jpg?width=1200',
    name: 'The Bridge Cafe & Grill',
    group: 'Eating',
    address: 'upper deck, 825 Main St, Park City, UT',
    neighborhood: 'Main Street',
    // OpenStreetMap's The Bridge Cafe and Grill (node 2366154287).
    lat: 40.64764,
    lng: -111.49877,
    summary: 'A Brazilian-American breakfast and brunch cafe at the Town Lift.',
    ...sourced([
      ['The Bridge Cafe & Grill serves American food with a Brazilian flair.', THEBRIDGECAFEANDGRILL_HOME],
      ['The Bridge Cafe & Grill sits at the bottom of the Town Lift on Main Street, with ski-in, ski-out access to its front door in winter.', THEBRIDGECAFEANDGRILL_HOME],
      ['The Bridge Cafe & Grill was opened in 2008 by Emerson Oliveira, who grew up in Brazil, and is named for the ski bridge beside it at the Town Lift.', PARKRECORD_BRIDGE_CAFE],
      ["The Bridge Cafe & Grill has a full bar that serves the caipirinha, Brazil's national cocktail, along with local Utah beers.", THEBRIDGECAFEANDGRILL_HOME],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'five5eeds',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City%2C_UT%2C_USA_-_panoramio_(10).jpg?width=1200',
    name: 'Five5eeds',
    group: 'Eating',
    address: '1600 Snow Creek Dr EF, Park City, UT',
    neighborhood: 'Snow Creek',
    // OpenStreetMap's Five5eed (node 2417990134).
    lat: 40.66253,
    lng: -111.50976,
    summary: 'An Australian-style breakfast and brunch cafe on Snow Creek Drive.',
    ...sourced([
      ['Five5eeds is a cafe on Snow Creek Drive whose menu uses local, seasonal produce with a nod to the Australian food culture its team comes from.', FIVE5EEDS_HOME],
      ['Five5eeds was founded by Andrew and Tiffiny Percy and later bought by its former general manager, Ian Pope.', PCCHAMBER_FIVE5EEDS],
      ["Five5eeds owner Ian Pope also owns Matilda, located next door, and Tilly's Charcoal Chicken.", PCCHAMBER_FIVE5EEDS],
      ['Five5eeds makes its baked goods in house.', FEMALEFOODIE_PC],
      ['Five5eeds serves a hotcake topped with mixed berries, lemon-infused mascarpone, nuts and seeds.', FEMALEFOODIE_PC],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'ruths-chris-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City%2C_UT%2C_USA_-_panoramio_(18).jpg?width=1200',
    name: "Ruth's Chris Steak House",
    group: 'Eating',
    address: '2001 Park Ave, Park City, UT',
    neighborhood: 'Park Ave',
    // OpenStreetMap's Ruth's Chris Steak House (node 4468626616).
    lat: 40.66217,
    lng: -111.51364,
    summary: 'A steakhouse in the Hotel Park City on Park Avenue.',
    ...sourced([
      ["Ruth's Chris Steak House in Park City is located in the lobby of the Hotel Park City at 2001 Park Avenue.", RUTHSCHRIS_PARK_CITY],
      ["Ruth's Chris Steak House in Park City is within walking distance of Park City Mountain Resort and the Park City Public Golf Course.", RUTHSCHRIS_PARK_CITY],
      ["Ruth's Chris Steak House traces back to 1965, when Ruth Fertel bought the 60-seat Chris Steak House in New Orleans.", RUTHSCHRIS_OUR_STORY],
      ["Ruth's Chris Steak House got its name in 1976, when a fire forced a move and Ruth Fertel added her own name to the sign.", RUTHSCHRIS_OUR_STORY],
      ["Ruth's Chris founder Ruth Fertel began serving steak on a 500-degree plate with a pat of butter to keep it hot to the last bite.", RUTHSCHRIS_OUR_STORY],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'sterling-steak-and-lounge',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Basin_Recreation_Fieldhouse.jpg?width=1200',
    name: 'Sterling Steak & Lounge',
    group: 'Eating',
    address: '1242 Center Dr ste. 100, Park City, UT',
    neighborhood: 'Kimball Junction',
    // OpenStreetMap's point for 1242 Center Drive (the building); OSM has no
    // Sterling Steak & Lounge (way 1103935095).
    lat: 40.7213,
    lng: -111.53857,
    summary: 'A steakhouse and music lounge in Kimball Junction.',
    ...sourced([
      ['Sterling Steak & Lounge is a Kimball Junction steakhouse run by father and son Lance and Jackson Sterling.', PCSTYLE_STERLING],
      ['Sterling Steak & Lounge pairs steakhouse dining with live music, including a house band that plays mostly 1970s and 1980s rock.', PCSTYLE_STERLING],
      ['Sterling Steak & Lounge co-owner Lance Sterling helped expand House of Blues and later ran music venues with food service in California.', PCSTYLE_STERLING],
      ['Sterling Steak & Lounge seats up to 150 people in its dining area and 80 to 100 in its lounge.', PCSTYLE_STERLING],
      ['Sterling Steak & Lounge offers a la carte steaks along with game such as bison, prime rib and a seafood menu.', PCSTYLE_STERLING],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'twisted-fern',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City%2C_UT%2C_USA_-_panoramio_(18).jpg?width=1200',
    name: 'Twisted Fern',
    group: 'Eating',
    address: '1300 Snow Creek Dr Ste RS, Park City, UT',
    neighborhood: 'Snow Creek',
    // OpenStreetMap's Twisted Fern (node 9898647645).
    lat: 40.66203,
    lng: -111.50766,
    summary: 'A New American restaurant on Snow Creek Drive.',
    ...sourced([
      ['Twisted Fern serves New American cuisine and is led by Chef and Owner Adam Ross.', TWISTEDFERN_HOME],
      ['Twisted Fern focuses on serving minimally processed real food.', TWISTEDFERN_ABOUT],
      ['Twisted Fern chef Adam Ross studied culinary arts at Johnson and Wales in Denver before moving to Park City.', TWISTEDFERN_ABOUT],
      ['Before Twisted Fern, Adam Ross spent 10 years as head chef at Bistro 412 on Main Street.', TWISTEDFERN_ABOUT],
      ['Twisted Fern sits beside The Market grocery store on Snow Creek Drive, away from Main Street.', FEMALEFOODIE_PC],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'kuchu-shabu-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Shepherd_of_the_Mountains_Lutheran_Church_-_Park_City%2C_Utah.jpg?width=1200',
    name: 'Kuchu Shabu',
    group: 'Eating',
    address: '3720 N Sundial Ct Ste B, Park City, UT',
    neighborhood: 'Canyons Village',
    // OpenStreetMap's point for 3720 Sundial Court (Sundial Lodge, the
    // building); OSM has no Kuchu Shabu (way 258169858).
    lat: 40.68475,
    lng: -111.55731,
    summary: 'A Japanese shabu-shabu hot pot restaurant in Canyons Village.',
    ...sourced([
      ['Kuchu Shabu is located at Canyons Village in Park City.', KUCHUSHABU_HOME],
      ['Kuchu Shabu has a sister location in the Sugar House neighborhood of Salt Lake City.', KUCHUSHABU_HOME],
      ['Kuchu Shabu serves Japanese hot pot, ramen, pho and poke bowls.', PARKCITYMAG_KUCHU_SHABU],
      ['At Kuchu Shabu, guests can cook their own meal with traditional shabu shabu, a name meaning "swish swish" in Japanese.', PARKCITYMAG_KUCHU_SHABU],
      ['Kuchu Shabu is owned by Austin Ornowski.', UTAHSTORIES_KUCHU_SHABU],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'baan-thai-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Main_Street%2C_Park_City_Utah%2C_United_States_-_panoramio_(18).jpg?width=1200',
    name: 'Baan Thai Cuisine & Bar',
    group: 'Eating',
    address: '710 Main St Ste 3-103, Park City, UT',
    neighborhood: 'Main Street',
    // OpenStreetMap's Baan Thai Cuisine (node 9886217061).
    lat: 40.64739,
    lng: -111.49739,
    summary: 'A Thai restaurant at the lower end of Main Street.',
    ...sourced([
      ['Baan Thai Cuisine & Bar serves traditional Thai cuisine on Main Street in Park City.', BAANTHAIPC_HOME],
      ['Baan Thai Cuisine & Bar is located next to the Marriott Summit Watch, near both Main Street and Deer Valley Drive.', MOUNTAIN_PC_BAAN_THAI],
      ['Baan Thai has a second location at the Traverse Mountain Outlets in Lehi.', BAANTHAIPC_HOME],
      ['Baan Thai Cuisine & Bar has a full bar with a cocktail menu.', MOUNTAIN_PC_BAAN_THAI],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'sammys-bistro',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City_Ski_Resort_(6856251934).jpg?width=1200',
    name: "Sammy's Bistro",
    group: 'Eating',
    address: '1890 Bonanza Dr #100, Park City, UT',
    neighborhood: 'Bonanza Park',
    // OpenStreetMap's Sammy's Bistro (node 6186751341).
    lat: 40.66126,
    lng: -111.50073,
    summary: 'An American bistro in Bonanza Park.',
    ...sourced([
      ["Sammy's Bistro was opened in January 2011 at 1890 Bonanza Drive by Sam Harris, who has lived in Park City since he was four.", SAMMYSBISTRO_OUR_STORY],
      ["Sammy's Bistro began as a booth at the Park Silly Sunday Market.", SAMMYSBISTRO_OUR_STORY],
      ["Sammy's Bistro was featured twice on the TV show Diners, Drive-Ins and Dives.", SAMMYSBISTRO_OUR_STORY],
      ["Sammy's Bistro has a sister location, Sammy's Express, in Kimball Junction.", SAMMYSBISTRO_OUR_STORY],
      ["Sammy's Bistro serves Texas BBQ Shrimp, a dish Sam Harris brought over from Mileti's, a closed restaurant where he once worked.", SAMMYSBISTRO_OUR_STORY],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'vessel-kitchen-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Kimball_Junction%2C_United_States_(Unsplash).jpg?width=1200',
    name: 'Vessel Kitchen',
    group: 'Eating',
    address: '1784 Uinta Way E1, Park City, UT',
    neighborhood: 'Kimball Junction',
    // OpenStreetMap's Vessel Kitchen (node 4296789375).
    lat: 40.72427,
    lng: -111.54209,
    summary: 'A fast-casual kitchen in Kimball Junction.',
    ...sourced([
      ['Vessel Kitchen was founded in Park City in 2016.', VESSELKITCHEN_ABOUT],
      ["Vessel Kitchen was founded by Nick Gradinger, Brian Reeder and Roe'e Levy.", TOWNLIFT_VESSEL],
      ['Vessel Kitchen opened its Kimball Junction location in the summer of 2016 and opened its ninth Utah location, in Orem, in 2025.', TOWNLIFT_VESSEL],
      ['Vessel Kitchen is a fast casual restaurant that cooks its menu from scratch and sources local ingredients each season when possible.', VESSELKITCHEN_ABOUT],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'hearth-and-hill-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Kimball_Junction%2C_United_States_(Unsplash).jpg?width=1200',
    name: 'Hearth and Hill',
    group: 'Eating',
    address: '1153 Center Dr, Park City, UT',
    neighborhood: 'Kimball Junction',
    // OpenStreetMap's Hearth and Hill (node 10101985499).
    lat: 40.72045,
    lng: -111.53918,
    summary: 'A New American restaurant in Kimball Junction.',
    ...sourced([
      ['Hearth and Hill opened in Kimball Junction in 2018, founded by Park City restaurateur Brooks Kirchheimer and his parents.', HEARTH_HILL_OUR_STORY],
      ['Hearth and Hill serves a locally sourced take on contemporary American and globally inspired cuisine.', HEARTH_HILL_OUR_STORY],
      ["Hearth and Hill opened a second location in Salt Lake City's Sugar House neighborhood in 2025.", HEARTH_HILL_OUR_STORY],
      ['Hearth and Hill is a family owned restaurant in the Kimball Junction area.', FEMALEFOODIE_PC],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'nelson-cottage-high-west',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City%2C_United_States_(Unsplash).jpg?width=1200',
    name: 'The Nelson Cottage by High West',
    group: 'Eating',
    address: '651 Park Ave, Park City, UT',
    neighborhood: 'Old Town',
    // OpenStreetMap's The Nelson Cottage (node 11244809371).
    lat: 40.64622,
    lng: -111.49838,
    summary: 'A New American tasting-menu restaurant on Park Avenue in Old Town.',
    ...sourced([
      ['The Nelson Cottage by High West was named MICHELIN Recommended in the inaugural 2026 MICHELIN Guide American Southwest.', PARKRECORD_CULINARY_2026],
      ['The Nelson Cottage by High West serves a seasonal prix-fixe menu with optional High West whiskey pairings.', HIGHWEST_COTTAGE],
      ["The Nelson Cottage's kitchen has been led by Chef de Cuisine Julia Sorroche for the past three years.", PARKRECORD_CULINARY_2026],
      ['The Nelson Cottage is run by High West, which was founded in 2009 by Jane and David Perkins as the first legal distillery in Utah since 1870.', FEMALEFOODIE_PC],
      ['The Nelson Cottage sits just steps from the High West Saloon in downtown Park City.', HIGHWEST_COTTAGE],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'yuki-yama-sushi',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/After_the_snow_Main_Street%2C_Park_City%2C_Utah_United_States_-_panoramio_(2).jpg?width=1200',
    name: 'Yuki Yama Sushi',
    group: 'Eating',
    address: '586 Main St, Park City, UT',
    neighborhood: 'Main Street',
    // OpenStreetMap's Yuki Yama Sushi (node 2408321581).
    lat: 40.64563,
    lng: -111.49677,
    summary: 'A Japanese sushi restaurant on Main Street.',
    ...sourced([
      ['Yuki Yama Sushi takes its name from the Japanese for "snowy mountain."', YUKIYAMASUSHI_HOME],
      ['Yuki Yama Sushi was opened by Chef Kirk Terashima and Matt Baydaya.', FEMALEFOODIE_PC],
      ['Yuki Yama Sushi is located in Old Town on Main Street in Park City.', YUKIYAMASUSHI_ABOUT],
      ["Yuki Yama Sushi's menu combines traditional Japanese sushi and noodle dishes with modern sashimi plates and hot dishes.", YUKIYAMASUSHI_ABOUT],
      ['Yuki Yama Sushi offers seating at a sushi bar, a first floor dining room, a traditional tatami room and an upstairs dining room.', YUKIYAMASUSHI_ABOUT],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'kaneo-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Dr._William_Bardsley_House.jpg?width=1200',
    name: 'KANEO',
    group: 'Eating',
    address: '508 Main St, Park City, UT',
    neighborhood: 'Main Street',
    // OpenStreetMap's Kaneo (node 2331087099).
    lat: 40.64435,
    lng: -111.49605,
    summary: 'A Mediterranean restaurant on Main Street.',
    ...sourced([
      ['KANEO serves Mediterranean-inspired cuisine that celebrates the roots of its namesake region in North Macedonia.', KANEO_ABOUT],
      ["KANEO's culinary team is led by Executive Chef Maja Atanasova.", KANEO_ABOUT],
      ['KANEO occupies the Main Street space formerly known as The Brick.', VISITPC_KANEO],
      ['KANEO has a two-story space with several dining rooms, a bar and lounge, and an outdoor deck.', VISITPC_KANEO],
      ["KANEO's menu includes vegan and vegetarian choices alongside lamb chops, wild game and seafood dishes.", KANEO_ABOUT],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'fletchers-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/After_the_snow_Main_Street%2C_Park_City%2C_Utah_United_States_-_panoramio_(3).jpg?width=1200',
    name: "Fletcher's",
    group: 'Eating',
    address: '562 Main St, Park City, UT',
    neighborhood: 'Main Street',
    // OpenStreetMap's Fletcher's (way 227957949).
    lat: 40.64531,
    lng: -111.49659,
    summary: 'An American restaurant on Main Street.',
    ...sourced([
      ["Fletcher's is named after owners Sue and Steve Demarest's rescue dog, Fletcher.", FLETCHERSPC_ABOUT],
      ["Fletcher's chef Scott Boberek is a partner in the restaurant.", FLETCHERSPC_ABOUT],
      ["Fletcher's sources grass-fed steaks from New Zealand and seasonal produce from PaMaws Organic Farm.", PCSC_BOBEREK],
      ["Fletcher's has a Library Lounge where cocktails are served by the fire.", FLETCHERSPC_HOME],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'saltbox-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Farthelos_House_Park_City_Utah.jpeg?width=1200',
    name: 'Saltbox',
    group: 'Eating',
    address: '1782 Prospector Ave, Park City, UT',
    neighborhood: 'Prospector',
    // OpenStreetMap's Salt Box (node 2104849682).
    lat: 40.66245,
    lng: -111.49848,
    summary: 'A breakfast and lunch eatery on Prospector Avenue.',
    ...sourced([
      ['Saltbox was previously known as Riverhorse Provisions.', FEMALEFOODIE_PC],
      ['Saltbox comes from the same creators as Riverhorse on Main.', FEMALEFOODIE_PC],
      ['Saltbox is an eatery and catering kitchen that serves breakfast and lunch.', FEMALEFOODIE_PC],
      ['Saltbox cooks with local, sustainable and organic produce.', SALTBOXPC_HOME],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'matilda-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City%2C_UT%2C_USA_-_panoramio_(10).jpg?width=1200',
    name: 'Matilda',
    group: 'Eating',
    address: '1600 Snow Creek Dr, Park City, UT',
    neighborhood: 'Snow Creek',
    // OpenStreetMap's point for 1600 Snow Creek Drive (Five5eeds next door,
    // its only point there); OSM has no Matilda (node 2417990134).
    lat: 40.66253,
    lng: -111.50976,
    summary: 'A sourdough pizza restaurant on Snow Creek Drive.',
    ...sourced([
      ['Matilda was named MICHELIN Recommended in the inaugural 2026 MICHELIN Guide American Southwest.', PARKRECORD_CULINARY_2026],
      ['Matilda was created by the team behind Five5eeds.', MATILDAPARKCITY_HOME],
      ['Matilda serves house-made sourdough pizza and shareable plates.', PARKRECORD_CULINARY_2026],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'courchevel-bistro',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City_UP_Depot_01.jpg?width=1200',
    name: 'Courchevel Bistro',
    group: 'Eating',
    address: '201 Heber Ave, Park City, UT',
    neighborhood: 'Old Town',
    // OpenStreetMap's Courchevel Bistro (node 1937258411).
    lat: 40.64642,
    lng: -111.49693,
    summary: 'A French bistro where Main Street meets Heber Avenue.',
    ...sourced([
      ["Courchevel Bistro is operated by Talisker Club and named for Park City's sister city in the French Alps.", COURCHEVELBISTRO_HOME],
      ['Courchevel Bistro is in the historic Coal & Lumber building where Main Street meets Heber Avenue.', COURCHEVELBISTRO_HOME],
      ["Courchevel Bistro's executive chef is Clement Gelas.", COURCHEVELBISTRO_HOME],
      ['Courchevel Bistro serves French-European inspired cuisine made with local ingredients.', COURCHEVELBISTRO_HOME],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'billy-blancos',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Outlets_-_Shopping_Mall_-_Park_City_-_Utah_(52474584916).jpg?width=1200',
    name: "Billy Blanco's",
    group: 'Eating',
    address: '8208 Gorgoza Pines Rd, Park City, UT',
    neighborhood: 'Jeremy Ranch',
    // OpenStreetMap's Billy Blanco's (way 527866880).
    lat: 40.74995,
    lng: -111.5717,
    summary: 'A burger and Mexican restaurant near Jeremy Ranch.',
    ...sourced([
      ["Billy Blanco's is a burger and taco garage serving tavern and roadhouse Mexican food.", BILLYBLANCOS_HOME],
      ["Billy Blanco's has a 50-seat bar made of toolboxes, with cars and motorcycles displayed on hoists.", BILLYBLANCOS_HOME],
      ["Billy Blanco's offers a private event space called the VIP Garage, designed as a private collector's garage.", BILLYBLANCOS_HOME],
      ["Billy Blanco's is located off the Jeremy Ranch exit.", BILLYBLANCOS_HOME],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'davanzas',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City_night_sky_(Unsplash).jpg?width=1200',
    name: "Davanza's",
    group: 'Eating',
    address: '690 Park Ave, Park City, UT',
    neighborhood: 'Old Town',
    // OpenStreetMap's Davanza's Pizza (way 227967962).
    lat: 40.64652,
    lng: -111.49816,
    summary: 'A pizza and burger counter on Park Avenue in Old Town.',
    ...sourced([
      ["Davanza's has been family owned and operated since 1979.", DAVANZAS_HOME],
      ["Davanza's is a short walk from the Town Lift and near Main Street.", DAVANZAS_HOME],
      ["Davanza's serves comfort food in an order-at-the-counter setting.", DAVANZAS_HOME],
      ["Davanza's bottles its Utah fry sauce under the name Park City Sauce Co.", DAVANZAS_HOME],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'fuego-bistro-and-pizzeria',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Clark_House_Park_City_Utah.jpeg?width=1200',
    name: 'Fuego Bistro and Pizzeria',
    group: 'Eating',
    address: '2001 Sidewinder Dr, Park City, UT',
    neighborhood: 'Prospector',
    // OpenStreetMap's Fuego Bistro & Pizzeria (node 5122448278).
    lat: 40.66368,
    lng: -111.49582,
    summary: 'An Italian pizzeria in Prospector Square.',
    ...sourced([
      ['Fuego Bistro and Pizzeria has served Park City since 2006.', FUEGOPIZZERIA_HOME],
      ['Fuego Bistro and Pizzeria is located in Prospector Square, a few minutes from Main Street.', FUEGOPIZZERIA_HOME],
      ['Fuego Bistro and Pizzeria focuses on wood-fired pizza alongside handmade pastas, Italian sandwiches, salads and entrees.', FUEGOPIZZERIA_HOME],
      ['Fuego Bistro and Pizzeria has a full bar and hosts live local music.', FUEGOPIZZERIA_HOME],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'butchers-chop-house',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/2019_Park_City%2C_Utah_02.jpg?width=1200',
    name: "Butcher's Chop House & Bar",
    group: 'Eating',
    address: '751 Lower Main Street, Park City, UT',
    neighborhood: 'Main Street',
    // OpenStreetMap's Butchers Chop House and Bar (node 2366149691).
    lat: 40.64706,
    lng: -111.49816,
    summary: 'A steakhouse at the base of the Town Lift on lower Main Street.',
    ...sourced([
      ["Butcher's Chop House & Bar is in the Caledonian Hotel at the base of the Town Lift in Old Town Park City.", BUTCHERSCHOPHOUSE_HOME],
      ["Butcher's Chop House & Bar is a locally owned steakhouse serving steaks, seafood, chops and pasta.", BUTCHERSCHOPHOUSE_HOME],
      ["Butcher's Chop House & Bar has a family dining room, a separate wood-paneled whiskey bar for guests 21 and over, and a patio with mountain views.", BUTCHERSCHOPHOUSE_HOME],
      ["Butcher's Chop House & Bar opened in 2003.", PARKRECORD_BUTCHERS],
      ["Butcher's Chop House & Bar trims whole loins of beef in house.", PARKRECORD_BUTCHERS],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'freshies-lobster-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Walker_House_Park_City_Utah.jpeg?width=1200',
    name: 'Freshies Lobster Co.',
    group: 'Eating',
    address: '1915 Prospector Ave, Park City, UT',
    neighborhood: 'Prospector',
    // OpenStreetMap's point for 1915 Prospector Avenue (the address); OSM has
    // no Freshies Lobster Co. (way 10162627).
    lat: 40.66235,
    lng: -111.49695,
    summary: 'A lobster roll and seafood cafe on Prospector Avenue.',
    ...sourced([
      ['Freshies Lobster Co. has served fresh Maine lobster in Park City since 2009.', FRESHIESLOBSTERCO_ABOUT],
      ['Freshies Lobster Co. started at the Park Silly Market and the farmers market, then grew into a food truck before opening a cafe.', FRESHIESLOBSTERCO_ABOUT],
      ['Freshies Lobster Co. is owned by Lorin Macri, who grew up in Lebanon, New Hampshire.', FRESHIESLOBSTERCO_ABOUT],
      ['Freshies Lobster Co. ships Maine lobster that is caught, cooked and shelled in Maine and arrives in Salt Lake City the next morning.', FRESHIESLOBSTERCO_ABOUT],
      ['Freshies Lobster Co. also has locations in Salt Lake City and Boise, Idaho.', FRESHIESLOBSTERCO_HOME],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'grappa-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Sullivan_House_Park_City_Utah.jpeg?width=1200',
    name: 'Grappa',
    group: 'Eating',
    address: '151 Main St, Park City, UT',
    neighborhood: 'Main Street',
    // OpenStreetMap's Grappa Italian Cafe (node 2408321582).
    lat: 40.64073,
    lng: -111.49436,
    summary: 'An Italian restaurant at the top of Main Street.',
    ...sourced([
      ['Grappa serves rustic Italian cuisine at the top of Historic Main Street in Park City.', GRAPPARESTAURANT_HOME],
      ['Grappa was opened in 1993 by founder Chef Bill White in a building that formerly operated as a bed and breakfast.', FEMALEFOODIE_PC],
      ["Grappa's interior evokes a rustic Italian farmhouse with terrazzo tile, rough-sawn wooden beams and a grapevine motif.", GRAPPARESTAURANT_HOME],
      ['Grappa is part of Bill White Enterprises, which runs several restaurants, a bakery and a farm.', FEMALEFOODIE_PC],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'bartolos-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Kimball_Junction%2C_United_States_(Unsplash).jpg?width=1200',
    name: "Bartolo's",
    group: 'Eating',
    address: '1241 Center Dr L100, Park City, UT',
    neighborhood: 'Kimball Junction',
    // OpenStreetMap's Bartolo's (node 4296767312).
    lat: 40.72163,
    lng: -111.539,
    summary: 'An Italian kitchen in Kimball Junction.',
    ...sourced([
      ["Bartolo's Park City is located at Kimball Junction.", BARTOLOS_HOME],
      ["Bartolo's is owned by Alex and Rhea Bartolo, who also run locations in Sugar House and at Station Park in Farmington.", SLMAG_BARTOLOS],
      ["Bartolo's serves breakfast, brunch, lunch and dinner, with house-made pasta and freshly baked focaccia.", BARTOLOS_HOME],
      ["Bartolo's signature rigatoni bolognese is a recipe passed to Alex Bartolo by his father from Brazil.", SLMAG_BARTOLOS],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'purple-sage-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Blue_Church_Lodge_-_Park_City%2C_Utah.jpg?width=1200',
    name: 'Purple Sage',
    group: 'Eating',
    address: '434 Main St, Park City, UT',
    neighborhood: 'Main Street',
    // OpenStreetMap's Purple Sage (way 227960754).
    lat: 40.64373,
    lng: -111.49551,
    summary: 'An American Western restaurant on Main Street.',
    ...sourced([
      ['Purple Sage has served American Western cuisine since 2003.', PURPLESAGEPARKCITY_HOME],
      ['Purple Sage is in the former Rocky Mountain Bell telephone building on Historic Main Street.', PURPLESAGEPARKCITY_HOME],
      ["Purple Sage's house specialties include meatloaf, sugar and chile cured duck, braised buffalo short rib and Utah trout.", PURPLESAGEPARKCITY_HOME],
      ['Purple Sage has a private dining room.', HPCA_PURPLE_SAGE],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'cortona-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Kimball_Junction%2C_United_States_(Unsplash).jpg?width=1200',
    name: 'Cortona Italian Cafe',
    group: 'Eating',
    address: '1612 W Ute Blvd #112, Park City, UT',
    neighborhood: 'Kimball Junction',
    // OpenStreetMap's point for 1612 West Ute Boulevard (the building, way
    // 299132653); OSM has no Cortona.
    lat: 40.72516,
    lng: -111.54243,
    summary: 'An Italian cafe in Kimball Junction.',
    ...sourced([
      ['Cortona Italian Cafe is located at Kimball Junction, north of Park City.', CASAGO_CORTONA],
      ['Cortona Italian Cafe is owned by Hop and Kathryn, who based the menu on classics from Cortona in Tuscany.', CASAGO_CORTONA],
      ['Cortona Italian Cafe makes its pastas from scratch and serves fresh-batched gelato.', CORTONAPARKCITY_HOME],
      ['Cortona Italian Cafe has two dining rooms, the Cortona Cafe Room and the Main Dining Room, plus a full bar.', CORTONAPARKCITY_HOME],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'the-hirsch-goldener-hirsch',
    images: ['https://commons.wikimedia.org/wiki/Special:FilePath/Silver_Lake_Village_and_Goldener_Hirsch_-_Park_City_-_Utah_(52706903728).jpg?width=1200'],
    name: 'The Hirsch, Goldener Hirsch',
    group: 'Eating',
    address: '7520 Royal St, Park City, UT',
    neighborhood: 'Deer Valley',
    // OpenStreetMap's Goldener Hirsch Inn (way 241190800).
    lat: 40.6225,
    lng: -111.48889,
    summary: 'An Austrian Alpine restaurant at Goldener Hirsch in Deer Valley.',
    ...sourced([
      ['The Hirsch is the restaurant inside Goldener Hirsch, an Auberge Collection hotel on Royal Street in Deer Valley.', AUBERGE_HIRSCH_DINE],
      ['The Hirsch serves signature Goldener Hirsch dishes alongside modern alpine creations.', AUBERGE_THE_HIRSCH],
      ['The Hirsch wine list is anchored by Austrian wines, joined by selections from Jura, Savoie and Alsace.', AUBERGE_HIRSCH_DINE],
      ['The Hirsch wine program is led by Wine Director Natalie Hamilton.', PARKRECORD_CULINARY_2026],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'tupelo-park-city',
    fallbackImage: 'https://commons.wikimedia.org/wiki/Special:FilePath/Park_City%2C_UT%2C_USA_-_panoramio_(10).jpg?width=1200',
    name: 'Tupelo',
    group: 'Eating',
    address: '1500 Kearns Blvd, Park City, UT',
    neighborhood: 'Kearns Blvd',
    // OpenStreetMap's tupelo Park City (node 5122448921).
    lat: 40.66388,
    lng: -111.50008,
    summary: 'A New American restaurant with Southern roots on Kearns Boulevard.',
    ...sourced([
      ['Tupelo opened on Historic Main Street in 2015 and later moved to 1500 Kearns Blvd.', TUPELO_OUR_STORY],
      ['Tupelo is a farm-to-table restaurant from Chef and Owner Matthew Harris.', TUPELO_OUR_STORY],
      ['Tupelo pairs globally inspired cooking with artisanally sourced American ingredients, including produce from Utah farms.', TUPELO_OUR_STORY],
      ['Tupelo chef Matt Harris was a 2025 James Beard Awards semifinalist.', TUPELO_OUR_STORY],
    ]),
    free: false,
    typicalMinutes: 90,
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
