import { isAdmin } from './admins';
import { CITY_TRIVIA_ON, QUIZZES_ON } from './featureFlags';
import { canonicalRegionId, getRegion } from '../data/regions';
import { PARK_CITY_CATEGORY_QUIZ_ID, triviaQuestionsOf, triviaSetCount } from './trivia';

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

// For other screens (owner, 2026-12-25): the city ids that have a city quiz
// (a question file), and the path that opens one, optionally straight into
// slot n ("Quiz n"; TriviaQuiz honors ?slot=n).
// The Park City category bank is not a city: it never joins this list
// (QuizHub gives it its own row under City, owner, 2026-12-26).
export const cityQuizCities = () => triviaCityIds().filter((id) => id !== PARK_CITY_CATEGORY_QUIZ_ID && id !== 'park-city').sort();
export const hasParkCityCategoryQuiz = () => hasCityTrivia(PARK_CITY_CATEGORY_QUIZ_ID);
export function cityQuizPath(cityId, slot) {
  const n = Number(slot);
  const id = cityId === 'park-city' ? PARK_CITY_CATEGORY_QUIZ_ID : cityId;
  return `/trivia/${id}${Number.isInteger(n) && n >= 1 ? `?slot=${n}` : ''}`;
}

// Behind CITY_TRIVIA_ON (featureFlags.js, on since 2026-12-25): the admin
// only if it's off. QUIZZES_ON off (owner, 2026-12-29) hides it from
// everyone, the admin too.
export const canPlayCityTrivia = (user) => QUIZZES_ON && (CITY_TRIVIA_ON || isAdmin(user?.email));

// Whether a trip in this region shows its city quiz entry (CityTriviaEntry).
export const showsCityTrivia = (regionId, user) => hasCityTrivia(canonicalRegionId(regionId) === 'park-city' ? PARK_CITY_CATEGORY_QUIZ_ID : canonicalRegionId(regionId)) && canPlayCityTrivia(user);

// The city's name for titles: the file's own `cityName`, else the region's.
export const triviaCityName = (cityId, json = null) => (typeof json?.cityName === 'string' && json.cityName) || getRegion(cityId)?.name || cityId;

// { cityId, cityName, questions, rounds } or null when the city has none.
// `rounds` is the slot count (questions / 10, at most 10).
export async function loadCityTrivia(cityId) {
  const id = cityId === 'park-city' ? PARK_CITY_CATEGORY_QUIZ_ID : cityId;
  if (!hasCityTrivia(id)) return null;
  const json = await LOADERS[id]();
  const questions = triviaQuestionsOf(json);
  return { cityId: id, cityName: triviaCityName(id, json), questions, rounds: triviaSetCount(questions) };
}
