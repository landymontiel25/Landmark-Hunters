import { REQUEST_FOR_VALUES } from './maprConstants.js';

// Who a Mapr request is for. Asked before every request; 'group' requests
// follow what the user asked for and never use their own taste to choose.
export const isRequestFor = (v) => REQUEST_FOR_VALUES.includes(v);
export const normalizeRequestFor = (v) => (isRequestFor(v) ? v : 'solo');

// The taste fields of the plan-ai payload. Solo: as given. Group: every
// field that carries the user's taste is emptied, so none of it leaves the
// device. (api/plan-ai.js drops them again on its side.)
export function tasteContextFor(requestFor, ctx) {
  if (requestFor === 'group') {
    return { reviews: [], interests: [], tasteIntro: '', insiderMode: false, tagScoreSummary: {}, swipeAnswers: [], tasteRemovedKinds: [] };
  }
  return {
    reviews: ctx.reviews,
    interests: ctx.interests,
    tasteIntro: ctx.tasteIntro,
    insiderMode: ctx.insiderMode,
    tagScoreSummary: ctx.tagScoreSummary,
    // Onboarding swipes ({ word, answer }), so the chat ranking sinks a kind
    // swiped left (pizza) the same way every other Mapr surface does.
    swipeAnswers: Array.isArray(ctx.swipeAnswers) ? ctx.swipeAnswers : [],
    // Kinds removed from "What Mapr learned" (tasteFields.js).
    tasteRemovedKinds: Array.isArray(ctx.tasteRemovedKinds) ? ctx.tasteRemovedKinds : [],
  };
}
