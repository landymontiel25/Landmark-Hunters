// Park City village places (owner, 2026-12-14): the Mountain Village and
// Canyons Village stops, restaurants and après spots of the Landmark
// Hunters "Park City Winter 2026-27 City Guide"
// (public/guides/Park-City-Winter-2026-27-City-Guide.pdf, pages 5 to 9),
// appended to PARK_CITY_LANDMARKS after the ski guide places.
//
// Coordinates are the owner's verified table (2026-12-14), used exactly.
// Each place notes its OpenStreetMap element. Points with no OSM element of
// their own carry a `pinNote` (DERIVED or UNVERIFIED) and must be checked
// against the resort map or an official listing before the flag comes off.
// Some share a point with another place (Bluebird Après Café and Legacy
// Lodge; Canyons Village Forum, Murdock's and Build-A-Bear; Ski Beach and
// the Orange Bubble Express base); the map fans those pins apart on screen
// (src/lib/fanOutPins.js).
//
// Guide facts cite the guide PDF (CITY_GUIDE) and come first. The guide is
// dated for the Winter 2026-27 season, so nothing here carries its hours,
// prices, parking or pass rules; seasonal items say "Winter 2026-27".
// Tours are facts, not pins: the Silver to Slopes tour is a fact on the
// Mountain Village Plaza.
//
// Built by a factory so it shares landmarks.parkcity.js's `place` and
// `sourced` helpers without an import cycle.
import { osmWay } from './landmarks.parkcity.ski.js';
import { CITY_GUIDE } from './landmarks.parkcity.town.js';

// The guide PDF's one URL lives in landmarks.parkcity.town.js.
export { CITY_GUIDE };
const osmNode = (id) => `https://www.openstreetmap.org/node/${id}`;
const usgs = (lat, lng) => `https://epqs.nationalmap.gov/v1/json?x=${lng}&y=${lat}&wkid=4326&units=Feet`;

const PCM_WIKI = 'https://en.wikipedia.org/wiki/Park_City_Mountain';
const CANYONS_WIKI = 'https://en.wikipedia.org/wiki/Canyons_Village_at_Park_City';
const SKIUTAH_GRAND_SUMMIT = 'https://www.skiutah.com/members/grand-summit-hotel/';
const CVMA_DIRECTORY = 'https://cvma.com/village-directory/';
const CVMA_EVENTS = 'https://cvma.com/events/';
const CVMA_FORUM_REMODEL = 'https://cvma.com/canyons-village-forum-remodel/';
const WESTGATE_PC = 'https://www.westgateresorts.com/hotels/utah/park-city/westgate-park-city-resort/';
const PIGPEN_HOME = 'https://www.pigpensaloon.com/';
const BAJA_HOME = 'https://www.bajaparkcity.com/';
const DOSOLAS_HOME = 'https://www.dosolasparkcity.com/';
const TOWNLIFT_LEGACY_MURAL = 'https://townlift.com/2026/10/new-mural-at-park-city-mountain-honors-sam-jackenthal-and-youth-mental-health/';
const TOWNLIFT_SNOW_DAY = 'https://townlift.com/2025/03/park-city-businesses-hit-the-slopes-chamber-snow-day-returns-march-27/';
const TOWNLIFT_PENDRY_OPENS = 'https://townlift.com/2022/02/pendry-park-city-officially-opens-in-canyons-village/';
const TOWNLIFT_PENDRY_APRES = 'https://townlift.com/2026/01/pendry-park-city-launches-four-distinct-apres-experiences-as-winter-arrives/';
const TOWNLIFT_DOSOLAS_OPENS = 'https://townlift.com/2022/07/dos-olas-cantina-opens-in-canyons-village/';
const TOWNLIFT_DRAFTS_COCKTAILS = 'https://townlift.com/2024/08/westgate-park-city-resort-spa-launches-cocktails-inspired-by-olympic-rings/';
const PARKRECORD_SEASON_2026 = 'https://www.parkrecord.com/2026/11/25/park-city-mountain-kicks-off-2026-27-season-with-new-investments-events-and-larger-than-life-campaign/';
const PARKRECORD_SIGNATURE_2023 = 'https://www.parkrecord.com/2023/12/12/signature-items-this-season-to-elevate-dining-at-park-city-mountain/';
const PARKRECORD_SNOW_DAY = 'https://www.parkrecord.com/2025/03/28/chamber-snow-day-unearths-park-citys-mining-history/';
const PARKRECORD_PEAK_SEASON = 'https://www.parkrecord.com/2026/07/01/peak-season/';
const PARKRECORD_ADVENTURE_PARK = 'https://www.parkrecord.com/2024/05/21/park-city-mountain-summer-programs-start-june-8-and-golf-starts-may-24/';
const PARKRECORD_OPENING_2024 = 'https://www.parkrecord.com/2024/11/20/park-city-mountain-opens-friday-with-at-least-325-acres/';
const PARKRECORD_TREE_LIGHTING_2024 = 'https://www.parkrecord.com/2024/11/27/park-city-mountains-8th-annual-holiday-tree-lighting-kicks-off-friday/';
const PARKRECORD_VIKING_YURT = 'https://www.parkrecord.com/2026/11/23/reservations-open-for-viking-yurt-dinner-and-sleigh-rides/';
const PARKRECORD_HARVEST_BASE = 'https://www.parkrecord.com/2024/10/04/pumpkin-spice-season-done-five-ways-wasatch-back-coffee-shops-roll-out-their-fall-drinks/';
const PARKRECORD_CORNER_STORE_SHOP = 'https://www.parkrecord.com/2020/07/20/park-city-restaurant-reimagines-space-with-convenience-store-a-coronavirus-influenced-model/';
// Rocket Fizz Park City's welcome post for its new Canyons Village neighbor
// (2026-11-10).
const ROCKETFIZZ_BUILD_A_BEAR = 'https://rocketfizz.com/%f0%9f%90%bb-rocket-fizz-park-city-welcomes-build-a-bear-to-canyons-village-%f0%9f%9a%80%f0%9f%8d%ac/';
const PARKRECORD_CORNER_STORE_FOUNDER = 'https://www.parkrecord.com/2021/11/25/former-park-city-council-member-pens-memoir-about-his-adventures-while-fighting-cancer/';

const MV = { address: '1345 Lowell Ave, Park City, UT', neighborhood: 'Mountain Village' };
const CV = { address: '4000 Canyons Resort Dr, Park City, UT', neighborhood: 'Canyons Village' };
const PENDRY = { address: '2417 W High Mountain Rd, Park City, UT', neighborhood: 'Canyons Village' };
const WESTGATE = { address: '3000 Canyons Resort Dr, Park City, UT', neighborhood: 'Canyons Village' };

export function buildVillagePlaces({ place, sourced }) {
  const MOUNTAIN_VILLAGE = [
    place({
      id: 'mountain-village-plaza-eagle-statue',
      name: 'Mountain Village Plaza & Eagle Statue',
      group: 'Winter',
      ...MV,
      // DERIVED: the plaza center between Legacy Lodge and the PayDay base;
      // no OpenStreetMap element for the plaza or the statue.
      pinNote: 'DERIVED: plaza center between Legacy Lodge and the PayDay base; no OSM element for the plaza or the Eagle Statue. Verify against the resort map.',
      lat: 40.6510,
      lng: -111.5073,
      checkInRadiusMeters: 100,
      summary: 'The meeting point at the center of the Mountain Village base.',
      ...sourced([
        ['Mountain Village Plaza is the center of the Mountain Village base, and the Park City winter city guide says to meet groups at the Eagle Statue there by name.', CITY_GUIDE],
        ["Park City Mountain's Silver to Slopes mining tour starts at Mountain Village Plaza, per the Park City winter city guide.", CITY_GUIDE],
        ['The Silver to Slopes tour from Mountain Village Plaza is a guided ski tour to old mine buildings on the mountain, for skiers with some experience, per the Park City winter city guide.', CITY_GUIDE],
        ['The Eagle Statue at Mountain Village Plaza stands outside Legacy Lodge.', TOWNLIFT_SNOW_DAY],
        ['Mountain Village Plaza, which Park City Mountain calls Eagle Plaza, has a Kodiak waffle shack new in the Winter 2026-27 season.', PARKRECORD_SEASON_2026],
      ]),
      free: true,
      typicalMinutes: 15,
    }),
    place({
      id: 'legacy-lodge-park-city',
      name: 'Legacy Lodge',
      group: 'Ski',
      ...MV,
      // OpenStreetMap's Legacy Lodge (way 227992747).
      lat: 40.651263,
      lng: -111.506784,
      checkInRadiusMeters: 80,
      summary: 'The base lodge at Mountain Village, with a bar, a coffee counter and a fireplace.',
      ...sourced([
        ['Legacy Lodge is a base lodge at Mountain Village built of stone and wood, with a fireplace, per the Park City winter city guide.', CITY_GUIDE],
        ['Legacy Lodge houses Legends Bar & Grill and the Jupiter Java coffee counter, per the Park City winter city guide.', CITY_GUIDE],
        ['A 10-by-11-foot mural by artist Anna Nizhoni honoring Sam Jackenthal was unveiled on the outside of Legacy Lodge in 2026.', TOWNLIFT_LEGACY_MURAL],
        ['The Live Like Sam mural on Legacy Lodge is part of the Summit County Mural Project.', TOWNLIFT_LEGACY_MURAL],
        ['Guests for the Viking Yurt dinner board a snowcat-pulled sleigh at Legacy Lodge for a 25-minute ride up the mountain.', PARKRECORD_VIKING_YURT],
      ]),
      free: true,
      typicalMinutes: 30,
    }),
    place({
      id: 'legends-bar-and-grill-park-city',
      name: 'Legends Bar & Grill',
      group: 'Eating',
      ...MV,
      // OpenStreetMap's Legends Bar and Grill (node 2402837922), inside
      // Legacy Lodge.
      lat: 40.651158,
      lng: -111.507469,
      checkInRadiusMeters: 60,
      summary: 'A bar and grill inside Legacy Lodge at the Mountain Village base.',
      ...sourced([
        ['Legends Bar & Grill is inside Legacy Lodge at Mountain Village, with stone, wood and a fireplace, per the Park City winter city guide.', CITY_GUIDE],
        ['Legends Bar & Grill serves cauliflower wings, nachos and burgers, per the Park City winter city guide.', CITY_GUIDE],
        ['Legends Bar & Grill is on the ground floor of Legacy Lodge in the resort base area.', SKIUTAH_GRAND_SUMMIT],
        ['Legends Bar & Grill added a house-made cheese sauce to its nachos in the 2023-24 season.', PARKRECORD_SIGNATURE_2023],
        ['Legends Bar & Grill is mapped on OpenStreetMap as an American restaurant.', osmNode(2402837922)],
      ]),
      free: false,
      typicalMinutes: 60,
    }),
    place({
      id: 'jupiter-java-park-city',
      name: 'Jupiter Java',
      group: 'Eating',
      ...MV,
      // OpenStreetMap's Jupiter Java (node 2402837925), inside Legacy Lodge.
      lat: 40.651057,
      lng: -111.507683,
      checkInRadiusMeters: 60,
      summary: 'A coffee counter inside Legacy Lodge at the Mountain Village base.',
      ...sourced([
        ['Jupiter Java is a coffee counter inside Legacy Lodge at Mountain Village, per the Park City winter city guide.', CITY_GUIDE],
        ['Jupiter Java serves coffee and snacks before the lifts start, per the Park City winter city guide.', CITY_GUIDE],
        ['Jupiter Java serves locally roasted coffee, hot chocolate, herbal tea and pastries steps from the snow.', SKIUTAH_GRAND_SUMMIT],
        ['Park City Mountain lists Jupiter Java with Legacy Cafe and Legends Bar and Grill as its Mountain Village dining.', PARKRECORD_TREE_LIGHTING_2024],
        ['Jupiter Java is mapped on OpenStreetMap as a coffee shop.', osmNode(2402837925)],
      ]),
      free: false,
      typicalMinutes: 20,
    }),
    place({
      id: 'mountain-coaster-park-city',
      name: 'Mountain Coaster',
      group: 'Winter',
      ...MV,
      // OpenStreetMap's Mountain Coaster track (way 1079885832, track
      // center).
      lat: 40.64869,
      lng: -111.509159,
      checkInRadiusMeters: 150,
      summary: "A mountain coaster at the Mountain Village base, for people who don't ski.",
      ...sourced([
        ['The Mountain Coaster at Mountain Village is an activity for people who do not ski, per the Park City winter city guide.', CITY_GUIDE],
        ['Riders must be 137 cm tall to ride the Mountain Coaster alone, and smaller children ride with an adult, per the Park City winter city guide.', CITY_GUIDE],
        ["The Mountain Coaster twists through more than a mile of mountain terrain at Park City Mountain.", PARKRECORD_PEAK_SEASON],
        ["The Mountain Coaster is part of Park City Mountain's Adventure Park at Mountain Village, with the alpine slide.", PARKRECORD_ADVENTURE_PARK],
        ['The Mountain Coaster track is mapped on OpenStreetMap as a roller coaster at Mountain Village.', osmWay(1079885832)],
      ]),
      free: false,
      typicalMinutes: 30,
    }),
    place({
      id: 'flying-eagle-zipline-park-city',
      name: 'Flying Eagle Zipline',
      group: 'Winter',
      ...MV,
      // UNVERIFIED: the table's OSM ref (way 963534635) is the Snowed Inn
      // Sleigh Company building, not a zip line; no zip line is mapped near
      // the base. The point sits by the Mountain Coaster track.
      pinNote: 'UNVERIFIED: the table cites OSM way 963534635, which is the Snowed Inn Sleigh Company building, not a zip line; OSM maps no zip line at the base. Verify against the resort map.',
      lat: 40.647584,
      lng: -111.508659,
      checkInRadiusMeters: 150,
      summary: "A zip line at the Mountain Village base, for people who don't ski.",
      ...sourced([
        ['The Flying Eagle Zipline at Mountain Village is an activity for people who do not ski, per the Park City winter city guide.', CITY_GUIDE],
        ['The Park City winter city guide pairs the Flying Eagle Zipline with the Mountain Coaster as one Mountain Village stop that runs in winter when the weather allows.', CITY_GUIDE],
        ['Riders on the Flying Eagle Zipline soar above the slopes at Park City Mountain.', PARKRECORD_PEAK_SEASON],
        ["The Flying Eagle Zipline is part of Park City Mountain's Adventure Park at Mountain Village.", PARKRECORD_ADVENTURE_PARK],
        ['Park City Mountain offered the Flying Eagle Zipline with the Mountain Coaster as winter activities at the start of the 2024-25 ski season.', PARKRECORD_OPENING_2024],
      ]),
      free: false,
      typicalMinutes: 30,
    }),
    place({
      id: 'harvest-at-the-base',
      name: 'Harvest at the Base',
      group: 'Eating',
      address: '1385 Lowell Ave, Park City, UT',
      neighborhood: 'Mountain Village',
      // OpenStreetMap's Harvest at the Base (node 7164645461).
      lat: 40.651987,
      lng: -111.507749,
      checkInRadiusMeters: 60,
      summary: 'An Australian-style cafe at the Mountain Village base.',
      ...sourced([
        ['Harvest at the Base serves Australian-style dishes, per the Park City winter city guide.', CITY_GUIDE],
        ["Harvest at the Base's menu includes an omelette, chicken laksa (a spicy noodle soup) and banana bread, per the Park City winter city guide.", CITY_GUIDE],
        ['The Park City winter city guide points to Harvest at the Base for its coffee.', CITY_GUIDE],
        ['Harvest at the Base sits at the base of Park City Mountain, a stop for coffee and a meal on a ski day.', PARKRECORD_HARVEST_BASE],
        ['Harvest at the Base is mapped on OpenStreetMap as a cafe.', osmNode(7164645461)],
      ]),
      free: false,
      typicalMinutes: 60,
    }),
    place({
      id: 'pig-pen-saloon',
      name: 'Pig Pen Saloon',
      group: 'Eating',
      address: '1415 Lowell Ave, Park City, UT',
      neighborhood: 'Mountain Village',
      // OpenStreetMap's Pig Pen Saloon (node 4299141279).
      lat: 40.652454,
      lng: -111.508023,
      checkInRadiusMeters: 60,
      summary: 'A saloon with a deck next to the slope at Mountain Village.',
      ...sourced([
        ['Pig Pen Saloon is a busy bar next to the slope at Mountain Village, with a deck and a view, per the Park City winter city guide.', CITY_GUIDE],
        ['Pig Pen Saloon serves nachos with salsa, per the Park City winter city guide.', CITY_GUIDE],
        ['Pig Pen Saloon sits at the base of Park City Mountain Resort.', PIGPEN_HOME],
        ['Pig Pen Saloon calls itself the home of the Shot & Shirt.', PIGPEN_HOME],
        ['Pig Pen Saloon is named for a pig pen that once fed Silver King Mine workers.', PARKRECORD_SNOW_DAY],
      ]),
      free: false,
      typicalMinutes: 60,
    }),
    place({
      id: 'corner-store-pub-and-grill',
      name: 'The Corner Store Pub & Grill',
      group: 'Eating',
      ...MV,
      // OpenStreetMap's Corner Store Pub & Grill (node 4299141281).
      lat: 40.651194,
      lng: -111.506786,
      checkInRadiusMeters: 60,
      summary: 'A family-friendly pub and grill in the center of Mountain Village.',
      ...sourced([
        ['The Corner Store Pub & Grill in the center of Mountain Village serves burgers and Utah beer with live music, per the Park City winter city guide.', CITY_GUIDE],
        ['The Corner Store Pub & Grill is family-friendly and has a small shop inside, per the Park City winter city guide.', CITY_GUIDE],
        ['The Corner Store Pub & Grill has served Mountain Village for more than 30 years, per the Park City winter city guide.', CITY_GUIDE],
        ['The Corner Store Pub & Grill was founded by former Park City Council member Jim Doilney.', PARKRECORD_CORNER_STORE_FOUNDER],
        ['In 2020 The Corner Store Pub & Grill began building a convenience store on its downstairs level.', PARKRECORD_CORNER_STORE_SHOP],
      ]),
      free: false,
      typicalMinutes: 60,
    }),
    place({
      id: 'baja-cantina-park-city',
      name: 'Baja Cantina',
      group: 'Eating',
      address: '1355 Lowell Ave, Park City, UT',
      neighborhood: 'Mountain Village',
      // OpenStreetMap's Baja Cantina (node 2365232144).
      lat: 40.651535,
      lng: -111.50703,
      checkInRadiusMeters: 60,
      summary: 'A colorful Mexican restaurant at the Mountain Village base.',
      ...sourced([
        ['Baja Cantina is a colorful Mexican restaurant at Mountain Village, per the Park City winter city guide.', CITY_GUIDE],
        ['Baja Cantina serves beef brisket tacos, enchiladas and margaritas, per the Park City winter city guide.', CITY_GUIDE],
        ['Baja Cantina has served California-Mexican food in Park City since 1983.', BAJA_HOME],
        ["Baja Cantina has a kids' menu.", BAJA_HOME],
        ['Baja Cantina is mapped on OpenStreetMap as a Mexican restaurant.', osmNode(2365232144)],
      ]),
      free: false,
      typicalMinutes: 60,
    }),
    place({
      id: 'bluebird-apres-cafe',
      name: 'Bluebird Après Café',
      group: 'Eating',
      ...MV,
      // UNVERIFIED: no OpenStreetMap element; the guide puts it next to the
      // slope at Mountain Village, so it shares Legacy Lodge's point.
      pinNote: 'UNVERIFIED: no OSM element; the guide says next to the slope at Mountain Village, pin placed at Legacy Lodge. Verify the storefront.',
      lat: 40.651263,
      lng: -111.506784,
      checkInRadiusMeters: 100,
      summary: 'A quiet après-ski cafe with a deck next to the slope at Mountain Village.',
      ...sourced([
        ['Bluebird Après Café has a quiet deck for after the last run, per the Park City winter city guide.', CITY_GUIDE],
        ['Bluebird Après Café sits next to the slope at Mountain Village, per the Park City winter city guide.', CITY_GUIDE],
        ['Bluebird Après Café serves a mac and cheese bowl, per the Park City winter city guide.', CITY_GUIDE],
        ['Bluebird Après Café is an après-ski stop, a place for food and drinks after skiing, at the Mountain Village base, per the Park City winter city guide.', CITY_GUIDE],
      ]),
      free: false,
      typicalMinutes: 45,
    }),
  ];

  const CANYONS_VILLAGE = [
    place({
      id: 'canyons-village-forum',
      name: 'Canyons Village Forum',
      group: 'Winter',
      ...CV,
      // DERIVED: the plaza center by the Skyway upper terminal and the
      // Umbrella Bar; the Forum has no OpenStreetMap element of its own.
      pinNote: 'DERIVED: plaza center by the Skyway upper terminal and Umbrella Bar; no OSM element for the Forum. Verify against the village map.',
      lat: 40.6852,
      lng: -111.5564,
      checkInRadiusMeters: 100,
      summary: 'The main square of Canyons Village, with a stage and fire features.',
      ...sourced([
        ['Canyons Village Forum is the main square of Canyons Village, with a stage, per the Park City winter city guide.', CITY_GUIDE],
        ['In the Winter 2026-27 season, the Canyons Village Forum hands out Orange Bubble Bites, small donuts with orange, rosemary and honey, per the Park City winter city guide.', CITY_GUIDE],
        ['Silver Sky Nights bring live music, hot chocolate and fireworks to the Canyons Village Forum in the Winter 2026-27 season, per the Park City winter city guide.', CITY_GUIDE],
        ['The Canyons Village Forum remodel added heated pavers, raised seat walls and fire features between the Red Pine Gondola and the Orange Bubble Express.', CVMA_FORUM_REMODEL],
        ['Après at the Airstream, a pop-up après-ski spot with DJs, sits in the Canyons Village Forum by the Umbrella Bar.', CVMA_EVENTS],
      ]),
      free: true,
      typicalMinutes: 30,
    }),
    place({
      id: 'ski-beach-canyons',
      name: 'Ski Beach',
      group: 'Winter',
      ...CV,
      // DERIVED: at the Orange Bubble Express base station (OpenStreetMap
      // node 83867493), by The Farm's terrace; Ski Beach itself has no OSM
      // element.
      pinNote: 'DERIVED: pin at the Orange Bubble Express base station by The Farm terrace; no OSM element for Ski Beach. Verify against the village map.',
      lat: 40.686934,
      lng: -111.557052,
      checkInRadiusMeters: 100,
      summary: 'A gathering spot at the Canyons Village base with seats facing the slope.',
      ...sourced([
        ['Ski Beach is a gathering spot at the Canyons Village base with seats facing the slope, per the Park City winter city guide.', CITY_GUIDE],
        ['Ski Beach holds the base of the Orange Bubble Express and the terrace of The Farm restaurant, per the Park City winter city guide.', CITY_GUIDE],
        ['The Park City winter city guide suggests choosing a meeting point at Ski Beach and calling it by name.', CITY_GUIDE],
        ['Ski Beach was created in 2010 when Canyons moved the base terminal of the Red Pine Gondola to a new gathering area.', CANYONS_WIKI],
        ['Ski Beach is lined by the outdoor deck of Red Tail Grill.', SKIUTAH_GRAND_SUMMIT],
      ]),
      free: true,
      typicalMinutes: 20,
    }),
    place({
      id: 'orange-bubble-express-canyons',
      name: 'Orange Bubble Express',
      group: 'Lift',
      ski: true,
      ...CV,
      // OpenStreetMap's Orange Bubble Express (way 10160855); the pin is its
      // base station (node 83867493), the top its upper station (node
      // 1626464045). Elevations from the USGS 10 m terrain model.
      lat: 40.686934,
      lng: -111.557052,
      checkInRadiusMeters: 100,
      summary: 'A heated chairlift with orange bubble covers, from Ski Beach at Canyons Village.',
      ...sourced([
        ['Orange Bubble Express is a chairlift at Ski Beach in Canyons Village whose seats have orange covers that keep riders warm, per the Park City winter city guide.', CITY_GUIDE],
        ['Orange Bubble Express is a Doppelmayr CTEC high-speed quad chairlift installed in 2010.', PCM_WIKI],
        ['Orange Bubble Express is 8,709 feet long with a vertical rise of 1,523 feet.', PCM_WIKI],
        ['Orange Bubble Express is mapped on OpenStreetMap as a four-seat chairlift with a bubble cover and heated seats.', osmWay(10160855)],
        ['The top station of Orange Bubble Express stands at about 8,435 feet above sea level, per USGS elevation data.', usgs(40.68122, -111.587349)],
      ]),
      free: false,
      typicalMinutes: 15,
      lift: {
        type: 'chair',
        top: { lat: 40.68122, lng: -111.587349, elevFt: 8435 },
        baseElevFt: 6914,
        osmWay: osmWay(10160855),
        note: 'Pin at the base station by Ski Beach (OSM node 83867493); top station OSM node 1626464045.',
      },
    }),
    place({
      id: 'umbrella-bar-canyons',
      name: 'Umbrella Bar',
      group: 'Eating',
      ...CV,
      // OpenStreetMap's Umbrella Bar (way 354400130).
      lat: 40.684967,
      lng: -111.556468,
      checkInRadiusMeters: 60,
      summary: 'An outdoor après-ski bar with fire pits in the center of Canyons Village.',
      ...sourced([
        ['Umbrella Bar is an après-ski bar in the center of Canyons Village with fire pits, games, live music, burgers and local beer, per the Park City winter city guide.', CITY_GUIDE],
        ['Umbrella Bar is for guests 21 and over, per the Park City winter city guide.', CITY_GUIDE],
        ['Umbrella Bar can be reached on foot in ski boots from the Canyons Village gondolas, per the Park City winter city guide.', CITY_GUIDE],
        ['Umbrella Bar is a deck, food stand and beer bar serving burgers, sandwiches and local brews.', CVMA_DIRECTORY],
        ['Après at the Airstream, a pop-up with DJs, sets up in the Forum by the Umbrella Bar in the Winter 2026-27 season.', CVMA_EVENTS],
      ]),
      free: false,
      typicalMinutes: 60,
    }),
    place({
      id: 'pendry-park-city',
      name: 'Pendry Park City',
      group: 'Ski',
      skiAccess: 'ski-in-ski-out',
      ...PENDRY,
      // OpenStreetMap's Pendry Park City (way 992345959).
      lat: 40.683616,
      lng: -111.555404,
      checkInRadiusMeters: 80,
      summary: 'A ski-in, ski-out hotel on the slope in Canyons Village.',
      ...sourced([
        ['Pendry Park City is a hotel on the slope in Canyons Village with places to eat and drink called Après Pendry, KITA, Dos Olas Cantina and The Pool House, per the Park City winter city guide.', CITY_GUIDE],
        ["Pendry Park City's The Pool House is a rooftop bar in Canyons Village, per the Park City winter city guide.", CITY_GUIDE],
        ['The Sunrise Gondola starts next to Pendry Park City, per the Park City winter city guide.', CITY_GUIDE],
        ['Pendry Park City debuted in Canyons Village in February 2022 as a ski-in, ski-out resort.', TOWNLIFT_PENDRY_OPENS],
        ['Pendry Park City has a rooftop pool and a spa called Spa Pendry.', TOWNLIFT_PENDRY_OPENS],
      ]),
      free: false,
      typicalMinutes: 30,
    }),
    place({
      id: 'apres-pendry',
      name: 'Après Pendry',
      group: 'Eating',
      skiAccess: 'ski-in-ski-out',
      ...PENDRY,
      // OpenStreetMap's Après Pendry (node 14030490321), inside Pendry.
      lat: 40.683764,
      lng: -111.555845,
      checkInRadiusMeters: 60,
      summary: 'A fireside lounge inside Pendry Park City that skiers can ski right up to.',
      ...sourced([
        ['Après Pendry is a fireside lounge inside Pendry Park City with live music and plates to share, per the Park City winter city guide.', CITY_GUIDE],
        ['Skiers can ski right to the door of Après Pendry, per the Park City winter city guide.', CITY_GUIDE],
        ['Après Pendry is the European-inspired lobby lounge of Pendry Park City.', TOWNLIFT_PENDRY_OPENS],
        ['Après Pendry serves handcrafted coffee and cocktails, beer, wine and comfort food, with indoor and outdoor seating.', CVMA_DIRECTORY],
        ['Après Pendry has a terrace steps from the Sunrise Gondola.', TOWNLIFT_PENDRY_APRES],
      ]),
      free: false,
      typicalMinutes: 60,
    }),
    place({
      id: 'dos-olas-cantina',
      name: 'Dos Olas Cantina',
      group: 'Eating',
      ...PENDRY,
      // OpenStreetMap's Dos Olas (node 14039693616), at Pendry.
      lat: 40.683365,
      lng: -111.555969,
      checkInRadiusMeters: 60,
      summary: 'A Mexican cantina at Pendry Park City, next to the Sunrise Gondola.',
      ...sourced([
        ['Dos Olas Cantina is a Mexican restaurant at Pendry Park City, next to the Sunrise Gondola, with plates to share, per the Park City winter city guide.', CITY_GUIDE],
        ['Dos Olas Cantina serves mole, a rich Mexican sauce, per the Park City winter city guide.', CITY_GUIDE],
        ['Dos Olas Cantina has been in the plaza next to Pendry Park City since the summer of 2022.', TOWNLIFT_DOSOLAS_OPENS],
        ["Dos Olas Cantina's menu includes barbacoa nachos, tinga del pollo tacos and cauliflower con mole, with margaritas, tequilas and mezcals.", TOWNLIFT_DOSOLAS_OPENS],
        ["Dos Olas Cantina's dishes draw on traditional Mexican cooking and a coastal California take on it.", DOSOLAS_HOME],
      ]),
      free: false,
      typicalMinutes: 75,
    }),
    place({
      id: 'kita-pendry-park-city',
      name: 'KITA',
      group: 'Eating',
      ...PENDRY,
      // OpenStreetMap's KITA (node 14039032993), inside Pendry.
      lat: 40.683396,
      lng: -111.55561,
      checkInRadiusMeters: 60,
      summary: 'A Japanese steak and sushi restaurant inside Pendry Park City.',
      ...sourced([
        ['KITA is a Japanese steak and sushi restaurant with mountain views inside Pendry Park City, per the Park City winter city guide.', CITY_GUIDE],
        ['KITA is the sushi restaurant of Pendry Park City.', TOWNLIFT_PENDRY_OPENS],
        ['The name KITA is Japanese for north.', CVMA_DIRECTORY],
        ['KITA has indoor, outdoor and sushi bar seating.', CVMA_DIRECTORY],
        ["KITA's menus feature sushi, Japanese steakhouse dishes, ramen, sake and cocktails.", CVMA_DIRECTORY],
      ]),
      free: false,
      typicalMinutes: 90,
    }),
    place({
      id: 'drafts-burger-bar',
      name: 'Drafts Burger Bar',
      group: 'Eating',
      ...WESTGATE,
      // OpenStreetMap's Drafts Sports Bar & Grill (node 3603273008), at
      // Westgate.
      lat: 40.684718,
      lng: -111.555812,
      checkInRadiusMeters: 60,
      summary: 'A burger bar inside Westgate Park City, next to the Umbrella Bar.',
      ...sourced([
        ['Drafts Burger Bar is in Westgate Park City, next to the Umbrella Bar, per the Park City winter city guide.', CITY_GUIDE],
        ['Drafts Burger Bar serves burgers, ice-cream sundaes and more than 50 beers, per the Park City winter city guide.', CITY_GUIDE],
        ['Drafts Burger Bar is an indoor spot that suits a group, per the Park City winter city guide.', CITY_GUIDE],
        ['Drafts Burger Bar is a gastropub with hand-crafted burgers, wings and hand-spun milkshakes, and slope-side views of Park City Mountain.', CVMA_DIRECTORY],
        ['Drafts Burger Bar served cocktails inspired by the Olympic Rings during the 2024 Summer Olympics.', TOWNLIFT_DRAFTS_COCKTAILS],
      ]),
      free: false,
      typicalMinutes: 60,
    }),
    place({
      id: 'westgate-park-city',
      name: 'Westgate Park City',
      group: 'Ski',
      skiAccess: 'ski-in-ski-out',
      ...WESTGATE,
      // OpenStreetMap's Westgate Park City (way 251221966).
      lat: 40.684093,
      lng: -111.554475,
      checkInRadiusMeters: 80,
      summary: 'A ski-in, ski-out resort at the Canyons Village base.',
      ...sourced([
        ['Westgate Park City houses Drafts Burger Bar and Edge Steakhouse, across from Pendry Park City, per the Park City winter city guide.', CITY_GUIDE],
        ['Westgate Park City sits at the base of Canyons Village with ski-in, ski-out access to Park City Mountain.', WESTGATE_PC],
        ['Westgate Park City was built in 2002, with two more towers added in 2006.', WESTGATE_PC],
        ['Westgate Park City has a heated indoor and outdoor pool with a sauna and steam room.', WESTGATE_PC],
        ['Westgate Park City has a full-service spa called Serenity Spa.', CVMA_DIRECTORY],
      ]),
      free: false,
      typicalMinutes: 30,
    }),
    place({
      id: 'the-farm-canyons',
      name: 'The Farm',
      group: 'Eating',
      ...CV,
      // OpenStreetMap's The Farm (node 3601537693), in the Grand Summit
      // Hotel.
      lat: 40.685705,
      lng: -111.556474,
      googleMatch: { name: 'The Farm', withinMeters: 300 },
      checkInRadiusMeters: 60,
      summary: 'A slope-side restaurant in Canyons Village with a terrace over Ski Beach.',
      ...sourced([
        ['The Farm serves food from local farms, including burgers and steaks, per the Park City winter city guide.', CITY_GUIDE],
        ["The Farm's terrace looks over Ski Beach, across from the Red Pine Gondola, per the Park City winter city guide.", CITY_GUIDE],
        ['The Farm serves fresh, from-scratch, sustainably raised food in the Grand Summit Hotel.', SKIUTAH_GRAND_SUMMIT],
        ['The Farm has a slope-side dining room with an attached heated yurt.', CVMA_DIRECTORY],
        ["The Farm's après-ski lounge is for guests 21 and over.", CVMA_DIRECTORY],
      ]),
      free: false,
      typicalMinutes: 75,
    }),
    place({
      id: 'red-tail-grill-canyons',
      name: 'Red Tail Grill',
      group: 'Eating',
      ...CV,
      // OpenStreetMap's Red Tail Grill (node 3601537593), in the Grand
      // Summit Hotel.
      lat: 40.686239,
      lng: -111.556616,
      checkInRadiusMeters: 60,
      summary: 'A family-friendly grill in the Grand Summit Hotel, with a deck on Ski Beach.',
      ...sourced([
        ['Red Tail Grill in the Grand Summit hotel serves simple American food and is family-friendly, per the Park City winter city guide.', CITY_GUIDE],
        ['Red Tail Grill keeps a bar menu going late in the evening, per the Park City winter city guide.', CITY_GUIDE],
        ['Red Tail Grill serves tap house fare and has an outdoor deck on Ski Beach.', SKIUTAH_GRAND_SUMMIT],
        ["Red Tail Grill's outdoor terrace was rebuilt and doubled in size, with fire features and a fire hearth, in the Canyons Village Forum remodel.", CVMA_FORUM_REMODEL],
        ['Red Tail Grill has healthy options for kids and a selection of beer, wine and cocktails.', CVMA_DIRECTORY],
      ]),
      free: false,
      typicalMinutes: 60,
    }),
    place({
      id: 'murdocks-cafe-pizzeria',
      name: "Murdock's Café & Pizzeria",
      group: 'Eating',
      ...CV,
      // DERIVED: no OpenStreetMap element; the guide puts it in the Canyons
      // Village Forum, so it shares the Forum's point.
      pinNote: "DERIVED: no OSM element; the guide places it in the Canyons Village Forum, pin at the Forum. Verify the storefront.",
      lat: 40.6852,
      lng: -111.5564,
      checkInRadiusMeters: 100,
      summary: 'A grab-and-go cafe and pizzeria in the Canyons Village Forum.',
      ...sourced([
        ["Murdock's Café & Pizzeria is in the Canyons Village Forum, per the Park City winter city guide.", CITY_GUIDE],
        ["Murdock's Café & Pizzeria serves coffee, breakfast burritos, sandwiches and pizza, per the Park City winter city guide.", CITY_GUIDE],
        ["Murdock's Cafe & Pizzeria serves coffee, cocoa, pizza, salads, soups and sandwiches, with a focus on grab-and-go food.", CVMA_DIRECTORY],
        ["Murdock's Cafe is listed among Park City Mountain's dining spots as a grab-and-go counter.", SKIUTAH_GRAND_SUMMIT],
        ["Park City Mountain lists Murdock's with Red Pine Lodge, Red Tail Grill and Umbrella Bar as its Canyons Village dining.", PARKRECORD_TREE_LIGHTING_2024],
      ]),
      free: false,
      typicalMinutes: 30,
    }),
    place({
      id: 'edge-steakhouse-park-city',
      name: 'Edge Steakhouse',
      group: 'Eating',
      ...WESTGATE,
      // OpenStreetMap's Edge Steakhouse (node 2424618031), at Westgate.
      lat: 40.684254,
      lng: -111.555443,
      checkInRadiusMeters: 60,
      summary: 'A steakhouse with a large wine list inside Westgate Park City.',
      ...sourced([
        ['Edge Steakhouse is in Westgate Park City, across from Pendry Park City, per the Park City winter city guide.', CITY_GUIDE],
        ['Edge Steakhouse serves steaks with a large wine list, per the Park City winter city guide.', CITY_GUIDE],
        ['Edge Steakhouse is an American-style steakhouse that began serving at the end of 2012.', CVMA_DIRECTORY],
        ['Edge Steakhouse serves cuts of USDA Prime beef.', WESTGATE_PC],
        ['Edge Steakhouse runs an Edge 360 Dining Experience with tables set inside igloo structures.', WESTGATE_PC],
      ]),
      free: false,
      typicalMinutes: 120,
    }),
    place({
      id: 'build-a-bear-workshop-canyons',
      name: 'Build-A-Bear Workshop (Canyons Village)',
      group: 'Winter',
      ...CV,
      // DERIVED: no OpenStreetMap element; new in the village for the
      // Winter 2026-27 season, so it shares the Forum's point.
      pinNote: 'DERIVED: no OSM element; new in the village for Winter 2026-27 per the guide, pin at the Forum. Verify the storefront.',
      lat: 40.6852,
      lng: -111.5564,
      checkInRadiusMeters: 100,
      summary: 'A teddy bear workshop for families in Canyons Village.',
      ...sourced([
        ['Build-A-Bear Workshop is new in Canyons Village in the Winter 2026-27 season, per the Park City winter city guide.', CITY_GUIDE],
        ['The Park City winter city guide lists Build-A-Bear Workshop in Canyons Village as a family stop.', CITY_GUIDE],
        ['Build-A-Bear Workshop at Canyons Village gives families a hands-on way to make a keepsake from their day at Park City Mountain.', PARKRECORD_SEASON_2026],
        ['Build-A-Bear Workshop in Canyons Village opened in 2026, with a celebration in the fall of that year.', ROCKETFIZZ_BUILD_A_BEAR],
        ['Build-A-Bear Workshop in Canyons Village is a neighbor of Rocket Fizz Park City, a candy and toy shop in the village.', ROCKETFIZZ_BUILD_A_BEAR],
      ]),
      free: false,
      typicalMinutes: 45,
    }),
  ];

  return [...MOUNTAIN_VILLAGE, ...CANYONS_VILLAGE];
}
