// Park City ski guide places (owner, 2026-12-14): the runs, lifts and
// on-mountain lodges of the Landmark Hunters "Park City & Canyons Village,
// 2026 Winter Ski Edition" guide (public/guides/Park-City-Canyons-2026-Ski-Guide.pdf,
// text in public/guides/Park-City-Canyons-2026-Ski-Guide.txt), appended to
// PARK_CITY_LANDMARKS after the owner's places.
//
// Coordinates are the owner's verified points (2026-12-13): OpenStreetMap
// piste and aerialway geometry, elevations from the USGS 10 m terrain model.
// A run's pin is its check-in point (usually its bottom); `skiRun.top` is the
// top of its mapped course. A lift's pin is its base terminal. Each place
// notes its OSM way; the ones with no OSM element carry a `flag`.
//
// Guide facts cite the guide PDF (SKI_GUIDE). The guide is dated Saturday,
// December 12, 2026, so nothing here carries its day-specific status: no
// "open", no opening dates, no times of day, no snow, no grooming, no lift
// or trail counts. Only its evergreen parts are used: what a run or lift is,
// who it suits, how to get up and down it, and the five-run plan steps.
// Elevation facts cite the USGS Elevation Point Query Service for the point
// and give its value rounded to the foot (checked 2026-12-14).
//
// Built by a factory so it shares landmarks.parkcity.js's `place` and
// `sourced` helpers without an import cycle.

export const SKI_GUIDE = 'https://landmarkhunters.com/guides/Park-City-Canyons-2026-Ski-Guide.pdf';
export const osmWay = (id) => `https://www.openstreetmap.org/way/${id}`;
const usgs = (lat, lng) => `https://epqs.nationalmap.gov/v1/json?x=${lng}&y=${lat}&wkid=4326&units=Feet`;

export const SKIRESORT_LIFTS = 'https://www.skiresort.com/en/ski-resort/park-city/test-result/lifts-cable-cars/';
export const PCM_WIKI = 'https://en.wikipedia.org/wiki/Park_City_Mountain';
const PCMR_WIKI = 'https://en.wikipedia.org/wiki/Park_City_Mountain_Resort';
const CANYONS_RESORT_WIKI = 'https://en.wikipedia.org/wiki/Canyons_Resort';
const PCHISTORY_RUN_NAMES = 'https://parkcityhistory.org/how-more-ski-runs-at-treasure-mountains-now-pcmr-were-named/';
const PARKRECORD_RUN_NAMES = 'https://www.parkrecord.com/2016/01/13/how-ski-runs-at-treasure-mountains-now-park-city-were-named/';
const PCM_1993_2003 = 'https://www.parkcitymountain.com/blog/park-city-1993-2003.aspx';
const LIFTBLOG_THAYNES = 'https://liftblog.com/thaynes-park-city-ut/';
const LIFTBLOG_9990 = 'https://liftblog.com/ninety-nine-90-express-park-city-ut/';
export const VISITPC_TOWN_LIFT = 'https://www.visitparkcity.com/blog/stories/post/history-of-town-lift/';
const KPCW_SKYWAY = 'https://www.kpcw.org/ski-resorts/2026-03-26/park-city-mountain-to-begin-construction-as-winter-operations-end-for-season';
const CVMA_SUNRISE = 'https://cvma.com/sunrise-gondola-project/';
const PARKRECORD_HOT_SHOT = 'https://www.parkrecord.com/2025/11/18/employee-expertise-lays-the-foundation-for-new-ski-and-ride-school-zone-at-park-city-mountain/';
const PCM_MINERS_CAMP = 'https://www.parkcitymountain.com/explore-the-resort/during-your-stay/dining/miners-camp.aspx';
const PARKRECORD_SIGNATURE_2023 = 'https://www.parkrecord.com/2023/12/12/signature-items-this-season-to-elevate-dining-at-park-city-mountain/';
const PCM_MID_MOUNTAIN = 'https://www.parkcitymountain.com/explore-the-resort/during-your-stay/dining/mid-mountain.aspx';
const TOWNLIFT_THANKSGIVING = 'https://townlift.com/2026/11/thanksgiving-in-park-city-before-it-was-a-ski-town/';
const EVERETTPOTTER_MID_MOUNTAIN = 'https://www.everettpotter.com/2020/03/park-city-mountain-resort-transforms-its-historic-mid-mountain-lodge/';
const PCM_RED_PINE = 'https://www.parkcitymountain.com/explore-the-resort/during-your-stay/dining/red-pine-lodge.aspx';
const PCM_SUMMIT_HOUSE = 'https://www.parkcitymountain.com/explore-the-resort/during-your-stay/dining/summit-house.aspx';
const RMG_GRAND_SUMMIT = 'https://rockymountaingetaways.com/lodging/grand-summit-hotel/';
const SKIUTAH_GRAND_SUMMIT = 'https://www.skiutah.com/members/grand-summit-hotel/';

// Lift ids, so runs can name the lifts that serve them.
export const LIFT = {
  firstTime: 'first-time-lift-park-city',
  payDay: 'payday-express-park-city',
  tommyknocker: 'tommyknocker-carpet-park-city',
  bonanza: 'bonanza-express-park-city',
  mcconkeys: 'mcconkeys-express-park-city',
  thaynes: 'thaynes-lift-park-city',
  townLift: 'town-lift-plaza',
  silverlode: 'silverlode-express-park-city',
  pioneer: 'pioneer-lift-park-city',
  quicksilver: 'quicksilver-gondola-park-city',
  skyway: 'canyons-village-skyway',
  redPine: 'red-pine-gondola',
  sunrise: 'sunrise-gondola-canyons',
  saddleback: 'saddleback-express-canyons',
  highMeadow: 'high-meadow-express-canyons',
  ninety990: '9990-express-canyons',
  hotShot: 'hot-shot-carpet-canyons',
};

// The guide's going-up chain from Mountain Village to the McConkey's base.
const UP_TO_MCCONKEYS = 'ride PayDay Express from the Mountain Village base, ski Bonanza Access, ride Bonanza Express, ski Shortline down to the McConkey\'s base, then ride McConkey\'s Express';
const UP_TO_BONANZA = 'ride PayDay Express from the Mountain Village base, ski Bonanza Access to the bottom of Bonanza Express, then ride Bonanza Express to the top';

const PC = { address: 'Park City Mountain, Park City, UT', neighborhood: 'Park City Mountain' };
const CANYONS = { address: 'Canyons Village, Park City Mountain, Park City, UT', neighborhood: 'Canyons Village' };

export function buildSkiPlaces({ place, sourced }) {
  // photoFrom (owner, 2026-12-14): a run shows the photo of the lift that
  // serves it (its first listed lift; a run with no lift names one by hand),
  // captioned with the lift's name so it never passes for the run itself
  // (src/lib/photoFrom.js). A run's own stored photo, if it ever has one,
  // comes first.
  const run = ({ level, lifts, photoFrom, top, pinElevFt, osmWay: way, sections, guidePlan, note, flag, ...rest }) =>
    place({
      group: 'Run',
      ski: true,
      checkInRadiusMeters: 150,
      free: false,
      typicalMinutes: 20,
      ...rest,
      photoFrom: photoFrom || lifts[0],
      skiRun: {
        level,
        lifts,
        top,
        pinElevFt,
        osmWay: way ? osmWay(way) : null,
        ...(sections ? { sections } : {}),
        ...(guidePlan ? { guidePlan } : {}),
        note,
        ...(flag ? { flag } : {}),
      },
    });
  const lift = ({ type, top, baseElevFt, osmWay: way, osmName, note, flag, ...rest }) =>
    place({
      group: 'Lift',
      ski: true,
      checkInRadiusMeters: type === 'carpet' ? 60 : 100,
      free: false,
      typicalMinutes: 15,
      ...rest,
      lift: {
        type,
        top,
        baseElevFt,
        osmWay: way ? osmWay(way) : null,
        ...(osmName ? { osmName } : {}),
        note,
        ...(flag ? { flag } : {}),
      },
    });

  const RUNS = [
    // Green
    run({
      id: 'turtle-trail-park-city',
      name: 'Turtle Trail',
      ...PC,
      // OSM piste (way 168060491) maps the upper part only; the pin is on the
      // run below the First Time top.
      lat: 40.646952,
      lng: -111.510417,
      summary: 'A green beginner run off the First Time chair at the Mountain Village base.',
      ...sourced([
        ['Turtle Trail is a green run off the First Time chair at the Mountain Village base, per the Park City ski guide.', SKI_GUIDE],
        ['To reach Turtle Trail, the Park City ski guide says to board the First Time chair at the Mountain Village base and ride to the top.', SKI_GUIDE],
        ['To ski Turtle Trail, the Park City ski guide says to ski the First Time run a few meters from the top, turn right onto Turtle Trail, then turn left onto Home Run down to the Mountain Village base.', SKI_GUIDE],
        ['Turtle Trail is step 1 of the beginner five-run plan in the Landmark Hunters Park City ski guide.', SKI_GUIDE],
        ['Turtle Trail is mapped on OpenStreetMap as an easy downhill piste.', osmWay(168060491)],
        ['The top of Turtle Trail sits at about 7,170 feet above sea level, per USGS elevation data.', usgs(40.648655, -111.510834)],
      ]),
      level: 'green',
      lifts: [LIFT.firstTime],
      top: { lat: 40.648655, lng: -111.510834, elevFt: 7170 },
      pinElevFt: 7140,
      osmWay: 168060491,
      guidePlan: [{ level: 'beginner', step: 1 }],
      note: 'OSM segment is the upper part only; pin on the run below the First Time top.',
    }),
    run({
      id: 'first-time-run-park-city',
      name: 'First Time',
      ...PC,
      // OSM piste (way 137759892); the pin is its bottom, at the First Time
      // lift base in Mountain Village.
      lat: 40.653573,
      lng: -111.509468,
      summary: 'A green beginner run from the top of the First Time chair to the Mountain Village base.',
      ...sourced([
        ['The First Time run leads from the top of the First Time chair to Turtle Trail, which the Park City ski guide says to turn right onto a few meters down.', SKI_GUIDE],
        ['First Time is mapped on OpenStreetMap as an easy downhill piste.', osmWay(137759892)],
        ['The top of the First Time run sits at about 7,183 feet above sea level, per USGS elevation data.', usgs(40.648601, -111.511181)],
        ['The First Time run ends at about 6,908 feet at the First Time lift base, per USGS elevation data.', usgs(40.653573, -111.509468)],
      ]),
      level: 'green',
      lifts: [LIFT.firstTime],
      top: { lat: 40.648601, lng: -111.511181, elevFt: 7183 },
      pinElevFt: 6907,
      osmWay: 137759892,
      note: 'Bottom = First Time lift base, Mountain Village.',
    }),
    run({
      id: 'homerun-park-city',
      name: 'Homerun',
      ...PC,
      // One OSM piste chain (way 137624990, then 1343884062), 5.4 km from
      // Summit House to the Mountain Village base; the pin is its bottom.
      lat: 40.653489,
      lng: -111.509358,
      summary: 'A green beginner run from Summit House to the Mountain Village base, in two sections, Upper Homerun and Lower Home Run.',
      ...sourced([
        ['The Park City ski guide writes Homerun as Home Run, with Upper Homerun and Lower Home Run as its sections.', SKI_GUIDE],
        ['Homerun is a green run that ends at the Mountain Village base, per the Park City ski guide.', SKI_GUIDE],
        ['To ski Lower Home Run, the Park City ski guide says to ride PayDay Express from the Mountain Village base, then follow Lower Home Run all the way down to the base.', SKI_GUIDE],
        ['To ski Upper Homerun, the Park City ski guide says to ride Bonanza Express to the top, ski onto Upper Homerun, then stay on it as it becomes Home Run down to the Mountain Village base.', SKI_GUIDE],
        ["Homerun's Lower Home Run section is step 2 of the beginner five-run plan in the Landmark Hunters Park City ski guide.", SKI_GUIDE],
        ["Homerun's Upper Homerun section is step 5 of both the beginner and the intermediate five-run plans in the Landmark Hunters Park City ski guide.", SKI_GUIDE],
        ['Homerun is mapped on OpenStreetMap as an easy downhill piste.', osmWay(137624990)],
        ['Homerun measures 3.5 miles (5.6 km) in length.', PCMR_WIKI],
      ]),
      level: 'green',
      lifts: [LIFT.bonanza, LIFT.payDay],
      top: { lat: 40.625348, lng: -111.530866, elevFt: 9243 },
      pinElevFt: 6910,
      osmWay: 137624990,
      sections: [
        { name: 'Upper Homerun', lifts: [LIFT.bonanza] },
        { name: 'Lower Home Run', lifts: [LIFT.payDay] },
      ],
      guidePlan: [
        { level: 'beginner', step: 2, section: 'Lower Home Run' },
        { level: 'beginner', step: 5, section: 'Upper Homerun' },
        { level: 'intermediate', step: 5, section: 'Upper Homerun' },
      ],
      note: 'One OSM piste chain, Summit House to the Mountain Village base, 5.4 km (ways 137624990 and 1343884062).',
    }),
    run({
      id: 'bonanza-run-park-city',
      name: 'Bonanza',
      ...PC,
      // OSM piste (way 137625535) covers the lower portion; the pin is the
      // Bonanza Express base.
      lat: 40.631366,
      lng: -111.513184,
      summary: 'A wide green beginner run off Bonanza Express.',
      ...sourced([
        ['Bonanza is a wide green run off Bonanza Express, per the Park City ski guide.', SKI_GUIDE],
        [`To reach Bonanza, the Park City ski guide says to ${UP_TO_BONANZA}.`, SKI_GUIDE],
        ['Bonanza runs from the top of Bonanza Express down to the bottom of the Bonanza lift, per the Park City ski guide.', SKI_GUIDE],
        ['Bonanza is step 3 of the beginner five-run plan in the Landmark Hunters Park City ski guide, after Bonanza Access.', SKI_GUIDE],
        ['Bonanza is mapped on OpenStreetMap as an easy downhill piste.', osmWay(137625535)],
        ['Bonanza ends at about 8,137 feet at the Bonanza Express base, per USGS elevation data.', usgs(40.631366, -111.513184)],
      ]),
      level: 'green',
      lifts: [LIFT.bonanza],
      top: { lat: 40.626103, lng: -111.520474, elevFt: 8599 },
      pinElevFt: 8137,
      osmWay: 137625535,
      guidePlan: [{ level: 'beginner', step: 3 }],
      note: 'Pin = Bonanza Express base; OSM way covers the lower portion.',
    }),
    run({
      id: 'bonanza-access-park-city',
      name: 'Bonanza Access',
      ...PC,
      // No OSM piste: pin at the Bonanza Express base and top at the PayDay
      // Express top, the connector the guide describes. Derived; flagged.
      lat: 40.6313,
      lng: -111.513452,
      summary: 'A green beginner connector from the top of PayDay Express to the bottom of Bonanza Express.',
      ...sourced([
        ['Bonanza Access is a green connector from the top of PayDay Express down to the bottom of Bonanza Express, per the Park City ski guide.', SKI_GUIDE],
        ['Bonanza Access leads into Bonanza in step 3 of the beginner five-run plan in the Landmark Hunters Park City ski guide.', SKI_GUIDE],
        ["Bonanza Access is how the Park City ski guide reaches Bonanza Express, McConkey's Express and Mid-Mountain Lodge from the Mountain Village base.", SKI_GUIDE],
        ['Bonanza Access starts at about 8,257 feet at the top of PayDay Express, per USGS elevation data.', usgs(40.635105, -111.508324)],
        ['Bonanza Access ends at about 8,135 feet at the Bonanza Express base, per USGS elevation data.', usgs(40.6313, -111.513452)],
      ]),
      level: 'green',
      lifts: [LIFT.payDay],
      top: { lat: 40.635105, lng: -111.508324, elevFt: 8256 },
      pinElevFt: 8135,
      osmWay: null,
      guidePlan: [{ level: 'beginner', step: 3 }],
      note: 'Connector from the PayDay Express top to the Bonanza Express base, per the guide.',
      flag: 'DERIVED: no OSM piste; pin and top placed from the guide (PayDay top to Bonanza base).',
    }),
    run({
      id: 'shortline-park-city',
      name: 'Shortline',
      ...PC,
      // OSM piste (way 693627322), lower portion; the pin is at the
      // McConkey's base.
      lat: 40.623343,
      lng: -111.521493,
      summary: "A green beginner run off Bonanza Express, down to the Bonanza Express base or the McConkey's base.",
      ...sourced([
        ['Shortline is a green run off Bonanza Express, reached by skiing Bonanza a short way from the top and turning right onto Shortliner, per the Park City ski guide.', SKI_GUIDE],
        ['To reach Shortline, the Park City ski guide says to board Bonanza Express at its mid-mountain bottom and ride to the top.', SKI_GUIDE],
        ["Shortline leads from the Bonanza area down to the McConkey's base, per the Park City ski guide.", SKI_GUIDE],
        ['Shortline is step 4 of the beginner five-run plan in the Landmark Hunters Park City ski guide, with Flat Iron beside it as the other choice.', SKI_GUIDE],
        ['In the beginner five-run plan, Shortline leads back to the bottom of Bonanza Express, per the Park City ski guide.', SKI_GUIDE],
        ['Shortline is mapped on OpenStreetMap as an easy downhill piste.', osmWay(693627322)],
        ["Shortline ends at about 8,501 feet at the McConkey's base, per USGS elevation data.", usgs(40.623343, -111.521493)],
      ]),
      level: 'green',
      lifts: [LIFT.bonanza],
      top: { lat: 40.625543, lng: -111.519747, elevFt: 8544 },
      pinElevFt: 8498,
      osmWay: 693627322,
      guidePlan: [{ level: 'beginner', step: 4 }],
      note: "Pin at the McConkey's base; OSM segment is the lower portion.",
    }),
    run({
      id: 'flat-iron-park-city',
      name: 'Flat Iron',
      ...PC,
      // OSM piste (way 137625537).
      lat: 40.62808,
      lng: -111.516065,
      summary: 'A green beginner run beside Shortline off Bonanza Express.',
      ...sourced([
        ['Flat Iron is a green run beside Shortline off Bonanza Express, per the Park City ski guide.', SKI_GUIDE],
        ['To reach Flat Iron, the Park City ski guide says to board Bonanza Express at its mid-mountain bottom and ride to the top.', SKI_GUIDE],
        ['Flat Iron leads back to the bottom of Bonanza Express, per the Park City ski guide.', SKI_GUIDE],
        ['Flat Iron is step 4 of the beginner five-run plan in the Landmark Hunters Park City ski guide, with Shortline beside it as the other choice.', SKI_GUIDE],
        ['Flat Iron is mapped on OpenStreetMap as an easy downhill piste.', osmWay(137625537)],
        ['The mapped top of Flat Iron sits at about 8,500 feet above sea level, per USGS elevation data.', usgs(40.624055, -111.521128)],
      ]),
      level: 'green',
      lifts: [LIFT.bonanza],
      top: { lat: 40.624055, lng: -111.521128, elevFt: 8491 },
      pinElevFt: 8367,
      osmWay: 137625537,
      guidePlan: [{ level: 'beginner', step: 4 }],
      note: 'Pin on the mapped run, below its top.',
    }),
    run({
      id: 'mellow-moose-canyons',
      name: 'Mellow Moose',
      ...CANYONS,
      // OSM piste (way 32217198); top at the High Meadow Express top, the pin
      // at its bottom by Red Pine Lodge.
      lat: 40.677952,
      lng: -111.578483,
      summary: 'A green beginner run off High Meadow Express by Red Pine Lodge.',
      ...sourced([
        ['Mellow Moose is the green run that High Meadow Express serves for beginners, per the Park City ski guide.', SKI_GUIDE],
        ['To reach Mellow Moose, the Park City ski guide says to ride the Red Pine Gondola up, then lap High Meadow Express.', SKI_GUIDE],
        ['Mellow Moose is mapped on OpenStreetMap as an easy downhill piste.', osmWay(32217198)],
        ['The top of Mellow Moose sits at about 8,305 feet above sea level, per USGS elevation data.', usgs(40.678827, -111.584917)],
        ['Mellow Moose ends at about 8,052 feet near Red Pine Lodge, per USGS elevation data.', usgs(40.677952, -111.578483)],
      ]),
      level: 'green',
      lifts: [LIFT.highMeadow],
      top: { lat: 40.678827, lng: -111.584917, elevFt: 8303 },
      pinElevFt: 8052,
      osmWay: 32217198,
      note: 'Top = High Meadow Express top; bottom by Red Pine Lodge.',
    }),

    // Blue
    run({
      id: 'jonesys-park-city',
      name: "Jonesy's",
      ...PC,
      // OSM piste (way 137625536); the pin is its bottom, the Bonanza
      // Express base (shared with Bonanza's pin).
      lat: 40.631366,
      lng: -111.513184,
      summary: 'A blue intermediate run off Bonanza Express.',
      ...sourced([
        ["Jonesy's is a blue warm-up run off Bonanza Express, per the Park City ski guide.", SKI_GUIDE],
        [`To reach Jonesy's, the Park City ski guide says to ${UP_TO_BONANZA}.`, SKI_GUIDE],
        ["Jonesy's runs from the top of Bonanza Express down to the bottom of the Bonanza lift, per the Park City ski guide.", SKI_GUIDE],
        ["Jonesy's is step 1 of the intermediate five-run plan in the Landmark Hunters Park City ski guide.", SKI_GUIDE],
        ["Jonesy's is mapped on OpenStreetMap as an intermediate downhill piste.", osmWay(137625536)],
        ["Jonesy's is named for Phil Jones, who came to Park City as a ski instructor in the resort's early days.", PCHISTORY_RUN_NAMES],
      ]),
      level: 'blue',
      lifts: [LIFT.bonanza],
      top: { lat: 40.626518, lng: -111.526899, elevFt: 9091 },
      pinElevFt: 8137,
      osmWay: 137625536,
      guidePlan: [{ level: 'intermediate', step: 1 }],
      note: 'Bottom = Bonanza Express base.',
    }),
    run({
      id: 'muckers-park-city',
      name: 'Muckers',
      ...PC,
      // OSM piste (way 137625531); the pin is where it joins Bonanza.
      lat: 40.626103,
      lng: -111.520474,
      summary: "A blue intermediate run next to Jonesy's off Bonanza Express.",
      ...sourced([
        ["Muckers is a blue run next to Jonesy's off Bonanza Express, per the Park City ski guide.", SKI_GUIDE],
        ['To reach Muckers, the Park City ski guide says to board Bonanza Express at its bottom and ride to the top.', SKI_GUIDE],
        ["Muckers runs from the top of Bonanza Express down to the Bonanza area, where the Park City ski guide says to ski Shortline to the bottom of McConkey's Express.", SKI_GUIDE],
        ['Muckers is step 2 of the intermediate five-run plan in the Landmark Hunters Park City ski guide.', SKI_GUIDE],
        ['Muckers is mapped on OpenStreetMap as an intermediate downhill piste.', osmWay(137625531)],
        ['Muckers takes its name from the miners who cleaned up the mine workings after holes were blasted.', PARKRECORD_RUN_NAMES],
      ]),
      level: 'blue',
      lifts: [LIFT.bonanza],
      top: { lat: 40.627226, lng: -111.525329, elevFt: 8995 },
      pinElevFt: 8599,
      osmWay: 137625531,
      guidePlan: [{ level: 'intermediate', step: 2 }],
      note: 'Bottom joins Bonanza.',
    }),
    run({
      id: 'powder-monkey-park-city',
      name: 'Powder Monkey',
      ...PC,
      // OSM piste (way 1058425069); the pin is its bottom, the McConkey's
      // base.
      lat: 40.623222,
      lng: -111.521299,
      summary: "A blue intermediate run off McConkey's Express.",
      ...sourced([
        ["Powder Monkey is a blue run off McConkey's Express, per the Park City ski guide.", SKI_GUIDE],
        [`To reach Powder Monkey, the Park City ski guide says to ${UP_TO_MCCONKEYS}.`, SKI_GUIDE],
        ["Powder Monkey runs from the top of McConkey's Express all the way down to its bottom, where Mid-Mountain Meadows starts, per the Park City ski guide.", SKI_GUIDE],
        ['Powder Monkey is step 3 of the intermediate five-run plan in the Landmark Hunters Park City ski guide.', SKI_GUIDE],
        ["Powder Monkey is where the Park City ski guide's McConkey's Bowl and Black Forest routes finish, down to the McConkey's base.", SKI_GUIDE],
        ['Powder Monkey is mapped on OpenStreetMap as an intermediate downhill piste.', osmWay(1058425069)],
      ]),
      level: 'blue',
      lifts: [LIFT.mcconkeys],
      top: { lat: 40.616162, lng: -111.528856, elevFt: 8946 },
      pinElevFt: 8495,
      osmWay: 1058425069,
      guidePlan: [{ level: 'intermediate', step: 3 }],
      note: "Bottom = McConkey's base.",
    }),
    run({
      id: 'mid-mountain-meadows-park-city',
      name: 'Mid-Mountain Meadows',
      ...PC,
      // OSM piste (way 693627319); the pin is on the mapped segment.
      lat: 40.623244,
      lng: -111.524815,
      summary: "A blue intermediate cruiser from the McConkey's base back to Bonanza.",
      ...sourced([
        ["Mid-Mountain Meadows is a blue cruiser linking McConkey's back to Bonanza, per the Park City ski guide.", SKI_GUIDE],
        ["Mid-Mountain Meadows starts at the bottom of McConkey's Express where Powder Monkey ends, with no lift needed, per the Park City ski guide.", SKI_GUIDE],
        ['Mid-Mountain Meadows runs across toward the Bonanza lift, then merges onto Jonesy\'s down to the bottom of Bonanza Express, per the Park City ski guide.', SKI_GUIDE],
        ['Mid-Mountain Meadows is step 4 of the intermediate five-run plan in the Landmark Hunters Park City ski guide.', SKI_GUIDE],
        ['Mid-Mountain Meadows is mapped on OpenStreetMap as an intermediate downhill piste.', osmWay(693627319)],
      ]),
      level: 'blue',
      lifts: [],
      // No lift of its own: it starts at the bottom of McConkey's Express.
      photoFrom: LIFT.mcconkeys,
      top: { lat: 40.626012, lng: -111.526387, elevFt: 9047 },
      pinElevFt: 8689,
      osmWay: 693627319,
      guidePlan: [{ level: 'intermediate', step: 4 }],
      note: "Starts from the McConkey's base, no lift; pin on the mapped segment.",
    }),
    run({
      id: 'kokopelli-canyons',
      name: 'Kokopelli',
      ...CANYONS,
      // OSM piste (way 1429347951); top at the Saddleback Express top.
      lat: 40.679949,
      lng: -111.587947,
      summary: 'A blue intermediate run off Saddleback Express at Canyons Village.',
      ...sourced([
        ['Kokopelli is a blue run off Saddleback Express at Canyons Village, per the Park City ski guide.', SKI_GUIDE],
        ['To reach Kokopelli, the Park City ski guide says to ride the Red Pine Gondola from Canyons Village to Red Pine Lodge, then Saddleback Express.', SKI_GUIDE],
        ['Kokopelli returns to the Saddleback Express base, where the Park City ski guide points to Mainline or Snow Dancer next.', SKI_GUIDE],
        ['Kokopelli is mapped on OpenStreetMap as an intermediate downhill piste.', osmWay(1429347951)],
        ['Kokopelli starts at about 9,121 feet at the top of Saddleback Express, per USGS elevation data.', usgs(40.674835, -111.593128)],
      ]),
      level: 'blue',
      lifts: [LIFT.saddleback],
      top: { lat: 40.674835, lng: -111.593128, elevFt: 9124 },
      pinElevFt: 8384,
      osmWay: 1429347951,
      note: 'Top = Saddleback Express top.',
    }),
    run({
      id: 'mainline-canyons',
      name: 'Mainline',
      ...CANYONS,
      // OSM piste (way 32216207); the pin is its bottom by Red Pine Lodge
      // (shared with Mellow Moose's pin).
      lat: 40.677952,
      lng: -111.578483,
      summary: 'A blue intermediate run off Saddleback Express at Canyons Village.',
      ...sourced([
        ['Mainline is a blue run off Saddleback Express, per the Park City ski guide.', SKI_GUIDE],
        ['Mainline is one way the Park City ski guide points skiers from the Saddleback Express base after a run down Kokopelli.', SKI_GUIDE],
        ['Mainline is mapped on OpenStreetMap as an intermediate downhill piste.', osmWay(32216207)],
        ['The mapped top of Mainline sits at about 8,360 feet above sea level, per USGS elevation data.', usgs(40.679356, -111.58757)],
        ['Mainline ends at about 8,052 feet near Red Pine Lodge, per USGS elevation data.', usgs(40.677952, -111.578483)],
      ]),
      level: 'blue',
      lifts: [LIFT.saddleback],
      top: { lat: 40.679356, lng: -111.58757, elevFt: 8360 },
      pinElevFt: 8052,
      osmWay: 32216207,
      note: 'Bottom by Red Pine Lodge.',
    }),
    run({
      id: 'snow-dancer-canyons',
      name: 'Snow Dancer',
      ...CANYONS,
      // OSM piste (way 32217202); top by the Saddleback Express top.
      lat: 40.677791,
      lng: -111.581095,
      summary: 'A blue intermediate run off Saddleback Express at Canyons Village.',
      ...sourced([
        ['Snow Dancer is a blue run off Saddleback Express, per the Park City ski guide.', SKI_GUIDE],
        ['Snow Dancer is one way the Park City ski guide points skiers from the Saddleback Express base after a run down Kokopelli.', SKI_GUIDE],
        ['Snow Dancer is mapped on OpenStreetMap as an intermediate downhill piste.', osmWay(32217202)],
        ['Snow Dancer ends at about 8,140 feet near the Saddleback Express base, per USGS elevation data.', usgs(40.677791, -111.581095)],
      ]),
      level: 'blue',
      lifts: [LIFT.saddleback],
      top: { lat: 40.6749, lng: -111.593824, elevFt: 9127 },
      pinElevFt: 8141,
      osmWay: 32217202,
      note: 'Top by the Saddleback top. USGS EPQS reads 9,105 ft at the top point (owner 9,127), so no top elevation fact.',
    }),

    // Black and double black
    run({
      id: 'waterfall-park-city',
      name: 'Waterfall',
      ...PC,
      // OSM piste (way 137758644); the pin is its bottom, where it merges
      // into Homerun.
      lat: 40.643122,
      lng: -111.510878,
      summary: 'A black advanced run beside PayDay Express.',
      ...sourced([
        ['Waterfall is a black run beside PayDay Express, per the Park City ski guide.', SKI_GUIDE],
        ['To reach Waterfall, the Park City ski guide says to board PayDay Express at the Mountain Village base and ride to the top.', SKI_GUIDE],
        ['Waterfall merges onto Home Run at its bottom, which the Park City ski guide follows straight to the Mountain Village base.', SKI_GUIDE],
        ['Waterfall is step 1 of the advanced five-run plan in the Landmark Hunters Park City ski guide.', SKI_GUIDE],
        ['Waterfall is mapped on OpenStreetMap as an advanced downhill piste.', osmWay(137758644)],
      ]),
      level: 'black',
      lifts: [LIFT.payDay],
      top: { lat: 40.63697, lng: -111.511692, elevFt: 7886 },
      pinElevFt: 7361,
      osmWay: 137758644,
      guidePlan: [{ level: 'advanced', step: 1 }],
      note: 'Bottom merges into Homerun.',
    }),
    run({
      id: 'mcconkeys-bowl-park-city',
      name: "McConkey's Bowl",
      ...PC,
      // No OSM piste: the pin is the McConkey's Express top, the bowl entry
      // (shared with the lift's top). Derived; flagged.
      lat: 40.612389,
      lng: -111.533992,
      summary: "A black advanced bowl off the top of McConkey's Express.",
      ...sourced([
        ["McConkey's Bowl is an advanced bowl off the top of McConkey's Express, per the Park City ski guide.", SKI_GUIDE],
        [`To reach McConkey's Bowl, the Park City ski guide says to ${UP_TO_MCCONKEYS}.`, SKI_GUIDE],
        ["At the bottom of McConkey's Bowl, the Park City ski guide says to merge onto Powder Monkey down to the McConkey's Express base.", SKI_GUIDE],
        ["McConkey's Bowl is step 2 of the advanced five-run plan in the Landmark Hunters Park City ski guide.", SKI_GUIDE],
        ["McConkey's Bowl is named in honor of Jim McConkey, who directed the ski school when the resort opened in 1963.", PCM_1993_2003],
        ["McConkey's Bowl gained lift access in 1998 with the installation of McConkey's Express.", PCM_1993_2003],
      ]),
      level: 'black',
      lifts: [LIFT.mcconkeys],
      top: { lat: 40.612389, lng: -111.533992, elevFt: 9692 },
      pinElevFt: 9692,
      osmWay: null,
      guidePlan: [{ level: 'advanced', step: 2 }],
      note: "Bowl entry at the McConkey's Express top.",
      flag: "DERIVED: no OSM piste; pin at the McConkey's Express top, the bowl entry.",
    }),
    run({
      id: 'blueslip-bowl-park-city',
      name: 'Blueslip Bowl',
      ...PC,
      // OSM's mapped bowl exit; the guide's gate is near the McConkey's base
      // and the way out is Meadow Road.
      lat: 40.623082,
      lng: -111.530018,
      summary: "A double black expert bowl in the McConkey's area.",
      ...sourced([
        ["Blueslip Bowl is a double black expert bowl in the McConkey's area, per the Park City ski guide.", SKI_GUIDE],
        ["To reach Blueslip Bowl, the Park City ski guide says to follow patrol signs from the bottom of McConkey's Express to the Blueslip Bowl gate.", SKI_GUIDE],
        ["Blueslip Bowl exits by Meadow Road to the bottom of the McConkey's area, per the Park City ski guide.", SKI_GUIDE],
        ['Blueslip Bowl is step 3 of the advanced five-run plan in the Landmark Hunters Park City ski guide.', SKI_GUIDE],
        ['Blueslip Bowl takes its name from the blue slips that ended the jobs of employees caught skiing the bowl while it was off limits.', PARKRECORD_RUN_NAMES],
      ]),
      level: 'double-black',
      lifts: [LIFT.mcconkeys],
      top: { lat: 40.622866, lng: -111.532475, elevFt: 9313 },
      pinElevFt: 8955,
      osmWay: null,
      guidePlan: [{ level: 'advanced', step: 3 }],
      note: "Pin at the mapped bowl exit; guide gate near the McConkey's base, Meadow Road out.",
    }),
    run({
      id: 'black-forest-park-city',
      name: 'Black Forest',
      ...PC,
      // OSM piste (way 137625230); the pin is where it joins Powder Monkey.
      lat: 40.621986,
      lng: -111.523181,
      summary: "A double black expert tree run off McConkey's Express.",
      ...sourced([
        ["Black Forest is a double black expert tree run off McConkey's Express, per the Park City ski guide.", SKI_GUIDE],
        ["To reach Black Forest, the Park City ski guide says to board McConkey's Express at its bottom and ride to the top.", SKI_GUIDE],
        ["Black Forest meets Powder Monkey lower down, where the Park City ski guide says to turn right and follow Powder Monkey to the bottom of McConkey's Express.", SKI_GUIDE],
        ['Black Forest is step 4 of the advanced five-run plan in the Landmark Hunters Park City ski guide.', SKI_GUIDE],
        ['Black Forest is mapped on OpenStreetMap as an expert downhill piste.', osmWay(137625230)],
      ]),
      level: 'double-black',
      lifts: [LIFT.mcconkeys],
      top: { lat: 40.617919, lng: -111.521928, elevFt: 9040 },
      pinElevFt: 8633,
      osmWay: 137625230,
      guidePlan: [{ level: 'advanced', step: 4 }],
      note: 'Bottom joins Powder Monkey.',
    }),
    run({
      id: 'tycoon-park-city',
      name: 'Tycoon',
      ...PC,
      // OSM piste (way 137625239); the pin is its bottom, the McConkey's
      // base (shared with Powder Monkey's pin).
      lat: 40.623222,
      lng: -111.521299,
      summary: "A black advanced run off McConkey's Express.",
      ...sourced([
        ["Tycoon is a black run off McConkey's Express, per the Park City ski guide.", SKI_GUIDE],
        ["To reach Tycoon, the Park City ski guide says to board McConkey's Express at its bottom and ride to the top.", SKI_GUIDE],
        ["Tycoon runs down to the bottom of McConkey's Express, per the Park City ski guide.", SKI_GUIDE],
        ['Tycoon is step 5 of the advanced five-run plan in the Landmark Hunters Park City ski guide, before Belmont.', SKI_GUIDE],
        ['Tycoon is mapped on OpenStreetMap as an advanced downhill piste.', osmWay(137625239)],
      ]),
      level: 'black',
      lifts: [LIFT.mcconkeys],
      top: { lat: 40.615917, lng: -111.524167, elevFt: 9198 },
      pinElevFt: 8495,
      osmWay: 137625239,
      guidePlan: [{ level: 'advanced', step: 5 }],
      note: "Bottom = McConkey's base.",
    }),
    run({
      id: 'belmont-park-city',
      name: 'Belmont',
      ...PC,
      // OSM piste (way 137625534); the pin is where it joins the Bonanza and
      // Homerun side (shared with Muckers' pin).
      lat: 40.626103,
      lng: -111.520474,
      summary: 'A black advanced run off Bonanza Express.',
      ...sourced([
        ['Belmont is a black run off Bonanza Express, per the Park City ski guide.', SKI_GUIDE],
        ['To reach Belmont after Tycoon, the Park City ski guide says to ride Bonanza Express to the top.', SKI_GUIDE],
        ['Belmont merges onto Home Run, which the Park City ski guide follows all the way down to the Mountain Village base.', SKI_GUIDE],
        ['Belmont is step 5 of the advanced five-run plan in the Landmark Hunters Park City ski guide, the way out after Tycoon.', SKI_GUIDE],
        ['Belmont is mapped on OpenStreetMap as an advanced downhill piste.', osmWay(137625534)],
      ]),
      level: 'black',
      lifts: [LIFT.bonanza],
      top: { lat: 40.626768, lng: -111.52633, elevFt: 9055 },
      pinElevFt: 8599,
      osmWay: 137625534,
      guidePlan: [{ level: 'advanced', step: 5 }],
      note: 'Bottom joins the Bonanza and Homerun side.',
    }),
    run({
      id: 'the-pines-canyons',
      name: 'The Pines',
      ...CANYONS,
      // OSM piste (way 266249817), the Canyons segment; not the Park City
      // side freeride area also called The Pines (OSM 1421200362).
      lat: 40.678809,
      lng: -111.591407,
      summary: 'A black advanced run off Saddleback Express at Canyons Village.',
      ...sourced([
        ['The Pines is a black run off Saddleback Express at Canyons Village, per the Park City ski guide.', SKI_GUIDE],
        ['The Pines is mapped on OpenStreetMap as an advanced downhill piste.', osmWay(266249817)],
        ['The Pines begins at the top station of Saddleback Express on OpenStreetMap.', osmWay(266249817)],
        ['The Pines starts at about 9,121 feet at the top of Saddleback Express, per USGS elevation data.', usgs(40.674835, -111.593128)],
        ['The pin on The Pines sits at about 8,548 feet on its lower course, per USGS elevation data.', usgs(40.678809, -111.591407)],
      ]),
      level: 'black',
      lifts: [LIFT.saddleback],
      top: { lat: 40.674835, lng: -111.593128, elevFt: 9124 },
      pinElevFt: 8549,
      osmWay: 266249817,
      note: "Canyons segment only; NOT the Park City side freeride 'The Pines' (OSM 1421200362).",
    }),
    run({
      id: 'ecstasy-canyons',
      name: 'Ecstasy',
      ...CANYONS,
      // OSM piste (way 266249824, spelled "Ectasy"); the pin is its start at
      // the Saddleback Express top. Not yet confirmed on the trail map.
      lat: 40.674835,
      lng: -111.593128,
      summary: 'A black advanced run off Saddleback Express at Canyons Village.',
      ...sourced([
        ['Ecstasy is a black run off Saddleback Express at Canyons Village, per the Park City ski guide.', SKI_GUIDE],
        ['Ecstasy is mapped on OpenStreetMap, under the spelling Ectasy, as an advanced downhill piste.', osmWay(266249824)],
        ['Ecstasy begins at the top of Saddleback Express on OpenStreetMap.', osmWay(266249824)],
        ['Ecstasy starts at about 9,121 feet at the top of Saddleback Express, per USGS elevation data.', usgs(40.674835, -111.593128)],
      ]),
      level: 'black',
      lifts: [LIFT.saddleback],
      top: { lat: 40.674835, lng: -111.593128, elevFt: 9124 },
      pinElevFt: 9124,
      osmWay: 266249824,
      note: 'Starts at the Saddleback Express top; OSM spells it "Ectasy".',
      flag: 'UNVERIFIED: not yet confirmed on the official trail map (OSM way 266249824, "Ectasy").',
    }),
  ];

  const LIFTS = [
    // Mountain Village
    lift({
      id: LIFT.firstTime,
      name: 'First Time Lift',
      images: ['https://commons.wikimedia.org/wiki/Special:FilePath/First_Time_Lift_Park_City_July_26_2016_by_Don_Ramey_Logan.jpg?width=1200'],
      ...PC,
      neighborhood: 'Mountain Village',
      // OSM aerialway (way 31773201, "First Time Lift"); base terminal.
      lat: 40.653573,
      lng: -111.509468,
      summary: 'A four-seat beginner chair at the Mountain Village base.',
      ...sourced([
        ['First Time Lift is a four-seat chair at the Mountain Village base, per the Park City ski guide.', SKI_GUIDE],
        ['First Time Lift is for first-timers and beginners and serves Turtle Trail, per the Park City ski guide.', SKI_GUIDE],
        ['The Park City ski guide suggests warm-up laps on First Time Lift before PayDay Express.', SKI_GUIDE],
        ['First Time Lift is a Doppelmayr detachable quad chairlift built in 2004.', SKIRESORT_LIFTS],
        ['First Time Lift carries 2,400 skiers per hour.', SKIRESORT_LIFTS],
        ['First Time Lift is mapped on OpenStreetMap as a chairlift.', osmWay(31773201)],
      ]),
      type: 'chair',
      top: { lat: 40.648601, lng: -111.511181, elevFt: 7183 },
      baseElevFt: 6907,
      osmWay: 31773201,
      osmName: 'First Time Lift',
      note: 'Base at the Mountain Village base.',
    }),
    lift({
      id: LIFT.payDay,
      name: 'PayDay Express',
      ...PC,
      neighborhood: 'Mountain Village',
      // OSM aerialway (way 31773248, "Payday Hi-Speed Six-Pack"); base
      // terminal (shared with the Mountain Village base pin).
      lat: 40.650824,
      lng: -111.50796,
      summary: 'A high-speed six-pack chair from the Mountain Village base.',
      ...sourced([
        ['PayDay Express is a high-speed six-pack chairlift from the Mountain Village base, per the Park City ski guide.', SKI_GUIDE],
        ['PayDay Express serves greens such as Lower Home Run, plus the black Waterfall, per the Park City ski guide.', SKI_GUIDE],
        ['The Park City ski guide calls PayDay Express the gateway up the mountain, with Bonanza Access leading from its top to Bonanza Express.', SKI_GUIDE],
        ['PayDay Express is a Garaventa high speed six-pack chairlift.', SKIRESORT_LIFTS],
        ['PayDay Express carries 3,000 skiers per hour.', SKIRESORT_LIFTS],
        ['PayDay Express is 1,672 meters long.', SKIRESORT_LIFTS],
        ['PayDay Express is mapped on OpenStreetMap as a chairlift named Payday Hi-Speed Six-Pack.', osmWay(31773248)],
      ]),
      type: 'chair',
      top: { lat: 40.635105, lng: -111.508324, elevFt: 8256 },
      baseElevFt: 6983,
      osmWay: 31773248,
      osmName: 'Payday Hi-Speed Six-Pack',
      note: 'Base at the Mountain Village base.',
    }),
    lift({
      id: LIFT.tommyknocker,
      name: 'Tommyknocker Carpet',
      ...PC,
      neighborhood: 'Mountain Village',
      // No OSM element: an approximate point by the First Time base (shared
      // with the First Time pins). Flagged.
      lat: 40.653573,
      lng: -111.509468,
      summary: 'A moving carpet lift for new skiers at the Mountain Village base.',
      ...sourced([
        ['Tommyknocker Carpet is a moving-belt carpet lift at the Mountain Village base, per the Park City ski guide.', SKI_GUIDE],
        ['Tommyknocker Carpet is for brand-new skiers, kids and ski school, per the Park City ski guide.', SKI_GUIDE],
        ['The Park City ski guide suggests starting on Tommyknocker Carpet before moving up to a chairlift.', SKI_GUIDE],
        ['Tommyknocker Carpet is a Sunkid moving carpet installed in 2011.', SKIRESORT_LIFTS],
        ['Tommyknocker Carpet is 60 meters long and carries 1,000 skiers per hour.', SKIRESORT_LIFTS],
      ]),
      type: 'carpet',
      top: null,
      baseElevFt: 6907,
      osmWay: null,
      note: 'By the First Time base at Mountain Village (Park Record confirms a Mountain Village carpet).',
      flag: 'APPROXIMATE: no OSM element; placed by the First Time base; not yet confirmed on the official trail map.',
    }),
    lift({
      id: LIFT.bonanza,
      name: 'Bonanza Express',
      ...PC,
      // OSM aerialway (way 31773295); base terminal, top at Summit House.
      lat: 40.6313,
      lng: -111.513452,
      summary: 'A high-speed six-pack chair from mid-mountain to Summit House.',
      ...sourced([
        ['Bonanza Express is a high-speed six-pack chairlift from mid-mountain, reached by PayDay Express and Bonanza Access, per the Park City ski guide.', SKI_GUIDE],
        ["Bonanza Express serves greens and blues including Bonanza, Shortline, Flat Iron, Jonesy's, Muckers and Home Run, per the Park City ski guide.", SKI_GUIDE],
        ['Summit House sits at the top of Bonanza Express, per the Park City ski guide.', SKI_GUIDE],
        ['Bonanza Express is a Garaventa CTEC high speed six-pack built in 1997.', PCM_WIKI],
        ['Bonanza Express rises 1,122 vertical feet over a length of 5,318 feet.', PCM_WIKI],
        ['Bonanza Express carries 3,000 skiers per hour.', SKIRESORT_LIFTS],
        ['Bonanza Express is mapped on OpenStreetMap as a chairlift.', osmWay(31773295)],
      ]),
      type: 'chair',
      top: { lat: 40.624945, lng: -111.530758, elevFt: 9256 },
      baseElevFt: 8135,
      osmWay: 31773295,
      note: 'Top at Summit House.',
    }),
    lift({
      id: LIFT.mcconkeys,
      name: "McConkey's Express",
      ...PC,
      // OSM aerialway (way 52186624, "McConkey's Hi-Speed Six-Pack"); base
      // terminal.
      lat: 40.623104,
      lng: -111.521434,
      summary: "A high-speed six-pack chair on the south side, by Mid-Mountain Lodge.",
      ...sourced([
        ["McConkey's Express is a high-speed six-pack chairlift on the south side, with views of Jupiter Peak, per the Park City ski guide.", SKI_GUIDE],
        ["McConkey's Express serves intermediate to expert terrain, including Powder Monkey, McConkey's Bowl and Black Forest, per the Park City ski guide.", SKI_GUIDE],
        ["The Park City ski guide reaches the base of McConkey's Express from Bonanza by way of Shortline, with Mid-Mountain Lodge at the base.", SKI_GUIDE],
        ["McConkey's Express is a Garaventa six-passenger detachable chairlift built in 1998.", SKIRESORT_LIFTS],
        ["McConkey's Express carries 3,000 skiers per hour.", SKIRESORT_LIFTS],
        ["McConkey's Express is 1,603 meters long.", SKIRESORT_LIFTS],
        ["McConkey's Express is named in honor of Jim McConkey, who directed the ski school when the resort opened in 1963.", PCM_1993_2003],
        ["McConkey's Express is mapped on OpenStreetMap as a chairlift named McConkey's Hi-Speed Six-Pack.", osmWay(52186624)],
      ]),
      type: 'chair',
      top: { lat: 40.612389, lng: -111.533992, elevFt: 9692 },
      baseElevFt: 8498,
      osmWay: 52186624,
      osmName: "McConkey's Hi-Speed Six-Pack",
      note: "Base by Mid-Mountain Lodge; top is the McConkey's Bowl entry.",
    }),
    lift({
      id: LIFT.thaynes,
      name: 'Thaynes',
      ...PC,
      // OSM aerialway (way 52187804); base terminal.
      lat: 40.626658,
      lng: -111.539226,
      summary: "A two-seat chair in Thaynes Canyon, west of McConkey's.",
      ...sourced([
        ["Thaynes is a two-seat chair in Thaynes Canyon, west of McConkey's, per the Park City ski guide.", SKI_GUIDE],
        ['Thaynes serves mostly intermediate to advanced terrain, per the Park City ski guide.', SKI_GUIDE],
        ['Thaynes is a double chairlift.', LIFTBLOG_THAYNES],
        ['Thaynes carries 1,200 skiers per hour.', SKIRESORT_LIFTS],
        ['Thaynes is 1,000 meters long.', SKIRESORT_LIFTS],
        ['Thaynes is mapped on OpenStreetMap as a chairlift.', osmWay(52187804)],
      ]),
      type: 'chair',
      top: { lat: 40.621375, lng: -111.532943, elevFt: 9382 },
      baseElevFt: 8518,
      osmWay: 52187804,
      note: "In Thaynes Canyon, west of McConkey's.",
    }),
    lift({
      id: LIFT.silverlode,
      name: 'Silverlode Express',
      ...PC,
      // OSM aerialway (way 168077031, "Silverlode Hi-Speed Six-Pack"); base
      // terminal at Miners Camp.
      lat: 40.640711,
      lng: -111.528278,
      summary: 'A high-speed six-pack chair from Miners Camp.',
      ...sourced([
        ['Silverlode Express starts at Miners Camp, by the Park City end of the Quicksilver Gondola, per the Park City ski guide.', SKI_GUIDE],
        ['Silverlode Express is a Garaventa high speed six-pack built in 1996.', SKIRESORT_LIFTS],
        ['Silverlode Express carries 3,000 skiers per hour.', SKIRESORT_LIFTS],
        ['Silverlode Express is 1,637 meters long.', SKIRESORT_LIFTS],
        ['Silverlode Express is mapped on OpenStreetMap as a chairlift named Silverlode Hi-Speed Six-Pack.', osmWay(168077031)],
      ]),
      type: 'chair',
      top: { lat: 40.626432, lng: -111.529576, elevFt: 9267 },
      baseElevFt: 7966,
      osmWay: 168077031,
      osmName: 'Silverlode Hi-Speed Six-Pack',
      note: 'Base at Miners Camp.',
    }),
    lift({
      id: LIFT.pioneer,
      name: 'Pioneer',
      ...PC,
      // OSM aerialway (way 52186623); base terminal by Mid-Mountain Lodge.
      lat: 40.623608,
      lng: -111.520262,
      summary: 'A triple chair from Mid-Mountain Lodge.',
      ...sourced([
        ["Pioneer starts at Mid-Mountain Lodge, which the Park City ski guide places at the bottom of McConkey's and Pioneer.", SKI_GUIDE],
        ['Pioneer is a CTEC fixed-grip triple chairlift built in 1984.', SKIRESORT_LIFTS],
        ['Pioneer carries 1,800 skiers per hour.', SKIRESORT_LIFTS],
        ['Pioneer is 1,133 meters long.', SKIRESORT_LIFTS],
        ['Pioneer is mapped on OpenStreetMap as a chairlift.', osmWay(52186623)],
      ]),
      type: 'chair',
      top: { lat: 40.620643, lng: -111.533329, elevFt: 9423 },
      baseElevFt: 8459,
      osmWay: 52186623,
      note: 'Base by Mid-Mountain Lodge.',
    }),
    lift({
      id: LIFT.quicksilver,
      name: 'Quicksilver Gondola',
      images: ['https://commons.wikimedia.org/wiki/Special:FilePath/Quicksilver_Gondola_Angle.jpg?width=1200'],
      ...PC,
      // OSM aerialway (way 398430290); the pin is the Park City end by
      // Miners Camp. Also one of the guide's ten landmarks (number 4).
      lat: 40.641361,
      lng: -111.528714,
      summary: 'The gondola that joins the Park City and Canyons sides of the resort.',
      ...sourced([
        ['Quicksilver Gondola joined the Park City and Canyons sides into one resort in 2015, per the Park City ski guide.', SKI_GUIDE],
        ['Quicksilver Gondola carries skiers between the Park City and Canyons sides of the resort, per the Park City ski guide.', SKI_GUIDE],
        ['The Park City end of the Quicksilver Gondola is at Miners Camp, at the bottom of the Silverlode lift, per the Park City ski guide.', SKI_GUIDE],
        ['Quicksilver Gondola is a Doppelmayr gondola built in 2015 to connect Park City Mountain Resort and Canyons.', PCM_WIKI],
        ['Quicksilver Gondola rises 1,686 vertical feet over a length of 7,767 feet.', PCM_WIKI],
        ['Quicksilver Gondola runs from the bottom of Silverlode to a point below the top of Iron Mountain.', PCM_WIKI],
        ['Quicksilver Gondola is mapped on OpenStreetMap as a gondola.', osmWay(398430290)],
      ]),
      type: 'gondola',
      top: { lat: 40.654206, lng: -111.547905, elevFt: 8342 },
      baseElevFt: 7971,
      osmWay: 398430290,
      note: 'Pin at the Park City end by Miners Camp; a guide landmark too.',
    }),

    // Canyons Village
    lift({
      id: LIFT.skyway,
      name: 'Canyons Village Skyway',
      ...CANYONS,
      // OSM aerialway (way 1589918048); the pin is the upper Forum terminal
      // (shared with the Canyons Village base pin). Mid-station at
      // 40.686432, -111.552863.
      lat: 40.685397,
      lng: -111.556316,
      summary: 'An enclosed gondola linking the lower village and parking to the Canyons Village Forum.',
      ...sourced([
        ['Canyons Village Skyway is an enclosed 10-person gondola from the lower village to the Canyons Village Forum, with a mid-station, per the Park City ski guide.', SKI_GUIDE],
        ['Canyons Village Skyway links parking and lodging to the village, not the slopes, per the Park City ski guide.', SKI_GUIDE],
        ['Canyons Village Skyway replaced the Cabriolet lift, per the Park City ski guide.', SKI_GUIDE],
        ['Canyons Village Skyway has a mid-station for guests staying in the mid-village area.', KPCW_SKYWAY],
        ['Canyons Village Skyway is mapped on OpenStreetMap as a gondola.', osmWay(1589918048)],
      ]),
      type: 'gondola',
      top: { lat: 40.687856, lng: -111.547246, elevFt: 6727 },
      baseElevFt: 6922,
      osmWay: 1589918048,
      note: 'Pin at the upper Forum terminal; the other end (top) is the lower village; mid-station 40.686432, -111.552863.',
    }),
    lift({
      id: LIFT.redPine,
      name: 'Red Pine Gondola',
      ...CANYONS,
      // OSM aerialway (way 31560012); base terminal, top at Red Pine Lodge.
      lat: 40.685532,
      lng: -111.556883,
      summary: 'An enclosed gondola from Canyons Village up to Red Pine Lodge.',
      ...sourced([
        ['Red Pine Gondola is an enclosed eight-person gondola from Canyons Village up to Red Pine Lodge at mid-mountain, per the Park City ski guide.', SKI_GUIDE],
        ['Red Pine Gondola serves all levels as the way up to High Meadow Express and Saddleback Express, per the Park City ski guide.', SKI_GUIDE],
        ['Red Pine Gondola is about a nine-minute ride, per the Park City ski guide.', SKI_GUIDE],
        ['Red Pine Gondola can be ridden by non-skiers in winter, per the Park City ski guide.', SKI_GUIDE],
        ['Red Pine Gondola is a Poma eight-passenger gondola.', SKIRESORT_LIFTS],
        ['Red Pine Gondola carries 2,800 skiers per hour.', SKIRESORT_LIFTS],
        ['Red Pine Gondola is 2,035 meters long.', SKIRESORT_LIFTS],
        ['Red Pine Gondola was installed in 1997 as part of a terrain expansion to the south at Canyons.', PCM_1993_2003],
        ['Red Pine Gondola is mapped on OpenStreetMap as a gondola.', osmWay(31560012)],
      ]),
      type: 'gondola',
      top: { lat: 40.678204, lng: -111.577782, elevFt: 8035 },
      baseElevFt: 6924,
      osmWay: 31560012,
      note: 'Top at Red Pine Lodge.',
    }),
    lift({
      id: LIFT.sunrise,
      name: 'Sunrise Gondola',
      ...CANYONS,
      // OSM aerialway (way 1183523355); base terminal.
      lat: 40.68325,
      lng: -111.556494,
      summary: 'A 10-person gondola from the Canyons Village base to the Red Pine area.',
      ...sourced([
        ['Sunrise Gondola is a 10-person gondola from the Canyons Village base to the Red Pine area, per the Park City ski guide.', SKI_GUIDE],
        ['Sunrise Gondola serves all levels heading up to mid-mountain, per the Park City ski guide.', SKI_GUIDE],
        ['Sunrise Gondola was built for 2025-26 on a route less exposed to wind than the old Sunrise chair, per the Park City ski guide.', SKI_GUIDE],
        ['Sunrise Gondola is a Leitner-Poma ten-passenger gondola built in 2025.', PCM_WIKI],
        ['Sunrise Gondola rises 1,105 vertical feet over a length of 6,232 feet.', PCM_WIKI],
        ['Sunrise Gondola replaced the two-person Sunrise chairlift.', CVMA_SUNRISE],
        ['Sunrise Gondola is mapped on OpenStreetMap as a gondola.', osmWay(1183523355)],
      ]),
      type: 'gondola',
      top: { lat: 40.677509, lng: -111.577048, elevFt: 8025 },
      baseElevFt: 6936,
      osmWay: 1183523355,
      note: 'Canyons Village base to the Red Pine area.',
    }),
    lift({
      id: LIFT.saddleback,
      name: 'Saddleback Express',
      ...CANYONS,
      // OSM aerialway (way 31560107); base terminal by Red Pine Lodge.
      lat: 40.677048,
      lng: -111.578016,
      summary: 'A four-seat chair above Red Pine Lodge.',
      ...sourced([
        ['Saddleback Express is a four-seat chair above Red Pine Lodge, per the Park City ski guide.', SKI_GUIDE],
        ['Saddleback Express serves the blues Kokopelli, Mainline and Snow Dancer and the blacks The Pines and Ecstasy, per the Park City ski guide.', SKI_GUIDE],
        ['To reach Saddleback Express, the Park City ski guide says to ride the Red Pine Gondola from Canyons Village to Red Pine Lodge.', SKI_GUIDE],
        ['Saddleback Express is a Garaventa detachable quad chairlift built in 1997.', SKIRESORT_LIFTS],
        ['Saddleback Express carries 2,800 skiers per hour.', SKIRESORT_LIFTS],
        ['Saddleback Express is mapped on OpenStreetMap as a chairlift.', osmWay(31560107)],
      ]),
      type: 'chair',
      top: { lat: 40.674835, lng: -111.593128, elevFt: 9124 },
      baseElevFt: 8028,
      osmWay: 31560107,
      note: 'Base by Red Pine Lodge.',
    }),
    lift({
      id: LIFT.highMeadow,
      name: 'High Meadow Express',
      ...CANYONS,
      // OSM aerialway (way 31560114); base terminal.
      lat: 40.677345,
      lng: -111.577988,
      summary: 'A four-seat beginner chair by Red Pine Lodge.',
      ...sourced([
        ['High Meadow Express is a four-seat chair by Red Pine Lodge, per the Park City ski guide.', SKI_GUIDE],
        ['High Meadow Express is for beginners and serves the green Mellow Moose, per the Park City ski guide.', SKI_GUIDE],
        ['The Park City ski guide suggests riding the Red Pine Gondola up, then lapping High Meadow Express.', SKI_GUIDE],
        ['High Meadow Express is a Doppelmayr high speed quad installed in 2018.', CANYONS_RESORT_WIKI],
        ['High Meadow Express carries 2,100 skiers per hour.', SKIRESORT_LIFTS],
        ['High Meadow Express is mapped on OpenStreetMap as a chairlift.', osmWay(31560114)],
      ]),
      type: 'chair',
      top: { lat: 40.678827, lng: -111.584917, elevFt: 8303 },
      baseElevFt: 8027,
      osmWay: 31560114,
      note: 'By Red Pine Lodge.',
    }),
    lift({
      id: LIFT.ninety990,
      name: '9990 Express',
      ...CANYONS,
      // OSM aerialway (way 31770502, "Ninety-Nine 90 Express"); base
      // terminal. The terrain model reads 9,821 ft at the top; 9,990 ft is
      // the resort's summit figure.
      lat: 40.663438,
      lng: -111.57723,
      summary: 'A high-speed four-seat chair on the upper Canyons side, for advanced and expert skiers.',
      ...sourced([
        ['9990 Express is a high-speed four-seat chair on the upper Canyons side, per the Park City ski guide.', SKI_GUIDE],
        ['9990 Express serves advanced and expert skiers, with mostly black and double black runs around it, per the Park City ski guide.', SKI_GUIDE],
        ['The Park City ski guide gives 9,990 feet as the summit of 9990 Express.', SKI_GUIDE],
        ['9990 Express is a Garaventa CTEC detachable chairlift.', LIFTBLOG_9990],
        ['9990 Express carries 2,400 skiers per hour.', SKIRESORT_LIFTS],
        ['9990 Express is mapped on OpenStreetMap as a chairlift named Ninety-Nine 90 Express.', osmWay(31770502)],
      ]),
      type: 'chair',
      top: { lat: 40.658145, lng: -111.594012, elevFt: 9821 },
      baseElevFt: 8297,
      osmWay: 31770502,
      osmName: 'Ninety-Nine 90 Express',
      note: 'Terrain model reads 9,821 ft at the top; the resort summit figure is 9,990 ft.',
    }),
    lift({
      id: LIFT.hotShot,
      name: 'Hot Shot Carpet',
      ...CANYONS,
      // OSM's "Magic Carpet Lift" in the Red Pine learning area; the name
      // isn't on it, so the match is not confirmed. Flagged.
      lat: 40.67856,
      lng: -111.578197,
      summary: 'A carpet lift for new skiers and kids in the Canyons learning area.',
      ...sourced([
        ['Hot Shot Carpet is a carpet lift in the Canyons learning area, per the Park City ski guide.', SKI_GUIDE],
        ['Hot Shot Carpet is for first-timers and kids, per the Park City ski guide.', SKI_GUIDE],
        ['Hot Shot Carpet is a moving carpet in the Moose Camp learning zone near Red Pine Lodge.', PARKRECORD_HOT_SHOT],
        ['Hot Shot Carpet was built for the 2025-26 season with a companion carpet named Discovery.', PARKRECORD_HOT_SHOT],
      ]),
      type: 'carpet',
      top: null,
      baseElevFt: null,
      osmWay: null,
      note: "Moose Camp learning zone near Red Pine Lodge; pin at OSM's 'Magic Carpet Lift'.",
      flag: "NAME UNVERIFIED: OSM's 'Magic Carpet Lift' in the Red Pine learning area; not yet confirmed on the official trail map.",
    }),
  ];

  // On-mountain lodges (lift only) and the Grand Summit Hotel.
  const LODGES = [
    place({
      id: 'miners-camp-park-city',
      name: 'Miners Camp',
      group: 'Eating',
      skiAccess: 'lift-only',
      ...PC,
      // OpenStreetMap's Miners Camp (way 1036083682). Not Miner's Park on
      // Main Street.
      lat: 40.641757,
      lng: -111.5283,
      checkInRadiusMeters: 80,
      summary: 'An on-mountain lodge and cafeteria reached by lift on skis, with no road access.',
      ...sourced([
        ['Miners Camp is a lodge and cafeteria on the mountain at the bottom of the Silverlode lift and the Park City end of the Quicksilver Gondola, per the Park City ski guide.', SKI_GUIDE],
        ['Miners Camp is a place to warm up, eat, use the restrooms and take a break, per the Park City ski guide.', SKI_GUIDE],
        ['Miners Camp is reached on skis by lift, with no road access, per the Park City ski guide.', SKI_GUIDE],
        ['Miners Camp contains a pub called the PickAxe Pub.', PCM_MINERS_CAMP],
        ['Miners Camp lists chicken pot pie as its signature dish.', PARKRECORD_SIGNATURE_2023],
        ['Park City Mountain lists lift access as required to reach Miners Camp.', PCM_MINERS_CAMP],
      ]),
      free: false,
      typicalMinutes: 60,
    }),
    place({
      id: 'mid-mountain-lodge-park-city',
      name: 'Mid-Mountain Lodge',
      group: 'Eating',
      skiAccess: 'lift-only',
      ...PC,
      // OpenStreetMap's Mid-Mountain Lodge (way 309481197).
      lat: 40.623693,
      lng: -111.523664,
      checkInRadiusMeters: 80,
      summary: "An on-mountain lodge at the McConkey's base, reached by lift on skis, with no road access.",
      ...sourced([
        ["Mid-Mountain Lodge stands at the bottom of McConkey's Express and Pioneer, in a historic 1898 mine boarding house moved up the mountain, per the Park City ski guide.", SKI_GUIDE],
        ["Mid-Mountain Lodge is a place to eat, warm up by the fire and rest between McConkey's runs, per the Park City ski guide.", SKI_GUIDE],
        ["To reach Mid-Mountain Lodge on skis, the Park City ski guide says to ride PayDay Express, ski Bonanza Access, ride Bonanza Express, then ski Shortline down to the McConkey's base.", SKI_GUIDE],
        ['Mid-Mountain Lodge once served as a boarding house at the Silver King Mine.', TOWNLIFT_THANKSGIVING],
        ['Mid-Mountain Lodge was pushed and pulled more than half a mile up the mountain by seven bulldozers in 1987.', EVERETTPOTTER_MID_MOUNTAIN],
        ['Mid-Mountain Lodge weighs about 140 tons and was moved in one piece.', EVERETTPOTTER_MID_MOUNTAIN],
        ['Park City Mountain lists lift access as required to reach Mid-Mountain Lodge.', PCM_MID_MOUNTAIN],
      ]),
      free: false,
      typicalMinutes: 60,
    }),
    place({
      id: 'red-pine-lodge-canyons',
      name: 'Red Pine Lodge',
      group: 'Eating',
      skiAccess: 'lift-only',
      ...CANYONS,
      // OpenStreetMap's Red Pine Lodge (way 32217156).
      lat: 40.677894,
      lng: -111.577312,
      checkInRadiusMeters: 80,
      summary: 'A mid-mountain lodge at the top of the Red Pine Gondola, reached on skis or by gondola.',
      ...sourced([
        ['Red Pine Lodge is the mid-mountain lodge of the Canyons side, at the top of the Red Pine Gondola, per the Park City ski guide.', SKI_GUIDE],
        ['Red Pine Lodge is a place to eat, warm up, use the restrooms and watch skiers from the deck, per the Park City ski guide.', SKI_GUIDE],
        ['To reach Red Pine Lodge, the Park City ski guide says to ride the Red Pine Gondola up from the Canyons Village base.', SKI_GUIDE],
        ['Red Pine Lodge can be reached by non-skiers on a gondola ride, per the Park City ski guide.', SKI_GUIDE],
        ['Red Pine Lodge sits at the top of the Red Pine Gondola, at the base of the High Meadow lift.', PCM_RED_PINE],
        ['Red Pine Lodge serves American and Italian food.', PCM_RED_PINE],
        ['Red Pine Lodge serves guests in both the winter and summer seasons.', PCM_RED_PINE],
      ]),
      free: false,
      typicalMinutes: 60,
    }),
    place({
      id: 'summit-house-park-city',
      name: 'Summit House',
      group: 'Eating',
      skiAccess: 'lift-only',
      ...PC,
      // OpenStreetMap's Summit House (way 1088053425).
      lat: 40.624578,
      lng: -111.530855,
      checkInRadiusMeters: 80,
      summary: 'An on-mountain lodge at the top of Bonanza Express, reached by lift.',
      ...sourced([
        ['Summit House sits at the top of Bonanza Express, per the Park City ski guide.', SKI_GUIDE],
        ['Summit House is a quick service restaurant with an outdoor deck.', PCM_SUMMIT_HOUSE],
        ['Summit House is reached by lift from the Mountain Village base.', PCM_SUMMIT_HOUSE],
        ['Park City Mountain lists lift access as required to reach Summit House.', PCM_SUMMIT_HOUSE],
        ['Summit House stands at about 9,256 feet above sea level, per USGS elevation data.', usgs(40.624578, -111.530855)],
      ]),
      free: false,
      typicalMinutes: 60,
    }),
    place({
      id: 'grand-summit-hotel-canyons',
      name: 'Grand Summit Hotel',
      images: ['https://commons.wikimedia.org/wiki/Special:FilePath/Grandsummit.jpg?width=1200'],
      group: 'Ski',
      skiAccess: 'ski-in-ski-out',
      address: '4000 Canyons Resort Dr, Park City, UT',
      neighborhood: 'Canyons Village',
      // OpenStreetMap's Grand Summit Hotel (way 226669782).
      lat: 40.686123,
      lng: -111.555995,
      checkInRadiusMeters: 80,
      summary: 'A ski-in, ski-out hotel at the Canyons Village base.',
      ...sourced([
        ['Grand Summit Hotel stands at the Canyons Village base with the Forum plaza, shops, rentals and restaurants, per the Park City ski guide.', SKI_GUIDE],
        ['Grand Summit Hotel sits in Canyons Village at the base of the Park City Mountain ski slopes.', RMG_GRAND_SUMMIT],
        ['Grand Summit Hotel is a ski-in and ski-out property.', SKIUTAH_GRAND_SUMMIT],
        ['Grand Summit Hotel houses restaurants called The Farm, Red Tail Grill and First Tracks Cafe.', SKIUTAH_GRAND_SUMMIT],
        ['Grand Summit Hotel has an outdoor heated swimming pool and hot tubs.', RMG_GRAND_SUMMIT],
      ]),
      free: false,
      typicalMinutes: 30,
    }),
  ];

  return [...RUNS, ...LIFTS, ...LODGES];
}
