// The right answer to each trivia mission, by landmark id (index into the
// mission's options). Server only (anti-farming item 6, 2026-11-23): before,
// the answers shipped inside the app's code (src/data/landmarks.abacos.js),
// so anyone could read them and collect every +10.
import { MIAMI_TRIVIA_ANSWERS } from './triviaAnswers.miami.js';
import { PARK_CITY_TRIVIA_ANSWERS } from './triviaAnswers.parkcity.js';

export const TRIVIA_ANSWERS = {
  // Every Miami trivia mission (2026-11-29; scripts/apply-miami-missions.mjs).
  ...MIAMI_TRIVIA_ANSWERS,
  // The Park City ski guide's trivia missions (2026-12-14;
  // scripts/apply-parkcity-missions.mjs).
  ...PARK_CITY_TRIVIA_ANSWERS,
  'elbow-reef-lighthouse': 1,
  'byrle-patterson-memorial-garden': 2,
  'albury-brothers-boatbuilding': 0,
  'loyalist-memorial-sculpture-garden': 3,
};
