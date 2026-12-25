import { CITY_RADIUS_KM, inCityRadius } from './cityRadius';

// Arriving in a city that has a city quiz asks once "Test your <City>
// knowledge?" (owner, 2026-12-25). Once per entry, not on every fix while
// you stay, and never for a city with no quiz. This file only decides; the
// prompt is components/CityQuizPrompt.jsx.
//
// Each city's state is kept on the device ({ inside, lastPromptAt }), so
// reopening the app while still in the city doesn't ask again. You count as
// arriving on an outside -> inside change at the city's radius, and as
// leaving only past the radius plus 20%, so GPS jitter at the edge never
// reads as leaving and coming back. A first launch already inside counts as
// one arrival (no saved state reads as outside).
export const CITY_ENTRY_KEY = 'lh-city-entry';
export const EXIT_SCALE = 1.2;
// A fix this rough (a cell-tower guess) can put you kilometers off, which is
// enough to fake an arrival, so it's ignored.
export const MAX_ACCURACY_METERS = 3000;
// Even after a real exit and re-entry, not twice within this long (a road
// that runs along the outer edge).
export const MIN_REPROMPT_MS = 60 * 60 * 1000;

export function readCityEntryState() {
  try {
    const v = JSON.parse(localStorage.getItem(CITY_ENTRY_KEY) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

export function saveCityEntryState(state) {
  try {
    localStorage.setItem(CITY_ENTRY_KEY, JSON.stringify(state));
  } catch {
    /* private mode */
  }
}

// stepCityEntry(fix, state, { canPrompt, now }) -> { state, promptCityId }
// Pure: the next saved state and the city to ask about (or null). A city
// canPrompt(cityId) says no to (no quiz, or city trivia not open to this
// person yet) is skipped and its state left alone, so it can still count
// as an arrival once its quiz opens.
export function stepCityEntry(fix, state = {}, { canPrompt = () => false, now = Date.now() } = {}) {
  if (!Number.isFinite(fix?.lat) || !Number.isFinite(fix?.lng)) return { state, promptCityId: null };
  if (Number.isFinite(fix.accuracy) && fix.accuracy > MAX_ACCURACY_METERS) return { state, promptCityId: null };
  let next = state;
  let promptCityId = null;
  for (const cityId of Object.keys(CITY_RADIUS_KM)) {
    if (!canPrompt(cityId)) continue;
    const prev = state[cityId] || {};
    const wasInside = prev.inside === true;
    const inside = wasInside ? inCityRadius(fix, cityId, EXIT_SCALE) : inCityRadius(fix, cityId);
    if (inside === wasInside) continue;
    const entry = { ...prev, inside };
    if (inside && !promptCityId && !(now - (prev.lastPromptAt || 0) < MIN_REPROMPT_MS)) {
      promptCityId = cityId;
      entry.lastPromptAt = now;
    }
    next = { ...next, [cityId]: entry };
  }
  return { state: next, promptCityId };
}
