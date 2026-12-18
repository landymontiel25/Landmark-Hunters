// Thin entry point. The real logic lives in _lib/triviaGame.js and is
// loaded on demand, so a crash while loading it comes back to the app as
// readable JSON instead of a bare 500.
export default async function handler(req, res) {
  try {
    const mod = await import('./_lib/triviaGame.js');
    return await mod.triviaRoundStart(req, res);
  } catch (e) {
    console.error('[trivia-round-start] failed', e);
    if (!res.headersSent) res.status(500).json({ error: 'Something went wrong on our side. Try again in a moment.' });
    return undefined;
  }
}
