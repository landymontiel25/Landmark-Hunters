// Vitest setup (vite.config.js test.setupFiles): tests written before the
// Mapr AI consent gate (src/lib/aiConsent.js) assume the person said yes.
// A test of the gate itself sets its own answer (setAiConsent) or deletes
// this default.
globalThis.__lhAiConsentDefault = 'granted';
