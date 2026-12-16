// A piece of a screen that downloads its own file (a map, the tab tour),
// with retries (owner, 2026-12-16). React's lazy() keeps a failed download
// for good, and the error then took down the whole onboarding: offline
// after it loaded, tapping Next on Pick unmounted the flow and left the
// user stuck. A chunk here tries TRIES times with a growing wait between
// tries, and if it still can't load, the piece shows its own "Try again"
// in its place (LoadPiece.jsx), which starts over, while the rest of the
// screen stays as it is.
//
// chunk(load) -> { load(), preload(), module }
//   load()     the module (one download at a time, kept once it's in)
//   preload()  start it early, ignoring a failure (onboarding warms its
//              pieces as it opens, so a later step never waits)
//   module     the module once it's in, else null (shown with no wait)

export const CHUNK_TRIES = 3;
export const CHUNK_WAIT_MS = 400;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function chunk(loader, { tries = CHUNK_TRIES, waitMs = CHUNK_WAIT_MS } = {}) {
  let pending = null;
  const c = {
    module: null,
    load() {
      if (c.module) return Promise.resolve(c.module);
      if (!pending) {
        pending = (async () => {
          let last;
          for (let i = 0; i < tries; i += 1) {
            if (i > 0) await sleep(waitMs * 2 ** (i - 1));
            try {
              const m = await loader();
              // Vite's preload helper resolves to nothing when its error
              // was cancelled to reload the page (App.jsx): not loaded.
              if (!m) throw new Error('Failed to fetch dynamically imported module');
              c.module = m;
              return m;
            } catch (err) {
              last = err;
            }
          }
          throw last;
        })().finally(() => {
          pending = null;
        });
      }
      return pending;
    },
    preload() {
      c.load().catch(() => {});
    },
  };
  return c;
}
