// The Post button's words while it waits (useStagedLabel): "Posting…" at
// once, then what the wait is. Only the server says a check-in counted, so
// none of these claim it did.
export function postingStages({ ratingOnly = false, offline = false } = {}) {
  if (offline) return [[0, 'Posting…'], [400, 'Saving on your phone…']];
  if (ratingOnly) return [[0, 'Posting…'], [400, 'Saving your rating…'], [3000, 'Almost there…']];
  return [[0, 'Posting…'], [400, "Checking you're here…"], [3000, 'Almost there…'], [8000, 'Still checking, hang tight…']];
}
