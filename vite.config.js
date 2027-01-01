import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, configDefaults } from 'vitest/config'
import { loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { checkNativeApiBase } from './scripts/nativeApiBase.mjs'
import { hiddenSourcemaps } from './scripts/hiddenSourcemaps.mjs'
import { downloadStoreBlock } from './src/lib/appLinks.js'

// The web build's version and build, read from the real build rather than
// typed by hand (src/lib/appVersion.js shows them in Settings). The build is
// the short commit: Vercel's VERCEL_GIT_COMMIT_SHA, else the local git HEAD,
// else 'dev' (no git, e.g. a tarball build).
function buildSha() {
  const vercel = process.env.VERCEL_GIT_COMMIT_SHA
  if (vercel) return vercel.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || 'dev'
  } catch {
    return 'dev'
  }
}

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

// The public download page (download.html, served at /download): its App
// Store block comes from APP_STORE_URL in src/lib/appLinks.js, so the link
// lives in one place (owner, 2026-12-31, A15).
const downloadPage = {
  name: 'lh-download-page',
  transformIndexHtml(html) {
    return html.replace('<!--APP_STORE_BLOCK-->', downloadStoreBlock())
  },
}

const config = {
  plugins: [react(), downloadPage, hiddenSourcemaps()],
  build: {
    // Source maps for reading a crash's code locations (D7, 2026-12-31;
    // docs/crash-reporting.md): 'hidden' leaves no sourceMappingURL in the
    // .js files, and hiddenSourcemaps() moves every .map out of dist into
    // sourcemaps/, so the site and the iPhone app never serve them.
    sourcemap: 'hidden',
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        download: fileURLToPath(new URL('./download.html', import.meta.url)),
      },
    },
  },
  // Vitest reads this same config, so tests see the same globals.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_BUILD__: JSON.stringify(buildSha()),
    __APP_BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },
  test: {
    // Agent/worktree copies of the repo live under .claude/; they are not part
    // of this project's suite.
    exclude: [...configDefaults.exclude, '.claude/**', 'admin-dashboard/**'],
    // Full-screen render tests (MapExplore, LandmarkSelection, GroupTrip) take
    // more than the 5 s default whenever the machine is busy, and then fail
    // with a timeout rather than a real error.
    testTimeout: 20000,
    // Points endpoints enforce App Check in production by default; the
    // endpoint tests send no App Check token and exercise everything else.
    env: { APP_CHECK_POINTS_MODE: 'monitor' },
    // Mapr AI consent defaults to "allowed" in tests (src/test/aiConsentGranted.js).
    setupFiles: ['./src/test/aiConsentGranted.js'],
    // Only with --coverage (npm run test:coverage, the CI coverage job). A
    // report, not a gate: there is no threshold, and it is written even when
    // a test fails.
    coverage: {
      provider: 'v8',
      reportOnFailure: true,
      include: ['src/**', 'api/**'],
      reporter: ['text-summary', 'json-summary', 'html'],
      reportsDirectory: 'coverage',
    },
  },
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // A native production build (npm run ios:sync) with no API origin fails
  // here instead of shipping an app whose API calls all fail (2026-12-15).
  checkNativeApiBase({ command, mode, env: process.env, viteEnv: loadEnv(mode, process.cwd(), 'VITE_') })
  return config
})
