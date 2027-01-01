// The North American fictional range, 555-0100 to 555-0199: never a real
// line, so the only use is a Firebase console test number (which skips the
// text and takes a fixed code). Refused on the production deployment.
export function isFictionalNumber(e164) {
  return /^\+1[2-9]\d{2}55501\d{2}$/.test(String(e164 || ''));
}

export function isProduction(env = process.env) {
  return env.VERCEL_ENV === 'production';
}
