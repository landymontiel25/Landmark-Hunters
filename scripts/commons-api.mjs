// The Wikimedia API call shared by the Commons scripts (find-commons-photos,
// backfill-commons-credits): polite User-Agent, retries with backoff on 429
// and 5xx, and a short pause after every request.
export const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const UA = 'LandmarkHunters-photo-finder/1.0 (https://landmarkhunters.com; https://github.com/landymontiel25/Landmark-Hunters)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// endpoint: another wiki's api.php (e.g. https://en.wikipedia.org/w/api.php)
// for files hosted there instead of on Commons.
export async function commonsApi(params, endpoint = COMMONS_API) {
  const url = `${endpoint}?${new URLSearchParams({ format: 'json', ...params })}`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) }).catch((e) => ({ status: 599, error: e }));
    if (r.status === 429 || r.status >= 500) {
      // Commons rate-limits bursts; wait as asked, or back off harder each time.
      await sleep((Number(r.headers?.get?.('retry-after')) || 0) * 1000 || 5000 * 2 ** attempt);
      continue;
    }
    if (!r.ok) throw new Error(`Commons API ${r.status}`);
    await sleep(150);
    return r.json();
  }
  throw new Error('Commons API kept failing');
}
