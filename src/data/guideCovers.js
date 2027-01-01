// The photo on each PDF guide's card (CityGuides.jsx; owner, 2026-12-30).
// Every guide the app knows has its own picture (owner, 2026-12-31): a
// per-guide override keyed by guide id (GUIDE_COVER_OVERRIDES), and no two
// known guides share one. Single-landmark guides show that landmark, city
// guides that city, and guides about many landmarks a collage of three from
// the guide (checked against the guides' text). The four topic pictures (GUIDE_COVERS) are only the fallback
// for a guide published later that has no override yet.
//
// Every picture is a Wikimedia Commons file whose license was read from its
// file page (imageinfo extmetadata) on the day it was added: CC0, CC BY or
// CC BY-SA. Each is cropped to 16:9 and saved 1600 x 900 as a WebP of under
// 250 KB in public/guides/covers/ (a collage from its parts), served from
// our own origin (CSP img-src 'self'), never imported through JS. The credit
// is the caption line under the card (CommonsCredit): "Photo: <author>,
// <license>", or one line per part of a collage ("Photo: Colosseum, by
// <author>, <license>"). docs/guides.md has the table.
//
// To change one, make the new file the same way (from a Commons file whose
// license allows it), replace it in public/guides/covers/, and update src,
// alt and credit here. guideCovers.test.js fails if a known guide falls back
// or two known guides share a picture.
import { GLOBAL_GUIDE_ID, isGlobalGuideId } from './cityGuides';

const CC0 = { license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' };

export const GUIDE_COVERS = {
  // Park City's city guide: its Main Street.
  'park-city-city': {
    src: '/guides/covers/park-city-main-street.webp',
    alt: 'Main Street in Park City, Utah, lined with colorful historic shops',
    credit: {
      author: 'Saalebaer',
      ...CC0,
      pageUrl: 'https://commons.wikimedia.org/wiki/File:View_on_Main_Street_in_Park_City_Utah.JPG',
      title: 'View on Main Street in Park City Utah',
    },
  },
  // Any ski guide.
  ski: {
    src: '/guides/covers/ski-slope.webp',
    alt: 'A skier carving down a groomed snowy slope',
    credit: {
      author: 'Leon Christopher',
      ...CC0,
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Skier_on_a_slope_(Unsplash).jpg',
      title: 'Skier on a slope',
    },
  },
  // Any other city's city guide.
  city: {
    src: '/guides/covers/city-street-lights.webp',
    alt: 'People walking down a city street at night, its lights softly out of focus',
    credit: {
      author: 'Clem Onojeghuo',
      ...CC0,
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Street_bokeh_(Unsplash).jpg',
      title: 'Street bokeh',
    },
  },
  // Everything else: Global/World guides and other downloadables.
  travel: {
    src: '/guides/covers/travel-compass.webp',
    alt: 'A compass lying on an old map',
    credit: {
      author: 'Himesh Kumar Behera',
      ...CC0,
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Top_view_of_a_compass_on_a_map_(Unsplash).jpg',
      title: 'Top view of a compass on a map',
    },
  },
};

// Licenses as their Commons file pages state them (checked 2026-12-31).
const lic = {
  'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC BY 2.0': 'https://creativecommons.org/licenses/by/2.0/',
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC BY-SA 2.0': 'https://creativecommons.org/licenses/by-sa/2.0/',
  'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
};
const commons = (file, author, license, title) => ({
  author,
  license,
  licenseUrl: lic[license],
  pageUrl: `https://commons.wikimedia.org/wiki/File:${encodeURI(file)}`,
  title,
});

// The guides the app knows today, by the key guideCoverKey gives them: the
// static guides (src/data/cityGuides.js, "<cityId>/<title slug>") and the 15
// published ones (city_guides/{guideId}, live on 2026-12-31).
export const KNOWN_GUIDES = [
  { key: 'park-city/city-guide', title: 'City Guide', cityId: 'park-city' },
  { key: 'park-city/ski-guide', title: 'Ski Guide', cityId: 'park-city' },
  { key: 'g_a37fd43d3b2fb43a6862bef8', title: 'Park City, Utah: Winter Edition', cityId: 'park-city' },
  { key: 'g_bfe5f235630aa6c94e09186f', title: 'The Abacos Top 25 Must-See Places', cityId: 'abacos' },
  { key: 'g_ad8fb6421b9bcb5857f738a3', title: 'The Abacos Top 25 Must-See Places Expanded', cityId: 'abacos' },
  { key: 'g_9695dab5e8edf062a5b48efd', title: 'Top 8 Articles', cityId: GLOBAL_GUIDE_ID },
  { key: 'g_b2cf1c8d67a8d74555b4eb03', title: 'Most Beautiful Places', cityId: GLOBAL_GUIDE_ID },
  { key: 'g_e484e2089426106474fd06ca', title: 'Seven Wonders', cityId: GLOBAL_GUIDE_ID },
  { key: 'g_7a8fe9dc880a4d545eae8593', title: 'Machu Picchu', cityId: GLOBAL_GUIDE_ID },
  { key: 'g_2bd1a8eacd413e39c393e778', title: 'Eiffel Tower', cityId: GLOBAL_GUIDE_ID },
  { key: 'g_cd73858f10a3a8b2dbf4632b', title: 'Taj Mahal', cityId: GLOBAL_GUIDE_ID },
  { key: 'g_78f4844ac47ad1e9bd6c6c7b', title: 'Great Wall', cityId: GLOBAL_GUIDE_ID },
  { key: 'g_1d5f7b88a3386285fc18fc2e', title: 'Pyramids of Giza', cityId: GLOBAL_GUIDE_ID },
  { key: 'g_d85a22716d346bce5af1e933', title: 'Sagrada Familia', cityId: GLOBAL_GUIDE_ID },
  { key: 'g_ac08611b0129650072d8e626', title: 'Burj Khalifa', cityId: GLOBAL_GUIDE_ID },
  { key: 'g_6db118c0df67b589f949666a', title: '150 Most Famous Landmarks', cityId: GLOBAL_GUIDE_ID },
  { key: 'g_e5f8172561bd0ed67d3d4139', title: 'Most Photographed Landmarks', cityId: GLOBAL_GUIDE_ID },
];

// Each known guide's own picture. A collage lists its parts in `credits`,
// left to right, each with the landmark it shows (`subject`).
export const GUIDE_COVER_OVERRIDES = {
  // The static City Guide keeps Park City's Main Street in summer.
  'park-city/city-guide': GUIDE_COVERS['park-city-city'],
  'park-city/ski-guide': {
    src: '/guides/covers/park-city-eagle-race-arena.webp',
    alt: 'Groomed ski runs and chairlifts on a snowy slope at Park City Mountain',
    credit: commons('Eagle_Race_Arena_at_Park_City_Resort.jpg', 'Rudi Riet', 'CC BY-SA 2.0', 'Eagle Race Arena at Park City Resort'),
  },
  // Park City, Utah: Winter Edition: Main Street again, after a snowfall (A3).
  g_a37fd43d3b2fb43a6862bef8: {
    src: '/guides/covers/park-city-main-street-snow.webp',
    alt: "Colorful storefronts on Park City's Main Street with snow along the sidewalks",
    credit: commons('After_the_snow_Main_Street,_Park_City,_Utah_United_States_-_panoramio_(1).jpg', 'Michelle Maria', 'CC BY 3.0', 'After the snow Main Street, Park City, Utah'),
  },
  g_bfe5f235630aa6c94e09186f: {
    src: '/guides/covers/abacos-hope-town-harbour.webp',
    alt: 'Hope Town harbour on Elbow Cay in the Abacos, seen from the lighthouse',
    credit: commons('Hope_Town_Panorama-Roman_Tokman.jpg', 'Roman Tokman', 'CC BY-SA 4.0', 'Hope Town Panorama'),
  },
  g_ad8fb6421b9bcb5857f738a3: {
    src: '/guides/covers/abacos-green-turtle-cay.webp',
    alt: 'Green Turtle Cay in the Abacos from the air, ringed by turquoise water',
    credit: commons('Green_Turtle_Cay.jpg', 'Gregor Julien Straube', 'CC BY-SA 4.0', 'Green Turtle Cay'),
  },
  g_9695dab5e8edf062a5b48efd: {
    src: '/guides/covers/top-8-articles-collage.webp',
    alt: 'Three photos side by side: the Taj Mahal, Machu Picchu and the Great Sphinx of Giza',
    credits: [
      { subject: 'Taj Mahal', ...commons('20191204_Taj_Mahal_Agra_0641_6555.jpg', 'Jakub Hałun', 'CC BY-SA 4.0', '20191204 Taj Mahal Agra') },
      { subject: 'Machu Picchu', ...commons('Machu_Picchu,_Perú,_2015-07-30,_DD_47.JPG', 'Diego Delso', 'CC BY-SA 4.0', 'Machu Picchu, Perú, 2015-07-30, DD 47') },
      { subject: 'Great Sphinx of Giza', ...commons('Great_Sphinx_of_Giza_(أبو_الهول).jpg', 'Petar Milošević', 'CC BY-SA 4.0', 'Great Sphinx of Giza') },
    ],
  },
  g_b2cf1c8d67a8d74555b4eb03: {
    src: '/guides/covers/most-beautiful-places-collage.webp',
    alt: 'Three photos side by side: Moraine Lake, the blue domes of Oia on Santorini and the Matterhorn',
    credits: [
      { subject: 'Moraine Lake', ...commons('Moraine_Lake-Banff_NP.JPG', 'Tobias Alt', 'CC BY-SA 4.0', 'Moraine Lake, Banff NP') },
      { subject: 'Oia, Santorini', ...commons('1000_Three_domes_of_Oia_in_Santorini_Photo_by_Giles_Laurent.jpg', 'Giles Laurent', 'CC BY-SA 4.0', 'Three domes of Oia in Santorini') },
      { subject: 'Matterhorn', ...commons('CH.VS.Zermatt_2021-10-17_Matterhorn_8726.jpg', 'Roy Egloff', 'CC BY-SA 4.0', 'Matterhorn from above Zermatt, 2021-10-17') },
    ],
  },
  g_e484e2089426106474fd06ca: {
    src: '/guides/covers/seven-wonders-collage.webp',
    alt: 'Three photos side by side: the Colosseum, the Treasury at Petra and Christ the Redeemer',
    credits: [
      { subject: 'Colosseum', ...commons('Rome_Colosseum_exterior_2.jpg', 'Nicholas Hartmann', 'CC BY-SA 4.0', 'Rome Colosseum exterior 2') },
      { subject: 'Petra', ...commons('Al-Khazneh_(The_Treasury)_2,_Petra,_Jordan.jpg', 'Vyacheslav Argenberg', 'CC BY 4.0', 'Al-Khazneh (The Treasury), Petra, Jordan') },
      { subject: 'Christ the Redeemer', ...commons('Christ_the_Redeemer-(Corcovado)_front_view.jpg', 'Mucio Scorzelli', 'CC BY-SA 4.0', 'Christ the Redeemer (Corcovado) front view') },
    ],
  },
  g_7a8fe9dc880a4d545eae8593: {
    src: '/guides/covers/machu-picchu.webp',
    alt: 'The stone ruins of Machu Picchu on their ridge below the peak of Huayna Picchu',
    credit: commons('80_-_Machu_Picchu_-_Juin_2009_-_edit.2.jpg', 'Martin St-Amant', 'CC BY-SA 3.0', 'Machu Picchu, June 2009'),
  },
  g_2bd1a8eacd413e39c393e778: {
    src: '/guides/covers/eiffel-tower.webp',
    alt: 'The Eiffel Tower seen from the Trocadéro, its fountains in front',
    credit: commons('Eiffel_tower_from_trocadero.jpg', 'NonOmnisMoriar', 'CC BY-SA 3.0', 'Eiffel tower from trocadero'),
  },
  g_cd73858f10a3a8b2dbf4632b: {
    src: '/guides/covers/taj-mahal.webp',
    alt: 'The white marble Taj Mahal and its minarets behind the long garden pool',
    credit: commons('Taj_Mahal,_Agra,_India_edit2.jpg', 'Yann, edited by King of Hearts', 'CC BY-SA 4.0', 'Taj Mahal, Agra, India'),
  },
  g_78f4844ac47ad1e9bd6c6c7b: {
    src: '/guides/covers/great-wall.webp',
    alt: 'The Great Wall of China at Mutianyu climbing over mountain ridges',
    credit: commons('The_Mutianyu_section_of_the_Great_Wall_of_China.jpg', 'Lloyd Tudor', 'CC BY-SA 4.0', 'The Mutianyu section of the Great Wall of China'),
  },
  g_1d5f7b88a3386285fc18fc2e: {
    src: '/guides/covers/pyramids-of-giza.webp',
    alt: 'The Pyramids of Giza standing in the desert under a clear sky',
    credit: commons('All_Gizah_Pyramids.jpg', 'Ricardo Liberato', 'CC BY-SA 2.0', 'All Gizah Pyramids'),
  },
  g_d85a22716d346bce5af1e933: {
    src: '/guides/covers/sagrada-familia.webp',
    alt: 'The spires of the Sagrada Família in Barcelona rising above the trees of Plaça de Gaudí',
    credit: commons('Barcelona_-_Plaça_de_Gaudí_-_View_SW_on_La_Sagrada_Família_-_Nativity_façade_I.jpg', 'Txllxt TxllxT', 'CC BY-SA 4.0', 'Plaça de Gaudí, view on La Sagrada Família'),
  },
  g_ac08611b0129650072d8e626: {
    src: '/guides/covers/burj-khalifa.webp',
    alt: 'The Burj Khalifa rising high above the Dubai skyline',
    credit: commons('Burj_Khalifa_(16260269606).jpg', 'Laika ac', 'CC BY-SA 2.0', 'Burj Khalifa'),
  },
  g_6db118c0df67b589f949666a: {
    src: '/guides/covers/famous-landmarks-collage.webp',
    alt: 'Three photos side by side: the Statue of Liberty, the Sydney Opera House at night and the Golden Gate Bridge',
    credits: [
      { subject: 'Statue of Liberty', ...commons('Statue_of_Liberty,_NY.jpg', 'William Warby', 'CC BY 2.0', 'Statue of Liberty, NY') },
      { subject: 'Sydney Opera House', ...commons('Sydney_Opera_House_-_Dec_2008.jpg', 'Diliff', 'CC BY-SA 3.0', 'Sydney Opera House, Dec 2008') },
      { subject: 'Golden Gate Bridge', ...commons('Golden_Gate_Bridge_as_seen_from_Marshall’s_Beach,_March_2018.jpg', 'Frank Schulenburg', 'CC BY-SA 4.0', 'Golden Gate Bridge from Marshall’s Beach') },
    ],
  },
  g_e5f8172561bd0ed67d3d4139: {
    src: '/guides/covers/most-photographed-collage.webp',
    alt: 'Three photos side by side: Times Square at night, the Eiffel Tower at sunrise and Big Ben',
    credits: [
      { subject: 'Times Square', ...commons('Times_Square_at_night_20170313.jpg', 'Suicasmo', 'CC BY-SA 4.0', 'Times Square at night 20170313') },
      { subject: 'Eiffel Tower', ...commons('Tour_eiffel_at_sunrise_from_the_trocadero.jpg', 'Tristan Nitot', 'CC BY-SA 3.0', 'Tour eiffel at sunrise from the trocadero') },
      { subject: 'Big Ben', ...commons('Big_Ben_in_the_June_evening.jpg', 'Ввласенко', 'CC BY-SA 4.0', 'Big Ben in the June evening') },
    ],
  },
};

// A cover's credits as a list (one for a photo, one per part of a collage).
export const coverCredits = (cover) => (Array.isArray(cover?.credits) ? cover.credits : cover?.credit ? [cover.credit] : []);

// What was changed from the original photos, as CC BY and BY-SA ask us to
// say (owner, 2026-12-31). Every cover is cropped to 16:9; a collage is also
// combined, and as an adaptation it is shared under CC BY-SA 4.0 (every part
// is CC0, CC BY, or CC BY-SA 2.0 to 4.0, which allow that).
//   { changes: 'cropped' | 'cropped and combined', shareAlike?: { license, licenseUrl } }
export const COLLAGE_LICENSE = { license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' };
export const coverChanges = (cover) => (Array.isArray(cover?.credits) ? { changes: 'cropped and combined', shareAlike: COLLAGE_LICENSE } : { changes: 'cropped' });

const slug = (t) =>
  String(t || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

// The override key for a guide: a published guide's id, or for a static
// guide "<cityId>/<title slug>" ("park-city/city-guide").
export const guideCoverKey = (item, cityId) => (item?.guideId ? String(item.guideId) : `${cityId}/${slug(item?.title)}`);

// The cover for a guide ({ title, type?, guideId? }, src/data/cityGuides.js
// and src/lib/liveCityGuides.js) in a city (its region id, or
// 'global-world'). A guide with its own picture (GUIDE_COVER_OVERRIDES) gets
// it. Any other guide (one published later) falls back by topic, and the
// guide's type decides first: 'ski' gets the skier, 'city' the city picture
// (Park City's Main Street in Park City, the night street lights anywhere
// else). Only a guide with no type, or type 'other', goes by its title:
// the word ski, skis, skiing, skier or skiers gets the skier ("Skiathos"
// doesn't), then "city guide" gets the city picture. Everything else,
// including every Global/World guide that isn't about skiing, gets the
// compass. Never null.
const SKI_WORD = /\bski(s|ing|er|ers)?\b/i;
const CITY_GUIDE_WORDS = /city guide/i;

export function guideCoverFor(item, cityId) {
  const key = guideCoverKey(item, cityId);
  if (Object.hasOwn(GUIDE_COVER_OVERRIDES, key)) return GUIDE_COVER_OVERRIDES[key];
  const title = String(item?.title || '');
  const type = String(item?.type || '');
  const city = () => {
    if (isGlobalGuideId(cityId)) return GUIDE_COVERS.travel;
    return String(cityId) === 'park-city' ? GUIDE_COVERS['park-city-city'] : GUIDE_COVERS.city;
  };
  if (type === 'ski') return GUIDE_COVERS.ski;
  if (type === 'city') return city();
  if (SKI_WORD.test(title)) return GUIDE_COVERS.ski;
  if (CITY_GUIDE_WORDS.test(title)) return city();
  return GUIDE_COVERS.travel;
}
