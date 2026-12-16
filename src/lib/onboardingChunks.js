import { chunk } from './retryChunk';
import { preloadCityCovers } from '../data/cityCovers';

// The files the onboarding downloads as it goes (retryChunk.js): the
// plan's map, the first stop's map and the tab tour. preloadOnboardingChunks
// warms them all as onboarding opens (OfficialOnboardingFlow.jsx), so with
// the connection gone later, Next on Pick still has its map. It also warms
// the planner's six city covers (data/cityCovers.js), so the city step
// paints them from cache.
export const planMapChunk = chunk(() => import('../components/planBuilder/PlanMap'));
export const firstStopMapChunk = chunk(() => import('../components/OnboardingFirstStopMap'));
export const signupTourChunk = chunk(() => import('../screens/SignupTutorialLab'));

export function preloadOnboardingChunks() {
  planMapChunk.preload();
  firstStopMapChunk.preload();
  signupTourChunk.preload();
  preloadCityCovers();
}
