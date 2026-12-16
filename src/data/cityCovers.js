// The planner's city tiles ("Where are you going?", PlanBuilder's CityCard):
// one pinned, pre-sized photo per city (2026-12-16). Each is the photo the
// tile showed before (cityCover with the bundled catalog: the city's most
// popular place with a photo), cropped to 3:2 around its center and saved
// 480 px wide (twice the tile's ~240 px; 320 tall, Philly's 319) as a JPEG
// of under 40 KB in public/covers/. They used to load a ~1280 px Commons original each, and
// could swap to another place's photo once the place packs loaded.
//
// A file's name carries the first 8 hex of its SHA-256, so it can be cached
// for good (vercel.json /covers/): a new photo is a new name. To change one,
// make the new file the same way, rename it by its hash, and update src and
// credit here; the credit is the Commons file's (imageCredits.js).
//
// original: the stored Commons URL the file was made from (the landmark's
// first photo); credit: its Commons attribution, shown as the tile's (c)
// badge, as before.
export const CITY_COVERS = {
  miami: {
    src: '/covers/miami-92b79b97.jpg',
    landmarkId: 'south-beach',
    regionId: 'miami',
    original: 'https://commons.wikimedia.org/wiki/Special:FilePath/South%20Beach%2020080315.jpg?width=1200',
    credit: {
      author: 'Averette',
      license: 'CC BY-SA 3.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:South_Beach_20080315.jpg',
    },
  },
  philly: {
    src: '/covers/philly-3a09fc4d.jpg',
    landmarkId: 'liberty-bell-center',
    regionId: 'philly',
    original: 'https://commons.wikimedia.org/wiki/Special:FilePath/Bell%20crack.png?width=1200',
    credit: {
      author: 'photographer not known',
      license: 'Public domain',
      licenseUrl: '',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Bell_crack.png',
    },
  },
  milan: {
    src: '/covers/milan-3483f144.jpg',
    landmarkId: 'duomo-di-milano',
    regionId: 'milan',
    original: 'https://commons.wikimedia.org/wiki/Special:FilePath/Milan%20Cathedral%20from%20Piazza%20del%20Duomo.jpg?width=1200',
    credit: {
      author: 'Jiuguang Wang',
      license: 'CC BY-SA 3.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Milan_Cathedral_from_Piazza_del_Duomo.jpg',
    },
  },
  'lake-como': {
    src: '/covers/lake-como-dc8e8f0f.jpg',
    landmarkId: 'villa-del-balbianello',
    regionId: 'lake-como',
    original: 'https://commons.wikimedia.org/wiki/Special:FilePath/Villa%20del%20Balbianello%20via%20Guido%20Monzino%20n%201%20Tremezzina.jpg?width=1200',
    credit: {
      author: 'Maurizio Moro5153',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Villa_del_Balbianello_via_Guido_Monzino_n_1_Tremezzina.jpg',
    },
  },
  abacos: {
    src: '/covers/abacos-63a854cc.jpg',
    landmarkId: 'elbow-reef-lighthouse',
    regionId: 'abacos',
    original: 'https://commons.wikimedia.org/wiki/Special:FilePath/Hopetown-lighthouse.jpg?width=1200',
    credit: {
      author: 'Dmadeo',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Hopetown-lighthouse.jpg',
    },
  },
  'park-city': {
    src: '/covers/park-city-5ebe2569.jpg',
    landmarkId: 'canyons-village-park-city',
    regionId: 'park-city',
    original: 'https://commons.wikimedia.org/wiki/Special:FilePath/Canyons_Resort_Park_City_6.jpg?width=1200',
    credit: {
      author: 'Leijurv',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
      pageUrl: 'https://commons.wikimedia.org/wiki/File:Canyons_Resort_Park_City_6.jpg',
    },
  },
};

// Warms the browser's cache with the six covers (onboarding and the
// planner call it as they open), so the city step paints from cache. Once.
let preloaded = false;
export function preloadCityCovers() {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  for (const { src } of Object.values(CITY_COVERS)) {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
  }
}
