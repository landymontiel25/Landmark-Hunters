// Thin entry point; the logic is in _lib/phoneSendCheck.js, loaded on demand
// so a crash while loading it comes back as readable JSON.
// POST { phone } (E.164): may the app text a phone code to this number now?
// src/lib/phoneVerify.js calls it before every Firebase phone code send
// (docs/phone-sms.md).
export default async function handler(req, res) {
  try {
    const mod = await import('./_lib/phoneSendCheck.js');
    return await mod.default(req, res);
  } catch (e) {
    console.error('[phone-send-check] failed', e);
    if (!res.headersSent) res.status(500).json({ error: 'Something went wrong on our side. Try again in a moment.' });
    return undefined;
  }
}
