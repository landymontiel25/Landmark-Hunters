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
//
// Facts pass (2026-12-09): the owner's 34 places were re-checked against
// their sources. Lines no source confirmed were dropped (Miner's Park and
// Lookout Cabin have none left), the rest name their place, and the
// Egyptian Theatre keeps no Sundance line (no source dates its festival
// years). Places under 5 facts are listed, with the reason, in
// parkcityFacts.test.js.
//
// Ski guide (2026-12-14): the runs, lifts and on-mountain lodges of the
// Landmark Hunters Park City ski guide are appended after these places
// (landmarks.parkcity.ski.js, groups Run and Lift, both Sports). Ten of the
// places here gain the guide's facts (SKI_GUIDE) and the owner's verified
// OpenStreetMap pins (2026-12-13): Mountain Village and Canyons Village
// bases, Town Lift (now the lift itself, at its base terminal), Historic
// Main Street, Park City Museum, High West Saloon, Utah Olympic Park and
// McPolin Farm.
import { PARK_CITY_MISSIONS } from './missions.parkcity.js';
import {
  buildSkiPlaces,
  SKI_GUIDE,
  SKIRESORT_LIFTS,
  PCM_WIKI,
  VISITPC_TOWN_LIFT,
  osmWay,
} from './landmarks.parkcity.ski.js';
import { buildVillagePlaces } from './landmarks.parkcity.villages.js';
import { TOWN_GUIDE_PLACES, CITY_GUIDE as WINTER_CITY_GUIDE } from './landmarks.parkcity.town.js';

const CASAGO_TOWN_LIFT = 'https://casago.com/park-city/things-to-do/town-lift-plaza/';
const DV_GETTING_HERE = 'https://www.deervalley.com/plan-your-trip/getting-here';
const VISITUTAH_TUBING = 'https://www.visitutah.com/things-to-do/snow-tubing-sledding';
const VISITUTAH_ARTS = 'https://www.visitutah.com/articles/artistic-attractions-of-park-city';
const EGYPTIAN_WIKI = 'https://en.wikipedia.org/wiki/Egyptian_Theatre,_Park_City';
const NRHP_WASHINGTON = 'https://npgallery.nps.gov/AssetDetail/NRIS/78002699';
const VISITPC_MAIN_DINING = 'https://www.visitparkcity.com/blog/stories/post/restaurants-on-historic-main-street-in-park-city-utah/';
const MOVINGUTAH_DINING = 'https://www.movingutah.com/local/wasatch-back/park-city/restaurants/';
const SKYSYNC_PC = 'https://skysync.kuhela.ai/worth-it/park-city';
const BESTOFPC_FREE = 'https://bestofparkcity.com/ask/best-free-thing-to-do-in-park-city';
const JORDANELLE_PARK = 'https://stateparks.utah.gov/parks/jordanelle/';
const QUARTZ_DECEMBER = 'https://quartzmountain.org/article/things-to-do-in-park-city-utah-in-december';
const PCSC_MUSEUMS = 'https://www.pcscarts.org/blog/museums-in-park-city-summit-county';
const THETRAVEL_PC = 'https://www.thetravel.com/things-to-do-in-park-city-complete-guide/';
const KIMBALL_ABOUT = 'https://kimballartcenter.org/about-us/';
const PCMAG_WINTER = 'https://www.parkcitymag.com/arts-and-culture/park-city-utah-winter-activities/';
const PC_ICE_ARENA = 'https://www.parkcity.gov/ice-arena';
const SNOWED_INN = 'https://www.snowedinnsleigh.com/';
// Sources added in the facts pass (2026-12-09).
const PCMR_WIKI = 'https://en.wikipedia.org/wiki/Park_City_Mountain_Resort';
const CANYONS_WIKI = 'https://en.wikipedia.org/wiki/Canyons_Village_at_Park_City';
const HPCA_HISTORY = 'https://historicparkcityutah.com/history';
const DEER_VALLEY_WIKI = 'https://en.wikipedia.org/wiki/Deer_Valley';
const DV_TRAIL_MAP_2024 = 'https://www.deervalley.com/media-room/111424-deer-valley-unveils-new-trail-map-to-showcase-expanded-terrain-and-deer-valley-east-village';
const DV_EAST_VILLAGE_UNVEIL = 'https://expandedexcellence.deervalley.com/anchoring-the-expanded-terrain-deer-valley-resort-and-extell-development-company-unveil-deer-valley-east-village/';
const WOODWARD_HOME = 'https://www.woodwardparkcity.com/';
const MAIN_STREET_DISTRICT_WIKI = 'https://en.wikipedia.org/wiki/Park_City_Main_Street_Historic_District';
const WASHINGTON_SCHOOL_HOUSE_HOME = 'https://washingtonschoolhouse.com/';
const BOGAN_WIKI = 'https://en.wikipedia.org/wiki/Bogan_Boarding_House';
const FIREWOOD_HOME = 'https://firewoodonmain.com/';
const EATING_ESTABLISHMENT_HOME = 'https://theeatingestablishment.net/';
const HIGH_WEST_WIKI = 'https://en.wikipedia.org/wiki/High_West_Distillery';
const DV_ROYAL_STREET = 'https://www.deervalley.com/things-to-do/restaurants/royal-street-cafe';
const GUARDSMAN_WIKI = 'https://en.wikipedia.org/wiki/Guardsman_Pass';
const MCPOLIN_WIKI = 'https://en.wikipedia.org/wiki/McPolin_Farmstead';
const JORDANELLE_WIKI = 'https://en.wikipedia.org/wiki/Jordanelle_State_Park';
const SWANER_WIKI = 'https://en.wikipedia.org/wiki/Swaner_EcoCenter';
const UOP_WIKI = 'https://en.wikipedia.org/wiki/Utah_Olympic_Park';
const ALF_ENGEN_WIKI = 'https://en.wikipedia.org/wiki/Alf_Engen_Ski_Museum';
const ICE_ARENA_WIKI = 'https://en.wikipedia.org/wiki/Park_City_Ice_Arena';
const VIKING_YURT_HOME = 'https://www.vikingyurt.com/';
const DV_FIRESIDE = 'https://www.deervalley.com/things-to-do/restaurants/fireside-dining';
// The 30 added restaurants (2026-12-08).
const NOSHPC_ABOUT = 'https://www.noshpc.com/about';
const NOSHPC_HOME = 'https://www.noshpc.com/';
const BIGDIPPERSANDWICHES_HOME = 'https://bigdippersandwiches.com/';
const BIGDIPPERSANDWICHES_OUR_STORY = 'https://bigdippersandwiches.com/our-story/';
const THEBRIDGECAFEANDGRILL_HOME = 'https://www.thebridgecafeandgrill.com/';
const PARKRECORD_BRIDGE_CAFE = 'https://www.parkrecord.com/2017/12/22/the-bridge-cafe-runs-on-real-word-know-how/';
const FIVE5EEDS_HOME = 'https://www.five5eeds.com/';
const PCCHAMBER_FIVE5EEDS = 'https://www.parkcitychamber.com/blog/stories/post/our-town-five5eeds-matilda-tillys-charcoal-chicken/';
const FEMALEFOODIE_PC = 'https://www.femalefoodie.com/restaurant-reviews/park-city-restaurants/';
const RUTHSCHRIS_PARK_CITY = 'https://www.ruthschris.com/locations/ut/park-city/park-city/9338';
const PCSTYLE_STERLING = 'https://park-citystyle.com/father-son-duo-mix-music-family-and-food-at-sterling-steak-lounge/';
const TWISTEDFERN_ABOUT = 'https://www.twistedfern.com/about';
const PARKCITYMAG_KUCHU_SHABU = 'https://www.parkcitymag.com/restaurants/kuchu-shabu/';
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
const COURCHEVELBISTRO_HOME = 'https://www.courchevelbistro.com/';
const BILLYBLANCOS_HOME = 'https://billyblancos.com/';
const DAVANZAS_HOME = 'https://www.davanzas.com/';
const FUEGOPIZZERIA_HOME = 'https://fuegopizzeria.com/';
const BUTCHERSCHOPHOUSE_HOME = 'https://www.butcherschophouse.com/';
const PARKRECORD_BUTCHERS = 'https://www.parkrecord.com/2018/03/23/butchers-chop-house-good-people-good-food-good-times/';
const FRESHIESLOBSTERCO_ABOUT = 'https://freshieslobsterco.com/pages/about';
const GRAPPARESTAURANT_HOME = 'https://grapparestaurant.com/';
const BARTOLOS_HOME = 'https://bartolos.com/';
const PURPLESAGEPARKCITY_HOME = 'https://purplesageparkcity.com/';
const HPCA_PURPLE_SAGE = 'https://historicparkcityutah.com/directory/purple-sage';
const CASAGO_CORTONA = 'https://casago.com/park-city/restaurants/cortona/';
const CORTONAPARKCITY_HOME = 'https://cortonaparkcity.com/';
const AUBERGE_HIRSCH_DINE = 'https://auberge.com/goldener-hirsch/dine/';
const TUPELO_OUR_STORY = 'https://www.tupeloparkcity.com/our-story';
// Sources added with the ski guide (2026-12-14).
const HIGHWEST_ABOUT = 'https://highwest.com/pages/about-us';
const PCHISTORY_ABOUT = 'https://parkcityhistory.org/about/';
const TOWNLIFT_CABRIOLET = 'https://townlift.com/2026/03/last-call-for-the-cabriolet/';
// Sources added with the winter city guide (2026-12-14): the guide PDF
// (WINTER_CITY_GUIDE, imported above as landmarks.parkcity.town.js's
// CITY_GUIDE) and Handle's own About page.
const HANDLE_ABOUT = 'https://www.handleparkcity.com/new-page-1';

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
  // Ski guide runs and lifts (2026-12-14).
  Run: 'sports',
  Lift: 'sports',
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
    name: 'Park City Mountain Resort, Mountain Village',
    group: 'Ski',
    ski: true,
    address: '1345 Lowell Ave, Park City, UT',
    neighborhood: 'Mountain Village',
    // The PayDay Express base (OpenStreetMap way 31773248), the ski guide's
    // start point (owner, 2026-12-13); the owner's earlier point was 181 m
    // east.
    lat: 40.650824,
    lng: -111.50796,
    checkInRadiusMeters: 250,
    summary: "Park City Mountain's base area in town.",
    ...sourced([
      ['Mountain Village is the starting point of all three five-run plans in the Park City ski guide.', SKI_GUIDE],
      ['Mountain Village is the base of the First Time chair, PayDay Express and Tommyknocker Carpet, per the Park City ski guide.', SKI_GUIDE],
      ['In 2015, the new Quicksilver gondola linked Park City Mountain Resort with neighboring Canyons Resort.', PCMR_WIKI],
      ['Park City Mountain Resort opened on December 21, 1963, as Treasure Mountain, built by United Park City Mines.', PCMR_WIKI],
      ['Early Treasure Mountain skiers rode a mine train nearly 2.5 miles into the Spiro Tunnel, then a hoist to the surface.', PCMR_WIKI],
      ['Park City Mountain Resort hosted the giant slalom and snowboarding halfpipe events at the 2002 Winter Olympics.', PCMR_WIKI],
      ['Treasure Mountain became the Park City Ski Area in 1966 and was renamed Park City Mountain Resort in 1996.', PCMR_WIKI],
    ]),
    free: false,
    typicalMinutes: 240,
  }),
  place({
    id: 'canyons-village-park-city',
    name: 'Canyons Village at Park City Mountain',
    group: 'Ski',
    ski: true,
    address: '4000 Canyons Resort Dr, Park City, UT',
    neighborhood: 'Canyons Village',
    images: ['https://commons.wikimedia.org/wiki/Special:FilePath/Canyons_Resort_Park_City_6.jpg?width=1200'],
    // The Forum plaza at the Skyway's upper terminal (OpenStreetMap way
    // 1589918048, owner, 2026-12-13); the earlier point was 40 m south.
    lat: 40.685397,
    lng: -111.556316,
    checkInRadiusMeters: 250,
    summary: "Park City Mountain's second base area.",
    ...sourced([
      ['Canyons Village holds the Forum plaza, the Grand Summit Hotel, shops, rentals and restaurants, per the Park City ski guide.', SKI_GUIDE],
      ['Canyons Village is a place to rent gear, eat and start a ski day on the Canyons side, per the Park City ski guide.', SKI_GUIDE],
      ['Canyons Village can be reached by car or on the Park City bus, with the Skyway gondola linking the lower parking area to the Forum, per the Park City ski guide.', SKI_GUIDE],
      ['Canyons Village at Park City is the former Canyons Resort base, renamed when it merged with Park City Mountain in 2015.', CANYONS_WIKI],
      ['The resort at Canyons Village opened as Park City West in 1968 and was renamed ParkWest in 1975.', CANYONS_WIKI],
      ['The resort at Canyons Village was called Wolf Mountain from 1995 and became The Canyons in 1997.', CANYONS_WIKI],
      ['The Orange Bubble Express chairlift, installed at Canyons in 2010, has heated seats.', CANYONS_WIKI],
      ['Canyons Village sits about four miles from Main Street in Park City, along State Route 224.', CANYONS_WIKI],
      ['Canyons Village was served for nearly three decades by the Cabriolet lift, which made its final run in March 2026.', TOWNLIFT_CABRIOLET],
    ]),
    free: false,
    typicalMinutes: 240,
  }),
  // The Town Lift itself (ski guide, 2026-12-14): its summary and most of
  // its facts were always about the lift, so it is named for it and pinned
  // at its base terminal (OpenStreetMap way 10159691), 55 m south of the
  // plaza point. The id stays.
  place({
    id: 'town-lift-plaza',
    name: 'Town Lift',
    images: ['https://commons.wikimedia.org/wiki/Special:FilePath/Town_Lift,_Park_City_2017.jpg?width=1200'],
    group: 'Ski',
    ski: true,
    address: '825 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.647391,
    lng: -111.498492,
    summary: 'The lift up the mountain from Main Street.',
    ...sourced([
      ['The Park City ski guide describes the Town Lift as a chairlift up the mountain that starts at the bottom of Main Street.', SKI_GUIDE],
      ['The Town Lift at Town Lift Plaza carries riders from the bottom of Main Street up to historic mine buildings.', HPCA_HISTORY],
      ['Town Lift Plaza sits in the Park City Main Street Historic District, among bars and boutiques.', CASAGO_TOWN_LIFT],
      ["In 1985, the Town Lift connected Park City's Main Street to the ski mountain.", HPCA_HISTORY],
      ['The Bridge Cafe and Grill stands a few steps from the Town Lift at Town Lift Plaza.', CASAGO_TOWN_LIFT],
      ['Hikers and cyclists ride the Town Lift from Town Lift Plaza into the Wasatch Range.', CASAGO_TOWN_LIFT],
      ['The Town Lift is a CTEC fixed-grip triple chairlift built in 1985.', PCM_WIKI],
      ['The Town Lift rises 1,232 vertical feet over a length of 6,665 feet.', PCM_WIKI],
      ['The Town Lift carries 1,800 skiers per hour.', SKIRESORT_LIFTS],
      ['The Town Lift follows roughly the same path as the Silver King Aerial Tramway that once carried ore.', VISITPC_TOWN_LIFT],
      ['The Town Lift is mapped on OpenStreetMap as a chairlift.', osmWay(10159691)],
      ["The old metal towers on the hill along the Town Lift held the cables of the Silver King mine's aerial tramway, per the Park City winter city guide.", WINTER_CITY_GUIDE],
      ['From 1901, buckets on the Silver King tramway cables beside the Town Lift carried silver ore down the hill, per the Park City winter city guide.', WINTER_CITY_GUIDE],
      ['The Silver King tramway beside the Town Lift had 39 towers and 80 buckets, each holding about 800 pounds of rock, per the Park City winter city guide.', WINTER_CITY_GUIDE],
      ["A helicopter set the Town Lift's 32 towers in place, and the Town Lift did not reuse the old Silver King towers, per the Park City winter city guide.", WINTER_CITY_GUIDE],
    ]),
    lift: {
      type: 'chair',
      top: { lat: 40.632687, lng: -111.51156, elevFt: 8170 },
      baseElevFt: 6991,
      osmWay: osmWay(10159691),
      note: 'Base at the bottom of Main Street by High West.',
    },
    free: false,
    typicalMinutes: 120,
  }),
  place({
    id: 'deer-valley-snow-park-lodge',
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
      ['Guests can park at Snow Park Lodge on Deer Valley Drive South to reach Deer Valley Resort.', DV_GETTING_HERE],
      ['Deer Valley Resort opened on December 26, 1981, on the site of the former Snow Park Ski Area.', DEER_VALLEY_WIKI],
      ['Snow Park Ski Area ran from 1946 to 1969 on lifts that local residents built largely from lodgepole pines.', DEER_VALLEY_WIKI],
      ['Deer Valley hosted the freestyle moguls, aerials and alpine slalom events at the 2002 Winter Olympics.', DEER_VALLEY_WIKI],
      ['Deer Valley Resort has not allowed snowboarding at any time since it opened in 1981.', DEER_VALLEY_WIKI],
    ]),
    free: false,
    typicalMinutes: 240,
  }),
  place({
    id: 'deer-valley-east-village',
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
      ['Deer Valley East Village, on North Mayflower Mine Road, offers guest parking for Deer Valley Resort.', DV_GETTING_HERE],
      ["Deer Valley's Jordanelle Express Gondola starts on West Deer Hollow Road in Park City.", DV_GETTING_HERE],
      ['In August 2023, Deer Valley announced the terrain expansion that Deer Valley East Village anchors.', DV_EAST_VILLAGE_UNVEIL],
      ['The Keetley Express, Hoodoo Express and Aurora chairlifts opened near Deer Valley East Village for the 2024/25 season.', DV_TRAIL_MAP_2024],
      ["In 2012, the Mountaineer Express high-speed quad replaced the Deer Crest lift on Deer Valley's Little Baldy Peak.", DEER_VALLEY_WIKI],
    ]),
    free: false,
    typicalMinutes: 240,
  }),
  place({
    id: 'woodward-park-city',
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
      ['The Tubing Park at Woodward Park City has seven tubing lanes, each 1,200 feet long.', VISITUTAH_TUBING],
      ['Woodward Park City stands on the site of the former Gorgoza Park.', VISITUTAH_TUBING],
      ['Woodward Park City offers skiing, snowboarding, mountain biking, indoor training and tubing.', WOODWARD_HOME],
      ['Woodward Park City lies about 30 minutes from downtown Salt Lake City.', VISITUTAH_TUBING],
    ]),
    free: false,
    typicalMinutes: 180,
  }),

  // Main Street
  place({
    id: 'historic-main-street-park-city',
    name: 'Historic Main Street',
    group: 'Main Street',
    address: 'Main St, Park City, UT',
    neighborhood: 'Old Town',
    images: ['https://commons.wikimedia.org/wiki/Special:FilePath/2019_Park_City,_Utah_01.jpg?width=1200'],
    // A seven-block district; the radius covers it. The pin is on
    // OpenStreetMap's Main Street (way 1468081829, owner, 2026-12-13), 127 m
    // north of the earlier mid-Main point.
    lat: 40.645746,
    lng: -111.497007,
    checkInRadiusMeters: 450,
    summary: "Park City's historic main street, from its silver-mining days.",
    ...sourced([
      ["Historic Main Street is Park City's old silver-mining main street, now lined with restaurants, bars, galleries and shops, per the Park City ski guide.", SKI_GUIDE],
      ['Historic Main Street is a place to stroll, eat or have an après drink, browse galleries and photograph the historic brick storefronts, per the Park City ski guide.', SKI_GUIDE],
      ['Historic Main Street can be reached on foot, by car or on the Park City bus, per the Park City ski guide.', SKI_GUIDE],
      ['Historic Main Street has the Town Lift, a chairlift up the mountain, at its bottom end, per the Park City ski guide.', SKI_GUIDE],
      ['Park City, home of Historic Main Street, began as a silver mining town before it became a ski resort town.', VISITUTAH_ARTS],
      ['The buildings of the Park City Main Street Historic District all went up after the fire of June 19, 1898.', MAIN_STREET_DISTRICT_WIKI],
      ['The Park City Main Street Historic District was listed on the National Register of Historic Places on March 26, 1979.', MAIN_STREET_DISTRICT_WIKI],
      ["Buildings along Park City's Historic Main Street show Queen Anne, Mission Revival and Victorian styles.", MAIN_STREET_DISTRICT_WIKI],
      ["Swede Alley and China Bridge, near Historic Main Street, are named for Park City's early mine workers.", VISITUTAH_ARTS],
      ['Historic Main Street was connected directly to Park City Ski Area by the Town Lift in 1985.', VISITPC_TOWN_LIFT],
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
      ["The Egyptian Theatre on Park City's Main Street opened on Christmas Day, December 25, 1926.", EGYPTIAN_WIKI],
      ['The Egyptian Theatre stands where the Dewey Theatre collapsed under a load of snow in January 1916.', EGYPTIAN_WIKI],
      ['The Egyptian Theatre was renamed the Silver Wheel Theatre in 1963.', EGYPTIAN_WIKI],
      ['The Egyptian Theatre reopened on February 14, 1998, after a reconstruction backed by the Save our Stage community group.', EGYPTIAN_WIKI],
      ["Seattle Egyptologist C.R. Berg advised on the Egyptian Theatre's theme, with lotus leaves, scarabs and hieroglyphics.", EGYPTIAN_WIKI],
      ["The Egyptian Theatre's Egyptian designs were chosen after King Tut's tomb was found in 1922, per the Park City winter city guide.", WINTER_CITY_GUIDE],
      ['A Banksy called "Dirty Rat," a rat wearing 3D glasses painted in 2010, is on the north wall of the Egyptian Theatre behind bulletproof glass, per the Park City winter city guide.', WINTER_CITY_GUIDE],
      ['A tunnel under Main Street connects the Egyptian Theatre to its studios across the road, per the Park City winter city guide.', WINTER_CITY_GUIDE],
    ]),
    free: false,
    typicalMinutes: 120,
  }),
  place({
    id: 'miners-park-park-city',
    name: "Miner's Park",
    group: 'Main Street',
    address: '415 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.643341,
    lng: -111.495803,
    summary: 'A small plaza and stage on Main Street.',
    ...sourced([
      ["A bronze miner statue stands in Miner's Park, halfway up Park City's Main Street just above the No Name Saloon, per the Park City winter city guide.", WINTER_CITY_GUIDE],
      ["The statue in Miner's Park shows an engineer studying a rock core sample, not a miner with a pick, per the Park City winter city guide.", WINTER_CITY_GUIDE],
      ["The core drill behind the sample held by the Miner's Park statue could reach rock 1,000 feet away, per the Park City winter city guide.", WINTER_CITY_GUIDE],
      ["The Miner's Park statue was installed on September 5, 1999, to honor the miners who built Park City, per the Park City winter city guide.", WINTER_CITY_GUIDE],
      ["The face of the Miner's Park statue is modeled on Jim Ivers III, whose grandfather helped start the Silver King mining company, per the Park City winter city guide.", WINTER_CITY_GUIDE],
    ]),
    free: true,
    typicalMinutes: 20,
  }),
  place({
    id: 'washington-school-house',
    name: 'Washington School House',
    images: ['https://commons.wikimedia.org/wiki/Special:FilePath/Washington_School_Park_City_Utah.jpeg?width=1200'],
    group: 'Main Street',
    address: '543 Park Ave, Park City, UT',
    neighborhood: 'Old Town',
    lat: 40.64458,
    lng: -111.49749,
    summary: 'An 1889 schoolhouse, now a boutique hotel.',
    ...sourced([
      ['The Washington School dates to 1889 and is on the National Register of Historic Places.', NRHP_WASHINGTON],
      ['The Washington School House in Park City was built as a school in 1889 and named for George Washington.', WASHINGTON_SCHOOL_HOUSE_HOME],
      ['The Washington School House is now a boutique hotel with a heated pool terraced into the hillside.', WASHINGTON_SCHOOL_HOUSE_HOME],
    ]),
    free: false,
    typicalMinutes: 15,
  }),
  place({
    id: 'bogan-boarding-house',
    name: 'Bogan Boarding House',
    images: ['https://commons.wikimedia.org/wiki/Special:FilePath/Bogan_Boarding_House_Park_City_Utah.jpeg?width=1200'],
    group: 'Main Street',
    address: '221 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.64121,
    lng: -111.4947,
    summary: 'A boarding house from the mining era.',
    ...sourced([
      ["The Bogan Boarding House on Park City's Main Street was built around 1904 and listed on the National Register in 1984.", BOGAN_WIKI],
      ["The Bogan Boarding House went up after a 1901 bill ended mine owners' right to make miners live near the mines.", BOGAN_WIKI],
    ]),
    free: true,
    typicalMinutes: 10,
  }),

  // Eating
  place({
    id: 'riverhorse-on-main',
    name: 'Riverhorse on Main',
    group: 'Eating',
    address: '540 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.64474,
    lng: -111.4962,
    summary: 'An American restaurant on Main Street.',
    ...sourced([
      ["Riverhorse on Main's menu includes Prime steaks, scallops, lobster tail and macadamia nut-crusted halibut.", VISITPC_MAIN_DINING],
      ["Riverhorse on Main's atrium and patio look out over Historic Main Street and the mountains.", VISITPC_MAIN_DINING],
      ['Riverhorse on Main cooks with local organic vegetables, local lamb and wild game.', VISITPC_MAIN_DINING],
      ['Riverhorse on Main serves an eclectic American menu that rotates with the seasons.', MOVINGUTAH_DINING],
      ["Riverhorse on Main's menu includes buffalo steak, per the Park City winter city guide.", WINTER_CITY_GUIDE],
      ['Riverhorse on Main has live music, per the Park City winter city guide.', WINTER_CITY_GUIDE],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'handle-park-city',
    name: 'Handle',
    group: 'Eating',
    address: '136 Heber Ave, Park City, UT',
    neighborhood: 'Old Town',
    lat: 40.64598,
    lng: -111.49652,
    summary: 'Seasonal American cooking, one block off Main Street.',
    ...sourced([
      ["Handle's kitchen cooks seasonal American food from local and regional ingredients.", MOVINGUTAH_DINING],
      ["Handle opened in 2014 on Heber Avenue, one short block off Park City's Main Street.", MOVINGUTAH_DINING],
      ['Handle serves creative seasonal plates and cocktails, per the Park City winter city guide.', WINTER_CITY_GUIDE],
      ["Handle's menu is mostly American small plates, with cocktails both old and new.", HANDLE_ABOUT],
      ['Handle takes its name from "handle," a word for a name.', HANDLE_ABOUT],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'firewood-on-main',
    name: 'Firewood on Main',
    group: 'Eating',
    address: '306 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.64218,
    lng: -111.49465,
    summary: 'Every dish cooked over a wood fire.',
    ...sourced([
      ['Every dish at Firewood is cooked over a wood fire.', FIREWOOD_HOME],
      ['Firewood on Main changes its menu often to use seasonal ingredients.', FIREWOOD_HOME],
      ['Firewood on Main cooks over woods such as cedar, cherry and maple to flavor its dishes.', VISITPC_MAIN_DINING],
      ['Firewood on Main pairs wood-fired cooking with turn-of-the-century industrial decor.', FIREWOOD_HOME],
      ["A bar called Nickel sits downstairs from Firewood on Park City's Main Street.", MOVINGUTAH_DINING],
      ['The Nickel Bar downstairs from Firewood on Main is covered in real nickel coins, per the Park City winter city guide.', WINTER_CITY_GUIDE],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'the-eating-establishment',
    name: 'The Eating Establishment',
    group: 'Eating',
    address: '317 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.64222,
    lng: -111.49526,
    summary: 'A Main Street restaurant since 1972.',
    ...sourced([
      ["The Eating Establishment has served diners on Park City's Main Street since 1972.", MOVINGUTAH_DINING],
      ["The Eating Establishment's menu includes huevos rancheros, eggs Benedict and chicken fried steak.", VISITPC_MAIN_DINING],
      ['The Eating Establishment makes its burgers with half-pound patties of Wagyu and grass-fed beef.', EATING_ESTABLISHMENT_HOME],
      ['The Eating Establishment serves home-style food, with ribs on its later menu, per the Park City winter city guide.', WINTER_CITY_GUIDE],
      ['The Eating Establishment welcomes families with kids, per the Park City winter city guide.', WINTER_CITY_GUIDE],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'red-banjo-pizza',
    name: 'Red Banjo Pizza',
    group: 'Eating',
    address: '322 Main St, Park City, UT',
    neighborhood: 'Main Street',
    lat: 40.64238,
    lng: -111.49488,
    summary: 'A Main Street pizza place, open since 1962.',
    ...sourced([
      ["Red Banjo Pizza has served pizza on Park City's Main Street since 1962.", MOVINGUTAH_DINING],
      ['Red Banjo Pizza serves sandwiches, pasta and salads alongside its pizza, with a full bar.', MOVINGUTAH_DINING],
      ['Red Banjo Pizza offers a 12-inch crust made without gluten, baked in shared ovens.', MOVINGUTAH_DINING],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'high-west-saloon',
    name: 'High West Distillery & Saloon',
    group: 'Eating',
    skiAccess: 'ski-in-ski-out',
    address: '703 Park Ave, Park City, UT',
    neighborhood: 'Old Town',
    images: ['https://commons.wikimedia.org/wiki/Special:FilePath/HighWestSkiers.jpg?width=1200'],
    // OpenStreetMap's High West Saloon (way 242541174, owner, 2026-12-13),
    // 16 m from the earlier point.
    lat: 40.646576,
    lng: -111.498673,
    summary: 'A ski-in whiskey saloon in Old Town.',
    ...sourced([
      ['High West Saloon sits at the foot of Main Street, next to the Town Lift, per the Park City ski guide.', SKI_GUIDE],
      ['High West Saloon is a place for a meal or a whiskey to warm up after skiing, per the Park City ski guide.', SKI_GUIDE],
      ['High West Saloon can be reached on foot from Main Street, per the Park City ski guide.', SKI_GUIDE],
      ['High West Saloon on Park Avenue pours house whiskeys, cocktails and flights with mountain food for guests 21 and over.', MOVINGUTAH_DINING],
      ['High West Saloon occupies an old livery stable called The National Garage and the 1907 Ellsworth J. Beggs house.', HIGH_WEST_WIKI],
      ['The Ellsworth J. Beggs house beside High West Saloon is on the National Register of Historic Places.', HIGH_WEST_WIKI],
      ['High West distills its whiskey in Wanship, not at the Park Avenue saloon in Park City.', MOVINGUTAH_DINING],
      ["High West Saloon sits at the bottom of the Quittin' Time ski run next to the Town Lift.", HIGHWEST_ABOUT],
      ['High West Distillery & Saloon lights a fire outside on cold nights, per the Park City winter city guide.', WINTER_CITY_GUIDE],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'glitretind-stein-eriksen',
    name: 'Glitretind Restaurant, Stein Eriksen Lodge',
    group: 'Eating',
    skiAccess: 'ski-in-ski-out',
    address: '7700 Stein Way, Park City, UT',
    neighborhood: 'Deer Valley',
    lat: 40.62239,
    lng: -111.49147,
    googleMatch: { name: 'Glitretind', withinMeters: 400 },
    summary: "Stein Eriksen Lodge's mid-mountain dining room.",
    ...sourced([
      ["Glitretind is the dining room at Stein Eriksen Lodge in Deer Valley's Silver Lake area.", MOVINGUTAH_DINING],
      ["Glitretind's seasonal menus use local ingredients and come with sommelier wine pairings.", MOVINGUTAH_DINING],
    ]),
    free: false,
    typicalMinutes: 120,
  }),
  place({
    id: 'royal-street-cafe',
    name: 'Royal Street Café, Silver Lake Lodge',
    group: 'Eating',
    skiAccess: 'ski-in-ski-out',
    address: '7600 Royal St, Park City, UT',
    neighborhood: 'Deer Valley',
    lat: 40.62306,
    lng: -111.48858,
    summary: 'A mid-mountain café with deck dining at Silver Lake Lodge.',
    ...sourced([
      ["Royal Street Café sits mid-mountain at Deer Valley's Silver Lake Lodge, with table service on outdoor decks.", DV_ROYAL_STREET],
      ["Royal Street Café's menu includes Deer Valley's Turkey Chili, sandwiches, salads and desserts.", DV_ROYAL_STREET],
      ['Royal Street Café cooks American and international dishes at Silver Lake Lodge.', DV_ROYAL_STREET],
      ['Royal Street Café scoops housemade ice cream from Deer Valley Creamery.', DV_ROYAL_STREET],
      ["Royal Street Café serves wine, beer and seasonal cocktails, and has a children's menu.", DV_ROYAL_STREET],
    ]),
    free: false,
    typicalMinutes: 75,
  }),
  place({
    id: 'lookout-cabin-park-city',
    name: 'Lookout Cabin',
    group: 'Eating',
    skiAccess: 'lift-only',
    // OpenStreetMap's Lookout Cabin (way 1072075417) gives its address as
    // Lift Road, Summit County (Nominatim, 2026-12-09).
    address: 'Lift Road, Summit County, UT',
    neighborhood: 'Park City Mountain',
    lat: 40.683255,
    lng: -111.575235,
    summary: 'A restaurant on Park City Mountain, reached by lift.',
    ...sourced([]),
    free: false,
    typicalMinutes: 75,
  }),
  // Eating: 30 restaurants added 2026-12-08 (see the note at the top).
  place({
    id: 'nosh-park-city',
    name: 'Nosh',
    group: 'Eating',
    address: '1890 Bonanza Dr #112, Park City, UT',
    neighborhood: 'Bonanza Park',
    // OpenStreetMap's Nosh (node 12136165934).
    lat: 40.66126,
    lng: -111.49983,
    summary: 'A Mediterranean and Middle Eastern counter-service restaurant in Bonanza Park.',
    ...sourced([
      ['Nosh serves food inspired by the Mediterranean and Middle East, making its hummus, falafel, sauces, pickles and desserts in-house.', NOSHPC_HOME],
      ['Nosh is a fast-casual spot where guests order at the counter and a server brings the food to the table.', NOSHPC_ABOUT],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'big-dipper-park-city',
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
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'the-bridge-cafe-and-grill',
    name: 'The Bridge Cafe & Grill',
    group: 'Eating',
    address: 'upper deck, 825 Main St, Park City, UT',
    neighborhood: 'Main Street',
    // OpenStreetMap's The Bridge Cafe and Grill (node 2366154287).
    lat: 40.64764,
    lng: -111.49877,
    summary: 'A Brazilian-American cafe at the Town Lift.',
    ...sourced([
      ['The Bridge Cafe & Grill serves American food with a Brazilian flair.', THEBRIDGECAFEANDGRILL_HOME],
      ['The Bridge Cafe & Grill sits at the bottom of the Town Lift on Main Street, with ski-in, ski-out access to its front door in winter.', THEBRIDGECAFEANDGRILL_HOME],
      ['The Bridge Cafe & Grill was opened in 2008 by Emerson Oliveira and is named for the ski bridge beside it at the Town Lift.', PARKRECORD_BRIDGE_CAFE],
      ["The Bridge Cafe & Grill has a full bar that serves the caipirinha, Brazil's national cocktail, along with local Utah beers.", THEBRIDGECAFEANDGRILL_HOME],
      ["The Bridge Cafe & Grill's deck sits next to the Town Lift, and its menu runs from burgers to Brazilian food, per the Park City winter city guide.", WINTER_CITY_GUIDE],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'five5eeds',
    name: 'Five5eeds',
    group: 'Eating',
    address: '1600 Snow Creek Dr EF, Park City, UT',
    neighborhood: 'Snow Creek',
    // OpenStreetMap's Five5eed (node 2417990134).
    lat: 40.66253,
    lng: -111.50976,
    summary: 'An Australian-style cafe on Snow Creek Drive.',
    ...sourced([
      ['Five5eeds is a cafe on Snow Creek Drive whose menu uses local, seasonal produce with a nod to the Australian food culture its team comes from.', FIVE5EEDS_HOME],
      ['Five5eeds was founded by Andrew and Tiffiny Percy.', PCCHAMBER_FIVE5EEDS],
      ['Five5eeds makes its baked goods in house.', FEMALEFOODIE_PC],
      ['Five5eeds serves a hotcake topped with mixed berries, lemon-infused mascarpone, nuts and seeds.', FEMALEFOODIE_PC],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'ruths-chris-park-city',
    name: "Ruth's Chris Steak House",
    group: 'Eating',
    address: '2001 Park Ave, Park City, UT',
    neighborhood: 'Park Ave',
    // OpenStreetMap's Ruth's Chris Steak House (node 4468626616).
    lat: 40.66217,
    lng: -111.51364,
    summary: 'A steakhouse in the Hotel Park City on Park Avenue.',
    ...sourced([
      ["Ruth's Chris Steak House in Park City is located in the lobby of the Hotel Park City.", RUTHSCHRIS_PARK_CITY],
      ["Ruth's Chris Steak House in Park City is within walking distance of Park City Mountain Resort and the Park City Public Golf Course.", RUTHSCHRIS_PARK_CITY],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'sterling-steak-and-lounge',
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
      ['Sterling Steak & Lounge pairs steakhouse dining with live music, including a house band that plays mostly 1970s and 1980s rock.', PCSTYLE_STERLING],
      ['Sterling Steak & Lounge seats up to 150 people in its dining area and 80 to 100 in its lounge.', PCSTYLE_STERLING],
      ['Sterling Steak & Lounge offers a la carte steaks along with game such as bison, prime rib and a seafood menu.', PCSTYLE_STERLING],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'twisted-fern',
    name: 'Twisted Fern',
    group: 'Eating',
    address: '1300 Snow Creek Dr Ste RS, Park City, UT',
    neighborhood: 'Snow Creek',
    // OpenStreetMap's Twisted Fern (node 9898647645).
    lat: 40.66203,
    lng: -111.50766,
    summary: 'A New American restaurant on Snow Creek Drive.',
    ...sourced([
      ['Twisted Fern focuses on serving minimally processed real food.', TWISTEDFERN_ABOUT],
      ['Twisted Fern sits beside The Market grocery store on Snow Creek Drive, away from Main Street.', FEMALEFOODIE_PC],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'kuchu-shabu-park-city',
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
      ['Kuchu Shabu serves Japanese hot pot, ramen, pho and poke bowls.', PARKCITYMAG_KUCHU_SHABU],
      ['At Kuchu Shabu, guests can cook their own meal with traditional shabu shabu, a name meaning "swish swish" in Japanese.', PARKCITYMAG_KUCHU_SHABU],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'baan-thai-park-city',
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
      ['Baan Thai Cuisine & Bar has a full bar with a cocktail menu.', MOUNTAIN_PC_BAAN_THAI],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'sammys-bistro',
    name: "Sammy's Bistro",
    group: 'Eating',
    address: '1890 Bonanza Dr #100, Park City, UT',
    neighborhood: 'Bonanza Park',
    // OpenStreetMap's Sammy's Bistro (node 6186751341).
    lat: 40.66126,
    lng: -111.50073,
    summary: 'An American bistro in Bonanza Park.',
    ...sourced([
      ["Sammy's Bistro began as a booth at the Park Silly Sunday Market.", SAMMYSBISTRO_OUR_STORY],
      ["Sammy's Bistro was featured twice on the TV show Diners, Drive-Ins and Dives.", SAMMYSBISTRO_OUR_STORY],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'vessel-kitchen-park-city',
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
      ['Vessel Kitchen is a fast casual restaurant that cooks its menu from scratch and sources local ingredients when possible.', VESSELKITCHEN_ABOUT],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'hearth-and-hill-park-city',
    name: 'Hearth and Hill',
    group: 'Eating',
    address: '1153 Center Dr, Park City, UT',
    neighborhood: 'Kimball Junction',
    // OpenStreetMap's Hearth and Hill (node 10101985499).
    lat: 40.72045,
    lng: -111.53918,
    summary: 'A New American restaurant in Kimball Junction.',
    ...sourced([
      ['Hearth and Hill opened in Kimball Junction in 2018.', HEARTH_HILL_OUR_STORY],
      ['Hearth and Hill serves contemporary American and globally inspired cuisine.', HEARTH_HILL_OUR_STORY],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'nelson-cottage-high-west',
    name: 'The Nelson Cottage by High West',
    group: 'Eating',
    address: '651 Park Ave, Park City, UT',
    neighborhood: 'Old Town',
    // OpenStreetMap's The Nelson Cottage (node 11244809371).
    lat: 40.64622,
    lng: -111.49838,
    summary: 'A New American tasting-menu restaurant on Park Avenue in Old Town.',
    ...sourced([
      ['The Nelson Cottage by High West serves a seasonal prix-fixe menu with optional High West whiskey pairings.', HIGHWEST_COTTAGE],
      ['The Nelson Cottage sits just steps from the High West Saloon in downtown Park City.', HIGHWEST_COTTAGE],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'yuki-yama-sushi',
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
      ['Yuki Yama Sushi pours a long list of sake, the Japanese rice wine, per the Park City winter city guide.', WINTER_CITY_GUIDE],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'kaneo-park-city',
    name: 'KANEO',
    group: 'Eating',
    address: '508 Main St, Park City, UT',
    neighborhood: 'Main Street',
    // OpenStreetMap's Kaneo (node 2331087099).
    lat: 40.64435,
    lng: -111.49605,
    summary: 'A Mediterranean restaurant on Main Street.',
    ...sourced([
      ['KANEO serves Mediterranean-inspired cuisine and takes its name from a region of North Macedonia.', KANEO_ABOUT],
      ['KANEO occupies the Main Street space formerly known as The Brick.', VISITPC_KANEO],
      ['KANEO has a two-story space with several dining rooms, a bar and lounge, and an outdoor deck.', VISITPC_KANEO],
      ["KANEO's menu includes vegan and vegetarian choices alongside lamb chops, wild game and seafood dishes.", KANEO_ABOUT],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'fletchers-park-city',
    name: "Fletcher's",
    group: 'Eating',
    address: '562 Main St, Park City, UT',
    neighborhood: 'Main Street',
    // OpenStreetMap's Fletcher's (way 227957949).
    lat: 40.64531,
    lng: -111.49659,
    summary: 'An American restaurant on Main Street.',
    ...sourced([
      ["Fletcher's is named after a rescue dog, Fletcher.", FLETCHERSPC_ABOUT],
      ["Fletcher's sources grass-fed steaks from New Zealand and seasonal produce from PaMaws Organic Farm.", PCSC_BOBEREK],
      ["Fletcher's has a Library Lounge where cocktails are served by the fire.", FLETCHERSPC_HOME],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'saltbox-park-city',
    name: 'Saltbox',
    group: 'Eating',
    address: '1782 Prospector Ave, Park City, UT',
    neighborhood: 'Prospector',
    // OpenStreetMap's Salt Box (node 2104849682).
    lat: 40.66245,
    lng: -111.49848,
    summary: 'An eatery and catering kitchen on Prospector Avenue.',
    ...sourced([
      ['Saltbox was previously known as Riverhorse Provisions.', FEMALEFOODIE_PC],
      ['Saltbox cooks with local, sustainable and organic produce.', SALTBOXPC_HOME],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'matilda-park-city',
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
      ['Matilda serves house-made sourdough pizza and shareable plates.', PARKRECORD_CULINARY_2026],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'courchevel-bistro',
    name: 'Courchevel Bistro',
    group: 'Eating',
    address: '201 Heber Ave, Park City, UT',
    neighborhood: 'Old Town',
    // OpenStreetMap's Courchevel Bistro (node 1937258411).
    lat: 40.64642,
    lng: -111.49693,
    summary: 'A French bistro where Main Street meets Heber Avenue.',
    ...sourced([
      ["Courchevel Bistro is named for Park City's sister city in the French Alps.", COURCHEVELBISTRO_HOME],
      ['Courchevel Bistro is in the historic Coal & Lumber building where Main Street meets Heber Avenue.', COURCHEVELBISTRO_HOME],
      ['Courchevel Bistro serves French-European inspired cuisine made with local ingredients.', COURCHEVELBISTRO_HOME],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'billy-blancos',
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
    name: "Davanza's",
    group: 'Eating',
    address: '690 Park Ave, Park City, UT',
    neighborhood: 'Old Town',
    // OpenStreetMap's Davanza's Pizza (way 227967962).
    lat: 40.64652,
    lng: -111.49816,
    summary: 'A pizza and burger counter on Park Avenue in Old Town.',
    ...sourced([
      ["Davanza's is a short walk from the Town Lift and near Main Street.", DAVANZAS_HOME],
      ["Davanza's serves comfort food in an order-at-the-counter setting.", DAVANZAS_HOME],
      ["Davanza's bottles its Utah fry sauce under the name Park City Sauce Co.", DAVANZAS_HOME],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'fuego-bistro-and-pizzeria',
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
      ["Butcher's Chop House & Bar is a steakhouse serving steaks, seafood, chops and pasta.", BUTCHERSCHOPHOUSE_HOME],
      ["Butcher's Chop House & Bar has a family dining room, a separate wood-paneled whiskey bar for guests 21 and over, and a patio with mountain views.", BUTCHERSCHOPHOUSE_HOME],
      ["Butcher's Chop House & Bar opened in 2003.", PARKRECORD_BUTCHERS],
      ["Butcher's Chop House & Bar trims whole loins of beef in house.", PARKRECORD_BUTCHERS],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'freshies-lobster-park-city',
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
      ['Freshies Lobster Co. ships Maine lobster that is caught, cooked and shelled in Maine and arrives in Salt Lake City the next morning.', FRESHIESLOBSTERCO_ABOUT],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'grappa-park-city',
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
      ["Grappa occupies an old three-story house on Park City's Main Street, per the Park City winter city guide.", WINTER_CITY_GUIDE],
      ['Grappa keeps a large wine list, per the Park City winter city guide.', WINTER_CITY_GUIDE],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'bartolos-park-city',
    name: "Bartolo's",
    group: 'Eating',
    address: '1241 Center Dr L100, Park City, UT',
    neighborhood: 'Kimball Junction',
    // OpenStreetMap's Bartolo's (node 4296767312).
    lat: 40.72163,
    lng: -111.539,
    summary: 'An Italian kitchen in Kimball Junction.',
    ...sourced([
      ["Bartolo's serves house-made pasta and freshly baked focaccia.", BARTOLOS_HOME],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'purple-sage-park-city',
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
      ['Cortona Italian Cafe bases its menu on classics from Cortona in Tuscany.', CASAGO_CORTONA],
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
      ['The Hirsch is the restaurant inside Goldener Hirsch on Royal Street in Deer Valley.', AUBERGE_HIRSCH_DINE],
      ['The Hirsch wine list is anchored by Austrian wines, joined by selections from Jura, Savoie and Alsace.', AUBERGE_HIRSCH_DINE],
    ]),
    free: false,
    typicalMinutes: 90,
  }),
  place({
    id: 'tupelo-park-city',
    name: 'Tupelo',
    group: 'Eating',
    address: '1500 Kearns Blvd, Park City, UT',
    neighborhood: 'Kearns Blvd',
    // OpenStreetMap's tupelo Park City (node 5122448921).
    lat: 40.66388,
    lng: -111.50008,
    summary: 'A New American restaurant on Kearns Boulevard.',
    ...sourced([
      ['Tupelo opened on Historic Main Street in 2015 and later moved to Kearns Boulevard.', TUPELO_OUR_STORY],
      ['Tupelo pairs globally inspired cooking with American ingredients, including produce from Utah farms.', TUPELO_OUR_STORY],
    ]),
    free: false,
    typicalMinutes: 90,
  }),

  // Viewpoint
  place({
    id: 'guardsman-pass-overlook',
    name: 'Guardsman Pass Overlook',
    group: 'Viewpoint',
    address: 'SR-190 / SR-224, Guardsman Pass',
    neighborhood: 'Wasatch Crest',
    // OpenStreetMap's Guardsman Pass summit (mountain_pass, node 3087386549).
    lat: 40.606735,
    lng: -111.554929,
    // Google's overlook listing may sit off the pass summit pinned here.
    googleMatch: { name: 'Guardsmans Pass Overlook', withinMeters: 1500 },
    summary: 'A high mountain pass on the Wasatch Crest.',
    ...sourced([
      ['Guardsman Pass crosses the Wasatch Mountains at an elevation of 9,717 feet.', GUARDSMAN_WIKI],
      ['Guardsman Pass lies just south of Tri-County Peak, where Summit, Wasatch and Salt Lake counties meet.', GUARDSMAN_WIKI],
      ['Guardsman Pass Road links Big Cottonwood Canyon with Park City and Midway over the Wasatch Mountains.', GUARDSMAN_WIKI],
      ['In late September 2018, Wasatch County paved the last unpaved stretch of the road over Guardsman Pass.', GUARDSMAN_WIKI],
      ['Guardsman Pass sits between the Wasatch National Forest to the west and the Bonanza Flats backcountry to the east.', GUARDSMAN_WIKI],
    ]),
    // Closed November through May: never a Christmas-week suggestion.
    seasonalClosure: { fromMonth: 11, toMonth: 5, source: SKYSYNC_PC },
    free: true,
    typicalMinutes: 30,
  }),
  place({
    id: 'mcpolin-farm',
    name: 'McPolin Farm',
    group: 'Viewpoint',
    address: '3000 UT-224, Park City, UT',
    neighborhood: 'SR-224 corridor',
    images: ['https://commons.wikimedia.org/wiki/Special:FilePath/McPolin_Farmstead_Park_City_Utah.jpeg?width=1200'],
    // OpenStreetMap's McPolin Barn (way 707072442); the owner's point was
    // 610 m east of it.
    lat: 40.677228,
    lng: -111.527224,
    checkInRadiusMeters: 250,
    summary: 'A historic white barn and farmstead on the drive into town.',
    ...sourced([
      ['McPolin Farm is a white barn and early-1900s farmstead at the entrance to Park City, per the Park City ski guide.', SKI_GUIDE],
      ['McPolin Farm is a stop for photos and a walk in the open space, per the Park City ski guide.', SKI_GUIDE],
      ['McPolin Farm sits on SR-224, between Mountain Village and Canyons Village, per the Park City ski guide.', SKI_GUIDE],
      ['McPolin Farmstead lies on the northern edge of Park City, on the west side of Highway 224.', MCPOLIN_WIKI],
      ["McPolin Farmstead's buildings date from about 1921 and later, including the dairy barn called the White Barn.", MCPOLIN_WIKI],
      ['The White Barn at McPolin Farmstead covers a footprint of about 100 by 35 feet.', MCPOLIN_WIKI],
      ['McPolin Farmstead was listed on the National Register of Historic Places in 2003.', MCPOLIN_WIKI],
      ['The McPolin Farm Nature Trail starts at the farm beside State Route 224 in Park City.', BESTOFPC_FREE],
    ]),
    free: true,
    typicalMinutes: 30,
  }),
  place({
    id: 'jordanelle-state-park-hailstone',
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
      ['Hailstone is a recreation area of Jordanelle State Park, along with Rock Cliff and Ross Creek.', JORDANELLE_PARK],
      ['Jordanelle State Park opened on June 29, 1995, beside the new Jordanelle Reservoir.', JORDANELLE_WIKI],
      ['Building Jordanelle Dam, from 1987 to 1993, submerged the towns of Keetley, Hailstone and Jordanelle.', JORDANELLE_WIKI],
      ['Jordanelle Reservoir is fed by the Provo River and supplies water to Wasatch, Utah and Salt Lake counties.', JORDANELLE_PARK],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'round-valley-quinns-junction',
    name: "Round Valley, Quinn's Junction Trailhead",
    group: 'Viewpoint',
    address: 'Gillmor Way, Park City, UT',
    neighborhood: "Quinn's Junction",
    lat: 40.67942,
    lng: -111.47004,
    checkInRadiusMeters: 300,
    summary: 'Open trails for snowshoeing and cross-country skiing in winter.',
    ...sourced([
      ['Round Valley, minutes from downtown Park City, has maintained trails for snowshoeing and cross-country skiing.', QUARTZ_DECEMBER],
      ['Round Valley trails cross open meadows with mountain views and wind through aspen and pine forest.', QUARTZ_DECEMBER],
    ]),
    free: true,
    typicalMinutes: 90,
  }),
  place({
    id: 'swaner-preserve-ecocenter',
    name: 'Swaner Preserve & EcoCenter',
    group: 'Viewpoint',
    address: '1258 Center Dr, Park City, UT',
    neighborhood: 'Kimball Junction',
    lat: 40.721755,
    lng: -111.537981,
    checkInRadiusMeters: 250,
    summary: 'A wetland nature preserve and education center.',
    ...sourced([
      ['The Swaner Preserve & EcoCenter is a nature preserve of more than 1,000 acres and an educational center.', SWANER_WIKI],
      ['The Swaner Preserve began in 1993 with a gift of 190 acres in memory of Leland Swaner.', SWANER_WIKI],
      ['The white barn on the Swaner Farm was built in 1933 by the Fletcher family.', SWANER_WIKI],
      ['Architect Soren Simonsen designed the Swaner EcoCenter to meet LEED platinum certification.', SWANER_WIKI],
      ['In January 2010, Utah State University and the Swaner board announced the preserve and EcoCenter would transfer to USU.', SWANER_WIKI],
    ]),
    free: false,
    typicalMinutes: 60,
  }),

  // Museum
  place({
    id: 'park-city-museum',
    name: 'Park City Museum',
    group: 'Museum',
    address: '528 Main St, Park City, UT',
    neighborhood: 'Main Street',
    images: ['https://commons.wikimedia.org/wiki/Special:FilePath/Park_City_Museum_in_Park_City_Utah.JPG?width=1200'],
    // OpenStreetMap's Park City Museum (way 227960352); the owner's point
    // was 170 m south, by Miner's Park.
    lat: 40.644603,
    lng: -111.49607,
    summary: 'Silver-mining to ski-town history on Main Street.',
    ...sourced([
      ["Park City Museum is the town's history museum, inside the 1885 City Hall on Main Street, per the Park City ski guide.", SKI_GUIDE],
      ['Park City Museum shows mining and ski exhibits and the old territorial jail in the basement, per the Park City ski guide.', SKI_GUIDE],
      ['Park City Museum can be reached on foot from anywhere on Main Street, per the Park City ski guide.', SKI_GUIDE],
      ['In February 2026, the Park City Museum became a Smithsonian Affiliate.', PCSC_MUSEUMS],
      ["The Park City Museum's interactive exhibits explore the region's mining past and the Skier Subway.", PCSC_MUSEUMS],
      ['The Park City Museum keeps the original territorial jail in the basement of the old City Hall.', PCSC_MUSEUMS],
      ['The Park City Museum on Main Street occupies a building that once housed City Hall.', VISITUTAH_ARTS],
      ['The Park City Museum displays a refurbished 1926 fire engine.', VISITUTAH_ARTS],
      ['The Park City Museum shows a seat from the mine train that once carried skiers into the mountain.', HPCA_HISTORY],
      ["Park City Museum's City Hall building kept its front facade and Territorial Jail through the Great Fire of 1898.", PCHISTORY_ABOUT],
      ["Visitors to the Park City Museum can sit in a real car from the skier's subway, the mine train that carried skiers about 3 miles into the mountain from 1963 to 1969, per the Park City winter city guide.", WINTER_CITY_GUIDE],
      ['After the mine train ride shown at the Park City Museum, a mine elevator lifted skiers more than 1,700 feet up to the snow, per the Park City winter city guide.', WINTER_CITY_GUIDE],
      ['The Park City Historic Mine Route, a 7-mile walking loop with 24 stops about the old mines, starts at the Park City Museum, per the Park City winter city guide.', WINTER_CITY_GUIDE],
      ["The Park City Museum's building gained a whistle tower on its roof in 1901, per the Park City winter city guide.", WINTER_CITY_GUIDE],
      ['The Park City Museum keeps its rooms cold, especially the basement jail, to protect its old objects, per the Park City winter city guide.', WINTER_CITY_GUIDE],
    ]),
    free: false,
    typicalMinutes: 75,
  }),
  place({
    id: 'utah-olympic-park',
    name: 'Utah Olympic Park',
    group: 'Museum',
    address: '3419 Olympic Pkwy, Park City, UT',
    neighborhood: 'Olympic Park',
    // OpenStreetMap's Utah Olympic Park (node 4029503397, owner,
    // 2026-12-13), 61 m from the earlier point (which the Alf Engen Ski
    // Museum keeps).
    lat: 40.712398,
    lng: -111.561888,
    checkInRadiusMeters: 300,
    images: [
      'https://commons.wikimedia.org/wiki/Special:FilePath/Utah%20Olympic%20Park%20%2839134317800%29.jpg?width=1200',
      'https://commons.wikimedia.org/wiki/Special:FilePath/Utah%20Olympic%20Park%20%2840235368574%29.jpg?width=1200',
      'https://commons.wikimedia.org/wiki/Special:FilePath/Utah%20Olympic%20Park%20%2826071181357%29.jpg?width=1200',
      'https://commons.wikimedia.org/wiki/Special:FilePath/Utah%20Olympic%20Park%20%2840902138522%29.jpg?width=1200',
    ],
    summary: 'A 2002 Olympic Winter Games venue with museums and a bobsled track.',
    ...sourced([
      ['Utah Olympic Park was the 2002 Olympic ski-jumping, bobsled, luge and skeleton venue, where athletes still train, per the Park City ski guide.', SKI_GUIDE],
      ['Utah Olympic Park is a place to see the ski-jump ramps, walk the grounds and visit the Alf Engen Ski Museum and the 2002 Olympic museum, per the Park City ski guide.', SKI_GUIDE],
      ['Utah Olympic Park can be reached by car or bus on SR-224, per the Park City ski guide.', SKI_GUIDE],
      ['Utah Olympic Park was a venue of the 2002 Olympic Winter Games.', UOP_WIKI],
      ['Visitors to Utah Olympic Park can ride the bobsled track, see freestyle shows, visit the museums and ride the zip line.', THETRAVEL_PC],
      ['In 2002, Utah Olympic Park hosted bobsleigh, skeleton, luge, ski jumping and Nordic combined events.', UOP_WIKI],
      ['Construction of Utah Olympic Park began after a groundbreaking ceremony on May 29, 1991.', UOP_WIKI],
      ['The bobsled and luge track at Utah Olympic Park was completed on December 28, 1996.', UOP_WIKI],
      ['The Utah Winter Sports Park took the name Utah Olympic Park in spring 2000.', UOP_WIKI],
      ['Utah Olympic Park houses the Alf Engen Ski Museum and the Eccles Salt Lake 2002 Olympic Winter Games Museum inside the Joe Quinney Winter Sports Center.', UOP_WIKI],
    ]),
    free: false,
    typicalMinutes: 120,
  }),
  place({
    id: 'alf-engen-ski-museum',
    name: 'Alf Engen Ski Museum',
    group: 'Museum',
    address: '3419 Olympic Pkwy, Park City, UT',
    neighborhood: 'Olympic Park',
    // Keeps the earlier Utah Olympic Park point: the museum is inside the same complex.
    lat: 40.71272,
    lng: -111.5613,
    checkInRadiusMeters: 300,
    summary: 'Ski history of the Intermountain region, at Utah Olympic Park.',
    ...sourced([
      ['The Alf Engen Ski Museum covers the history of skiing in the Intermountain Region.', PCSC_MUSEUMS],
      ['The Alf Engen Ski Museum is inside the Joe Quinney Winter Sports Center at Utah Olympic Park.', ALF_ENGEN_WIKI],
      ['The Alf Engen Ski Museum had a soft opening on May 20, 2002.', ALF_ENGEN_WIKI],
      ['Life-size statues of Alf Engen and Joe Quinney were unveiled outside the Alf Engen Ski Museum on September 27, 2002.', ALF_ENGEN_WIKI],
      ["The Alf Engen Ski Museum displays trophies, medals, uniforms, skis and boots from the Engen family's careers.", ALF_ENGEN_WIKI],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'kimball-art-center',
    name: 'Kimball Art Center',
    group: 'Museum',
    address: '1251 Kearns Blvd, Park City, UT',
    neighborhood: 'Kearns Blvd',
    lat: 40.660523,
    lng: -111.504051,
    summary: 'A nonprofit community art center in Park City.',
    ...sourced([
      ['Bill Kimball founded the Kimball Art Center in 1976.', KIMBALL_ABOUT],
      ['The Kimball Art Center is a nonprofit that offers art exhibitions, classes and events in Park City.', KIMBALL_ABOUT],
      ['The Kimball Art Center offers international art exhibitions and educational programs open to the public.', PCSC_MUSEUMS],
    ]),
    free: true,
    typicalMinutes: 45,
  }),

  // Winter
  place({
    id: 'resort-center-ice-rink',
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
    name: 'Park City Ice Arena',
    group: 'Winter',
    address: '600 Gillmor Way, Park City, UT',
    neighborhood: "Quinn's Junction",
    lat: 40.682299,
    lng: -111.470698,
    summary: 'An indoor Olympic-size ice sheet with public skating.',
    ...sourced([
      ['The Park City Ice Arena is an indoor, year-round facility with an Olympic-size ice sheet.', PC_ICE_ARENA],
      ["The Park City Ice Arena offers open skate sessions, private lessons, group outings and children's camps.", PC_ICE_ARENA],
      ['Park City Municipal and the Snyderville Basin Special Recreation District developed the Park City Ice Arena together.', PC_ICE_ARENA],
      ['The Park City Ice Arena is the home rink of the Park City Pioneers ice hockey team.', ICE_ARENA_WIKI],
      ["The Park City Ice Arena and Sports Complex sits on Gillmor Way at Quinn's Junction.", PCMAG_WINTER],
    ]),
    free: false,
    typicalMinutes: 75,
  }),
  place({
    id: 'snowed-inn-sleigh-company',
    name: 'Snowed Inn Sleigh Company',
    group: 'Winter',
    address: '1310 Lowell Ave, Park City, UT',
    neighborhood: 'Mountain Village',
    lat: 40.65165,
    lng: -111.50616,
    // Google may list the lodge the sleighs ride up to, not this base.
    googleMatch: { name: 'Snowed Inn Sleigh', withinMeters: 1500 },
    summary: 'A horse-drawn sleigh ride up to a lodge dinner.',
    ...sourced([
      ["Snowed Inn Sleigh Company's horse-drawn sleighs carry guests up the slopes of Park City Mountain to its lodge for western-style dining with live music.", SNOWED_INN],
      ['Snowed Inn Sleigh Company offers horse-drawn sleigh rides with or without dinner.', SNOWED_INN],
      ["Snowed Inn Sleigh Company's lodge sits on the slopes of Park City Mountain Resort.", SNOWED_INN],
      ["Snowed Inn Sleigh Company's sleighs leave from the bottom of the PayDay lift at Mountain Village, per the Park City winter city guide.", WINTER_CITY_GUIDE],
      ["Snowed Inn Sleigh Company's horse-drawn sleighs are guided by a cowboy.", SNOWED_INN],
    ]),
    free: false,
    typicalMinutes: 180,
  }),
  place({
    id: 'viking-yurt',
    name: 'The Viking Yurt',
    group: 'Winter',
    address: '1345 Lowell Ave, Park City, UT',
    neighborhood: 'Park City Mountain',
    // The resort-base meeting point; the yurt itself is up the mountain.
    lat: 40.65191,
    lng: -111.50684,
    // Google may list the yurt up the mountain, not this base meeting point.
    googleMatch: { name: 'The Viking Yurt', withinMeters: 3000 },
    checkInRadiusMeters: 200,
    summary: 'A Nordic dinner in a yurt on the mountain.',
    ...sourced([
      ['Guests ride a sleigh up the mountain to the Viking Yurt for a six-course Nordic-inspired dinner.', MOVINGUTAH_DINING],
      ['The sleigh to the Viking Yurt climbs about 1,800 vertical feet in roughly 25 minutes.', MOVINGUTAH_DINING],
      ["The Viking Yurt's menu draws on European flavors and local, seasonal ingredients.", VIKING_YURT_HOME],
      ['The Viking Yurt has a baby grand piano, and a classical pianist plays during dinner.', VIKING_YURT_HOME],
      ['Guests set out for the Viking Yurt dinner from Mountain Village, the Park City Mountain base next to town, per the Park City winter city guide.', WINTER_CITY_GUIDE],
      ['The Viking Yurt serves one seating per evening for up to 40 guests.', VIKING_YURT_HOME],
    ]),
    free: false,
    typicalMinutes: 240,
  }),
  place({
    id: 'fireside-dining-empire-canyon',
    name: 'Fireside Dining, Empire Canyon Lodge',
    group: 'Winter',
    address: '9200 Marsac Ave, Park City, UT',
    neighborhood: 'Deer Valley',
    lat: 40.6152,
    lng: -111.50994,
    summary: 'A winter Alpine dinner with raclette at Deer Valley.',
    ...sourced([
      ['Fireside Dining serves an alpine-style four-course dinner from the stone fireplaces of Empire Canyon Lodge.', DV_FIRESIDE],
      ['Diners reach Fireside Dining at Empire Canyon Lodge by car via Marsac Avenue.', DV_FIRESIDE],
      ['Fireside Dining has a full bar with specialty cocktails, selected wines and imported beer.', DV_FIRESIDE],
    ]),
    free: false,
    typicalMinutes: 150,
  }),
];

// The ski guide's runs, lifts and lodges (2026-12-14) come after the
// owner's places, then the winter city guide's Mountain Village and Canyons
// Village places (2026-12-14, landmarks.parkcity.villages.js) and its Main
// Street and Pinebrook places (landmarks.parkcity.town.js).
export const PARK_CITY_LANDMARKS_BASE = [
  ...PLACES,
  ...buildSkiPlaces({ place, sourced }),
  ...buildVillagePlaces({ place, sourced }),
  ...TOWN_GUIDE_PLACES,
];

// `mission` (owner, 2026-12-14): every new and enriched ski guide place has
// one, from src/data/missions.parkcity.js (scripts/apply-parkcity-missions.mjs).
export const PARK_CITY_LANDMARKS = PARK_CITY_LANDMARKS_BASE.map((l) => (PARK_CITY_MISSIONS[l.id] ? { ...l, mission: PARK_CITY_MISSIONS[l.id] } : l));
