import { isAdmin } from './admins';
import { CITY_TRIVIA_ON } from './featureFlags';
import { canonicalRegionId, getRegion } from '../data/regions';
import { triviaQuestionsOf, triviaSetCount } from './trivia';

// The app's side of city trivia (item 21; docs/trivia.md). Each city's
// public questions, scripts/trivia/<cityId>.questions.json, are their own
// small chunk, loaded only when the quiz opens. A new city is a new file
// there (plus its answers uploaded); nothing here changes. The files carry
// no answers: the server sends each one back after it records the answer
// (api/_lib/triviaGame.js).
const FILES = import.meta.glob('../../scripts/trivia/*.questions.json', { import: 'default' });
const LOADERS = Object.fromEntries(Object.entries(FILES).map(([file, load]) => [file.split('/').pop().replace(/\.questions\.json$/, ''), load]));

export const triviaCityIds = () => Object.keys(LOADERS);
export const hasCityTrivia = (cityId) => Object.hasOwn(LOADERS, String(cityId));

// Behind CITY_TRIVIA_ON (featureFlags.js): the admin only until it's on.
export const canPlayCityTrivia = (user) => CITY_TRIVIA_ON || isAdmin(user?.email);

// Whether a trip in this region shows "Play <City> trivia" (CityTriviaEntry).
export const showsCityTrivia = (regionId, user) => hasCityTrivia(canonicalRegionId(regionId)) && canPlayCityTrivia(user);

// The city's name for titles: the file's own `cityName`, else the region's.
export const triviaCityName = (cityId, json = null) => (typeof json?.cityName === 'string' && json.cityName) || getRegion(cityId)?.name || cityId;

// { cityId, cityName, questions, rounds } or null when the city has none.
export async function loadCityTrivia(cityId) {
  if (!hasCityTrivia(cityId)) return null;
  const json = await LOADERS[cityId]();
  const questions = triviaQuestionsOf(json);
  return { cityId, cityName: triviaCityName(cityId, json), questions, rounds: triviaSetCount(questions) };
}
