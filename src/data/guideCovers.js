// The photo on each PDF guide's card (CityGuides.jsx; owner, 2026-12-30):
// one picture per guide topic, so every guide always has one. Each is a
// CC0 1.0 photo from Wikimedia Commons (license checked on its file page
// on 2026-12-30), cropped to 16:9 and saved 1600 x 900 as a WebP of under
// 250 KB in public/guides/covers/. Served from our own origin (CSP img-src
// 'self'), never imported through JS. The credit is shown on the card as
// the (c) badge (CommonsCredit compact), "Photo: <author>, CC0 1.0",
// linking to the file page.
//
// To change one, make the new file the same way (from a Commons file whose
// license allows it), replace it in public/guides/covers/, and update src,
// alt and credit here.
import { isGlobalGuideId } from './cityGuides';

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

// The cover for a guide ({ title, type? }, src/data/cityGuides.js and
// src/lib/liveCityGuides.js) in a city (its region id, or 'global-world').
// The guide's type decides first: 'ski' gets the skier, 'city' the city
// picture (Park City's Main Street in Park City, the night street lights
// anywhere else). Only a guide with no type, or type 'other', goes by its title:
// the word ski, skis, skiing, skier or skiers gets the skier ("Skiathos"
// doesn't), then "city guide" gets the city picture. Everything else,
// including every Global/World guide that isn't about skiing, gets the
// compass. Never null.
const SKI_WORD = /\bski(s|ing|er|ers)?\b/i;
const CITY_GUIDE_WORDS = /city guide/i;

export function guideCoverFor(item, cityId) {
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
