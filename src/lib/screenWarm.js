// Lazy screens warmed ahead of a tap. React.lazy suspends on its first
// render even when the file is already downloaded, so a landmark card's
// first tap would land on the loading skeleton and its photo would have no
// page photo to grow into (viewTransition.js). Warming runs the lazy
// component's own loader once the file is in, so the first open renders at
// once. App.jsx registers each screen; screens with cards call warmScreen.

const warmers = new Map();

export function registerScreenWarmer(name, warm) {
  warmers.set(name, warm);
}

export function warmScreen(name) {
  try {
    warmers.get(name)?.();
  } catch {
    /* best effort: the tap still opens the page, with the skeleton */
  }
}

// Starts a React.lazy component's load outside render, after `load` (the
// same import the lazy one uses) has succeeded, so a failed download never
// triggers the lazy loader's reload-on-chunk-error path from here.
export function warmLazy(lazyComponent, load) {
  return load().then(
    () => {
      try {
        lazyComponent._init?.(lazyComponent._payload);
      } catch (thrown) {
        // Pending: React throws its promise; nothing to do but let it settle.
        thrown?.then?.(
          () => {},
          () => {}
        );
      }
    },
    () => {}
  );
}
