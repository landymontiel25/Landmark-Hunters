// Which Claude model each AI feature runs on -- change a feature's model
// here, in one line. Keep the per-token prices (api/_lib/spendCap.js
// AI_PRICES, used by Mapr's cost estimate and the daily dollar breaker) in
// step with every model used.

// Plan Your Trip's "Anything specific?" box and custom interests: a small,
// cheap model is plenty for matching a phrase to catalog landmarks.
export const INTEREST_CLASSIFIER_MODEL = 'claude-haiku-4-5';

// Mapr's chat replies (owner, 2026-11-24: "Mapr is the most important part
// of the app", quality and speed). Two models, picked per message
// (api/plan-ai.js mapprModelFor):
//   PLAN_AI_MODEL       open recommendations and searches (where to eat,
//                       what to do), and every retry a backstop asks for:
//                       Haiku said it would search and didn't, made up a
//                       restaurant, and narrated instead of answering.
//   PLAN_AI_FAST_MODEL  everything else (hi, app questions, one place's
//                       details, a landmark, a plan from the app's places),
//                       which it answers well and fast.
// Thinking stays off on Sonnet 5 so a reply is quick and forced lookups work.
export const PLAN_AI_MODEL = 'claude-sonnet-5';
export const PLAN_AI_FAST_MODEL = 'claude-haiku-4-5';

// One-line reasons for an already-ranked set of nearby picks ("Picked for
// you right now" on the Map tab). Writing a short line per place
// is small work; the ranking itself is done in code.
export const PICK_REASONS_MODEL = 'claude-haiku-4-5';

// The photo bonus's check that a photo really shows the place (or a visit
// there), not a black screen, a screenshot or something unrelated
// (api/_lib/photoCheck.js). One image and a yes/no per call. On Haiku like
// the mission check (owner, 2026-11-23): on Opus 5.5 it kept answering "Couldn't
// check your photo for the bonus" while the mission check, already on Haiku,
// ran live. Haiku 4.5 takes no effort setting.
export const PHOTO_CHECK_MODEL = 'claude-haiku-4-5';

// A photo mission's check (api/_lib/photoCheck.js photoMatchesMission):
// a simple yes/no on one photo, so the small, fast model (owner,
// 2026-11-23). Haiku 4.5 takes no effort setting.
export const MISSION_PHOTO_CHECK_MODEL = 'claude-haiku-4-5';

// Muse Spark switch (owner, 2026-12-26): MAPR_PROVIDER=spark plus
// MODEL_API_KEY in Vercel runs Mapr chat on Meta Model API
// (muse-spark-1.3, Anthropic format at https://api.meta.ai). Without
// both, Claude stays the provider, so Spark can be tested side by side
// and switched off by removing either variable. The switch is read without
// case or stray spaces (2026-12-29), so " Spark " pasted into Vercel still
// counts; a blank key does not.
export const MAPR_SPARK_MODEL = 'muse-spark-1.3';
export const maprProvider = (env = process.env) =>
  String(env.MAPR_PROVIDER || '').trim().toLowerCase() === 'spark' && String(env.MODEL_API_KEY || '').trim() ? 'spark' : 'claude';
