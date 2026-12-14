// Park City city guide places (owner, 2026-12-14): the 18 new town places of
// the Landmark Hunters "Park City Winter 2026-27" city guide
// (public/guides/Park-City-Winter-2026-27-City-Guide.pdf, pages 10-16): Main
// Street's shops, cafés, bars and galleries, its public art, and the guide's
// hidden gems. The guide's places already in landmarks.parkcity.js (Park
// City Museum, Egyptian Theatre, Town Lift, Miner's Park and the Main Street
// restaurants) are not repeated here.
//
// Coordinates are the owner's verified points (2026-12-14), used exactly:
// each place notes its OpenStreetMap element. The one placed without its own
// OSM element carries a `pinNote` (A Pantheon of Muses).
//
// Guide facts come first and cite the guide PDF (CITY_GUIDE); the rest cite
// the page that states them (checked 2026-12-14). The guide's hours, prices
// and "book ahead" notes are left out. The Snowglobe Stroll is seasonal: its
// `seasonalClosure` keeps Mapr from suggesting it outside November to
// January.
//
// `place` and `sourced` are copies of landmarks.parkcity.js's helpers, kept
// here so this file needs no import from it (no import cycle when it is
// wired in there).

export const CITY_GUIDE = 'https://landmarkhunters.com/guides/Park-City-Winter-2026-27-City-Guide.pdf';

const HPCA = (slug) => `https://historicparkcityutah.com/directory/${slug}`;
const HPCA_NO_NAME = HPCA('no-name-saloon');
const HPCA_DOLLYS = HPCA('dollys-bookstore');
const HPCA_ATTICUS = HPCA('atticus-coffee-books-and-teahouse');
const HPCA_OLIVE_OIL = HPCA('mountain-town-olive-oil');
const HPCA_OLD_TOWN_CELLARS = HPCA('old-town-cellars');
const HPCA_ALPINE = HPCA('alpine-distilling');
const HPCA_SUMMIT_GALLERY = HPCA('summit-gallery');
const HPCA_LE_DEPOT = HPCA('le-depot-brasserie');
const HPCA_SNOW_GLOBES = 'https://historicparkcityutah.com/snow-globe-stroll';
const DOLLYS_ABOUT = 'https://dollysbookstore.com/about-us';
const VISITPC_DOLLYS = 'https://www.visitparkcity.com/blog/stories/post/dollys-bookstore/';
const KPCW_DOLLY = 'https://www.kpcw.org/park-city/2024-06-13/namesake-of-dollys-bookstore-leaves-lasting-legacy';
const ATTICUS_STORY = 'https://www.atticustea.com/our-story';
const JAVACOW_HOME = 'https://javacowparkcity.com/';
const JAVACOW_ICE_CREAM = 'https://javacowparkcity.com/ice-cream/';
const JAVACOW_BAKERY = 'https://javacowparkcity.com/coffee-bakery/';
const OLIVE_OIL_HOME = 'https://www.mountaintownoliveoil.com/';
const OTC_HOME = 'https://www.otcwines.com/';
const OTC_STORY = 'https://www.otcwines.com/our-story';
const ALPINE_HOME = 'https://www.alpineparkcity.com/';
const BURNS_STORY = 'https://burnssaddlery.com/pages/our-story';
const SUMMIT_GALLERY_ARTISTS = 'https://summit-gallery.com/artists.php';
const TROVE_ABOUT = 'https://troveparkcity.com/about/';
const TROVE_ARTISTS = 'https://troveparkcity.com/artists/';
const TROVE_BEN_STEELE = 'https://troveparkcity.com/artists/ben-steele/';
const MONTGOMERY_LEE_HOME = 'https://montgomeryleefineart.com/';
const MONTGOMERY_LEE_ABOUT = 'https://montgomeryleefineart.com/about-us/';
const GALLERY_MAR_HOME = 'https://www.gallerymar.com/';
const GALLERY_MAR_ARTISTS = 'https://www.gallerymar.com/artists';
const UTAHSTORIES_BANKSY = 'https://utahstories.com/2024/04/banksy-in-park-city/';
// Park City's Public Art Map (Park City Municipal, ArcGIS StoryMap).
const PC_PUBLIC_ART_MAP = 'https://storymaps.arcgis.com/stories/c071135275fa4b09b6dfa38507ae1d36';
const PCMUSEUM_MEL_FLETCHER = 'https://parkcityhistory.org/mel-has-got-to-jump/';
const PCMUSEUM_ECKER_FLAG = 'https://parkcityhistory.org/the-other-ecker-hill-monument/';
const PCMUSEUM_TRAINS = 'https://parkcityhistory.org/a-brief-history-of-park-citys-passenger-trains/';

// facts as [text, source url] pairs -> facts[] + factSources{}
const sourced = (pairs) => ({ facts: pairs.map(([f]) => f), factSources: Object.fromEntries(pairs) });

// The owner's grouping -> the app's category (landmarks.parkcity.js CATEGORY).
const CATEGORY = {
  'Main Street': 'history-culture',
  Eating: 'food',
  Museum: 'history-culture',
  Winter: 'attractions',
};

const place = ({ group, tags = [], ...rest }) => ({
  images: [],
  region: 'park-city',
  categories: [CATEGORY[group]],
  parkCityGroup: group,
  ski: false,
  tags,
  bookingUrl: null,
  ...rest,
  whatItIs: rest.summary,
});

const MAIN = { neighborhood: 'Main Street' };

export const TOWN_GUIDE_PLACES = [
  // Main Street: eating and drinking
  place({
    id: 'no-name-saloon',
    name: 'No Name Saloon & Grill',
    group: 'Eating',
    address: '447 Main St, Park City, UT',
    ...MAIN,
    // OpenStreetMap way 227961383.
    lat: 40.643845,
    lng: -111.496227,
    summary: 'A Main Street saloon in a 1905 building, with a heated rooftop patio.',
    ...sourced([
      ['No Name Saloon & Grill serves a buffalo burger and has a heated upstairs patio, per the Park City winter city guide.', CITY_GUIDE],
      ['No Name Saloon & Grill is for guests 21 and over and takes no reservations; under-21s can eat at Annex Burger next door, per the Park City winter city guide.', CITY_GUIDE],
      ["No Name Saloon's Spanish Colonial Revival building was put up in 1905 by the M.S. Aschiem Mercantile Company.", HPCA_NO_NAME],
      ['The No Name Saloon building has housed Utah Power & Light, a liquor store, a bowling alley, a pool hall and the Alamo Bar.', HPCA_NO_NAME],
      ['No Name Saloon dates from January 2000 and took its name after a lawsuit over the Alamo name.', HPCA_NO_NAME],
    ]),
    free: false,
    typicalMinutes: 75,
  }),
  place({
    id: 'java-cow-cafe-bakery',
    name: 'Java Cow Café & Bakery',
    group: 'Eating',
    address: '402 Main St, Park City, UT',
    ...MAIN,
    // OpenStreetMap way 227961385.
    lat: 40.643251,
    lng: -111.495332,
    googleMatch: { name: 'Java Cow', withinMeters: 300 },
    summary: 'A Main Street café making its own ice cream, beside the Banksy.',
    ...sourced([
      ['Java Cow Café & Bakery serves homemade ice cream, crêpes and waffles right next to the Banksy, per the Park City winter city guide.', CITY_GUIDE],
      ["Java Cow Café & Bakery has been on Park City's Historic Main Street since 2003.", JAVACOW_HOME],
      ['Java Cow Café & Bakery makes its all-natural ice cream by hand on site, including a coconut-based vegan version.', JAVACOW_ICE_CREAM],
      ['Java Cow Café & Bakery makes its coffee drinks with roasts from Caffe Ibis.', JAVACOW_BAKERY],
      ['Java Cow Café & Bakery bakes its éclairs, biscotti, French macaroons and croissants on site.', JAVACOW_BAKERY],
    ]),
    free: false,
    typicalMinutes: 30,
  }),
  place({
    id: 'old-town-cellars',
    name: 'Old Town Cellars',
    group: 'Eating',
    address: '408 Main St, Park City, UT',
    ...MAIN,
    // OpenStreetMap way 227961384.
    lat: 40.643347,
    lng: -111.495317,
    summary: 'A Main Street wine bar pouring wines blended in Park City.',
    ...sourced([
      ['Old Town Cellars is a wine bar in an underground room, with wines blended on site, per the Park City winter city guide.', CITY_GUIDE],
      ['Old Town Cellars sources wines from wine-growing regions, then blends and bottles them in Park City.', OTC_STORY],
      ['Old Town Cellars holds private tastings in a 19th-century silver mining lounge on Main Street.', OTC_HOME],
      ['Old Town Cellars pours a sommelier-crafted wine list, locally brewed beer and spirits.', OTC_HOME],
      ['Old Town Cellars is a winery and wine bar for guests 21 and over.', HPCA_OLD_TOWN_CELLARS],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'alpine-distilling-social-club',
    name: 'Alpine Distilling Social Aid & Pleasure Club',
    group: 'Eating',
    address: '364 Main St, Park City, UT',
    ...MAIN,
    // OpenStreetMap way 227984953.
    lat: 40.643109,
    lng: -111.495081,
    summary: "Alpine Distilling's Main Street lounge for gin, whiskey, cocktails and pie.",
    ...sourced([
      ['Alpine Distilling Social Aid & Pleasure Club serves gin, whiskey, cocktails and pie, per the Park City winter city guide.', CITY_GUIDE],
      ['Alpine Distilling Social Aid & Pleasure Club admits guests 21 and over with a valid ID.', ALPINE_HOME],
      ['The spirits at Alpine Distilling Social Aid & Pleasure Club are made in small batches at Alpine Distilling in Silver Creek, Park City.', ALPINE_HOME],
      ["Alpine Distilling Social Aid & Pleasure Club is home to Alpine Distilling's custom gin experience.", HPCA_ALPINE],
      ["Alpine Distilling Social Aid & Pleasure Club offers tastings of Alpine Distilling's whiskey, gin, vodka and liqueurs.", HPCA_ALPINE],
    ]),
    free: false,
    typicalMinutes: 60,
  }),
  place({
    id: 'le-depot-park-city',
    name: 'Le Depot',
    group: 'Eating',
    address: '660 Main St, Park City, UT',
    ...MAIN,
    // OpenStreetMap node 1201228713, the old train station.
    lat: 40.646708,
    lng: -111.497416,
    googleMatch: { name: 'Le Depot Brasserie', withinMeters: 300 },
    summary: "A French restaurant in Park City's old train station.",
    ...sourced([
      ["Le Depot is a French restaurant in the town's old train station, per the Park City winter city guide.", CITY_GUIDE],
      ["The railroad at Le Depot's station let miners' families move to Park City, and the camp grew into a town, per the Park City winter city guide.", CITY_GUIDE],
      ["Le Depot is in Park City's Union Pacific train depot, built in 1886.", PCMUSEUM_TRAINS],
      ["Le Depot's depot building was listed on the National Register of Historic Places in 1979 as part of the Park City Main Street Historic District.", PCMUSEUM_TRAINS],
      ["Le Depot's building was restored in 1995 to house Robert Redford's Zoom restaurant, which closed in 2017.", HPCA_LE_DEPOT],
    ]),
    free: false,
    typicalMinutes: 90,
  }),

  // Main Street: shops and a café
  place({
    id: 'dollys-bookstore',
    name: "Dolly's Bookstore",
    group: 'Main Street',
    address: '510 Main St, Park City, UT',
    ...MAIN,
    // OpenStreetMap node 4468747091.
    lat: 40.644507,
    lng: -111.49586,
    summary: 'A Main Street bookstore for books, games and gifts, with a coffee shop next door.',
    ...sourced([
      ["Dolly's Bookstore sells books, games and gifts, with a kids' corner in the back and Dolly's Coffee next door, per the Park City winter city guide.", CITY_GUIDE],
      ["Dolly's Bookstore has sold books and gifts on Historic Main Street since 1972.", DOLLYS_ABOUT],
      ["Dolly Makoff, who owned the Makoff Department Store in Salt Lake City, started Dolly's Bookstore on Main Street in 1972.", VISITPC_DOLLYS],
      ["A stray tuxedo cat named Dolly became a mainstay of Dolly's Bookstore.", KPCW_DOLLY],
      ["Dolly's Bookstore stocks works by regional authors on local history, along with cards, stationery and toys.", HPCA_DOLLYS],
    ]),
    free: true,
    typicalMinutes: 30,
  }),
  place({
    id: 'atticus-coffee-teahouse',
    name: 'Atticus Coffee & Teahouse',
    group: 'Eating',
    address: '738 Main St, Ste 103, Park City, UT',
    ...MAIN,
    // OpenStreetMap node 3625585827.
    lat: 40.647248,
    lng: -111.497823,
    summary: 'A lower Main Street coffee shop and teahouse that sells books.',
    ...sourced([
      ['Atticus Coffee & Teahouse sells new and used books, 36 kinds of tea and bagel sandwiches, per the Park City winter city guide.', CITY_GUIDE],
      ['Atticus Coffee & Teahouse has served lower Main Street in Park City since 2010.', HPCA_ATTICUS],
      ["Atticus Coffee & Teahouse's shop sells books, cards, gifts, and loose-leaf tea and coffee to take home.", HPCA_ATTICUS],
      ['Atticus Coffee & Teahouse was founded by Erica and Randy Winzeler.', ATTICUS_STORY],
      ['Atticus Coffee & Teahouse takes its inspiration from the courage and integrity of Atticus Finch.', ATTICUS_STORY],
    ]),
    free: false,
    typicalMinutes: 30,
  }),
  place({
    id: 'mountain-town-olive-oil',
    name: 'Mountain Town Olive Oil Co',
    group: 'Main Street',
    address: '613 Main St, Park City, UT',
    ...MAIN,
    // OpenStreetMap node 11682803241.
    lat: 40.645956,
    lng: -111.497371,
    summary: 'A Main Street tasting shop for olive oils and vinegars.',
    ...sourced([
      ['Mountain Town Olive Oil Co lets visitors taste olive oils and vinegars from big steel barrels, per the Park City winter city guide.', CITY_GUIDE],
      ['Mountain Town Olive Oil Co sells local chocolate and bread gifts, per the Park City winter city guide.', CITY_GUIDE],
      ['Mountain Town Olive Oil Co has been on Historic Main Street in Park City since 2009.', OLIVE_OIL_HOME],
      ['Mountain Town Olive Oil Co stocks over 40 flavors of extra virgin olive oil and aged balsamic vinegar.', HPCA_OLIVE_OIL],
      ['Mountain Town Olive Oil Co gets its olive oils and vinegars from small-batch producers in Australia, Europe, California and North Africa.', HPCA_OLIVE_OIL],
    ]),
    free: true,
    typicalMinutes: 20,
  }),
  place({
    id: 'burns-cowboy-shop',
    name: 'Burns Cowboy Shop',
    group: 'Main Street',
    // Burns gives 363 Main St (burnssaddlery.com/pages/locations); the
    // OpenStreetMap building is numbered 361.
    address: '363 Main St, Park City, UT',
    ...MAIN,
    // OpenStreetMap way 227967880.
    lat: 40.642951,
    lng: -111.49568,
    googleMatch: { name: 'Burns Cowboy Shop', withinMeters: 300 },
    summary: 'A Main Street shop for Utah-made cowboy hats and boots.',
    ...sourced([
      ['Burns Cowboy Shop sells cowboy hats and boots made in Utah, per the Park City winter city guide.', CITY_GUIDE],
      ['Burns Cowboy Shop came to Park City in 2008.', BURNS_STORY],
      ['Burns Cowboy Shop traces back to Burns Saddlery, founded by Miles Lamonie Burns in spring 1876 in Loa, Utah.', BURNS_STORY],
      ["Burns Cowboy Shop's saddles, hats and buckles are made in the Burns workshop in Salina, Utah.", BURNS_STORY],
      ['Burns Saddlery, the maker behind Burns Cowboy Shop, began as a small leather harness shop.', BURNS_STORY],
    ]),
    free: true,
    typicalMinutes: 20,
  }),

  // Main Street: galleries
  place({
    id: 'summit-gallery-park-city',
    name: 'Summit Gallery',
    group: 'Main Street',
    address: '825 Main St, Park City, UT',
    ...MAIN,
    // OpenStreetMap node 11682824761.
    lat: 40.647529,
    lng: -111.498447,
    summary: 'A Main Street gallery of Mountain West art.',
    ...sourced([
      ['Summit Gallery is an art gallery on Main Street that visitors can walk into, per the Park City winter city guide.', CITY_GUIDE],
      ['Summit Gallery shows Mountain West art that mixes contemporary and traditional styles.', HPCA_SUMMIT_GALLERY],
      ["Summit Gallery's collection includes oil paintings, bronze sculptures, glass works and mixed media pieces.", HPCA_SUMMIT_GALLERY],
      ['Summit Gallery offers consultations, installation and custom commissions.', HPCA_SUMMIT_GALLERY],
      ["Summit Gallery's artists include Duke Beardsley, Peggy Judy, Michael Baum and Kathryn Ashcroft.", SUMMIT_GALLERY_ARTISTS],
    ]),
    free: true,
    typicalMinutes: 20,
  }),
  place({
    id: 'trove-gallery-park-city',
    name: 'Trove Gallery',
    group: 'Main Street',
    address: '804 Main St, Park City, UT',
    ...MAIN,
    // OpenStreetMap node 13204038713.
    lat: 40.647792,
    lng: -111.498173,
    summary: 'A Main Street gallery with an emphasis on Utah artists.',
    ...sourced([
      ['Trove Gallery is an art gallery on Main Street that visitors can walk into, per the Park City winter city guide.', CITY_GUIDE],
      ['Trove Gallery represents a range of artists, with an emphasis on Utah artists.', TROVE_ABOUT],
      ['Trove Gallery keeps a candy bowl for visitors.', TROVE_ABOUT],
      ["Trove Gallery's artists include Ben Steele, Diane Kilgore Condon, Teri Peña and Tyler Huntzinger.", TROVE_ARTISTS],
      ['Ben Steele, a painter shown at Trove Gallery, mixes art history and pop culture with a glaze and scumble technique.', TROVE_BEN_STEELE],
    ]),
    free: true,
    typicalMinutes: 20,
  }),
  place({
    id: 'montgomery-lee-fine-art',
    name: 'Montgomery-Lee Fine Art',
    group: 'Main Street',
    address: '608 Main St, Park City, UT',
    ...MAIN,
    // OpenStreetMap node 2366146737.
    lat: 40.645827,
    lng: -111.496922,
    summary: 'A two-floor Main Street gallery of paintings and bronze sculpture.',
    ...sourced([
      ['Montgomery-Lee Fine Art is an art gallery on Main Street that visitors can walk into, per the Park City winter city guide.', CITY_GUIDE],
      ['Montgomery-Lee Fine Art shows realistic and impressionistic paintings and sculptures by 21st-century artists.', MONTGOMERY_LEE_ABOUT],
      ["Montgomery-Lee Fine Art's gallery spans two floors and over 2,600 square feet on Historic Main Street.", MONTGOMERY_LEE_HOME],
      ["Montgomery-Lee Fine Art's painters include Steve Songer, Jared Sanders, Joseph Alleman and Dean Bradshaw.", MONTGOMERY_LEE_ABOUT],
      ["Montgomery-Lee Fine Art's bronze collection includes works by Richard MacDonald, Sandy Scott, Gerald Balciar and Kent Ullberg.", MONTGOMERY_LEE_ABOUT],
    ]),
    free: true,
    typicalMinutes: 20,
  }),
  place({
    id: 'gallery-mar-park-city',
    name: 'Gallery MAR',
    group: 'Main Street',
    address: '436 Main St, Park City, UT',
    ...MAIN,
    // OpenStreetMap way 227960756.
    lat: 40.643749,
    lng: -111.49564,
    summary: 'A Main Street gallery of contemporary painting, glass and sculpture.',
    ...sourced([
      ['Gallery MAR is an art gallery on Main Street that visitors can walk into, per the Park City winter city guide.', CITY_GUIDE],
      ['Gallery MAR opened in 2008.', GALLERY_MAR_HOME],
      ['Gallery MAR represents nationally known artists, and its artwork changes often.', GALLERY_MAR_HOME],
      ["Gallery MAR's staff offer art consultation, site evaluation, custom commissions and installation.", GALLERY_MAR_HOME],
      ["Gallery MAR's artists include Hunt Slonem, America Martin, Bridgette Meinhold and Nina Tichava.", GALLERY_MAR_ARTISTS],
    ]),
    free: true,
    typicalMinutes: 20,
  }),

  // Main Street: public art
  place({
    id: 'banksy-camera-man-and-flower',
    name: 'Banksy "Camera Man and Flower"',
    group: 'Main Street',
    address: 'Alley beside 402 Main St, Park City, UT',
    ...MAIN,
    // OpenStreetMap artwork node 4495212671, in the alley by Java Cow.
    lat: 40.643153,
    lng: -111.495421,
    checkInRadiusMeters: 60,
    // The guide marks it "MUST CHECK IN": the catalog's existing first-timer
    // priority field.
    firstTimerPriority: 'High',
    summary: 'A Banksy behind glass in an alley off Main Street.',
    ...sourced([
      ['Camera Man and Flower is a Banksy in the small alley next to Java Cow Café & Bakery, per the Park City winter city guide.', CITY_GUIDE],
      ["Banksy's Camera Man and Flower shows a man with an old-style movie camera filming a pink flower pulled up by its roots, per the Park City winter city guide.", CITY_GUIDE],
      ['Camera Man and Flower is protected by a heavy-duty frame with bulletproof glass.', UTAHSTORIES_BANKSY],
      ['Camera Man and Flower is one of three Banksy works still in Park City from the seven he made there in 2010.', UTAHSTORIES_BANKSY],
      ['Camera Man and Flower is on the south side of the Java Cow Café & Bakery building.', JAVACOW_HOME],
    ]),
    free: true,
    typicalMinutes: 10,
  }),
  place({
    id: 'franz-the-bear',
    name: 'Franz the Bear',
    group: 'Main Street',
    address: 'Main St, Park City, UT',
    ...MAIN,
    // OpenStreetMap node 3605604293.
    lat: 40.645239,
    lng: -111.49659,
    checkInRadiusMeters: 60,
    summary: 'A bronze bear on a bench, by the path to the transit center.',
    ...sourced([
      ['Franz the Bear sits on a Main Street bench, ready for photos, per the Park City winter city guide.', CITY_GUIDE],
      ['Franz the Bear is a 2001 bronze bear bench by Michele vandenHeuvel.', PC_PUBLIC_ART_MAP],
      ['Franz the Bear weighs more than 500 pounds.', PC_PUBLIC_ART_MAP],
      ['Franz the Bear was installed as part of the rebuilding of the Old Town Transit Center for the 2002 Olympics.', PC_PUBLIC_ART_MAP],
      ['Franz the Bear sits by the walking path that links Main Street to the Old Town Transit Center.', PC_PUBLIC_ART_MAP],
    ]),
    free: true,
    typicalMinutes: 5,
  }),
  place({
    id: 'pantheon-of-muses',
    name: 'A Pantheon of Muses',
    group: 'Main Street',
    address: 'Old Town Transit Center, Swede Alley, Park City, UT',
    ...MAIN,
    // At the Old Town Transit Center (OpenStreetMap's tunnel mural node);
    // the sculptures have no OSM element of their own.
    lat: 40.646363,
    lng: -111.49578,
    checkInRadiusMeters: 80,
    pinNote: 'DERIVED: no OSM element for the sculptures; pin at the Old Town Transit Center, the guide places them outside it.',
    summary: 'Nine column-mounted sculptures of the Muses at the transit center.',
    ...sourced([
      ['A Pantheon of Muses is nine sculptures on tall columns outside the Old Town Transit Center, per the Park City winter city guide.', CITY_GUIDE],
      ['A Pantheon of Muses shows the Muses, the daughters of Zeus in Greek mythology, each the protectress of an art or science.', PC_PUBLIC_ART_MAP],
      ['Each sculpture in A Pantheon of Muses was made by a different artist or pair of artists.', PC_PUBLIC_ART_MAP],
      ['A Pantheon of Muses was completed with seven muses for the 2002 Olympics, funded by a Federal Transit Authority grant.', PC_PUBLIC_ART_MAP],
      ['In 2007 the Park City Public Art Board commissioned Euterpe by Rachel Slick and Melpomene by Alexi Alexiev to complete A Pantheon of Muses.', PC_PUBLIC_ART_MAP],
    ]),
    free: true,
    typicalMinutes: 10,
  }),
  place({
    id: 'snowglobe-stroll',
    name: 'Snowglobe Stroll',
    group: 'Winter',
    address: 'Historic Main Street, Park City, UT',
    ...MAIN,
    // Mid-Main Street (the owner's point; the globes line the street).
    lat: 40.645746,
    lng: -111.497007,
    checkInRadiusMeters: 250,
    summary: 'Giant snow globes by Utah artists along Main Street, Winter 2026-27.',
    ...sourced([
      ['The Snowglobe Stroll is seasonal, Winter 2026-27: giant snow globes made by Utah artists light up Main Street until early January, per the Park City winter city guide.', CITY_GUIDE],
      ['The Snowglobe Stroll has eight snow globes on the sidewalks and plazas of Historic Main Street, each holding a three-dimensional winter scene by a Utah artist.', HPCA_SNOW_GLOBES],
      ["The Snowglobe Stroll's theme for Winter 2026-27 is Holiday Lights, and every globe has a light element.", HPCA_SNOW_GLOBES],
      ["Each Snowglobe Stroll globe has a plaque with a code to scan that introduces its artist and points to the other seven.", HPCA_SNOW_GLOBES],
      ['The Snowglobe Stroll is presented by the Historic Park City Alliance, with artists chosen with the Arts Council of Park City & Summit County.', HPCA_SNOW_GLOBES],
    ]),
    // Up in December until early January (the guide: until about January
    // 3-4): never suggested February to November.
    seasonalClosure: { fromMonth: 2, toMonth: 11, source: CITY_GUIDE },
    free: true,
    typicalMinutes: 30,
  }),

  // Pinebrook
  place({
    id: 'ecker-hill-ski-jump',
    name: 'Ecker Hill',
    group: 'Museum',
    address: 'Ecker Hill, Pinebrook, Park City, UT',
    neighborhood: 'Pinebrook',
    // OpenStreetMap viewpoint node 356678215.
    lat: 40.740781,
    lng: -111.575202,
    checkInRadiusMeters: 200,
    summary: 'A 1928 ski jump on a hill in Pinebrook.',
    ...sourced([
      ['Ecker Hill is a ski jump from 1928 in Pinebrook, a short drive from Park City, per the Park City winter city guide.', CITY_GUIDE],
      ['Ecker Hill is on the National Register of Historic Places, per the Park City winter city guide.', CITY_GUIDE],
      ['The ski jump at Ecker Hill hosted state, regional, national and international competitions through the 1930s and 1940s, up to the U.S. National Championships in 1949.', PCMUSEUM_MEL_FLETCHER],
      ['Alf Engen set several world records at Ecker Hill in the early to mid-1930s.', PCMUSEUM_MEL_FLETCHER],
      ['A flag on the summit of Ecker Hill, at 7,057 feet, is an unofficial 9/11 memorial.', PCMUSEUM_ECKER_FLAG],
    ]),
    free: true,
    typicalMinutes: 30,
  }),
];
