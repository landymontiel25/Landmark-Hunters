// What the app says when the server answers 'in-progress' (security pass,
// attack 6, 2026-12-18): another call is already running the AI photo check
// for this same payout (api/_lib/photoClaim.js). The owner's rule: every
// refusal says why, in plain words. Photo bonus, community photo, mission
// photo and offline check-in all use it.
export const PHOTO_IN_PROGRESS_MESSAGE = "This photo's already being checked. Give it a minute, then try again.";
