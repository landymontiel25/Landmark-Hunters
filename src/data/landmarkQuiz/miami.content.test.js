import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import MIAMI from './miami.json' with { type: 'json' };
import { TRIVIA_LANDMARK_IDS, getTriviaQuiz, hasTriviaQuiz } from './index.js';
import { TRIVIA_REGION_FILES } from './build.js';
import { MIAMI_LANDMARKS } from '../landmarks.miami.js';
import { CORALGABLES_LANDMARKS } from '../landmarks.coralgables.js';
import { KEYBISCAYNE_LANDMARKS } from '../landmarks.keybiscayne.js';
import { PLACE_PACKS } from '../placePacks.manifest.js';
import { scoreAnswers } from '../../lib/landmarkQuizScoring.js';
import { factRuleHits, awardsWithoutYear, ownSiteSources } from './contentRules.js';

// Checks on the shipped Miami quizzes themselves, not the loader. Every key
// in miami.json is checked, and EXPECTED_IDS pins which landmarks have one
// (Miami, Coral Gables and Key Biscayne, plus Miami place pack places keyed
// osm-..., sorted). The first twenty quizzes shipped stay first, in their
// original order.
const EXPECTED_IDS = [
  'actors-playhouse-miracle-theatre',
  'ad-barnes-park',
  'adrienne-arsht-center',
  'alex-rodriguez-park-mark-light-field',
  'alhambra-towers',
  'amelia-earhart-park',
  'ancient-spanish-monastery',
  'arch-creek-park',
  'bacardi-building-youngarts',
  'bay-of-pigs-museum',
  'bayfront-park',
  'bayside-marketplace',
  'bill-baggs-park',
  'biltmore-golf-course',
  'biscayne-national-park',
  'black-archives-historic-lyric-theater',
  'brickell-avenue',
  'brickell-city-centre',
  'brickell-key',
  'calle-ocho',
  'cape-florida-lighthouse',
  'church-of-the-little-flower',
  'coconut-grove',
  'colony-hotel',
  'coral-castle-museum',
  'coral-gables-art-cinema',
  'coral-gables-city-hall',
  'coral-gables-museum',
  'crandon-golf',
  'crandon-park',
  'crandon-park-tennis-center',
  'cubaocho',
  'deering-estate',
  'doral-central-park',
  'doral-glades-park',
  'ermita-de-la-caridad',
  'espanola-way',
  'everglades-airboat-tour',
  'everglades-national-park',
  'faena-theater',
  'fairchild-tropical-botanic-garden',
  'fontainebleau-miami-beach',
  'freedom-tower',
  'frost-art-museum-fiu',
  'frost-museum-of-science',
  'gesu-church-miami',
  'glenn-curtiss-mansion',
  'gold-coast-railroad-museum',
  'granada-golf-course',
  'greynolds-park',
  'haitian-heritage-museum',
  'hard-rock-stadium',
  'haulover-beach',
  'hialeah-park-racing-casino',
  'historic-hampton-house',
  'historymiami-museum',
  'hobie-island-beach',
  'holocaust-memorial-miami-beach',
  'institute-of-contemporary-art-miami',
  'jewish-museum-of-florida-fiu',
  'jungle-island',
  'kaseya-center',
  'kendall-indian-hammocks-park',
  'lincoln-road',
  'little-haiti-cultural-complex',
  'little-havana',
  'loandepot-park',
  'lowe-art-museum',
  'lummus-park-miami',
  'marjory-stoneman-douglas-nature-center',
  'matheson-hammock-park',
  'maurice-a-ferre-park',
  'maximo-gomez-park-domino-park',
  'merrick-house',
  'miami-beach-art-deco-historic-district',
  'miami-beach-bandshell',
  'miami-beach-boardwalk',
  'miami-childrens-museum',
  'miami-circle-national-historic-landmark',
  'miami-city-cemetery',
  'miami-city-hall-dinner-key',
  'miami-dade-county-auditorium',
  'miami-design-district',
  'miami-international-autodrome',
  'miami-marine-stadium',
  'miami-riverwalk',
  'miami-springs-golf-country-club',
  'miracle-mile',
  'museum-of-graffiti',
  'museum-of-sex-miami',
  'new-world-center',
  'newport-fishing-pier',
  'no-name-harbor',
  'north-beach-oceanside-park',
  'nu-stadium-miami-freedom-park',
  'ocean-drive',
  'oleta-river-state-park',
  'olympia-theater-gusman',
  'osm-n10232512919',
  'osm-n10282144475',
  'osm-n12507229031',
  'osm-n13624142601',
  'osm-n14099749569',
  'osm-n1577578115',
  'osm-n3245478362',
  'osm-n358695896',
  'osm-n358709835',
  'osm-n358729223',
  'osm-n358730397',
  'osm-n367819296',
  'osm-n3683239634',
  'osm-n4205228308',
  'osm-n4595559141',
  'osm-n4595581949',
  'osm-n4880364621',
  'osm-n5025200754',
  'osm-n5613530547',
  'osm-n6579421596',
  'osm-n6583009086',
  'osm-n6583012985',
  'osm-n6594606196',
  'osm-n9173305501',
  'osm-r11068182',
  'osm-r12862396',
  'osm-r15593002',
  'osm-r15731755',
  'osm-r15789687',
  'osm-r19410332',
  'osm-r19672044',
  'osm-r21226095',
  'osm-r8719332',
  'osm-w1118389214',
  'osm-w1180294934',
  'osm-w120105957',
  'osm-w1274267731',
  'osm-w1303862465',
  'osm-w1420651228',
  'osm-w1443103503',
  'osm-w189590701',
  'osm-w203207163',
  'osm-w217385712',
  'osm-w230481393',
  'osm-w230483553',
  'osm-w235922050',
  'osm-w237024259',
  'osm-w237024260',
  'osm-w257950968',
  'osm-w258236772',
  'osm-w296082878',
  'osm-w301237024',
  'osm-w306044377',
  'osm-w313369992',
  'osm-w315979190',
  'osm-w364382505',
  'osm-w366186665',
  'osm-w375165787',
  'osm-w425041205',
  'osm-w435585913',
  'osm-w435585940',
  'osm-w435737408',
  'osm-w435738306',
  'osm-w435748157',
  'osm-w435881982',
  'osm-w441800741',
  'osm-w464463259',
  'osm-w466294472',
  'osm-w467893318',
  'osm-w468603405',
  'osm-w470378974',
  'osm-w522268809',
  'osm-w547367401',
  'osm-w548191548',
  'osm-w561127145',
  'osm-w589360337',
  'osm-w590186839',
  'osm-w624960700',
  'osm-w624993920',
  'osm-w638374314',
  'osm-w646834187',
  'osm-w650168265',
  'osm-w650795993',
  'osm-w76684242',
  'osm-w76690420',
  'osm-w76692181',
  'osm-w805822608',
  'osm-w806235765',
  'osm-w808920657',
  'osm-w835612848',
  'osm-w995609966',
  'peacock-park-coconut-grove',
  'perez-art-museum-miami',
  'pinecrest-gardens',
  'pitbull-stadium-fiu',
  'regatta-park',
  'rickenbacker-causeway',
  'rubell-museum',
  'simpson-park-hammock',
  'skyviews-miami',
  'south-beach',
  'south-pointe-park-and-pier',
  'stiltsville',
  'superblue-miami',
  'surfside-beach',
  'the-barnacle-historic-state-park',
  'the-bass',
  'the-biltmore-hotel',
  'the-villa-casa-casuarina',
  'tower-theater-miami',
  'tropical-park',
  'trump-national-doral-blue-monster',
  'university-of-miami-coral-gables',
  'venetian-causeway',
  'venetian-pool',
  'village-green-park',
  'virginia-key-beach',
  'vizcaya-museum-and-gardens',
  'watsco-center',
  'wings-over-miami',
  'wolfsonian-fiu',
  'world-erotic-art-museum',
  'wynwood',
  'wynwood-walls',
  'zoo-miami',
];
const FIRST_TWENTY = [
  'wynwood-walls',
  'vizcaya-museum-and-gardens',
  'lincoln-road',
  'bayside-marketplace',
  'perez-art-museum-miami',
  'miami-design-district',
  'espanola-way',
  'freedom-tower',
  'frost-museum-of-science',
  'south-pointe-park-and-pier',
  'kaseya-center',
  'loandepot-park',
  'bayfront-park',
  'the-biltmore-hotel',
  'venetian-pool',
  'fairchild-tropical-botanic-garden',
  'brickell-city-centre',
  'matheson-hammock-park',
  'deering-estate',
  'institute-of-contemporary-art-miami',
];

const OPINION_WORDS = /\b(famous|famed|renowned|iconic|best|stunning|legendary|world-class)\b/i;

const quizzes = Object.entries(MIAMI);
const REGION_LANDMARKS = [...MIAMI_LANDMARKS, ...CORALGABLES_LANDMARKS, ...KEYBISCAYNE_LANDMARKS];

// Pack places register at runtime, so their ids come from the Miami pack
// files the manifest lists (public/places/miami/), read straight from disk.
const PUBLIC_DIR = fileURLToPath(new URL('../../../public/', import.meta.url));
const MIAMI_PACK_IDS = new Set(
  PLACE_PACKS.filter((p) => p.region === 'miami').flatMap((p) =>
    JSON.parse(readFileSync(`${PUBLIC_DIR}${p.file}`, 'utf8')).map((place) => place.id),
  ),
);
const HAND_WRITTEN_IDS = EXPECTED_IDS.filter((id) => !MIAMI_PACK_IDS.has(id));

describe('Miami trivia content', () => {
  it('has quizzes for exactly the expected 223 Miami region landmarks and places', () => {
    expect(EXPECTED_IDS).toHaveLength(223);
    expect(HAND_WRITTEN_IDS).toHaveLength(132);
    expect(Object.keys(MIAMI).sort()).toEqual(EXPECTED_IDS);
    // Other regions ship quizzes too, so only Miami's own ids are checked.
    expect([...TRIVIA_LANDMARK_IDS].filter((id) => Object.hasOwn(MIAMI, id))).toEqual(Object.keys(MIAMI));
  });

  it('keeps the first twenty quizzes, first and in their original order', () => {
    expect(Object.keys(MIAMI).slice(0, 20)).toEqual(FIRST_TWENTY);
  });

  it('keys every quiz to a real Miami region landmark or Miami pack place that shows trivia', () => {
    const regionIds = new Set(REGION_LANDMARKS.map((l) => l.id));
    for (const [id] of quizzes) {
      expect(regionIds.has(id) || MIAMI_PACK_IDS.has(id), id).toBe(true);
      expect(hasTriviaQuiz(id), id).toBe(true);
    }
  });

  it('gives no quiz to any other Miami region landmark', () => {
    for (const { id } of REGION_LANDMARKS) {
      if (!EXPECTED_IDS.includes(id)) expect(hasTriviaQuiz(id), id).toBe(false);
    }
  });

  it('has 2230 questions, ten per quiz, difficulty 1 to 10 in order', () => {
    expect(quizzes.reduce((n, [, qs]) => n + qs.length, 0)).toBe(2230);
    for (const [id, qs] of quizzes) {
      expect(qs.length, id).toBe(10);
      expect(qs.map((q) => q.difficulty), id).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    }
  });

  it('has whole questions: four unique choices, an answer, a one-line explanation and a source', () => {
    for (const [id, qs] of quizzes) {
      qs.forEach((q, i) => {
        const where = `${id} #${i + 1}`;
        expect(typeof q.prompt === 'string' && q.prompt.trim() !== '', where).toBe(true);
        expect(q.choices.length, where).toBe(4);
        expect(q.choices.every((c) => typeof c === 'string' && c.trim() !== ''), where).toBe(true);
        expect(new Set(q.choices.map((c) => c.trim())).size, where).toBe(4);
        expect(Number.isInteger(q.answerIndex) && q.answerIndex >= 0 && q.answerIndex <= 3, where).toBe(true);
        expect(typeof q.explanation === 'string' && q.explanation.trim() !== '', where).toBe(true);
        expect(q.explanation.includes('\n'), where).toBe(false);
        expect(q.explanation.length, where).toBeLessThanOrEqual(140);
        expect(q.source, where).toMatch(/^https?:\/\/\S+$/);
      });
    }
  });

  it('uses no dashes and no opinion words', () => {
    const text = JSON.stringify(MIAMI);
    expect(text.includes('—')).toBe(false);
    expect(text.includes('–')).toBe(false);
    for (const [id, qs] of quizzes) {
      qs.forEach((q, i) => {
        expect(q.prompt, `${id} #${i + 1} prompt`).not.toMatch(OPINION_WORDS);
        expect(q.explanation, `${id} #${i + 1} explanation`).not.toMatch(OPINION_WORDS);
      });
    }
  });

  it('breaks no opinion or ranking fact rule in prompts, choices or explanations', () => {
    expect(factRuleHits(quizzes)).toEqual([]);
  });

  it('names a 2025 or 2026 year with any award', () => {
    expect(awardsWithoutYear(quizzes)).toEqual([]);
  });

  it('cites no landmarkhunters source', () => {
    expect(ownSiteSources(quizzes)).toEqual([]);
  });

  it('scores a perfect run at exactly 100', () => {
    for (const [id] of quizzes) {
      const qs = getTriviaQuiz(id);
      expect(scoreAnswers(qs, qs.map((q) => q.answerIndex)).score, id).toBe(100);
    }
  });
});

// Every region's file, not just Miami's: the server files a run under the
// region whose file lists the landmark, so an id may live in one file only.
describe('trivia ids across regions', () => {
  const dir = fileURLToPath(new URL('.', import.meta.url));
  const jsonFiles = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();

  it('every quiz file in this folder is listed in TRIVIA_REGION_FILES', () => {
    expect(jsonFiles).toEqual(Object.values(TRIVIA_REGION_FILES).sort());
  });

  it('no landmark id appears in more than one region file', () => {
    const seen = new Map();
    const dupes = [];
    for (const file of jsonFiles) {
      for (const id of Object.keys(JSON.parse(readFileSync(`${dir}/${file}`, 'utf8')))) {
        if (seen.has(id)) dupes.push(`${id} (${seen.get(id)}, ${file})`);
        else seen.set(id, file);
      }
    }
    expect(dupes).toEqual([]);
  });
});
